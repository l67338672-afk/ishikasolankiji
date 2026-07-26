import * as THREE from 'three';
import { Text } from 'troika-three-text';
import { Config } from '../Config.js';
import {
  randRange,
  randomOnSphere,
  randomUnitVector,
  easeInOutCubic,
  clamp,
} from '../utils/MathUtils.js';

/**
 * A single "I LOVE YOU" flight item: real GPU-rendered SDF text
 * (Troika Text — genuine 3D geometry, not an HTML overlay), following
 * a quadratic Bezier arc from a point on a surrounding sphere to its
 * assigned position inside the heart formation.
 */
class LoveTextItem {
  constructor(index, heartTarget, spawnStart, spawnWindow, isStraggler) {
    const cfg = Config.text;

    this.mesh = new Text();
    this.mesh.text = cfg.phrase;
    this.mesh.font = undefined; // Troika default MSDF font — no external font file needed
    this.mesh.fontSize = randRange(cfg.fontSizeRange[0], cfg.fontSizeRange[1]);
    this.mesh.color = cfg.colorVariants[Math.floor(Math.random() * cfg.colorVariants.length)];
    this.mesh.anchorX = 'center';
    this.mesh.anchorY = 'middle';
    this.mesh.material.transparent = true;
    this.mesh.material.depthWrite = false;
    this.mesh.material.toneMapped = false;
    // Per-word soft glow via Troika's own SDF outline/blur — a real
    // halo around THIS word's own letters, independent of the global
    // bloom pass. width/blur are percentages of this word's own
    // fontSize, so small and large words both get a proportionate,
    // elegant glow rather than a fixed-size one.
    this.mesh.outlineWidth = cfg.glow.width;
    this.mesh.outlineColor = cfg.glow.color;
    this.mesh.outlineBlur = cfg.glow.blur;
    this.mesh.outlineOpacity = cfg.glow.opacity;
    this.mesh.sync();

    // --- Flight path: start on a surrounding sphere (360°, "from
    // everywhere": front/behind/left/right/above/below) -> curved
    // arc (quadratic Bezier, never a straight robotic line) -> the
    // assigned heart point.
    this.startPos = randomOnSphere(cfg.spawnRadiusRange[1], cfg.spawnRadiusRange[0]);
    this.targetPos = heartTarget.position.clone();
    this.targetNormal = heartTarget.normal.clone();

    // Control point: offset the straight-line midpoint by a random
    // perpendicular amount so every arc curves gracefully and
    // differently.
    const mid = this.startPos.clone().add(this.targetPos).multiplyScalar(0.5);
    const arcAxis = randomUnitVector();
    const arcStrength = randRange(0.25, 0.9) * this.startPos.distanceTo(this.targetPos) * 0.35;
    this.controlPos = mid.add(arcAxis.multiplyScalar(arcStrength));

    this.curve = new THREE.QuadraticBezierCurve3(this.startPos, this.controlPos, this.targetPos);

    // --- Timing: staggered delay within the spawn window. A small
    // fraction are "stragglers" that keep arriving well past the
    // main formation, per spec ("some floating text still arrives").
    if (isStraggler) {
      this.delay = spawnStart + randRange(spawnWindow * 0.6, spawnWindow);
    } else {
      this.delay = spawnStart + randRange(0, spawnWindow * 0.75);
    }
    this.duration = randRange(
      Config.sequence.flightDurationRange[0],
      Config.sequence.flightDurationRange[1]
    );

    // --- Rotation during flight: independent axis, speed, starting
    // angle. This free tumble only applies while the word is still
    // travelling — see the surface-alignment blend in update().
    this.rotationAxis = randomUnitVector();
    this.rotationSpeed = randRange(cfg.rotationSpeedRange[0], cfg.rotationSpeedRange[1]);
    this.mesh.rotation.set(randRange(0, Math.PI * 2), randRange(0, Math.PI * 2), randRange(0, Math.PI * 2));

    // Target orientation once arrived: the mesh's local +Z (a Troika
    // Text plane's natural facing direction) aligned to this point's
    // outward surface normal, plus a small random twist around that
    // normal so words don't all share one identical "up" — natural
    // variety without destroying legibility.
    const faceForward = new THREE.Vector3(0, 0, 1);
    this._targetQuat = new THREE.Quaternion().setFromUnitVectors(faceForward, this.targetNormal);
    const twist = new THREE.Quaternion().setFromAxisAngle(this.targetNormal, randRange(-0.2, 0.2));
    this._targetQuat.premultiply(twist);

    this._blendStartQuat = null; // captured once the final-approach blend begins
    this._blendActive = false;

    // --- Scale variance based on depth/character, applied on top of
    // natural perspective scale (tiny / medium / slightly larger).
    this.scaleVariance = randRange(0.6, 1.35);

    // Arrival "breathing" phase — unique per item so the collective
    // heart pulse and settle-wobble never look mechanically uniform.
    this.arrivePhase = randRange(0, Math.PI * 2);
    this.outwardNormal = this.targetNormal;

    this.hasArrived = false;
    this.mesh.visible = false;
    this.mesh.scale.setScalar(0.001);
  }

