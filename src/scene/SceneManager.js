import * as THREE from 'three';
import { Config } from '../Config.js';

/**
 * SceneManager
 * ------------------------------------------------------------------
 * Owns the WebGLRenderer, the Scene, and viewport/resize handling.
 * Every other module receives `scene` from here rather than creating
 * its own — one real 3D world, as specified.
 * ------------------------------------------------------------------
 */
export class SceneManager {
  constructor(canvas) {
    this.canvas = canvas;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    // Faint exponential fog reinforces depth without ever looking hazy.
    this.scene.fog = new THREE.FogExp2(0x000000, 0.0016);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: Config.renderer.antialias,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Config.renderer.maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    // Minimal lighting — the brief calls for near-darkness with only
    // soft glow, so this is deliberately restrained. Text glyphs are
    // unlit (emissive via material color), so this light mostly
    // exists for any future lit geometry / subtle ambient fill.
    this.ambient = new THREE.AmbientLight(0x40506a, 0.35);
    this.scene.add(this.ambient);

    this._resizeListeners = [];
    window.addEventListener('resize', () => this._onResize());
  }

  onResize(callback) {
    this._resizeListeners.push(callback);
  }

  _onResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Config.renderer.maxPixelRatio));
    this.renderer.setSize(width, height, false);
    for (const cb of this._resizeListeners) cb(width, height);
  }
}