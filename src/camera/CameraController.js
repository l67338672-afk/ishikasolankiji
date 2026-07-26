import * as THREE from 'three';
import { Config } from '../Config.js';
import { smoothstep, lerp } from '../utils/MathUtils.js';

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

    // Continuous slow orbit — never stops, satisfying "never static".
    this.angle += dt * cfg.orbitSpeed;

    // Radius eases from wide (whole starfield) to close (heart) using
    // a smoothstep of the formation progress, then holds — it never
    // snaps because formProgress itself is fed in already-eased.
    const radius = lerp(cfg.startRadius, cfg.endRadius, smoothstep(0, 1, formProgress));
    const clampedRadius = Math.max(cfg.minRadius, radius);

    // Gentle vertical breathing bob.
    const bob = Math.sin((elapsed / cfg.bobPeriod) * Math.PI * 2) * cfg.bobAmplitude;

    let x = Math.sin(this.angle) * clampedRadius;
    let z = Math.cos(this.angle) * clampedRadius;
    let y = bob + Math.sin(elapsed * 0.07) * 3.0;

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