  update(elapsed, dt) {
    const t = (elapsed - this.delay) / this.duration;

    if (t < 0) {
      this.mesh.visible = false;
      return;
    }

    this.mesh.visible = true;

    // Final-approach blend window: the last quarter of the flight,
    // the word smoothly slerps from whatever rotation it currently
    // has into alignment with the heart surface — never a snap.
    const BLEND_START_T = 0.75;

    if (t < 1) {
      // In flight along the curved arc.
      const eased = easeInOutCubic(clamp(t, 0, 1));
      const pos = this.curve.getPoint(eased);
      this.mesh.position.copy(pos);

      // Scale ramps up from tiny (far / just spawned) to its final
      // depth-based size as it approaches the heart.
      this.mesh.scale.setScalar(THREE.MathUtils.lerp(0.15, this.scaleVariance, eased));

      if (t < BLEND_START_T) {
        // Free, graceful tumble while still travelling through space.
        this.mesh.rotateOnAxis(this.rotationAxis, this.rotationSpeed * dt);
      } else {
        // Capture the rotation we had the instant the blend window
        // opens, then smoothly slerp toward the surface-aligned
        // target as t finishes approaching 1 — smooth, deterministic,
        // never jittery, never a hard snap.
        if (!this._blendActive) {
          this._blendStartQuat = this.mesh.quaternion.clone();
          this._blendActive = true;
        }
        const blend = smoothstepLocal(BLEND_START_T, 1, t);
        this.mesh.quaternion.copy(this._blendStartQuat).slerp(this._targetQuat, blend);
      }

      this.hasArrived = false;
    } else {
      // Arrived: hold the surface-aligned orientation. Rather than
      // spinning forever (which read as an amorphous glowing mass —
      // see chat), apply only a tiny, stable, breathing-synced wobble
      // so the formation still feels alive without ever looking
      // unsettled or like it's still tumbling.
      this.hasArrived = true;
      this.mesh.scale.setScalar(this.scaleVariance);

      const wobble = Math.sin(elapsed * 0.6 + this.arrivePhase) * 0.035;
      const wobbleQuat = new THREE.Quaternion().setFromAxisAngle(this.rotationAxis, wobble);
      this.mesh.quaternion.copy(this._targetQuat).multiply(wobbleQuat);
    }
  }

  /** Applies the collective heart "heartbeat" displacement once arrived. */
  setPulse(pulseAmount) {
    if (!this.hasArrived) return;
    const offset = Math.sin(pulseAmount.time * 1.0 + this.arrivePhase * 0.15) * pulseAmount.amplitude;
    this.mesh.position.copy(this.targetPos).addScaledVector(this.outwardNormal, offset);
  }

