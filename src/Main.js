import * as THREE from 'three';

import { SceneManager } from './scene/SceneManager.js';
import { CameraController } from './camera/CameraController.js';
import { Starfield } from './particles/Starfield.js';
import { AmbientParticles } from './particles/AmbientParticles.js';
import { HeartFormation } from './heart/HeartFormation.js';
import { LoveTextField } from './text/LoveTextField.js';
import { PostFX } from './effects/PostFX.js';
import { Timeline } from './Timeline.js';
import { Config } from './Config.js';
import { Envelope } from './envelope/Envelope.js';
import { LetterExperience } from './envelope/LetterExperience.js';
import { BloomFlowers } from './envelope/BloomFlowers.js';
import { HeartInteraction } from './interaction/HeartInteraction.js';

/**
 * ETERNAL — main.js
 * ------------------------------------------------------------------
 * Entry point only: construct every module, wire resize handling,
 * and run the render loop. All actual behavior lives in the
 * dedicated modules under src/*.
 * ------------------------------------------------------------------
 */

const canvas = document.getElementById('scene');

const sceneManager = new SceneManager(canvas);
const cameraController = new CameraController(window.innerWidth / window.innerHeight);

const starfield = new Starfield();
sceneManager.scene.add(starfield.points);

const ambientParticles = new AmbientParticles();
sceneManager.scene.add(ambientParticles.points);

const heartFormation = new HeartFormation(Config.text.count);
const loveTextField = new LoveTextField(sceneManager.scene, heartFormation);

const postFX = new PostFX(sceneManager.renderer, sceneManager.scene, cameraController.camera);

// Heart interaction state machine — activated once the formation is settled.
const heartInteraction = new HeartInteraction(cameraController.camera, Config.heart.scale * 1.1);

const timeline = new Timeline();

// Screen-space overlay — deliberately NOT given sceneManager.scene.
// It lives entirely outside the Three.js world (see Envelope.js).
const envelope = new Envelope(Config.envelope, Config.sequence.heartPulseStart);

// Decorative flowers — created now so the instance exists, but
// bloom() is only called from the onFinish callback below, which
// fires exactly once after the full letter has typed itself out.
const bloomFlowers = new BloomFlowers();

// Post-settle interaction layer — wires hover/click onto the envelope
// once the pendulum has naturally come to rest, then drives the open
// sequence and love-letter typewriter reveal.
// The third argument is the onFinish callback: called exactly once
// when the typewriter completes and the full letter is visible.
const letterExperience = new LetterExperience(
  envelope,
  Config.letterExperience,
  () => bloomFlowers.bloom(),
);

sceneManager.onResize((width, height) => {
  cameraController.setAspect(width / height);
  postFX.setSize(width, height);
});

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05); // clamp to avoid spiral-of-death on tab refocus
  const elapsed = timeline.update(dt);

  // Activate interaction once the heart has fully settled into idle pulsing.
  if (timeline.isFinalStage && !heartInteraction.out.active) {
    heartInteraction.activate();
  }

  heartInteraction.update(dt, elapsed);
  const interaction = heartInteraction.out;

  starfield.update(dt, elapsed);
  loveTextField.update(dt, elapsed, interaction);
  ambientParticles.update(dt, elapsed, interaction);
  cameraController.update(dt, elapsed, timeline.formationProgress, interaction);
  envelope.update(dt, elapsed);
  letterExperience.update(dt, elapsed);

  postFX.render();
}

animate();