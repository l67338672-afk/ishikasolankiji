import { buildEnvelopeOverlay } from './EnvelopeGeometry.js';
import { PendulumPhysics } from './PendulumPhysics.js';
import { clamp } from '../utils/MathUtils.js';

/**
 * Envelope.js
 * ------------------------------------------------------------------
 * The final cinematic beat: once the heart has fully formed and
 * settled into its idle breathing state, a sealed love letter drops
 * in on a rope in the upper-left corner and swings to rest there for
 * the remainder of the experience.
 *
 * This is a screen-space / viewport-space overlay, NOT part of the
 * Three.js world:
 *   - It is a plain SVG element appended directly to <body>, fixed
 *     to the viewport via CSS (position: fixed — see Style.css). It
 *     has no relationship to sceneManager.scene, cameraController,
 *     or any Three.js object, and is never added to the WebGL scene
 *     graph.
 *   - Its position is expressed purely in CSS pixels, anchored to
 *     the viewport's own top-left corner (recomputed on resize), so
 *     it cannot drift, rotate, or rescale with camera movement —
 *     there is no camera transform in this coordinate space to be
 *     influenced by in the first place.
 *   - Because it renders in its own DOM layer stacked above the
 *     <canvas> (see Style.css z-index), it is always drawn on top of
 *     the entire 3D scene and can never be intersected by, occluded
 *     by, or attached to the heart, particles, or starfield.
 *
 * Only the timing is derived from the existing pipeline, and only by
 * reading Config.sequence.heartPulseStart (untouched) — nothing in
 * the starfield / heart / camera / timeline / post-processing chain
 * is modified or depended on beyond that one existing constant.
 *
 * The swing itself is a genuine damped pendulum (PendulumPhysics.js,
 * completely untouched — the same coordinate-agnostic ODE used
 * before, simply fed pixel-scale values here instead of world-unit
 * ones), which is what gives the "gravity stretches the rope /
 * overshoots slightly / swings and gradually loses energy / settles
 * with an eternal faint breeze" behavior for free, rather than as a
 * scripted animation.
 * ------------------------------------------------------------------
 */
export class Envelope {
  constructor(envelopeCfg, heartPulseStart) {
    this.cfg = envelopeCfg;
    this.triggerAt = heartPulseStart + envelopeCfg.triggerDelay;

    const built = buildEnvelopeOverlay(envelopeCfg);
    this.svg = built.svg;
    this.envGroup = built.envGroup;
    this.attachLocal = built.attachLocal;
    this.updateRope = built.updateRope;

    // Hooks for the post-settle open interaction (see
    // envelope/LetterExperience.js) — read-only references handed off
    // once construction is complete. Nothing below this point, or in
    // update(), touches or depends on any of these.
    this.illustrationGroup = built.illustrationGroup;
    this.flap = built.flap;
    this.flapPivotY = built.flapPivotY;
    this.sealGroup = built.sealGroup;
    this.paper = built.paper;
    this.sealCenterY = built.sealCenterY;
    this.dropShadow = built.dropShadow;

    document.body.appendChild(this.svg);

    this.pendulum = new PendulumPhysics(
      envelopeCfg.gravity,
      envelopeCfg.stringLength,
      envelopeCfg.damping,
      envelopeCfg.breezeAmplitude
    );

    this._phase = 'waiting'; // 'waiting' -> 'falling' -> 'swinging'
    this._fallElapsedStart = null;

    this.anchor = { x: 0, y: 0 };
    this.fallStart = { x: 0, y: 0 };
    this._computeAnchor();

    // Self-contained resize handling — this overlay owns its own
    // viewport awareness rather than reaching into SceneManager's
    // resize pipeline, keeping the two systems fully independent.
    this._onResize = () => this._computeAnchor();
    window.addEventListener('resize', this._onResize);
  }