  /**
   * Applies cursor interaction displacement on top of heartbeat.
   * Particles near the cursor get a directional push; rim particles
   * spread slightly outward on touch/click for the "heart opens"
   * effect. Spring physics ensure natural recovery.
   *
   * @param {object} interaction  HeartInteraction.out
   * @param {number} elapsed
   */
  applyInteraction(interaction, elapsed) {
    if (!this.hasArrived || !interaction || !interaction.active) return;

    const pos = this.targetPos;

    // ── Cursor magnetic pull / stretch ─────────────────────────────
    // Compute how "in range" this particle is relative to the cursor.
    if (interaction.dragStrength > 0.001 || interaction.touchStrength > 0.001) {
      const toCursor = _tmpVec.copy(interaction.cursorWorld).sub(pos);
      const dist = toCursor.length();
      const INFLUENCE_RADIUS = Config.heart.scale * 0.8; // world units

      if (dist < INFLUENCE_RADIUS) {
        // Falloff: full influence at cursor, zero at INFLUENCE_RADIUS.
        const falloff = 1 - dist / INFLUENCE_RADIUS;
        const falloffSq = falloff * falloff;

        // Stretch strength: drag is directional pull, touch is radial push.
        const dragPull  = interaction.dragStrength  * falloffSq * 2.2;
        const touchPush = interaction.touchStrength * falloffSq * 1.4;

        // Direction: drag pulls toward cursor; touch pushes away along normal.
        const dragDir = toCursor.normalize();
        const pushDir = this.outwardNormal;

        this.mesh.position.x += dragDir.x * dragPull + pushDir.x * touchPush;
        this.mesh.position.y += dragDir.y * dragPull + pushDir.y * touchPush;
        this.mesh.position.z += dragDir.z * dragPull + pushDir.z * touchPush;
      }
    }

    // ── Recovery spring ─────────────────────────────────────────────
    // After release, particles elastically return with a damped spring
    // bounce — "magnetic liquid" reforms the heart.
    if (interaction.recoveryStrength > 0.001) {
      const bounce = Math.sin(interaction.recoveryStrength * Math.PI) * 0.6;
      this.mesh.position.addScaledVector(this.outwardNormal, bounce * (0.5 + 0.5 * Math.sin(this.arrivePhase)));
    }

    // ── Awareness / hover glow scale ───────────────────────────────
    // Particles subtly swell in size when cursor approaches.
    if (interaction.hoverStrength > 0.001) {
      const swell = 1 + interaction.hoverStrength * 0.15 * (0.7 + 0.3 * Math.sin(elapsed * 1.8 + this.arrivePhase));
      this.mesh.scale.setScalar(this.scaleVariance * swell);
    }
  }
}

/** Local smoothstep (kept private to this file to avoid touching MathUtils' public signature elsewhere). */
function smoothstepLocal(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Reusable scratch vector — avoids per-frame heap allocation in applyInteraction. */
const _tmpVec = new THREE.Vector3();

/**
 * LoveTextField
 * ------------------------------------------------------------------
 * Owns the full population of "I LOVE YOU" text objects and drives
 * their spawn/flight/arrival/pulse lifecycle each frame.
 * ------------------------------------------------------------------
 */
export class LoveTextField {
  constructor(scene, heartFormation) {
    this.scene = scene;
    this.items = [];

    const cfg = Config.text;
    const seq = Config.sequence;
    const spawnStart = seq.starfieldOnlyDuration;

    this.group = new THREE.Group();
    scene.add(this.group);

    for (let i = 0; i < cfg.count; i++) {
      const isStraggler = i < cfg.count * seq.stragglerFraction;
      const target = heartFormation.getPoint(i);
      const item = new LoveTextItem(i, target, spawnStart, seq.spawnWindow, isStraggler);
      this.items.push(item);
      this.group.add(item.mesh);
    }
  }

  /**
   * @param {number} dt
   * @param {number} elapsed
   * @param {object} [interaction]  HeartInteraction.out — optional; no-op when absent.
   */
  update(dt, elapsed, interaction) {
    // Collective heartbeat wave, active once the formation is mature
    // enough to start pulsing (see Config.sequence.heartPulseStart).
    const pulse = {
      time: elapsed,
      amplitude:
        elapsed > Config.sequence.heartPulseStart
          ? Config.heart.pulseAmplitude *
            (0.5 + 0.5 * Math.sin((elapsed / Config.heart.pulsePeriod) * Math.PI * 2))
          : 0,
    };

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      item.update(elapsed, dt);
      item.setPulse(pulse);
      item.applyInteraction(interaction, elapsed);
    }
  }

  /** 0..1 — how far along the overall formation sequence we are, for the camera. */
  getFormationProgress(elapsed) {
    const seq = Config.sequence;
    const t = (elapsed - seq.starfieldOnlyDuration) / seq.spawnWindow;
    return clamp(t, 0, 1);
  }
}