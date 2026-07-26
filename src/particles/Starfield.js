import * as THREE from 'three';
import { Config } from '../Config.js';
import { randomOnSphere, randRange } from '../utils/MathUtils.js';

const VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aSeed;
  attribute float aSpeed;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;

  varying float vTwinkle;
  varying vec3 vColor;

  void main() {
    vColor = aColor;

    // Per-star independent twinkle: unique phase (aSeed) and unique
    // frequency (aSpeed) so nothing ever synchronizes.
    float wave = 0.5 + 0.5 * sin(uTime * aSpeed + aSeed * 6.2831);
    vTwinkle = 0.55 + 0.45 * wave;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);

    // Perspective size attenuation -> real depth-based parallax and
    // scale falloff, exactly like true distant/near stars.
    float attenuated = aSize * (300.0 / -mvPosition.z);
    gl_PointSize = clamp(attenuated, 1.0, 40.0) * uPixelRatio;

    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying float vTwinkle;
  varying vec3 vColor;

  void main() {
    // Soft circular glow rather than a hard square point.
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    float glow = smoothstep(0.5, 0.0, d);
    if (glow <= 0.001) discard;

    float alpha = glow * vTwinkle;
    gl_FragColor = vec4(vColor, alpha);
  }
`;

/**
 * Starfield
 * ------------------------------------------------------------------
 * A single BufferGeometry / Points GPU particle system. Depth is
 * genuine 3D position (not simulated layers), so parallax and scale
 * falloff fall naturally out of the perspective projection as the
 * camera moves — no manual "layer" bookkeeping needed.
 *
 * Positions also drift extremely slowly (a tiny per-vertex radial
 * pulse handled on the CPU is avoided for performance — instead the
 * whole field very slightly rotates, which reads as living motion
 * at negligible cost).
 * ------------------------------------------------------------------
 */
export class Starfield {
  constructor() {
    const cfg = Config.starfield;
    const count = cfg.count;

    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const seeds = new Float32Array(count);
    const speeds = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    const palette = [
      [1.0, 1.0, 1.0],
      [0.97, 0.97, 1.0],
      [0.92, 0.96, 1.0],
      [1.0, 0.98, 0.94],
    ];

    for (let i = 0; i < count; i++) {
      const p = randomOnSphere(cfg.outerRadius, cfg.innerRadius);
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;

      // Nearer stars (smaller radius) rendered slightly larger to
      // reinforce depth, on top of natural perspective attenuation.
      const distT = (p.length() - cfg.innerRadius) / (cfg.outerRadius - cfg.innerRadius);
      sizes[i] = cfg.baseSize * randRange(0.6, 1.6) * (1.4 - distT * 0.6);

      seeds[i] = Math.random();
      speeds[i] = randRange(cfg.twinkleSpeedRange[0], cfg.twinkleSpeedRange[1]);

      const c = palette[Math.floor(Math.random() * palette.length)];
      colors[i * 3] = c[0];
      colors[i * 3 + 1] = c[1];
      colors[i * 3 + 2] = c[2];
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, Config.renderer.maxPixelRatio) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geometry, material);
    this.material = material;

    // Extremely slow whole-field rotation — the "camera drifting
    // through space" feel, at essentially zero runtime cost since it
    // is a single object transform, not per-star math.
    this._rotSpeed = new THREE.Vector3(
      randRange(-1, 1) * Config.starfield.driftSpeed,
      randRange(-1, 1) * Config.starfield.driftSpeed,
      randRange(-1, 1) * Config.starfield.driftSpeed
    );
  }

  update(dt, elapsed) {
    this.material.uniforms.uTime.value = elapsed;
    this.points.rotation.x += this._rotSpeed.x * dt;
    this.points.rotation.y += this._rotSpeed.y * dt;
    this.points.rotation.z += this._rotSpeed.z * dt;
  }
}