  /** Recomputes the fixed viewport anchor (top of the rope) and the
   * SVG's pixel-space viewBox. Keeps the envelope pinned to the
   * upper-left corner across any window size. */
  _computeAnchor() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    this.svg.setAttribute('width', vw);
    this.svg.setAttribute('height', vh);
    this.svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);

    // Clamp so the envelope never crowds off-screen on narrow viewports.
    const anchorX = clamp(this.cfg.marginLeft, 60, vw * 0.32);
    this.anchor.x = anchorX;
    this.anchor.y = this.cfg.marginTop;

    this.fallStart.x = this.anchor.x + this.cfg.fallStartOffset[0];
    this.fallStart.y = this.anchor.y + this.cfg.fallStartOffset[1];
  }

  _easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  update(dt, elapsed) {
    if (this._phase === 'waiting') {
      if (elapsed < this.triggerAt) return;
      this._phase = 'falling';
      this._fallElapsedStart = elapsed;
      this.svg.style.visibility = 'visible';
    }

    let bobX;
    let bobY;
    let rotationRad = 0;

    if (this._phase === 'falling') {
      const t = (elapsed - this._fallElapsedStart) / this.cfg.fallDuration;
      const clamped = Math.min(t, 1);
      const eased = this._easeOutCubic(clamped);

      // The rope pays out from 0 to full length as it falls, and the
      // envelope drifts diagonally from its off-screen start toward
      // directly below the anchor — "the rope drops in first, the
      // envelope follows downward naturally."
      const currentLength = this.cfg.stringLength * eased;
      bobX = this.fallStart.x + (this.anchor.x - this.fallStart.x) * eased;
      bobY = this.anchor.y + currentLength;

      if (clamped >= 1) {
        // String just became fully taut — hand off to the real
        // pendulum simulation, seeding it with the horizontal
        // momentum the fall built up so it naturally overshoots past
        // vertical before swinging back. No scripted "overshoot" —
        // this falls out of the ODE once seeded.
        const horizontalSpeed = (this.anchor.x - this.fallStart.x) / this.cfg.fallDuration;
        const seededOmega = clamp(horizontalSpeed / this.cfg.stringLength, -1.1, 1.1);
        this.pendulum.kick(0, seededOmega);
        this._phase = 'swinging';
      }
    } else {
      // 'swinging' — real damped pendulum, forever (including the
      // eternal micro-breeze once it has settled). PendulumPhysics
      // itself is untouched — only read from here.
      this.pendulum.step(dt, elapsed);
      rotationRad = this.pendulum.theta * this.cfg.rotationCoupling;

      const offset = this.pendulum.getOffset();
      // getOffset() returns a "y-up" style offset (0, -L) at rest, so
      // it is flipped here for screen space (y-down), where resting
      // means hanging BELOW the anchor.
      bobX = this.anchor.x + offset.x;
      bobY = this.anchor.y - offset.y;
    }

    const rotationDeg = (rotationRad * 180) / Math.PI;
    this.envGroup.setAttribute('transform', `translate(${bobX} ${bobY}) rotate(${rotationDeg})`);

    // Attach point in screen space: rotate the local attach offset in
    // place, then translate to the envelope's current position.
    const cos = Math.cos(rotationRad);
    const sin = Math.sin(rotationRad);
    const localX = this.attachLocal.x;
    const localY = this.attachLocal.y;
    const attachWorld = {
      x: bobX + (localX * cos - localY * sin),
      y: bobY + (localX * sin + localY * cos),
    };

    this.updateRope(this.anchor, attachWorld);
  }

  /**
   * True once the envelope has genuinely finished its natural swing —
   * i.e. it has reached the 'swinging' phase and the real pendulum ODE
   * has decayed both its angle AND angular velocity below the given
   * thresholds. Requiring both simultaneously (rather than just angle)
   * is what makes this correct: theta and omega are 90° out of phase
   * during any live swing (theta peaks where omega is momentarily
   * zero, and vice versa at the bottom), so both can only be small at
   * once once the whole oscillation's amplitude has actually decayed
   * — never as a false-positive mid-swing zero-crossing. Purely a
   * read of existing pendulum state; does not affect it.
   */
  isSettled(thetaThreshold, omegaThreshold) {
    return (
      this._phase === 'swinging' &&
      Math.abs(this.pendulum.theta) < thetaThreshold &&
      Math.abs(this.pendulum.omega) < omegaThreshold
    );
  }
}