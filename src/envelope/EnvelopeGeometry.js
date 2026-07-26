/**
 * EnvelopeGeometry.js
 * ------------------------------------------------------------------
 * Builds the love-letter envelope as a flat, illustrated SVG element
 * — deliberately NOT Three.js geometry. The envelope is a screen-
 * space / viewport-space overlay (see Envelope.js), so it is built
 * with plain DOM/SVG APIs that live in their own layer above the
 * WebGL canvas, entirely outside the Three.js scene graph. This is
 * what makes it structurally impossible for the envelope to be
 * moved, rotated, or scaled by the camera, or to be occluded by or
 * intersect anything in the 3D world (the heart, particles, the
 * starfield) — there is no shared coordinate space at all.
 *
 * Everything here is flat vector illustration: gradients for soft
 * shading, a small radial-gradient "glossy" heart seal, and a
 * drop-shadow filter for gentle depth — a premium, pastel, rounded
 * look, not a fake-3D object.
 * ------------------------------------------------------------------
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const key in attrs) node.setAttribute(key, attrs[key]);
  }
  return node;
}

/** A simple, symmetric heart path centered on (0,0), sized ~`s` across. */
function heartPathD(s) {
  const k = s / 2;
  return (
    `M 0 ${0.38 * s} ` +
    `C ${-1.15 * k} ${-0.10 * s}, ${-1.0 * k} ${-1.0 * k}, 0 ${-0.42 * k} ` +
    `C ${1.0 * k} ${-1.0 * k}, ${1.15 * k} ${-0.10 * s}, 0 ${0.38 * s} Z`
  );
}

/**
 * Builds the full overlay: a root <svg> fixed to the viewport, a
 * <path> for the rope (redrawn every frame by the returned
 * `updateRope`), and a <g> for the envelope illustration whose
 * `transform` attribute the caller updates every frame to position
 * and tilt it. Nothing here is reparented or resized later — only
 * the rope path's `d` and the envelope group's `transform` change
 * per frame, which keeps this cheap to update at 60fps.
 */
