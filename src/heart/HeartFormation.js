import { Config } from '../Config.js';
import { generateHeartPoints } from '../utils/MathUtils.js';

/**
 * HeartFormation
 * ------------------------------------------------------------------
 * Owns the target geometry of the final formation: a shell of 3D
 * {position, normal} pairs — front face, back face, and a rounded
 * rim — forming a real sculpted heart, not a solid slab and not a
 * sphere. Each "I LOVE YOU" text instance is assigned exactly one
 * point as both its flight destination AND the direction it should
 * face once arrived, so the heart is literally built from the text
 * objects themselves, laid against its own surface — never an image,
 * never faked.
 * ------------------------------------------------------------------
 */
export class HeartFormation {
  constructor(pointCount) {
    this.points = generateHeartPoints(pointCount, Config.heart.scale, Config.heart.thickness);
  }

  /** Returns { position: THREE.Vector3, normal: THREE.Vector3 } for the given index. */
  getPoint(index) {
    return this.points[index % this.points.length];
  }
}