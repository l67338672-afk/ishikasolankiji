/**
 * BloomFlowers.js — ETERNAL Chapter I → Chapter II transition
 * ------------------------------------------------------------------
 * Replaces the previous two-flower implementation with a single
 * premium bouquet that matches the reference image: a round cluster
 * of deep-pink roses, pink wrapping paper with a ruffled rim, a wide
 * satin bow, a cylindrical handle/stem, and several floating hearts.
 * Below the bouquet a breathing "CLICK" label invites transition.
 *
 * Public interface is identical to the previous implementation:
 *   new BloomFlowers()   — constructor, no side-effects
 *   .bloom()             — called exactly once from Main.js's onFinish
 *                          callback (no timing changes, no Main.js edits)
 *   .destroy()           — defensive teardown (provided for correctness)
 *
 * Architecture mirrors the rest of this codebase:
 *   • Plain DOM/SVG, appended directly to <body> — no Three.js.
 *   • position: fixed so it never inherits scene / camera transforms.
 *   • z-index: 15 — above WebGL + envelope (10), below letter card (20).
 *   • pointer-events enabled only on the bouquet group itself, and only
 *     after the bloom-in animation completes — same pattern as the
 *     envelope's is-interactive toggle.
 *   • Click navigates to chapter2.html without modifying any scene state.
 * ------------------------------------------------------------------
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

// ─── SVG element helper ─────────────────────────────────────────────
function el(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const k in attrs) node.setAttribute(k, attrs[k]);
  return node;
}

// ─── Defs ───────────────────────────────────────────────────────────

function buildDefs(svg) {
  const defs = el('defs');

  // --- Gradients ---

  // Rose face — deep pink at edges, warm light centre
  const roseFace = el('radialGradient', { id: 'bq-rose-face', cx: '38%', cy: '32%', r: '68%', gradientUnits: 'objectBoundingBox' });
  roseFace.appendChild(el('stop', { offset: '0%',   'stop-color': '#FFBECE' }));
  roseFace.appendChild(el('stop', { offset: '45%',  'stop-color': '#FF7BA0' }));
  roseFace.appendChild(el('stop', { offset: '100%', 'stop-color': '#E8355E' }));
  defs.appendChild(roseFace);

  // Rose petal — warm mid-pink with a lighter tip
  const rosePetal = el('radialGradient', { id: 'bq-rose-petal', cx: '50%', cy: '20%', r: '72%', gradientUnits: 'objectBoundingBox' });
  rosePetal.appendChild(el('stop', { offset: '0%',   'stop-color': '#FFD0DC' }));
  rosePetal.appendChild(el('stop', { offset: '55%',  'stop-color': '#FF85A8' }));
  rosePetal.appendChild(el('stop', { offset: '100%', 'stop-color': '#D93060' }));
  defs.appendChild(rosePetal);

  // Rose shadow petal — darker for depth
  const roseDark = el('radialGradient', { id: 'bq-rose-dark', cx: '50%', cy: '70%', r: '65%', gradientUnits: 'objectBoundingBox' });
  roseDark.appendChild(el('stop', { offset: '0%',   'stop-color': '#FF6B8E' }));
  roseDark.appendChild(el('stop', { offset: '100%', 'stop-color': '#B02050' }));
  defs.appendChild(roseDark);

  // Wrapping paper — soft blush pink
  const wrapGrad = el('linearGradient', { id: 'bq-wrap', x1: '0', y1: '0', x2: '1', y2: '1' });
  wrapGrad.appendChild(el('stop', { offset: '0%',   'stop-color': '#FFD6E8' }));
  wrapGrad.appendChild(el('stop', { offset: '50%',  'stop-color': '#FFAECE' }));
  wrapGrad.appendChild(el('stop', { offset: '100%', 'stop-color': '#FF8CB6' }));
  defs.appendChild(wrapGrad);

  // Wrap ruffle highlight
  const wrapRim = el('radialGradient', { id: 'bq-wrap-rim', cx: '50%', cy: '0%', r: '75%', gradientUnits: 'objectBoundingBox' });
  wrapRim.appendChild(el('stop', { offset: '0%',   'stop-color': '#FFF0F7', 'stop-opacity': '0.75' }));
  wrapRim.appendChild(el('stop', { offset: '100%', 'stop-color': '#FFB8D8', 'stop-opacity': '0.0'  }));
  defs.appendChild(wrapRim);

  // Bow — slightly deeper pink/magenta, satin sheen
  const bowGrad = el('linearGradient', { id: 'bq-bow', x1: '0', y1: '0', x2: '0', y2: '1' });
  bowGrad.appendChild(el('stop', { offset: '0%',   'stop-color': '#FF9CC0' }));
  bowGrad.appendChild(el('stop', { offset: '50%',  'stop-color': '#E0558A' }));
  bowGrad.appendChild(el('stop', { offset: '100%', 'stop-color': '#C53070' }));
  defs.appendChild(bowGrad);

  // Bow highlight — lighter for the satin fold
  const bowHi = el('linearGradient', { id: 'bq-bow-hi', x1: '0', y1: '0', x2: '0', y2: '1' });
  bowHi.appendChild(el('stop', { offset: '0%',   'stop-color': '#FFD0E4' }));
  bowHi.appendChild(el('stop', { offset: '100%', 'stop-color': '#FF8CB6' }));
  defs.appendChild(bowHi);

  // Handle / stem
  const handleGrad = el('linearGradient', { id: 'bq-handle', x1: '0', y1: '0', x2: '1', y2: '0' });
  handleGrad.appendChild(el('stop', { offset: '0%',   'stop-color': '#FFB8D4' }));
  handleGrad.appendChild(el('stop', { offset: '40%',  'stop-color': '#FF8CB6' }));
  handleGrad.appendChild(el('stop', { offset: '100%', 'stop-color': '#E0508C' }));
  defs.appendChild(handleGrad);

  // Heart fill — matching rose palette
  const heartFill = el('radialGradient', { id: 'bq-heart', cx: '38%', cy: '30%', r: '70%', gradientUnits: 'objectBoundingBox' });
  heartFill.appendChild(el('stop', { offset: '0%',   'stop-color': '#FFB0CC' }));
  heartFill.appendChild(el('stop', { offset: '55%',  'stop-color': '#FF5E8E' }));
  heartFill.appendChild(el('stop', { offset: '100%', 'stop-color': '#D42860' }));
  defs.appendChild(heartFill);

  // --- Filters ---

  // Soft drop shadow for the whole bouquet
  const bqShadow = el('filter', { id: 'bq-shadow', x: '-30%', y: '-15%', width: '160%', height: '145%' });
  bqShadow.appendChild(el('feDropShadow', { dx: '0', dy: '12', stdDeviation: '16', 'flood-color': '#000', 'flood-opacity': '0.38' }));
  defs.appendChild(bqShadow);

  // Subtle glow halo behind the roses
  const roseGlow = el('filter', { id: 'bq-glow', x: '-20%', y: '-20%', width: '140%', height: '140%' });
  const feMerge = el('feMerge');
  const feGBlur = el('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: '6', result: 'blur' });
  roseGlow.appendChild(feGBlur);
  const feMergeNode1 = el('feMergeNode', { in: 'blur' });
  const feMergeNode2 = el('feMergeNode', { in: 'SourceGraphic' });
  feMerge.appendChild(feMergeNode1);
  feMerge.appendChild(feMergeNode2);
  roseGlow.appendChild(feMerge);
  defs.appendChild(roseGlow);

  // Floating heart soft glow
  const heartGlow = el('filter', { id: 'bq-heart-glow', x: '-50%', y: '-50%', width: '200%', height: '200%' });
  heartGlow.appendChild(el('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: '3', result: 'hblur' }));
  const hMerge = el('feMerge');
  hMerge.appendChild(el('feMergeNode', { in: 'hblur' }));
  hMerge.appendChild(el('feMergeNode', { in: 'SourceGraphic' }));
  heartGlow.appendChild(hMerge);
  defs.appendChild(heartGlow);

  svg.appendChild(defs);
}

// ─── SVG heart path (parametric, scaled to a bounding square of 2r) ─
function heartPath(r) {
  // Classic parametric heart, normalised to fit in a 2r×2r square.
  // Uses a smooth cubic Bézier approximation that reads instantly as ♥.
  const s = r / 10;
  return (
    `M 0 ${-s * 3.5} ` +
    `C ${s * 5} ${-s * 10}, ${s * 10} ${-s * 4}, 0 ${s * 3} ` +
    `C ${-s * 10} ${-s * 4}, ${-s * 5} ${-s * 10}, 0 ${-s * 3.5} Z`
  );
}

// ─── Single rose ────────────────────────────────────────────────────
// Builds one rose as a <g> centered at (0,0), radius R.
// Drawn as:  1 filled circle (body) + 6 outer petal arcs + 3 inner
// spiral arcs + a darker center circle — layered from back to front.

function buildRose(id, R) {
  const g = el('g');

  // Outer petals — 6 ellipses arranged in a ring, slightly offset
  const OUTER = 6;
  for (let i = 0; i < OUTER; i++) {
    const a = (i / OUTER) * Math.PI * 2 - Math.PI / 2;
    const ox = Math.cos(a) * R * 0.48;
    const oy = Math.sin(a) * R * 0.48;
    const petal = el('ellipse', {
      cx: String(ox),
      cy: String(oy),
      rx: String(R * 0.48),
      ry: String(R * 0.52),
      fill: i % 2 === 0 ? 'url(#bq-rose-petal)' : 'url(#bq-rose-dark)',
      opacity: '0.88',
      transform: `rotate(${(i / OUTER) * 360 + 15}, ${ox}, ${oy})`,
    });
    g.appendChild(petal);
  }

  // Base circle — the rounded body
  g.appendChild(el('circle', {
    cx: '0', cy: '0', r: String(R * 0.78),
    fill: 'url(#bq-rose-face)',
  }));

  // Inner spiral arcs — three curved lines that suggest furled petals
  const arcR = R * 0.52;
  for (let i = 0; i < 3; i++) {
    const a0 = (i / 3) * Math.PI * 2;
    const a1 = a0 + Math.PI * 0.9;
    const x0 = Math.cos(a0) * arcR * 0.4;
    const y0 = Math.sin(a0) * arcR * 0.4;
    const x1 = Math.cos(a1) * arcR * 0.72;
    const y1 = Math.sin(a1) * arcR * 0.72;
    const cpx = Math.cos((a0 + a1) * 0.5 + 0.5) * arcR * 0.85;
    const cpy = Math.sin((a0 + a1) * 0.5 + 0.5) * arcR * 0.85;
    g.appendChild(el('path', {
      d: `M ${x0} ${y0} Q ${cpx} ${cpy} ${x1} ${y1}`,
      fill: 'none',
      stroke: '#C03060',
      'stroke-width': String(R * 0.055),
      'stroke-linecap': 'round',
      opacity: '0.55',
    }));
  }

  // Dark centre
  g.appendChild(el('circle', {
    cx: '0', cy: '-3', r: String(R * 0.24),
    fill: '#9A1840',
    opacity: '0.65',
  }));

  // Bright specular highlight — top-left quadrant
  g.appendChild(el('ellipse', {
    cx: String(-R * 0.18), cy: String(-R * 0.28),
    rx: String(R * 0.18), ry: String(R * 0.12),
    fill: 'rgba(255,255,255,0.28)',
    transform: `rotate(-35, ${-R * 0.18}, ${-R * 0.28})`,
  }));

  return g;
}

// ─── Wrapping paper ──────────────────────────────────────────────────
// A trapezoidal body + a wavy/ruffled top rim + a narrow lower funnel
// that tapers into the handle.

function buildWrapper(W, H, ruffleH) {
  const g = el('g');
  const halfW = W / 2;
  const taperW = W * 0.28; // half-width at the very bottom of wrapper

  // Main trapezoidal paper body
  const bodyPath = [
    `M ${-halfW} 0`,
    `L ${halfW} 0`,
    `L ${taperW} ${H}`,
    `L ${-taperW} ${H}`,
    'Z',
  ].join(' ');
  g.appendChild(el('path', { d: bodyPath, fill: 'url(#bq-wrap)' }));

  // Left-side shading panel to fake 3-D depth
  const shadeL = [
    `M ${-halfW} 0`,
    `L ${-halfW + W * 0.18} 0`,
    `L ${-taperW + W * 0.04} ${H}`,
    `L ${-taperW} ${H}`,
    'Z',
  ].join(' ');
  g.appendChild(el('path', { d: shadeL, fill: 'rgba(0,0,0,0.12)' }));

  // Right-side highlight panel
  const hiR = [
    `M ${halfW - W * 0.14} 0`,
    `L ${halfW} 0`,
    `L ${taperW} ${H}`,
    `L ${taperW - W * 0.04} ${H}`,
    'Z',
  ].join(' ');
  g.appendChild(el('path', { d: hiR, fill: 'rgba(255,255,255,0.14)' }));

  // Ruffled / fan top rim — a series of overlapping petal-arcs that
  // create the crinkled-paper look from the reference.
  const RUFFLE = 14;
  for (let i = 0; i < RUFFLE; i++) {
    const t = i / (RUFFLE - 1);
    const rx = -halfW + t * W;
    // Alternating height for the organic ruffle rhythm
    const rh = ruffleH * (0.78 + 0.44 * Math.sin(i * 1.9));
    const cpx = rx + (W / RUFFLE) * 0.5;
    const cpy = -rh * 1.35;
    const ex = rx + W / RUFFLE;
    const brightFrac = 0.55 + 0.45 * Math.sin(i * 0.8);
    const col = i % 2 === 0
      ? `rgba(255,${Math.round(140 + brightFrac * 50)},${Math.round(180 + brightFrac * 30)},0.92)`
      : `rgba(255,${Math.round(160 + brightFrac * 40)},${Math.round(200 + brightFrac * 20)},0.88)`;
    g.appendChild(el('path', {
      d: `M ${rx} 0 Q ${cpx} ${cpy} ${ex} 0`,
      fill: col,
      stroke: 'rgba(255,180,210,0.5)',
      'stroke-width': '0.6',
    }));
  }

  // Overlay gradient shimmer on the wrapper face
  g.appendChild(el('path', {
    d: bodyPath,
    fill: 'url(#bq-wrap-rim)',
    opacity: '0.55',
  }));

  return g;
}

// ─── Bow ─────────────────────────────────────────────────────────────
// Two looped halves (elliptical arcs) + a knot disc + two ribbon tails.

function buildBow(W) {
  const g = el('g');
  const loopW = W * 0.44;
  const loopH = W * 0.22;
  const tailLen = W * 0.2;

  // Ribbon tails (behind the loops)
  function tail(side) {
    const sx = side * loopW * 0.18;
    const ex = side * (loopW * 0.7 + tailLen * 0.3);
    const ey = tailLen;
    const cp1x = side * loopW * 0.4;
    const cp2x = side * (loopW * 0.5 + tailLen * 0.2);
    const tailShape = [
      `M ${sx - side * 6} 0`,
      `C ${cp1x - side * 6} ${ey * 0.4}, ${cp2x - side * 6} ${ey * 0.7}, ${ex - side * 5} ${ey}`,
      `L ${ex} ${ey}`,
      `C ${cp2x} ${ey * 0.7}, ${cp1x} ${ey * 0.4}, ${sx + side * 4} 0`,
      'Z',
    ].join(' ');
    g.appendChild(el('path', {
      d: tailShape,
      fill: `url(#bq-bow)`,
      opacity: '0.88',
    }));
  }
  tail(-1);
  tail(1);

  // Left loop
  g.appendChild(el('ellipse', {
    cx: String(-loopW * 0.55), cy: '0',
    rx: String(loopW * 0.52), ry: String(loopH),
    fill: 'url(#bq-bow)',
    opacity: '0.9',
    transform: 'rotate(-12)',
  }));
  // Left loop inner highlight
  g.appendChild(el('ellipse', {
    cx: String(-loopW * 0.55 - 4), cy: String(-loopH * 0.22),
    rx: String(loopW * 0.25), ry: String(loopH * 0.45),
    fill: 'url(#bq-bow-hi)',
    opacity: '0.55',
    transform: 'rotate(-12)',
  }));

  // Right loop
  g.appendChild(el('ellipse', {
    cx: String(loopW * 0.55), cy: '0',
    rx: String(loopW * 0.52), ry: String(loopH),
    fill: 'url(#bq-bow)',
    opacity: '0.9',
    transform: 'rotate(12)',
  }));
  // Right loop highlight
  g.appendChild(el('ellipse', {
    cx: String(loopW * 0.55 + 4), cy: String(-loopH * 0.22),
    rx: String(loopW * 0.25), ry: String(loopH * 0.45),
    fill: 'url(#bq-bow-hi)',
    opacity: '0.55',
    transform: 'rotate(12)',
  }));

  // Centre knot disc
  g.appendChild(el('ellipse', {
    cx: '0', cy: '0',
    rx: String(loopW * 0.16), ry: String(loopH * 0.58),
    fill: 'url(#bq-bow)',
  }));
  g.appendChild(el('ellipse', {
    cx: '-3', cy: String(-loopH * 0.2),
    rx: String(loopW * 0.07), ry: String(loopH * 0.26),
    fill: 'rgba(255,220,235,0.55)',
  }));

  return g;
}

// ─── Cylindrical handle ──────────────────────────────────────────────

function buildHandle(handleW, handleH) {
  const g = el('g');
  const hw = handleW / 2;

  // Main cylinder body
  g.appendChild(el('rect', {
    x: String(-hw), y: '0',
    width: String(handleW), height: String(handleH),
    rx: String(hw * 0.4),
    fill: 'url(#bq-handle)',
  }));

  // Highlight stripe
  g.appendChild(el('rect', {
    x: String(-hw + 4), y: '0',
    width: String(handleW * 0.22), height: String(handleH),
    rx: String(handleW * 0.06),
    fill: 'rgba(255,255,255,0.22)',
  }));

  // Bottom cap ellipse
  g.appendChild(el('ellipse', {
    cx: '0', cy: String(handleH),
    rx: String(hw), ry: String(hw * 0.28),
    fill: '#D84080',
    opacity: '0.7',
  }));

  return g;
}

// ─── Floating heart ─────────────────────────────────────────────────

function buildFloatingHeart(r) {
  const g = el('g');
  g.appendChild(el('path', {
    d: heartPath(r),
    fill: 'url(#bq-heart)',
    filter: 'url(#bq-heart-glow)',
  }));
  // Specular
  g.appendChild(el('ellipse', {
    cx: String(-r * 0.25), cy: String(-r * 0.45),
    rx: String(r * 0.2), ry: String(r * 0.12),
    fill: 'rgba(255,255,255,0.35)',
    transform: `rotate(-30, ${-r * 0.25}, ${-r * 0.45})`,
  }));
  return g;
}

// ─── Full bouquet <g> ────────────────────────────────────────────────
// All coordinates are in a local system where (0, 0) is at the
// vertical centre of the rose cluster. The caller translates the
// returned group to position it on screen.

function buildBouquet(scale) {
  // Geometry constants — all in pre-scale units, multiplied by `scale`
  // so the whole bouquet resizes cleanly.
  const S = scale;

  const CLUSTER_R = 80 * S;  // radius of the rose cluster sphere
  const ROSE_R    = 20 * S;  // radius of one rose

  // Rose layout: 1 center + 6 inner ring + 9 outer ring = 16 roses
  const rosePositions = [];
  // Center
  rosePositions.push({ x: 0, y: 0, r: ROSE_R });
  // Inner ring (6) — tight around center
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    rosePositions.push({
      x: Math.cos(a) * ROSE_R * 1.85,
      y: Math.sin(a) * ROSE_R * 1.85,
      r: ROSE_R * 0.95,
    });
  }
  // Outer ring (9) — fills the cluster to the reference's dense look
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    rosePositions.push({
      x: Math.cos(a) * ROSE_R * 3.55,
      y: Math.sin(a) * ROSE_R * 3.55,
      r: ROSE_R * 0.88,
    });
  }

  const WRAP_W     = CLUSTER_R * 2.35;
  const WRAP_H     = CLUSTER_R * 1.15;
  const RUFFLE_H   = CLUSTER_R * 0.28;
  const WRAP_TOP_Y = CLUSTER_R * 0.55;   // wrapper top edge relative to cluster center
  const BOW_Y      = WRAP_TOP_Y + WRAP_H * 0.32;
  const HANDLE_W   = WRAP_W * 0.27;
  const HANDLE_H   = CLUSTER_R * 0.82;
  const HANDLE_Y   = WRAP_TOP_Y + WRAP_H;

  const bouquet = el('g', { class: 'bq-bouquet' });
  bouquet.setAttribute('filter', 'url(#bq-shadow)');

  // 1. Handle (behind everything)
  const handleG = buildHandle(HANDLE_W, HANDLE_H);
  handleG.setAttribute('transform', `translate(0, ${HANDLE_Y})`);
  bouquet.appendChild(handleG);

  // 2. Wrapping paper
  const wrapG = buildWrapper(WRAP_W, WRAP_H, RUFFLE_H);
  wrapG.setAttribute('transform', `translate(0, ${WRAP_TOP_Y})`);
  bouquet.appendChild(wrapG);

  // 3. Rose cluster (rendered back-to-front by y-sort for depth)
  const clusterG = el('g', { filter: 'url(#bq-glow)' });
  const sorted = [...rosePositions].sort((a, b) => a.y - b.y);
  sorted.forEach((pos, i) => {
    const rg = buildRose(`r${i}`, pos.r);
    rg.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
    clusterG.appendChild(rg);
  });
  bouquet.appendChild(clusterG);

  // 4. Bow (on top of wrapper, below roses visually)
  const bowG = buildBow(WRAP_W);
  bowG.setAttribute('transform', `translate(0, ${BOW_Y})`);
  bouquet.appendChild(bowG);

  return bouquet;
}

// ─── "CLICK" label ──────────────────────────────────────────────────

function buildClickLabel(svg, x, y) {
  const g = el('g');

  // Soft glow behind the text
  const glow = el('text', {
    x: String(x), y: String(y),
    'text-anchor': 'middle',
    'dominant-baseline': 'auto',
    'font-family': 'Georgia, "Times New Roman", serif',
    'font-size': '13',
    'letter-spacing': '5',
    fill: 'rgba(255,160,200,0.35)',
    filter: 'url(#bq-heart-glow)',
  });
  glow.textContent = 'CLICK';
  g.appendChild(glow);

  // Crisp text layer
  const label = el('text', {
    x: String(x), y: String(y),
    'text-anchor': 'middle',
    'dominant-baseline': 'auto',
    'font-family': 'Georgia, "Times New Roman", serif',
    'font-size': '13',
    'letter-spacing': '5',
    fill: '#FFD0E8',
    opacity: '0.88',
  });
  label.textContent = 'CLICK';
  g.appendChild(label);

  svg.appendChild(g);
  return g;
}

// ─── Floating hearts data ───────────────────────────────────────────
// Defined relative to the bouquet center; repositioned in _place().

const HEART_DEFS = [
  // { dx, dy, r, driftAmplX, driftAmplY, speedX, speedY, phase }
  { dx: -1.3, dy: -0.55, r: 18, ax: 6,  ay: 10, sx: 0.28, sy: 0.21, ph: 0.0 },
  { dx:  1.4, dy: -0.35, r: 14, ax: 8,  ay: 12, sx: 0.24, sy: 0.33, ph: 1.2 },
  { dx: -1.1, dy:  0.55, r: 10, ax: 5,  ay: 7,  sx: 0.35, sy: 0.27, ph: 2.4 },
  { dx:  1.2, dy:  0.70, r: 12, ax: 7,  ay: 9,  sx: 0.20, sy: 0.38, ph: 0.8 },
  { dx:  0.1, dy: -1.05, r: 9,  ax: 4,  ay: 6,  sx: 0.42, sy: 0.19, ph: 3.1 },
];

// ─── Public class ───────────────────────────────────────────────────

export class BloomFlowers {
  constructor() {
    this._svg       = null;
    this._bouquet   = null;   // <g> wrapping the whole bouquet
    this._clickLbl  = null;   // <g> with the CLICK text
    this._heartGs   = [];     // one <g> per floating heart
    this._startTime = null;
    this._rafId     = null;
    this._appeared  = false;
    this._interactive = false;
    this._pos = { x: 0, y: 0, scale: 1 }; // updated by _place()
    this._isHovered = false;
    this._onResize  = null;
    this._navigating = false; // guards the chapter transition to exactly once
  }

  // ─── Public API ─────────────────────────────────────────────────

  bloom() {
    if (this._appeared) return;
    this._appeared = true;
    this._buildDOM();
    this._startTime = performance.now();
    this._tick = this._tick.bind(this);
    this._rafId = requestAnimationFrame(this._tick);
  }

  destroy() {
    if (this._rafId !== null) { cancelAnimationFrame(this._rafId); this._rafId = null; }
    if (this._onResize) { window.removeEventListener('resize', this._onResize); this._onResize = null; }
    if (this._svg) { this._svg.remove(); this._svg = null; }
  }

  // ─── DOM construction ───────────────────────────────────────────

  _buildDOM() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.id = 'bloom-flowers-overlay';
    svg.style.cssText = [
      'position:fixed', 'top:0', 'left:0',
      'z-index:15',
      'pointer-events:none',
      'overflow:visible',
    ].join(';');
    this._svg = svg;

    buildDefs(svg);

    // Bouquet group
    const scale = this._bouquetScale();
    this._bouquet = buildBouquet(scale);
    svg.appendChild(this._bouquet);

    // Floating hearts
    HEART_DEFS.forEach((hd, i) => {
      const hg = buildFloatingHeart(hd.r * scale);
      svg.appendChild(hg);
      this._heartGs.push(hg);
    });

    // CLICK label — positioned below the bouquet in _place()
    this._clickLbl = el('g');
    const lblText = buildClickLabel(svg, 0, 0);
    // We'll transform the group each frame; replace the direct-append above:
    svg.removeChild(lblText);
    // Rebuild as a child of a positionable group:
    this._clickLbl = el('g');
    buildClickLabel(this._clickLbl, 0, 0);
    svg.appendChild(this._clickLbl);

    this._place(svg, scale);

    // Pointer events: bouquet only, enabled after bloom-in completes
    this._bouquet.style.cursor = 'default';

    document.body.appendChild(svg);

    this._onResize = () => {
      const ns = this._bouquetScale();
      this._rebuildBouquet(ns);
      this._place(svg, ns);
      svg.setAttribute('width',   window.innerWidth);
      svg.setAttribute('height',  window.innerHeight);
      svg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
    };
    window.addEventListener('resize', this._onResize);
  }

  _bouquetScale() {
    // Target: bouquet fills roughly 22% of the shorter viewport dimension.
    const shorter = Math.min(window.innerWidth, window.innerHeight);
    return Math.max(0.55, Math.min(1.15, shorter / 520));
  }

  _rebuildBouquet(scale) {
    if (!this._svg) return;
    // Remove old bouquet and hearts, rebuild at new scale.
    if (this._bouquet) this._svg.removeChild(this._bouquet);
    this._heartGs.forEach(h => { if (h.parentNode) h.parentNode.removeChild(h); });
    this._heartGs = [];
    this._bouquet = buildBouquet(scale);
    this._svg.insertBefore(this._bouquet, this._svg.firstChild);
    HEART_DEFS.forEach(() => {
      const hg = buildFloatingHeart(18 * scale);
      this._svg.insertBefore(hg, this._clickLbl);
      this._heartGs.push(hg);
    });
    // A resize after the bloom has already completed swaps in a brand
    // new bouquet element above — without this, it would silently lose
    // pointer-events, cursor, and the click/keyboard handlers, leaving
    // the only way into Chapter II dead until the next reload.
    if (this._interactive) this._makeInteractive(this._bouquet);
  }

  // ─── Interactivity + chapter transition ──────────────────────────

  /** Wires hover/click/keyboard onto a bouquet element. Idempotent-safe
   * to call again after a rebuild — same pattern LetterExperience uses
   * for the envelope, so the two hand-off points in this piece behave
   * identically rather than one being mouse-only. */
  _makeInteractive(bouquet) {
    bouquet.style.pointerEvents = 'all';
    bouquet.style.cursor = 'pointer';
    bouquet.setAttribute('tabindex', '0');
    bouquet.setAttribute('role', 'button');
    bouquet.setAttribute('aria-label', 'Continue to the next chapter');
    bouquet.addEventListener('pointerenter', () => {
      this._isHovered = true;
    });
    bouquet.addEventListener('pointerleave', () => {
      this._isHovered = false;
    });
    bouquet.addEventListener('click', () => this._goToNextChapter());
    bouquet.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        this._goToNextChapter();
      }
    });
  }

  /** Exactly-once transition into Chapter II. A brief fade-to-black
   * (same easing as Chapter II's own entrance fade, in chapter2.html)
   * replaces what was previously an instant, jarring page unload —
   * the one hard cut in an otherwise continuous experience. */
  _goToNextChapter() {
    if (this._navigating) return;
    this._navigating = true;

    const fade = document.createElement('div');
    fade.style.cssText = `
      position: fixed; inset: 0; z-index: 999;
      background: #05020a; opacity: 0; pointer-events: none;
      transition: opacity 0.6s cubic-bezier(0.22, 1, 0.36, 1);
    `;
    document.body.appendChild(fade);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        fade.style.opacity = '1';
      });
    });

    window.setTimeout(() => {
      window.location.href = 'chapter2.html';
    }, 620);
  }

  _place(svg, scale) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Bouquet visual centre lands in the bottom-right quadrant,
    // inset so the full blossom is always within the viewport.
    const clusterR = 80 * scale;
    const wrapH    = clusterR * 1.15;
    const handleH  = clusterR * 0.82;
    const totalH   = clusterR + wrapH + handleH;  // approx full height

    const cx = vw - clusterR * 1.55 - 24;
    const cy = vh - totalH * 0.62 - 24;

    this._pos = { x: cx, y: cy, scale };

    svg.setAttribute('width',   vw);
    svg.setAttribute('height',  vh);
    svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
  }

  // ─── Animation loop ─────────────────────────────────────────────

  _tick(now) {
    this._rafId = requestAnimationFrame(this._tick);

    const elapsed = (now - this._startTime) / 1000;

    // ── Bloom-in (first 1.3 s) ───────────────────────────────────
    const BLOOM_DUR = 1.3;
    const bloomT    = Math.min(elapsed / BLOOM_DUR, 1);
    const bloomEase = 1 - Math.pow(1 - bloomT, 4); // ease-out-quart
    const opacity   = bloomEase;
    const scaleMul  = 0.80 + 0.20 * bloomEase;
    const liftPx    = (1 - bloomEase) * 14; // upward drift during bloom

    // Enable interactivity once fully visible.
    // Hover/click are communicated via a data attribute read by _applyTransform,
    // so they never fight the animation loop's setAttribute calls.
    if (bloomT >= 1 && !this._interactive) {
      this._interactive = true;
      this._makeInteractive(this._bouquet);
    }

    // ── Idle breathing / sway ────────────────────────────────────
    const swayX = Math.sin(elapsed * 0.28) * 2.5 + Math.sin(elapsed * 0.17 + 1.4) * 1.2;
    const swayY = Math.sin(elapsed * 0.22 + 0.8) * 2.0 + Math.sin(elapsed * 0.39 + 2.1) * 1.0;
    const swayR = Math.sin(elapsed * 0.19 + 3.0) * 0.6 + Math.sin(elapsed * 0.31 + 0.5) * 0.35;

    // ── Apply transform to bouquet ───────────────────────────────
    const { x: cx, y: cy, scale } = this._pos;
    const finalScale = scaleMul * scale;

    const hoverScaleMul = this._isHovered ? 1.048 : 1.0;
    const hoverFilter   = this._isHovered
      ? 'drop-shadow(0 0 14px rgba(255,120,180,0.62))'
      : '';
    this._bouquet.setAttribute('opacity', String(opacity));
    this._bouquet.setAttribute(
      'transform',
      `translate(${cx + swayX}, ${cy + swayY - liftPx}) rotate(${swayR}, ${cx}, ${cy}) scale(${finalScale * hoverScaleMul})`
    );
    this._bouquet.style.filter = hoverFilter;

    // ── Floating hearts ──────────────────────────────────────────
    this._heartGs.forEach((hg, i) => {
      const hd = HEART_DEFS[i];
      const s  = scale;
      const baseX = cx + hd.dx * 80 * s;
      const baseY = cy + hd.dy * 80 * s;
      const driftX = Math.sin(elapsed * hd.sx + hd.ph) * hd.ax * s;
      const driftY = Math.sin(elapsed * hd.sy + hd.ph + 1.3) * hd.ay * s
                   - elapsed * 4 * s * 0.12; // very slow upward drift
      // Wrap vertically so hearts never leave the viewport permanently
      const wrappedDY = ((driftY % (80 * s)) + 80 * s) % (80 * s);
      const heartAlpha = opacity * (0.65 + 0.28 * Math.sin(elapsed * hd.sx * 1.4 + hd.ph));
      hg.setAttribute('opacity', String(heartAlpha));
      hg.setAttribute('transform', `translate(${baseX + driftX}, ${baseY + wrappedDY})`);
    });

    // ── CLICK label ──────────────────────────────────────────────
    if (this._clickLbl) {
      const { x: cx2, y: cy2, scale: s2 } = this._pos;
      const clusterR = 80 * s2;
      const wrapH    = clusterR * 1.15;
      const handleH  = clusterR * 0.82;
      const labelY   = cy2 + clusterR + wrapH + handleH + 20 * s2;
      const breathe  = 0.72 + 0.28 * Math.sin(elapsed * 0.9);
      const lblAlpha = opacity * breathe;
      this._clickLbl.setAttribute('opacity', String(lblAlpha));
      this._clickLbl.setAttribute('transform', `translate(${cx2 + swayX * 0.4}, ${labelY - liftPx * 0.5})`);
    }
  }
}