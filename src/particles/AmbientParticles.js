import * as THREE from 'three';
import { Config } from '../Config.js';
import { randRange, randomOnSphere } from '../utils/MathUtils.js';
import { STATE } from '../interaction/HeartInteraction.js';

// ── Vertex shader ─────────────────────────────────────────────────
const VERT = /* glsl */ `
  attribute float aPhase;
  attribute float aOrbitRadius;
  attribute float aOrbitSpeed;
  attribute float aOrbitTilt;
  attribute float aSize;
  attribute vec3  aColor;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uHover;     // 0..1 hover/awareness intensity
  uniform float uTouch;     // 0..1 touch press intensity
  uniform float uDrag;      // 0..1 drag intensity
  uniform float uRecovery;  // 0..1 recovery fade
  uniform vec3  uForceDir;  // world-space cursor force direction (normalized)

  varying float vAlpha;
  varying vec3  vColor;

  // Curl-noise helpers — 2D → 3D procedural curl derived from simplex-like
  // gradients, giving each particle a swirling-not-random trajectory.
  vec3 curl(vec3 p) {
    float eps = 0.01;
    // Finite-difference approximation of the curl of a scalar field.
    vec3 dx = vec3(eps, 0.0, 0.0);
    vec3 dy = vec3(0.0, eps, 0.0);
    vec3 dz = vec3(0.0, 0.0, eps);

    // A cheap "noise" field: dot products with slowly varying sinusoids.
    float nx0 = sin(p.y * 0.6 + p.z * 0.4) * 0.7 + sin(p.z * 0.3) * 0.3;
    float nx1 = sin((p + dx).y * 0.6 + (p + dx).z * 0.4) * 0.7 + sin((p + dx).z * 0.3) * 0.3;
    float ny0 = sin(p.x * 0.5 + p.z * 0.45) * 0.7 + sin(p.x * 0.35) * 0.3;
    float ny1 = sin((p + dy).x * 0.5 + (p + dy).z * 0.45) * 0.7 + sin((p + dy).x * 0.35) * 0.3;
    float nz0 = sin(p.x * 0.4 + p.y * 0.55) * 0.7 + sin(p.y * 0.4) * 0.3;
    float nz1 = sin((p + dz).x * 0.4 + (p + dz).y * 0.55) * 0.7 + sin((p + dz).y * 0.4) * 0.3;

    float dFz_dy = (nz1 - nz0) / eps;
    float dFy_dz = (ny1 - ny0) / eps;
    float dFx_dz = (nx1 - nx0) / eps;
    float dFz_dx = (nz1 - nz0) / eps;
    float dFy_dx = (ny1 - ny0) / eps;
    float dFx_dy = (nx1 - nx0) / eps;

    return vec3(dFz_dy - dFy_dz, dFx_dz - dFz_dx, dFy_dx - dFx_dy);
  }

  void main() {
    float interactivity = uHover * 0.5 + uTouch * 0.8 + uDrag * 1.0 + uRecovery * 0.6;

    // Orbit angle increases with time at individual speed + phase offset
    float angle = uTime * aOrbitSpeed + aPhase;

    // Base elliptical orbit in XY plane, tilted by aOrbitTilt
    float r = aOrbitRadius * (1.0 + interactivity * 0.35); // expand on interaction
    vec3 orbitPos = vec3(
      cos(angle) * r,
      sin(angle) * r * 0.55, // flattened ellipse → reads as orbiting the equator
      sin(angle * 0.7 + aPhase) * r * 0.3
    );

    // Tilt each orbit plane differently so they don't all share one plane.
    float ct = cos(aOrbitTilt), st = sin(aOrbitTilt);
    orbitPos = vec3(
      orbitPos.x,
      orbitPos.y * ct - orbitPos.z * st,
      orbitPos.y * st + orbitPos.z * ct
    );

    // Add curl-noise drift for organic swirling character.
    vec3 noisePos = orbitPos * 0.04 + vec3(uTime * 0.06);
    vec3 curlOffset = curl(noisePos) * (2.5 + interactivity * 4.5);
    orbitPos += curlOffset;

    // Cursor force — particles loosely follow / respond to drag.
    orbitPos += uForceDir * uDrag * 3.5 * (1.0 - abs(sin(aPhase)) * 0.5);

    // Recovery bounce — particles spring back with slight overshoot.
    float recovBounce = sin(uRecovery * 3.14159) * uRecovery * 2.0;
    orbitPos -= uForceDir * recovBounce;

    // Visibility: hidden at idle, wake up on interaction or awareness.
    float baseAlpha = 0.0 + uHover * 0.45 + uTouch * 0.7 + uDrag * 0.85 + uRecovery * 0.5;
    // Each particle has its own twinkle phase.
    float twinkle = 0.5 + 0.5 * sin(uTime * 1.4 + aPhase * 5.0);
    vAlpha = baseAlpha * twinkle;

    vColor = aColor;

    vec4 mvPos = modelViewMatrix * vec4(orbitPos, 1.0);
    float attSize = aSize * (300.0 / -mvPos.z);
    gl_PointSize = clamp(attSize, 1.0, 18.0) * uPixelRatio;
    gl_Position  = projectionMatrix * mvPos;
  }
`;

