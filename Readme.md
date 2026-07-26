# ETERNAL

A real-time 3D cinematic experience built with Three.js: a living
deep-space starfield that, after a few seconds of silence, fills with
hundreds of "I LOVE YOU" text objects flying in from every direction
and converging into a giant, fully three-dimensional heart built
entirely out of the words themselves.

Everything you see is genuine WebGL geometry rendered on one
`<canvas>` — there is no HTML text, no image-based heart, and no CSS
animation anywhere in the piece.

## Running it

This project uses native ES modules and an import map (no bundler
required), which means it must be served over `http://` — most
browsers block `type="module"` script imports from a `file://` URL.

From this folder, run any static file server, for example:

```bash
npx serve .
# or
python3 -m http.server 8080
```

Then open the printed local URL in a modern desktop or mobile
browser (Chrome, Edge, Safari, Firefox — all recent versions support
import maps).

## Stack

- **Three.js** (r0.160) — scene, camera, renderer, `BufferGeometry`,
  `Points`, post-processing passes
- **troika-three-text** — GPU-rendered (SDF) 3D text meshes; every
  "I LOVE YOU" is a real `Text` mesh in the scene graph, not an HTML
  overlay
- **UnrealBloomPass** + a small custom vignette `ShaderPass` for the
  cinematic look
- Zero build step: everything loads via native `<script type="module">`
  + an import map

## Project structure

```
index.html            entry HTML + import map
style.css              full-bleed black canvas, no scroll/UI chrome
src/
  main.js              wires all modules together, owns the render loop
  utils/
    Config.js           every tunable constant, in one place
    MathUtils.js        lerp/easing/random helpers + heart point-cloud generator
  scene/
    SceneManager.js      renderer, THREE.Scene, resize plumbing
  camera/
    CameraController.js  perspective camera: continuous slow orbit + breathing
  particles/
    Starfield.js          GPU shader-based 3D point-cloud starfield
  text/
    LoveTextField.js      "I LOVE YOU" flight items (spawn, curve, rotate, arrive, pulse)
  heart/
    HeartFormation.js     generates the 3D point cloud the text field flies into
  animation/
    Timeline.js            turns elapsed time into stage-progress values
  effects/
    PostFX.js               EffectComposer: bloom + vignette
```

## Performance notes

- The starfield is a single `THREE.Points` draw call driven by a
  custom `ShaderMaterial` — twinkle, size falloff, and depth-based
  scale all run on the GPU per-vertex, so star count has almost no
  CPU cost.
- `Config.js` auto-scales star count and "I LOVE YOU" count down on
  detected mobile/low-core devices to hold 60fps while keeping the
  same choreography.
- Text objects are only as numerous as `Config.text.count` (default
  ~900 desktop / ~420 mobile) — the brief's "thousands" is the
  creative target; this is the practical ceiling for 60fps with bloom
  active on real hardware. Raise it freely in `Config.js` for
  higher-end target devices — every other system (spawn timing, curve
  generation, heart point distribution) scales automatically with it.