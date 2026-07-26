import { clamp, lerp, easeOutCubic, easeInOutCubic } from '../utils/MathUtils.js';

/**
 * LetterExperience.js
 * ------------------------------------------------------------------
 * The final interaction: once the envelope (untouched — see
 * Envelope.js / EnvelopeGeometry.js) has genuinely finished its
 * natural swing, this module makes it hoverable and clickable, then
 * drives the one-shot cinematic sequence — envelope opens, letter
 * slides out, unfolds into a full readable card, and its text is
 * revealed with a typewriter — before settling into a permanent
 * "finished" state. It never replays.
 *
 * State machine (exactly the one specified):
 *   idle -> ready (hover-capable) -> pressed -> opening ->
 *   extracting -> paperPause -> unfolding -> typewriter -> finished
 *
 * Ownership boundaries, by design:
 *   - Envelope.js's own per-frame `update()` — fall, swing, rope,
 *     resize — is read from (via isSettled()) but never modified or
 *     depended on for anything beyond that read.
 *   - The pre-settle SVG phases (opening / extracting) animate the
 *     hooks EnvelopeGeometry.js exposes (illustrationGroup, flap,
 *     sealGroup, paper) procedurally, frame by frame from elapsed
 *     time — the same style used everywhere else in this project —
 *     rather than CSS keyframes, so it composes cleanly with the
 *     pendulum simulation still running underneath it every frame.
 *   - Once the letter itself needs real typography and text reveal,
 *     hand-off goes to a plain HTML card (appended to <body>, its own
 *     DOM layer, still no relationship to the Three.js world) grown
 *     out of the envelope's screen position — CSS-transitioned, since
 *     that's the natural, robust way to animate DOM layout/box
 *     properties, matching how the rest of this overlay already
 *     mixes SVG procedural motion (the rope, the swing) with plain
 *     CSS where that's the better tool (Style.css's own overlay
 *     positioning).
 * ------------------------------------------------------------------
 */