// ── Fragment shader ───────────────────────────────────────────────
const FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3  vColor;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    // Soft glowing disc — bright center fading to transparent edge.
    float glow = smoothstep(0.5, 0.0, d);
    if (glow < 0.001) discard;
    gl_FragColor = vec4(vColor, glow * vAlpha);
  }
`;

/**
 * AmbientParticles
 * ------------------------------------------------------------------
 * A lightweight GPU particle system — ~200 particles that orbit the
 * heart at varying radii and speeds. They are invisible at idle and
 * progressively wake up, intensify, and respond to the interaction
 * state. Uses the same additive blending and point-sprite approach
 * as the Starfield, so they integrate naturally into the existing
 * render pipeline.
 * ------------------------------------------------------------------
 */
export class AmbientParticles {
  constructor() {
    const COUNT = Config.isLowPower ? 120 : 240;

    // Palette: soft pink / rose / warm white — matching the text palette
    const palette = [
      [1.00, 0.72, 0.85], // soft pink
      [1.00, 0.56, 0.70], // rose
      [1.00, 0.95, 0.93], // warm white
      [0.86, 0.66, 1.00], // light magenta
      [1.00, 0.82, 0.67], // peach
    ];

    const phases       = new Float32Array(COUNT);
    const orbitRadii   = new Float32Array(COUNT);
    const orbitSpeeds  = new Float32Array(COUNT);
    const orbitTilts   = new Float32Array(COUNT);
    const sizes        = new Float32Array(COUNT);
    const colors       = new Float32Array(COUNT * 3);

    // Positions array — initial positions placed on orbits (updated per-frame in shader).
    // We just need dummy positions; the vertex shader computes them from uniforms.
    const positions = new Float32Array(COUNT * 3); // all zeros (shader overrides)

    for (let i = 0; i < COUNT; i++) {
      phases[i]      = Math.random() * Math.PI * 2;
      // Orbit radius: mostly close to the heart (scale ≈ 13), a few wider.
      orbitRadii[i]  = randRange(10, 22) * (Math.random() < 0.2 ? 1.6 : 1.0);
      orbitSpeeds[i] = randRange(0.12, 0.55) * (Math.random() < 0.5 ? 1 : -1);
      orbitTilts[i]  = Math.random() * Math.PI;
      sizes[i]       = randRange(1.4, 3.5);

      const c = palette[Math.floor(Math.random() * palette.length)];
      colors[i * 3]     = c[0];
      colors[i * 3 + 1] = c[1];
      colors[i * 3 + 2] = c[2];
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',    new THREE.BufferAttribute(positions,   3));
    geo.setAttribute('aPhase',      new THREE.BufferAttribute(phases,      1));
    geo.setAttribute('aOrbitRadius',new THREE.BufferAttribute(orbitRadii,  1));
    geo.setAttribute('aOrbitSpeed', new THREE.BufferAttribute(orbitSpeeds, 1));
    geo.setAttribute('aOrbitTilt',  new THREE.BufferAttribute(orbitTilts,  1));
    geo.setAttribute('aSize',       new THREE.BufferAttribute(sizes,       1));
    geo.setAttribute('aColor',      new THREE.BufferAttribute(colors,      3));

    this._uniforms = {
      uTime:       { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, Config.renderer.maxPixelRatio) },
      uHover:      { value: 0 },
      uTouch:      { value: 0 },
      uDrag:       { value: 0 },
      uRecovery:   { value: 0 },
      uForceDir:   { value: new THREE.Vector3() },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader:   VERT,
      fragmentShader: FRAG,
      uniforms:       this._uniforms,
      transparent:    true,
      depthWrite:     false,
      blending:       THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geo, mat);
  }

  /**
   * @param {number} dt
   * @param {number} elapsed
   * @param {object} interaction  – HeartInteraction.out
   */
  update(dt, elapsed, interaction) {
    const u = this._uniforms;
    u.uTime.value = elapsed;

    if (!interaction || !interaction.active) return;

    u.uHover.value    = interaction.hoverStrength;
    u.uTouch.value    = interaction.touchStrength;
    u.uDrag.value     = interaction.dragStrength;
    u.uRecovery.value = interaction.recoveryStrength;
    u.uForceDir.value.copy(interaction.cursorForce).normalize();
  }
}