export function buildEnvelopeOverlay(cfg) {
  const svg = el('svg', { id: 'envelope-overlay' });
  svg.style.visibility = 'hidden'; // shown once the fall sequence triggers

  const defs = el('defs');

  const bodyGrad = el('linearGradient', { id: 'env-body-grad', x1: '0', y1: '0', x2: '0', y2: '1' });
  bodyGrad.appendChild(el('stop', { offset: '0%', 'stop-color': cfg.bodyColorTop }));
  bodyGrad.appendChild(el('stop', { offset: '100%', 'stop-color': cfg.bodyColorBottom }));
  defs.appendChild(bodyGrad);

  const flapGrad = el('linearGradient', { id: 'env-flap-grad', x1: '0', y1: '0', x2: '0', y2: '1' });
  flapGrad.appendChild(el('stop', { offset: '0%', 'stop-color': cfg.flapColorLight }));
  flapGrad.appendChild(el('stop', { offset: '100%', 'stop-color': cfg.flapColorDark }));
  defs.appendChild(flapGrad);

  const sealGrad = el('radialGradient', { id: 'env-seal-grad', cx: '35%', cy: '30%', r: '75%' });
  sealGrad.appendChild(el('stop', { offset: '0%', 'stop-color': cfg.sealColorLight }));
  sealGrad.appendChild(el('stop', { offset: '100%', 'stop-color': cfg.sealColorDark }));
  defs.appendChild(sealGrad);

  // Warm cream paper gradient for the letter peeking out of the
  // envelope during the open interaction (see paper element below).
  const paperGrad = el('linearGradient', { id: 'env-paper-grad', x1: '0', y1: '0', x2: '0', y2: '1' });
  paperGrad.appendChild(el('stop', { offset: '0%', 'stop-color': '#FFFDF8' }));
  paperGrad.appendChild(el('stop', { offset: '100%', 'stop-color': '#F7ECDC' }));
  defs.appendChild(paperGrad);

  const shadow = el('filter', { id: 'env-shadow', x: '-60%', y: '-60%', width: '220%', height: '220%' });
  const dropShadow = el('feDropShadow', {
    dx: '0', dy: '6', stdDeviation: '7',
    'flood-color': '#000000', 'flood-opacity': '0.38',
  });
  shadow.appendChild(dropShadow);
  defs.appendChild(shadow);

  svg.appendChild(defs);

  // --- Rope --------------------------------------------------------
  const rope = el('path', {
    fill: 'none',
    stroke: cfg.stringColor,
    'stroke-width': cfg.stringWidth,
    'stroke-linecap': 'round',
  });
  rope.style.filter = 'drop-shadow(0 0 2px rgba(255,255,255,0.4))';
  svg.appendChild(rope);

  // --- Envelope group ------------------------------------------------
  // `envGroup` is the element Envelope.js positions every frame from
  // the pendulum (untouched — still the sole owner of its `transform`
  // attribute). Everything visual now lives one level deeper, inside
  // `illustrationGroup`, which is left with an identity transform by
  // default (so this restructuring is pixel-identical to before) and
  // is free for the post-settle interaction layer to further scale /
  // nudge on hover, press, and open — via CSS `transform` layered on
  // top of this SVG-attribute transform, never fighting over it.
  const envGroup = el('g');
  envGroup.style.filter = 'url(#env-shadow)';

  const illustrationGroup = el('g');
  illustrationGroup.setAttribute('class', 'envelope-illustration');
  envGroup.appendChild(illustrationGroup);

  const w = cfg.width;
  const h = cfg.height;
  const r = cfg.cornerRadius;

  const body = el('rect', {
    x: -w / 2, y: -h / 2, width: w, height: h,
    rx: r, ry: r,
    fill: 'url(#env-body-grad)',
  });
  illustrationGroup.appendChild(body);

  // The folded love letter itself — sits behind the flap, hidden
  // (zero height, zero opacity) until the open interaction reveals it
  // by growing this rect upward out from behind the flap. Inert until
  // then, so it renders as nothing extra beforehand.
  const dip = h * 0.34;
  const sealCenterY = -h / 2 + dip * 0.62;
  const paper = el('rect', {
    x: -w * 0.36, y: sealCenterY, width: w * 0.72, height: 0,
    rx: 6, ry: 6,
    fill: 'url(#env-paper-grad)',
  });
  paper.style.opacity = '0';
  illustrationGroup.appendChild(paper);

  // Folded flap — the classic envelope "V", slightly darker than the body.
  const flapInset = r * 0.6;
  const flapPivotY = -h / 2 + 1;
  const flap = el('path', {
    d:
      `M ${-w / 2 + flapInset} ${flapPivotY} ` +
      `L 0 ${-h / 2 + dip} ` +
      `L ${w / 2 - flapInset} ${flapPivotY} Z`,
    fill: 'url(#env-flap-grad)',
    opacity: '0.95',
  });
  illustrationGroup.appendChild(flap);

  // Soft top sheen — a subtle highlight, not a hard reflection.
  const sheen = el('ellipse', {
    cx: -w * 0.18, cy: -h * 0.32, rx: w * 0.22, ry: h * 0.12,
    fill: 'rgba(255,255,255,0.35)',
  });
  illustrationGroup.appendChild(sheen);

  // Glossy heart wax seal, grouped with its highlight so the two
  // animate together as one "wax seal" once it later breaks open.
  const sealGroup = el('g');
  const seal = el('path', {
    d: heartPathD(cfg.sealSize),
    transform: `translate(0, ${sealCenterY})`,
    fill: 'url(#env-seal-grad)',
  });
  sealGroup.appendChild(seal);

  const gloss = el('ellipse', {
    cx: -cfg.sealSize * 0.16,
    cy: sealCenterY - cfg.sealSize * 0.16,
    rx: cfg.sealSize * 0.20,
    ry: cfg.sealSize * 0.11,
    fill: 'rgba(255,255,255,0.55)',
  });
  sealGroup.appendChild(gloss);
  illustrationGroup.appendChild(sealGroup);

  svg.appendChild(envGroup);

  // Local (pre-transform) attach point for the rope — top-center of
  // the envelope, slightly inset from the very top edge.
  const attachLocal = { x: 0, y: -h / 2 + r * 0.3 };

  /** Redraws the rope from the fixed anchor to the envelope's current
   * (world/screen-space) attach point, with a slight gravity sag. */
  function updateRope(anchor, attachWorld) {
    const dist = Math.hypot(attachWorld.x - anchor.x, attachWorld.y - anchor.y);
    const sag = Math.min(14, dist * 0.05);
    const midX = (anchor.x + attachWorld.x) / 2;
    const midY = (anchor.y + attachWorld.y) / 2 + sag;
    rope.setAttribute(
      'd',
      `M ${anchor.x} ${anchor.y} Q ${midX} ${midY} ${attachWorld.x} ${attachWorld.y}`
    );
  }

  return {
    svg,
    envGroup,
    attachLocal,
    updateRope,
    // Hooks for the post-settle open interaction (LetterExperience) —
    // additive only; none of these are read anywhere in the existing
    // fall/swing pipeline, so exposing them changes no prior behavior.
    illustrationGroup,
    flap,
    flapPivotY,
    sealGroup,
    paper,
    sealCenterY,
    dropShadow,
  };
}