/**
 * Config.js
 * ------------------------------------------------------------------
 * Single source of truth for every tunable value in the experience.
 * Keeping these centralized makes the piece easy to re-time, re-scale
 * for device performance, or restyle without hunting through modules.
 * ------------------------------------------------------------------
 */

// Coarse device capability check — used to scale particle / text
// counts so mobile GPUs still hit 60fps.
const isMobile =
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints && navigator.maxTouchPoints > 2 && window.innerWidth < 1024);

const isLowPower = isMobile || navigator.hardwareConcurrency <= 4;

export const Config = {
  isMobile,
  isLowPower,

  renderer: {
    // Cap DPR — uncapped retina/4K devices tank fill-rate for little
    // visible gain once bloom is active.
    maxPixelRatio: isLowPower ? 1.0 : 1.5,
    antialias: !isLowPower,
  },

  interaction: {
    dragSensitivity: 2.0,
    zoomSensitivity: 0.08,
    inertiaFriction: 0.92, // Momentum multiplier per frame (0 to 1)
    zoomFriction: 0.85,    // Zoom momentum multiplier
    minRadius: 30,         // Closest camera distance
    maxRadius: 100,        // Farthest camera distance (post-intro)
  },

  camera: {
    fov: 55,
    near: 0.1,
    far: 2000,
    // Orbit distance shrinks from "taking in the whole starfield" to
    // "framing the heart" as the sequence progresses.
    startRadius: 150,
    endRadius: 58,
    minRadius: 46,
    orbitSpeed: 0.028, // radians / second — very slow, continuous
    bobAmplitude: 2.4, // gentle vertical "breathing" drift
    bobPeriod: 14, // seconds
    lookAtLerp: 0.02,
  },

  starfield: {
    count: isLowPower ? 3200 : 7000,
    innerRadius: 40,
    outerRadius: 620,
    baseSize: isLowPower ? 1.6 : 2.0,
    twinkleSpeedRange: [0.15, 0.6],
    driftSpeed: 0.0015, // extremely slow positional drift
  },

  sequence: {
    // All times in seconds, measured from experience start.
    starfieldOnlyDuration: 4.0,
    // Words begin spawning after starfieldOnlyDuration and continue
    // arriving across this whole window — most converge early, a
    // long tail keeps trickling in ("some floating text still arrives").
    spawnWindow: 14.0,
    stragglerWindow: 26.0, // extends beyond spawnWindow for latecomers
    stragglerFraction: 0.12, // portion of items treated as stragglers
    flightDurationRange: [4.5, 8.5],
    heartPulseStart: 22.0, // when the collective heartbeat begins
  },

  text: {
    phrase: 'I LOVE YOU',
    // NOTE: previously 420/900. Per art direction — "do NOT simply
    // increase word count, instead improve placement" — this is now
    // LOWER than before, trading count for size/legibility/breathing
    // room so each phrase is an intentional, readable brushstroke
    // rather than one of a dense illegible swarm.
    count: isLowPower ? 220 : 480,
    // NOTE: previously [0.18, 0.42] — legible only up close. Roughly
    // 2.3–2.5x larger here (paired with the bigger heart.scale below
    // so proportion to the silhouette stays sane), so "I LOVE YOU" is
    // readable at a glance even while the camera is slowly orbiting.
    fontSizeRange: [0.42, 1.05],
    color: 0xffffff, // unused directly (colorVariants below drives actual fill color) — kept for reference/back-compat
    // Romantic palette — soft pink, rose and warm white lead, light
    // magenta and lavender add variety, peach appears only as a rare
    // accent ("tiny hints of peach"). Weighted via repetition, same
    // convention already used for the starfield's palette. Pure white
    // deliberately removed — the stars stay white, the heart doesn't.
    colorVariants: [
      0xffb8d9, 0xffb8d9, 0xffb8d9, // soft pink — most common
      0xff8fb3, 0xff8fb3, 0xff8fb3, // rose — most common
      0xfff1e8, 0xfff1e8,           // warm white — frequent
      0xdba8ff, 0xdba8ff,           // light magenta — occasional
      0xcbb8f0,                     // subtle lavender — occasional
      0xffd2ac,                     // peach — rare accent
    ],
    // Per-word soft glow, rendered natively by Troika's own SDF
    // outline/blur (a real per-glyph halo, not the scene-wide bloom
    // pass) — this is what lets each phrase have "a soft pink glow
    // around its own letters" instead of one giant blob. Width/blur
    // are percentages of that word's own fontSize, so the glow scales
    // correctly whether the word is small or large.
    glow: {
      color: 0xff6f9c,
      width: '6%',
      blur: '55%',
      opacity: 0.85,
    },
    spawnRadiusRange: [90, 260],
    rotationSpeedRange: [0.05, 0.35],
    arriveDriftAmplitude: 0.35, // heartbeat displacement once arrived
  },

  heart: {
    // NOTE: previously 9. Enlarged again so the now much-larger,
    // now-fewer words have real room to trace the silhouette clearly
    // instead of crowding each other into noise.
    scale: 13,
    thickness: 8.5, // depth (z-spread) of the heart volume — real but modest, not a solid ball
    // Pulse amplitude scaled up to match the larger heart, so the
    // breathing motion stays visually proportionate.
    pulseAmplitude: 0.23,
    pulsePeriod: 4.6,
  },

  bloom: {
    // NOTE: previously strength 0.32/0.48, threshold 0.28. Reduced
    // further and pushed the threshold up a lot more — per-word glow
    // (above) now does the "soft romantic halo" job at the typography
    // level; this global pass should only add a faint ambient dreamy
    // quality on the very brightest highlights, never merge words
    // together or wash out the text.
    strength: isLowPower ? 0.16 : 0.24,
    radius: 0.4,
    threshold: 0.45,
  },

  vignette: {
    darkness: 1.15,
    offset: 1.05,
  },

  // --- Final cinematic beat: the envelope overlay ---------------------
  // Purely additive section for the closing sequence. This is a
  // screen-space / viewport-space overlay (rendered as an SVG layer
  // fixed above the WebGL canvas, in CSS pixels) — it deliberately
  // does NOT live in the Three.js scene, so it can never be moved,
  // rotated, or scaled by the camera, and can never intersect the
  // heart. Colors are a soft pastel-pink palette, distinct from the
  // rose/magenta text palette above, chosen specifically to avoid any
  // burgundy/dark-red tones per art direction.
  envelope: {
    // Timing — measured from the existing sequence.heartPulseStart,
    // read-only (that constant itself is untouched).
    triggerDelay: 4.0, // seconds after the heart's idle stage begins ("pause briefly")
    fallDuration: 2.6, // seconds for the string to pay out fully

    // Real pendulum physics (see src/envelope/PendulumPhysics.js,
    // untouched — this is the same coordinate-agnostic ODE, now fed
    // pixel-scale values instead of world-unit ones).
    gravity: 900, // px/s^2 — tuned for a ~2.5s natural swing period at this stringLength
    damping: 0.75,
    breezeAmplitude: 0.015, // eternal idle "faint breeze" sway strength
    rotationCoupling: 0.4, // how much of the swing angle visibly tilts the card

    stringLength: 140, // px

    // Anchor (top of the rope, fixed at the screen's top edge) is
    // expressed as a margin from the viewport's top-left corner, not
    // a world position — recomputed on resize so it always stays in
    // the upper-left corner of the viewport, never drifting toward
    // the center on ultra-wide/narrow windows.
    marginLeft: 130, // px from the left edge, clamped responsively at runtime
    marginTop: 0, // px from the top edge — the rope enters flush with the screen top

    // Diagonal drift start, as an offset from the anchor — up and to
    // the left, off/near the top of the viewport, so the envelope
    // visibly drops in and swings down into its resting spot rather
    // than simply fading in.
    fallStartOffset: [-70, -110],

    // Envelope proportions — a realistic ~1.44:1 ratio, sized to read
    // clearly in the corner without dominating the frame.
    width: 128,
    height: 90,
    cornerRadius: 14,
    // Diameter of the heart wax seal, in the same px space as width/height.
    sealSize: 34,
    stringWidth: 2.2, // rope stroke width, px

    // Soft pastel pink, top-to-bottom gradient — the envelope body.
    bodyColorTop: '#FFEFF5',
    bodyColorBottom: '#FFC9DE',
    // Slightly darker pink gradient for the folded flap.
    flapColorLight: '#FFB9D8',
    flapColorDark: '#FF9CC3',
    // Small glossy pink heart seal.
    sealColorLight: '#FF93B4',
    sealColorDark: '#FF6796',
    // Delicate, slightly off-white rope.
    stringColor: '#F6ECDF',
  },

  // --- Post-settle envelope interaction: the letter experience -------
  // Configuration consumed exclusively by LetterExperience.js — all
  // timing, physics thresholds, and love-letter copy live here so
  // they are easy to tweak without touching any logic.
  letterExperience: {
    // How settled the pendulum must be before hover/click is enabled.
    // Both theta (angle) AND omega (angular velocity) must fall below
    // their respective thresholds simultaneously — see Envelope.isSettled().
    settleThetaThreshold: 0.018, // radians (~1°)
    settleOmegaThreshold: 0.012, // radians/s

    // --- Procedural SVG open sequence timings (seconds) ---
    prePauseDuration:   0.18, // brief tactile "pressed" pause before anything moves
    liftDuration:       0.55, // envelope lifts slightly off its resting position
    liftOffset:         [-6, -14], // px [x, y] — up and slightly left
    flapOpenDuration:   0.72, // flap rotates open (hinge at top edge)
    flapOpenAngle:      155,  // degrees — fully folded back, exposing the pocket
    sealBreakDelay:     0.18, // starts this many seconds into the opening phase
    sealBreakDuration:  0.38, // seal rises, scales up, fades out
    paperExtractDuration: 0.60, // folded paper slides up out of the pocket
    paperPauseDuration:  0.30, // brief beat with paper showing before the card blooms

    // --- HTML card unfold (seconds) ---
    unfoldDuration: 0.72, // CSS transition: envelope corner → centered card

    // --- Typewriter ---
    typewriterCharIntervalMs:        38,  // ms between characters (normal)
    typewriterPunctuationPauseMs:   260,  // extra pause after . , ! ? : ;
    typewriterEmojiPauseMs:         420,  // extra pause after emoji
    typewriterGapPauseMs:           320,  // ms × gapAfter value between paragraphs

    // --- Love letter copy ---
    // Each entry is one paragraph. `lines` is an array of strings
    // that are revealed sequentially (a <br> is inserted between
    // lines within the same paragraph). `emphasis` wraps the whole
    // paragraph in an .emphasis class (larger, italic). `gapAfter`
    // is a multiplier on typewriterGapPauseMs inserted after the
    // block before the next one begins.
    blocks: [
      {
        lines: ['Meri Pyarii Kuchuu Puucchuuu jii💖💖,'],
        emphasis: false,
        gapAfter: 1,
      },
      {
        lines: [
          'You are safe , You are Loved , You are mine',
          'I would never ever leave your side😭❤️❤️🫂',
          'Imma gona give you everything that you deserve that i have',
        ],
        emphasis: false,
        gapAfter: 1,
      },
      {
        lines: [
          'You are my favorite thing',
          'about being alive',
          'You are the world in my world',

        ],
        emphasis: false,
        gapAfter: 2,
      },
      {
        lines: ['I love you. Always. ♡'],
        emphasis: true,
        gapAfter: 0,
      },
    ],
  },
};