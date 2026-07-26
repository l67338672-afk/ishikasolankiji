import * as THREE from 'three';
import { Config } from '../Config.js';
import { smoothstep, lerp, clamp } from '../utils/MathUtils.js';

/**
 * CameraController
 * ------------------------------------------------------------------
 * A single continuous behavior rather than discrete "modes":
 *
 *   - The camera always slowly orbits the origin (never static).
 *   - Its orbit radius eases in from a wide starfield-framing distance
 *     down to a close heart-framing distance as the sequence unfolds.
 *   - A slow vertical sine adds a "breathing" bob.
 *   - It always looks at the origin, with the look-at target itself
 *     lightly smoothed so framing never feels mechanical.
 * ------------------------------------------------------------------
 */
export class CameraController {
  constructor(aspect) {
    this.camera = new THREE.PerspectiveCamera(
      Config.camera.fov,
      aspect,
      Config.camera.near,
      Config.camera.far
    );

    this.angle = Math.random() * Math.PI * 2;
    this.polarOffset = 0;
    this._lookTarget = new THREE.Vector3(0, 0, 0);
    this._smoothedLookTarget = new THREE.Vector3(0, 0, 0);

    this._targetRadius = Config.camera.endRadius;
    this._currentRadius = Config.camera.endRadius;

    this.camera.position.set(0, 8, Config.camera.startRadius);
    this.camera.lookAt(this._lookTarget);
  }

  setAspect(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /**
   * @param {number} dt          delta time (seconds)
   * @param {number} elapsed     total elapsed time (seconds)
   * @param {number} formProgress 0..1 progress toward the "framed on
   *                               the heart" radius (driven by the
   *                               animation Timeline)
   * @param {object} [interaction]  HeartInteraction.out — optional parallax
   */
  update(dt, elapsed, formProgress, interaction) {
    const cfg = Config.camera;
    const iCfg = Config.interaction;

    // Continuous slow orbit — never stops, satisfying "never static".
    this.angle += dt * cfg.orbitSpeed;

    if (interaction && interaction.active) {
      // Manual orbit with inertia
      this.angle -= interaction.orbitDelta.x;
      this.polarOffset += interaction.orbitDelta.y;
      this.polarOffset = clamp(this.polarOffset, -Math.PI / 4, Math.PI / 4);

      // Manual zoom with inertia
      this._targetRadius += interaction.zoomDelta;
      this._targetRadius = clamp(this._targetRadius, iCfg.minRadius, iCfg.maxRadius);
    }

    // Radius eases from wide (whole starfield) to close (heart) using
    // a smoothstep of the formation progress, then holds — it never
    // snaps because formProgress itself is fed in already-eased.
    const baseRadius = lerp(cfg.startRadius, cfg.endRadius, smoothstep(0, 1, formProgress));
    
    // Smoothly approach target radius
    this._currentRadius = lerp(this._currentRadius, this._targetRadius, 1 - Math.pow(0.01, dt));

    // When the sequence is starting, baseRadius dominates.
    // Once settled, baseRadius becomes endRadius, and user zoom controls currentRadius.
    // We blend them so user zoom only takes over when smaller than baseRadius during intro,
    // or just let baseRadius clamp the max during intro.
    let activeRadius = this._currentRadius;
    if (formProgress < 1.0) {
      activeRadius = Math.max(baseRadius, this._currentRadius);
    }

    // Gentle vertical breathing bob.
    const bob = Math.sin((elapsed / cfg.bobPeriod) * Math.PI * 2) * cfg.bobAmplitude;

    let x = Math.sin(this.angle) * Math.cos(this.polarOffset) * activeRadius;
    let z = Math.cos(this.angle) * Math.cos(this.polarOffset) * activeRadius;
    let y = bob + Math.sin(elapsed * 0.07) * 3.0 + Math.sin(this.polarOffset) * activeRadius;

    // Mouse parallax — once interaction is active, the camera gently
    // leans toward the mouse position. Magnitude is intentionally small
    // (1.8 units) so it enriches the orbiting motion without dominating it.
    if (interaction && interaction.active) {
      const PARALLAX_STRENGTH = 1.8;
      x += interaction.parallaxNDC.x * PARALLAX_STRENGTH;
      y += interaction.parallaxNDC.y * PARALLAX_STRENGTH;
    }

    this.camera.position.set(x, y, z);

    // Look-at target itself drifts almost imperceptibly around the
    // origin rather than locking dead-center, adding a subtle living
    // quality to the framing.
    this._lookTarget.set(
      Math.sin(elapsed * 0.05) * 1.5,
      Math.cos(elapsed * 0.037) * 1.0,
      0
    );
    this._smoothedLookTarget.lerp(this._lookTarget, cfg.lookAtLerp);
    this.camera.lookAt(this._smoothedLookTarget);
  }
}