export class LetterExperience {
  /**
   * @param {object} envelope  — the Envelope instance
   * @param {object} cfg       — Config.letterExperience
   * @param {Function} [onFinish] — optional zero-arg callback invoked
   *   exactly once when the typewriter completes and the full letter
   *   is visible. Used by Main.js to trigger post-completion visuals.
   */
  constructor(envelope, cfg, onFinish) {
    this.envelope = envelope;
    this.cfg = cfg;
    this._onFinish = typeof onFinish === 'function' ? onFinish : null;

    this.phase = 'idle';
    this._phaseStart = 0;
    this._lastElapsed = 0;
    this._interactive = false;

    this._card = null;
    this._content = null;
    this._closeBtn = null;
    this._paragraphEls = null;
    this._typewriterTimeouts = [];

    // Bound once so add/removeEventListener target the same reference.
    this._onEnter = () => this._setHover(true);
    this._onLeave = () => this._setHover(false);
    this._onActivate = (e) => {
      e.preventDefault();
      this._trigger();
    };
    this._onKeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        this._trigger();
      }
    };
  }

  /** Called every frame from Main.js's animate loop, same as every
   * other system. Cheap no-op once past the procedural SVG phases. */
  update(dt, elapsed) {
    this._lastElapsed = elapsed;

    if (this.phase === 'idle') {
      if (this.envelope.isSettled(this.cfg.settleThetaThreshold, this.cfg.settleOmegaThreshold)) {
        this._enableInteractivity();
        this.phase = 'ready';
      }
      return;
    }

    if (this.phase === 'ready') return; // waiting for the click/tap/Enter

    const t = elapsed - this._phaseStart;

    switch (this.phase) {
      case 'pressed':
        this._updatePressed(t);
        break;
      case 'opening':
        this._updateOpening(t);
        break;
      case 'extracting':
        this._updateExtracting(t);
        break;
      case 'paperPause':
        if (t >= this.cfg.paperPauseDuration) this._beginUnfold();
        break;
      default:
        // 'unfolding' / 'typewriter' / 'finished' are one-shot,
        // CSS-transition- and setTimeout-driven — nothing to step here.
        break;
    }
  }

  // --- Hover / click wiring ------------------------------------------

  _enableInteractivity() {
    const group = this.envelope.illustrationGroup;
    group.classList.add('is-interactive');
    group.setAttribute('tabindex', '0');
    group.setAttribute('role', 'button');
    group.setAttribute('aria-label', 'Open the love letter');
    group.addEventListener('pointerenter', this._onEnter);
    group.addEventListener('pointerleave', this._onLeave);
    group.addEventListener('click', this._onActivate);
    group.addEventListener('keydown', this._onKeydown);
    this._interactive = true;
  }

  _disableInteractivity() {
    const group = this.envelope.illustrationGroup;
    group.classList.remove('is-hovering');
    group.classList.remove('is-interactive');
    group.removeAttribute('tabindex');
    group.removeAttribute('role');
    group.removeEventListener('pointerenter', this._onEnter);
    group.removeEventListener('pointerleave', this._onLeave);
    group.removeEventListener('click', this._onActivate);
    group.removeEventListener('keydown', this._onKeydown);
    this._interactive = false;
  }

  _setHover(isHovering) {
    if (!this._interactive) return;
    this.envelope.illustrationGroup.classList.toggle('is-hovering', isHovering);
  }

  _trigger() {
    if (this.phase !== 'ready') return; // exactly-once guard
    this._disableInteractivity();
    this.envelope.illustrationGroup.classList.add('is-pressed');
    this.phase = 'pressed';
    this._phaseStart = this._lastElapsed;
  }

  // --- Phase: pressed (brief tactile squash, doubles as the spec's
  // "pause briefly (~200ms)" beat before anything else moves) -------

  _updatePressed(t) {
    if (t >= this.cfg.prePauseDuration) {
      this.envelope.illustrationGroup.classList.remove('is-pressed');
      // Procedural phases take over the group's transform directly
      // from here on — hand off cleanly from the CSS hover/press
      // transition so the two never fight over the same property.
      this.envelope.illustrationGroup.style.transition = 'none';
      this.phase = 'opening';
      this._phaseStart = this._lastElapsed;
    }
  }

  // --- Phase: opening (lift + flap rotates open + seal breaks) -----

  _updateOpening(t) {
    const cfg = this.cfg;
    const env = this.envelope;

    const liftT = clamp(t / cfg.liftDuration, 0, 1);
    const liftEase = easeOutCubic(liftT);
    const lx = cfg.liftOffset[0] * liftEase;
    const ly = cfg.liftOffset[1] * liftEase;
    env.illustrationGroup.style.transform = `translate(${lx}px, ${ly}px)`;

    const flapT = clamp(t / cfg.flapOpenDuration, 0, 1);
    const flapEase = easeInOutCubic(flapT);
    const angle = -cfg.flapOpenAngle * flapEase;
    env.flap.setAttribute('transform', `rotate(${angle} 0 ${env.flapPivotY})`);
    // Fades out only in the back half of the rotation, once it has
    // visibly lifted clear — reads as "peels away," not "vanishes."
    env.flap.style.opacity = String(0.95 * (1 - clamp((flapT - 0.5) / 0.5, 0, 1)));

    const sealT = clamp((t - cfg.sealBreakDelay) / cfg.sealBreakDuration, 0, 1);
    if (sealT > 0) {
      const sealEase = easeInOutCubic(sealT);
      const dy = 12 * sealEase;
      const scale = lerp(1, 1.18, sealEase);
      env.sealGroup.setAttribute('transform', `translate(0, ${dy}) scale(${scale})`);
      env.sealGroup.style.opacity = String(1 - sealEase);
    }

    const flapDone = t >= cfg.flapOpenDuration;
    const sealDone = t >= cfg.sealBreakDelay + cfg.sealBreakDuration;
    if (flapDone && sealDone) {
      this.phase = 'extracting';
      this._phaseStart = this._lastElapsed;
    }
  }

  // --- Phase: extracting (the folded paper slides out from behind
  // where the flap was) ----------------------------------------------

  _updateExtracting(t) {
    const cfg = this.cfg;
    const env = this.envelope;
    const et = clamp(t / cfg.paperExtractDuration, 0, 1);
    const eased = easeOutCubic(et);

    const maxHeight = env.cfg.height * 1.55;
    const height = maxHeight * eased;
    env.paper.setAttribute('height', String(height));
    env.paper.setAttribute('y', String(env.sealCenterY - height));
    env.paper.style.opacity = String(clamp(et / 0.18, 0, 1));

    if (et >= 1) {
      this.phase = 'paperPause';
      this._phaseStart = this._lastElapsed;
    }
  }

  // --- Phase: unfolding (hands off from the SVG paper sliver to a
  // full HTML letter card, grown from the envelope's screen position
  // out to a centered, readable size) ---------------------------------

  _beginUnfold() {
    this.phase = 'unfolding';
    this._phaseStart = this._lastElapsed;

    const originRect = this.envelope.paper.getBoundingClientRect();
    const card = this._buildCard(originRect);
    this._card = card;
    document.body.appendChild(card);

    // Force layout so the browser commits the envelope-sized starting
    // state before the "is-open" class's CSS-transitioned end state
    // is applied on the next frame.
    void card.getBoundingClientRect();

    requestAnimationFrame(() => {
      card.classList.add('is-open');
    });

    const unfoldMs = this.cfg.unfoldDuration * 1000;

    window.setTimeout(() => {
      this.envelope.paper.style.opacity = '0';
    }, unfoldMs * 0.4);

    window.setTimeout(() => {
      // Let the CSS class's own end-state values take over completely
      // (including responsive vw/vh sizing on future resizes) instead
      // of leaving the transition's fixed-px inline styles in charge.
      card.style.left = '';
      card.style.top = '';
      card.style.width = '';
      card.style.height = '';
      this.phase = 'typewriter';
      this._phaseStart = this._lastElapsed;
      this._beginTypewriter();
    }, unfoldMs);
  }

  _buildCard(originRect) {
    const card = document.createElement('div');
    card.className = 'love-letter-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'A love letter');

    const originCenterX = originRect.left + originRect.width / 2;
    const originCenterY = originRect.top + originRect.height / 2;
    card.style.left = `${originCenterX}px`;
    card.style.top = `${originCenterY}px`;
    card.style.width = `${Math.max(originRect.width, 40)}px`;
    card.style.height = `${Math.max(originRect.height, 20)}px`;

    const content = document.createElement('div');
    content.className = 'love-letter-content';
    card.appendChild(content);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'love-letter-close';
    closeBtn.setAttribute('aria-label', 'Close the letter');
    closeBtn.textContent = '\u00d7';
    closeBtn.addEventListener('click', () => this._closeCard());
    card.appendChild(closeBtn);

    this._content = content;
    this._closeBtn = closeBtn;

    // Empty paragraphs, built up front — the typewriter fills each in
    // progressively once the unfold has finished.
    this._paragraphEls = this.cfg.blocks.map((block) => {
      const p = document.createElement('p');
      if (block.emphasis) p.classList.add('emphasis');
      if (block.gapAfter >= 2) p.classList.add('gap-2');
      content.appendChild(p);
      return p;
    });

    return card;
  }

  // --- Phase: typewriter -----------------------------------------

  _beginTypewriter() {
    const cfg = this.cfg;
    const paragraphEls = this._paragraphEls;

    // Flatten every block into one ordered queue of typed tokens —
    // this is what lets the reveal respect paragraphs, punctuation,
    // and blank-line pacing exactly as specified, in one pass.
    const queue = [];
    cfg.blocks.forEach((block, bi) => {
      block.lines.forEach((line, li) => {
        // Iterate by Unicode code point (not UTF-16 code unit) so the
        // emoji sequence is never split across a surrogate pair.
        for (const ch of line) {
          queue.push({ type: 'char', el: paragraphEls[bi], ch });
          if (/[.,!?:;]/.test(ch)) {
            queue.push({ type: 'pause', ms: cfg.typewriterPunctuationPauseMs });
          } else if (/\p{Extended_Pictographic}/u.test(ch)) {
            queue.push({ type: 'pause', ms: cfg.typewriterEmojiPauseMs });
          }
        }
        if (li < block.lines.length - 1) {
          queue.push({ type: 'br', el: paragraphEls[bi] });
        }
      });
      if (block.gapAfter > 0) {
        queue.push({ type: 'pause', ms: cfg.typewriterGapPauseMs * block.gapAfter });
      }
    });

    let i = 0;
    const step = () => {
      if (i >= queue.length) {
        this._finish();
        return;
      }
      const token = queue[i++];
      let delay = cfg.typewriterCharIntervalMs;
      if (token.type === 'char') {
        token.el.append(token.ch);
      } else if (token.type === 'br') {
        token.el.appendChild(document.createElement('br'));
      } else if (token.type === 'pause') {
        delay = token.ms;
      }
      this._typewriterTimeouts.push(window.setTimeout(step, delay));
    };
    step();
  }

  _finish() {
    this.phase = 'finished';
    this._phaseStart = this._lastElapsed;
    if (this._closeBtn) this._closeBtn.classList.add('is-visible');

    // Notify Main.js (or any other caller) that the full letter is now
    // visible — this is the hook for post-completion visuals such as
    // the decorative flowers. Called exactly once, never on close/replay.
    if (this._onFinish) {
      this._onFinish();
    }
  }

  _closeCard() {
    if (!this._card) return;
    this._typewriterTimeouts.forEach((id) => window.clearTimeout(id));
    this._typewriterTimeouts = [];
    const card = this._card;
    this._card = null;
    card.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
    card.style.opacity = '0';
    card.style.transform = 'translate(-50%, -50%) scale(0.94) rotate(-0.6deg)';
    window.setTimeout(() => card.remove(), 550);
  }
}