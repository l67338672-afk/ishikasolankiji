import { Config } from './Config.js';
import { clamp } from './utils/MathUtils.js';

/**
 * Timeline
 * ------------------------------------------------------------------
 * Thin coordinator that turns elapsed time into named stage
 * progress values consumed by CameraController / LoveTextField. It
 * intentionally holds no rendering logic of its own — every module
 * still owns its own visuals, this just keeps their timing coherent.
 * ------------------------------------------------------------------
 */
export class Timeline {
  constructor() {
    this.elapsed = 0;
  }

  update(dt) {
    this.elapsed += dt;
    return this.elapsed;
  }

  /** 0..1 — starfield-only intro completion. */
  get introProgress() {
    return clamp(this.elapsed / Config.sequence.starfieldOnlyDuration, 0, 1);
  }

  /** 0..1 — overall formation progress, used to ease the camera in tight. */
  get formationProgress() {
    const t =
      (this.elapsed - Config.sequence.starfieldOnlyDuration) / Config.sequence.spawnWindow;
    return clamp(t, 0, 1);
  }

  /** True once the heart has begun its idle pulsing/orbit stage. */
  get isFinalStage() {
    return this.elapsed >= Config.sequence.heartPulseStart;
  }
}