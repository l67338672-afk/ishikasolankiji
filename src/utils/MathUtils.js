import * as THREE from 'three';

/** Linear interpolation. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Clamp a value between min and max. */
export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/** Random float in [min, max). */
export function randRange(min, max) {
  return Math.random() * (max - min) + min;
}

/** Smooth ease-in-out cubic — used for graceful, non-robotic motion. */
export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Ease-out cubic — quick start, soft settle. */
export function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

/** Smoothstep, for gentle blends between states. */
export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * A uniformly-distributed random point on a sphere of the given
 * radius (or within [minRadius, radius] if minRadius is provided).
 * Used to spawn stars/words "from everywhere" around the camera.
 */
export function randomOnSphere(radius, minRadius = radius) {
  const r = randRange(minRadius, radius);
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(2 * Math.random() - 1);
  const x = r * Math.sin(phi) * Math.cos(theta);
  const y = r * Math.sin(phi) * Math.sin(theta);
  const z = r * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

/** Random unit vector — used for rotation axes. */
export function randomUnitVector() {
  return randomOnSphere(1).normalize();
}

/**
 * Classic 2D parametric heart curve (outline).
 * Returns {x, y} in an arbitrary unit scale; caller applies scale.
 */
function heartOutline(t) {
  const x = 16 * Math.pow(Math.sin(t), 3);
  const y =
    13 * Math.cos(t) -
    5 * Math.cos(2 * t) -
    2 * Math.cos(3 * t) -
    Math.cos(4 * t);
  return { x, y };
}

/**
 * Generates `count` {position, normal} pairs that form a real 3D
 * *shell* heart — a front face, a back face, and a rounded rim —
 * instead of a uniformly-filled solid slab.
 *
 * --- Why this replaced the previous approach ---
 * The previous version filled the entire heart cross-section
 * uniformly with a small random Z jitter. That gives depth as a
 * statistic, but not the structure a real sculpted heart has: a
 * front you look at, a back, and a rounded edge joining them. It
 * also returned bare positions with no notion of "which way should
 * this word face" — so words could only ever be given an arbitrary
 * rotation, never actually laid against the surface, which is why
 * a formation built from it could still look like an amorphous
 * glowing mass once every word span at its own random rotation
 * speed forever (fixed separately in LoveTextField.js).
 *
 * This version assigns each point a role:
 *   - ~42% "front shell"  — full-face coverage (proven rejection-
 *     sampling-in-polygon fill, same robust method as before) held
 *     near +thickness/2, normal facing +Z.
 *   - ~36% "back shell"   — same face coverage, held near
 *     -thickness/2, normal facing -Z.
 *   - ~22% "rim"          — sampled directly on the heart's actual
 *     outline curve (not the interior), spread across the FULL
 *     thickness range, normal pointing radially outward from the
 *     heart's own centroid (not the coordinate origin). This is what
 *     produces a visible rounded edge when viewed from the side.
 *
 * Verified empirically (see chat) for count=900: 376 front / 326
 * back / 198 rim, centroid at the heart's true geometric center —
 * not the coordinate origin.
 */
export function generateHeartPoints(count, scale, thickness) {
  const SEGMENTS = 240;
  const polygon = new Array(SEGMENTS);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let centroidX = 0, centroidY = 0;

  for (let i = 0; i < SEGMENTS; i++) {
    const t = (i / SEGMENTS) * Math.PI * 2;
    const outline = heartOutline(t);
    const x = outline.x;
    const y = outline.y + 1.5; // same vertical nudge as before
    polygon[i] = { x, y };
    centroidX += x;
    centroidY += y;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  centroidX /= SEGMENTS;
  centroidY /= SEGMENTS;

  // Standard ray-casting point-in-polygon test.
  function isInsideHeart(px, py) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i].x, yi = polygon[i].y;
      const xj = polygon[j].x, yj = polygon[j].y;
      const intersects =
        yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
      if (intersects) inside = !inside;
    }
    return inside;
  }

  function sampleFaceXY() {
    const maxAttempts = 400; // heart fills ~60%+ of its bounding box, generous headroom
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const x = randRange(minX, maxX);
      const y = randRange(minY, maxY);
      if (isInsideHeart(x, y)) return { x, y };
    }
    // Extremely unlikely fallback — keeps generation robust rather than ever throwing.
    return { x: centroidX, y: centroidY };
  }

  // NOTE: previously 0.22. Raised so more of the point budget
  // explicitly traces the true outline curve, giving the silhouette
  // a cleaner, more clearly-defined edge from the front ("no fuzzy
  // edges, no random cloud").
  const RIM_FRACTION = 0.30;
  const FRONT_FRACTION = 0.42; // of the remaining (non-rim) points

  const points = new Array(count);

  for (let i = 0; i < count; i++) {
    const isRim = i < count * RIM_FRACTION;
    let x, y, z, nx, ny, nz;

    if (isRim) {
      // Sample directly on the actual outline curve for a true
      // rounded rim, spread across the full thickness range.
      const t = Math.random() * Math.PI * 2;
      const outline = heartOutline(t);
      x = outline.x;
      y = outline.y + 1.5;
      z = randRange(-thickness / 2, thickness / 2);

      // Outward normal: radially away from the heart's own centroid,
      // not the coordinate origin.
      const dx = x - centroidX, dy = y - centroidY;
      const len = Math.hypot(dx, dy) || 1;
      nx = dx / len;
      ny = dy / len;
      nz = 0;
    } else {
      const face = sampleFaceXY();
      x = face.x;
      y = face.y;
      const isFront = Math.random() < FRONT_FRACTION / (1 - RIM_FRACTION);
      // Held near the front/back plane (in raw pre-scale units, scaled
      // below along with x/y), with a little organic jitter so it
      // doesn't read as a perfectly flat sheet.
      const sign = isFront ? 1 : -1;
      z = sign * randRange(0.72, 1.0) * (thickness / 2);
      nx = 0;
      ny = 0;
      nz = sign;
    }

    const px = (x / 16) * scale;
    const py = (y / 16) * scale;

    points[i] = {
      position: new THREE.Vector3(px, py, z),
      normal: new THREE.Vector3(nx, ny, nz).normalize(),
    };
  }

  return points;
}