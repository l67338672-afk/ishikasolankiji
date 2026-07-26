import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../utils/MathUtils.js';
import { Config } from '../Config.js';

/**
 * HeartInteraction
 * ------------------------------------------------------------------
 * Implements the full interaction state machine:
 *
 *   Idle → Awareness → Hover → Touch → Drag → Recovery → Idle
 *
 * Reads NDC mouse position from the window and produces a normalized
 * set of outputs that other systems (LoveTextField, AmbientParticles,
 * CameraController) consume each frame — the heart geometry itself
 * is never touched here; this module only produces *how much* force,
 * *which direction*, and *what emotional state* the heart is in.
 *
 * Separation of concerns: input reading and state production live
 * here; visual response lives in each visual subsystem.
 * ------------------------------------------------------------------
 */

// State identifiers — used as string keys throughout so errors are legible.
export const STATE = {
  IDLE:      'idle',
  AWARENESS: 'awareness',
  HOVER:     'hover',
  TOUCH:     'touch',
  DRAG:      'drag',
  RECOVERY:  'recovery',
};

export class HeartInteraction {
  /**
   * @param {THREE.Camera} camera
   * @param {THREE.Mesh|THREE.Sphere} heartBounds  – bounding sphere in world space
   */
  constructor(camera, heartRadius = 14) {
    this.camera = camera;

    // World-space bounding sphere of the heart (center at origin).
    this._heartSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), heartRadius);

    // Current NDC mouse position [-1, 1].
    this._mouse = new THREE.Vector2(0, 0);
    // Smoothed NDC position — lags behind the real cursor for inertia.
    this._smoothMouse = new THREE.Vector2(0, 0);
    // Delta between this frame's and last frame's raw mouse position.
    this._mouseDelta = new THREE.Vector2(0, 0);
    this._prevMouse  = new THREE.Vector2(0, 0);

    this._isPointerDown = false;
    this._dragStartMouse = new THREE.Vector2(0, 0);

    // State machine
    this.state = STATE.IDLE;
    this._stateTime = 0;      // seconds spent in current state
    this._recoveryTime = 0;   // seconds since drag released

    // Outputs consumed by other subsystems each frame.
    // All values are 0–1 "intensity" floats unless noted otherwise.
    this.out = {
      state:          STATE.IDLE,
      // 0..1 how strongly the cursor is "near" the heart
      proximity:      0,
      // 0..1 hover intensity (ramps up as user approaches / hovers)
      hoverStrength:  0,
      // 0..1 touch / press intensity
      touchStrength:  0,
      // 0..1 drag intensity
      dragStrength:   0,
      // 0..1 recovery fade-out (1 = just released, 0 = fully settled)
      recoveryStrength: 0,
      // World-space position where the cursor ray intersects the heart plane
      cursorWorld:    new THREE.Vector3(),
      // Force vector the cursor exerts on nearby heart particles (world space)
      cursorForce:    new THREE.Vector3(),
      // How much the camera should parallax-shift due to mouse ([-1,1] x/y)
      parallaxNDC:    new THREE.Vector2(0, 0),
      // True once the sequence is far enough along to accept interaction
      active:         false,
    };

    this._raycaster = new THREE.Raycaster();
    this._heartPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

    this._bindEvents();
  }

  /** Called from Main.js after heartPulseStart so interactions only
   *  activate once the formation is complete. */
  activate() {
    this.out.active = true;
  }

  _bindEvents() {
    const onMove = (x, y) => {
      const ndcX = (x / window.innerWidth)  * 2 - 1;
      const ndcY = -(y / window.innerHeight) * 2 + 1;
      this._mouse.set(ndcX, ndcY);
    };

    window.addEventListener('mousemove', (e) => {
      onMove(e.clientX, e.clientY);
    });

    window.addEventListener('touchmove', (e) => {
      if (e.touches.length > 0) {
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });

    window.addEventListener('mousedown', () => {
      this._isPointerDown = true;
      this._dragStartMouse.copy(this._mouse);
    });

    window.addEventListener('mouseup', () => {
      this._isPointerDown = false;
    });

    window.addEventListener('touchstart', (e) => {
      if (e.touches.length > 0) {
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      }
      this._isPointerDown = true;
      this._dragStartMouse.copy(this._mouse);
    }, { passive: true });

    window.addEventListener('touchend', () => {
      this._isPointerDown = false;
    }, { passive: true });
  }

  /**
   * Updates the state machine and outputs. Call once per frame from Main.js.
   * @param {number} dt       frame delta (seconds)
   * @param {number} elapsed  total elapsed time (seconds)
   */
  update(dt, elapsed) {
    if (!this.out.active) return;

    // ── 1. Mouse smoothing ──────────────────────────────────────────
    this._mouseDelta.set(
      this._mouse.x - this._prevMouse.x,
      this._mouse.y - this._prevMouse.y
    );
    this._prevMouse.copy(this._mouse);

    // Smooth follow for parallax — gentle inertia.
    const smoothK = 1 - Math.pow(0.012, dt);
    this._smoothMouse.x = lerp(this._smoothMouse.x, this._mouse.x, smoothK);
    this._smoothMouse.y = lerp(this._smoothMouse.y, this._mouse.y, smoothK);

    // ── 2. Raycast cursor → heart sphere ───────────────────────────
    this._raycaster.setFromCamera(this._mouse, this.camera);
    const ray = this._raycaster.ray;

    // Distance from ray to heart center (for proximity, not intersection).
    const distToCenter = ray.distanceToPoint(this._heartSphere.center);
    const r = this._heartSphere.radius;

    // 0 when far away, 1 at the surface, >1 inside.
    const proxRaw = clamp(1 - distToCenter / (r * 2.2), 0, 1);
    const isOverHeart = distToCenter < r;

    // Cursor world pos: intersection with heart-facing plane through origin.
    this._raycaster.ray.intersectPlane(this._heartPlane, this.out.cursorWorld);

    // ── 3. State machine ────────────────────────────────────────────
    this._stateTime += dt;

    const prev = this.state;

    if (this._isPointerDown && isOverHeart) {
      // Pressing on the heart → drag or touch
      const dragMag = this._mouse.distanceTo(this._dragStartMouse);
      this.state = dragMag > 0.04 ? STATE.DRAG : STATE.TOUCH;
    } else if (!this._isPointerDown && (prev === STATE.DRAG || prev === STATE.TOUCH)) {
      // Released → recovery
      this.state = STATE.RECOVERY;
      this._recoveryTime = 0;
    } else if (this.state === STATE.RECOVERY) {
      this._recoveryTime += dt;
      if (this._recoveryTime > 2.5) this.state = STATE.IDLE;
    } else if (isOverHeart) {
      this.state = STATE.HOVER;
    } else if (proxRaw > 0.25) {
      this.state = STATE.AWARENESS;
    } else {
      this.state = STATE.IDLE;
    }

    if (this.state !== prev) this._stateTime = 0;

    // ── 4. Compute output intensities ───────────────────────────────
    const out = this.out;
    out.state = this.state;
    out.proximity = proxRaw;

    // Hover strength — ramps up when near the heart
    const hoverTarget = (this.state === STATE.HOVER || this.state === STATE.AWARENESS)
      ? proxRaw : 0;
    out.hoverStrength = lerp(out.hoverStrength, hoverTarget, 1 - Math.pow(0.001, dt));

    // Touch strength — spikes on press, decays
    const touchTarget = this.state === STATE.TOUCH ? 1 : 0;
    out.touchStrength = lerp(out.touchStrength, touchTarget, 1 - Math.pow(0.0001, dt));

    // Drag strength — proportional to cursor speed while dragging
    const dragTarget = this.state === STATE.DRAG
      ? clamp(this._mouseDelta.length() * 80, 0, 1) : 0;
    out.dragStrength = lerp(out.dragStrength, dragTarget, 1 - Math.pow(0.001, dt));

    // Recovery — fades from 1 → 0 over 2.5s using smooth easing
    if (this.state === STATE.RECOVERY) {
      out.recoveryStrength = 1 - smoothstep(0, 2.5, this._recoveryTime);
    } else {
      out.recoveryStrength = lerp(out.recoveryStrength, 0, 1 - Math.pow(0.001, dt));
    }

    // ── 5. Cursor force vector ──────────────────────────────────────
    // Direction from heart center toward cursor world pos, scaled by
    // drag velocity and proximity. This is the "magnetic liquid" pull.
    const toCursor = out.cursorWorld.clone().sub(this._heartSphere.center);
    const forceMag  = (out.dragStrength * 0.7 + out.touchStrength * 0.3)
      * clamp(proxRaw * 2, 0, 1);
    out.cursorForce.copy(toCursor.normalize().multiplyScalar(forceMag));

    // ── 6. Parallax NDC ─────────────────────────────────────────────
    out.parallaxNDC.copy(this._smoothMouse);
  }
}