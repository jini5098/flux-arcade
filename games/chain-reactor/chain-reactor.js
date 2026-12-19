/* ============================================================================
 * FLUX ARCADE · TITLE 04 — CHAIN REACTOR (체인 리액터)
 * 원탭 연쇄 폭파 퍼즐 — 피하기 0%.
 * 화면에 배치된 에너지 코어들 사이를 누르고 끌어 SPARK(기폭점) 폭발 범위를 맞춘 뒤
 * 떼면 그 자리에 기폭 — 연쇄 폭발이 퍼지며 닿은 코어들이 팡! 팡! 팡! 차례로 터진다.
 *  - 조준 미리보기 : 손가락/커서 위치에 SPARK 폭발 반경 점선 원 + 첫 폭발에 닿는 코어 밝게 하이라이트
 *  - STAGE 1 입문 : 상단 1줄 가이드 + 추천 기폭 지점 반짝이는 튜토리얼 링 (첫 기폭 시 사라짐)
 *  - STAGE 1~3 완화 : 기폭 2회 · 코어 반경 23px · SPARK 66px · 폭발 반경 ×1.12 (STAGE 4~15는 기존 퍼즐 손맛 유지)
 *  - 🔵 플라즈마 코어 : 기본 원형 폭발
 *  - ⚡ 빔 코어      : 가로·세로 레이저로 멀리 있는 코어까지 연쇄 점화
 *  - 🧲 인력 코어    : 0.4초 동안 주변 코어를 흡인한 뒤 크게 폭발
 *  - 🌟 증폭 코어    : 폭발 반경 +30% · 점수 배수 ×2
 * STAGE 1~15 퍼즐(실패 시 즉시 재시도 · 클리어 시 3스타) + ♾ ENDLESS.
 * 기록은 localStorage 'flux.best.chain-reactor' { score, maxChain, bestStage }.
 * ========================================================================== */
(function () {
  'use strict';
  const FA = window.FluxArcade;
  if (!FA) return;

  const TAU = Math.PI * 2;
  const BEST_KEY = 'flux.best.chain-reactor';
  const MAX_STAGE = 15;
  const SPARK_R = 58;            // 기폭점(SPARK) 폭발 반경
  const SPARK_FUSE = 0.09;       // SPARK 점화 지연
  const POP_FADE = 0.5;          // 터진 코어 잔상 시간
  const CORE_R = 19;
  const ENDLESS_CORES = 20;
  const ENDLESS_SPARKS = 4;
  /* STAGE 1~3 입문 구간 완화 — 기폭 2회 + 큼직한 코어·폭발 반경으로 첫 연쇄 쾌감을 바로 느끼게 */
  const EARLY_STAGE = 3;
  const EARLY_CORE_R = 23;
  const EARLY_SPARK_R = 66;
  const EARLY_BLAST_SCALE = 1.12;
  const AIM_CANCEL_PAD = 26;      // 필드 테두리 바깥 이만큼까지는 조준 허용, 그 밖에서 떼면 취소

  const TYPES = {
    plasma: { key: 'plasma', name: '플라즈마', color: '#3da5ff', glow: '#9fd6ff', blast: 72, fuse: 0.14 },
    beam:   { key: 'beam',   name: '빔',       color: '#ffe45c', glow: '#fff5a8', blast: 62, fuse: 0.14, lane: 12 },
    magnet: { key: 'magnet', name: '인력',     color: '#ff5bd6', glow: '#ff9ae8', blast: 122, fuse: 0.40, pullR: 190 },
    amp:    { key: 'amp',    name: '증폭',     color: '#a6ff4d', glow: '#d8ffa1', blast: 94, fuse: 0.14, mult: 2 }
  };

  /* 스테이지 1~15 — 목표 연쇄 비율(%) · 기폭 횟수 · 코어 배치 · 특수 코어 조합 */
  const STAGE_DEFS = [
    { goal: 55, sparks: 2, cols: 4, rows: 3, n: 9,  space: 64, mix: { plasma: 9 } },
    { goal: 60, sparks: 2, cols: 4, rows: 3, n: 11, space: 76, mix: { plasma: 8, beam: 3 } },
    { goal: 65, sparks: 2, cols: 4, rows: 4, n: 12, space: 76, mix: { plasma: 8, beam: 4 } },
    { goal: 68, sparks: 1, cols: 4, rows: 4, n: 12, space: 84, mix: { plasma: 9, beam: 2, magnet: 1 } },
    { goal: 70, sparks: 1, cols: 4, rows: 4, n: 14, space: 79, mix: { plasma: 8, beam: 3, magnet: 3 } },
    { goal: 72, sparks: 1, cols: 4, rows: 4, n: 14, space: 80, mix: { plasma: 9, beam: 3, magnet: 1, amp: 1 } },
    { goal: 75, sparks: 1, cols: 4, rows: 4, n: 15, space: 86, mix: { plasma: 8, beam: 3, magnet: 2, amp: 2 } },
    { goal: 76, sparks: 1, cols: 4, rows: 5, n: 17, space: 86, mix: { plasma: 9, beam: 4, magnet: 2, amp: 2 } },
    { goal: 78, sparks: 1, cols: 4, rows: 5, n: 18, space: 86, mix: { plasma: 9, beam: 4, magnet: 3, amp: 2 } },
    { goal: 80, sparks: 1, cols: 4, rows: 5, n: 19, space: 86, mix: { plasma: 9, beam: 4, magnet: 3, amp: 3 } },
    { goal: 80, sparks: 2, cols: 4, rows: 5, n: 20, space: 86, mix: { plasma: 9, beam: 4, magnet: 3, amp: 4 } },
    { goal: 82, sparks: 2, cols: 4, rows: 6, n: 21, space: 86, mix: { plasma: 9, beam: 5, magnet: 3, amp: 4 } },
    { goal: 84, sparks: 2, cols: 4, rows: 6, n: 22, space: 86, mix: { plasma: 10, beam: 5, magnet: 3, amp: 4 } },
    { goal: 86, sparks: 2, cols: 4, rows: 6, n: 23, space: 86, mix: { plasma: 10, beam: 5, magnet: 4, amp: 4 } },
    { goal: 88, sparks: 2, cols: 4, rows: 6, n: 24, space: 86, mix: { plasma: 10, beam: 6, magnet: 4, amp: 4 } }
  ];


  /* ---------------- helpers ---------------- */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  const fmt = (n) => Math.round(n).toLocaleString('ko-KR');

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function sfx(name, a, b) {
    const A = window.FluxAudio;
    if (A && typeof A[name] === 'function') {
      try { A[name](a, b); } catch (e) {}
    }
  }
  function audioMuted() { return !!(window.FluxAudio && window.FluxAudio.muted); }
  function audioToggle() { if (window.FluxAudio) return window.FluxAudio.toggle(); return false; }
  function audioUnlock() { if (window.FluxAudio && window.FluxAudio.unlock) window.FluxAudio.unlock(); }

  function hexToRgba(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }

  function loadBest() {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      if (!raw) return { score: 0, maxChain: 0, bestStage: 0 };
      const v = JSON.parse(raw);
      if (typeof v === 'number') return { score: v, maxChain: 0, bestStage: 0 };
      return {
        score: Number(v.score) || 0,
        maxChain: Number(v.maxChain) || 0,
        bestStage: Number(v.bestStage) || 0
      };
    } catch (e) { return { score: 0, maxChain: 0, bestStage: 0 }; }
  }
  function saveBest(b) {
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify({
        score: Math.max(0, Math.round(b.score || 0)),
        maxChain: Math.max(0, Math.round(b.maxChain || 0)),
        bestStage: clamp(Math.round(b.bestStage || 0), 0, MAX_STAGE)
      }));
    } catch (e) {}
  }

  /* ---------------- DOM template ---------------- */
  function template() {
    return `
<div class="cr-root" id="cr-root" data-mode="menu">
  <canvas id="cr-canvas" aria-label="CHAIN REACTOR 게임 화면"></canvas>
  <div class="cr-ui">
    <div class="cr-top">
      <button class="cr-btn cr-back" id="cr-back" type="button" aria-label="아케이드로 돌아가기">◀ <span>ARCADE</span></button>
      <div class="cr-mode" id="cr-mode">STAGE 01</div>
      <button class="cr-btn cr-mute" id="cr-mute" type="button" aria-label="음소거 전환">🔊</button>
    </div>
    <div class="cr-hud">
      <div class="cr-score"><span class="cr-k">SCORE</span><b id="cr-score">0</b></div>
      <div class="cr-sparks"><span class="cr-k">기폭 SPARK</span><div class="cr-sparkdots" id="cr-sparkdots"></div></div>
    </div>
    <div class="cr-goal">
      <div class="cr-goal-head"><span id="cr-goallabel">연쇄 목표</span><b id="cr-goaltext">0 / 0</b></div>
      <div class="cr-goal-track"><i id="cr-goalfill"></i><em id="cr-goalmark"></em></div>
    </div>
    <div class="cr-chips">
      <span class="cr-chip chain" id="cr-chainchip">CHAIN ×0</span>
      <span class="cr-chip max" id="cr-maxchip">MAX ×0</span>
      <span class="cr-chip left" id="cr-leftchip">남은 코어 0</span>
    </div>
    <div class="cr-banner" id="cr-banner" aria-live="polite"></div>
    <div class="cr-guide" id="cr-guide" hidden>누르고 끌어서 <b>폭발 범위</b>를 맞춘 뒤 떼세요!</div>
    <div class="cr-hint" id="cr-hint">누르고 끌어 조준 → 떼면 <b>SPARK</b> 기폭!</div>
    <div class="cr-legend" id="cr-legend" aria-hidden="true">
      <span style="--tc:#3da5ff"><i></i>플라즈마</span>
      <span style="--tc:#ffe45c"><i></i>빔</span>
      <span style="--tc:#ff5bd6"><i></i>인력</span>
      <span style="--tc:#a6ff4d"><i></i>증폭×2</span>
    </div>
    <div class="cr-overlay" id="cr-overlay" hidden>
      <div class="cr-card" id="cr-card" role="dialog" aria-modal="true" aria-label="CHAIN REACTOR"></div>
    </div>
  </div>
</div>`;
  }

  /* ============================ MOUNT ============================ */
  function mount(stage, opts) {
    opts = opts || {};
    stage.innerHTML = template();

    const $ = (id) => document.getElementById(id);
    const root = $('cr-root');
    const canvas = $('cr-canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    const el = {
      back: $('cr-back'), mute: $('cr-mute'), mode: $('cr-mode'), score: $('cr-score'),
      sparkdots: $('cr-sparkdots'), goallabel: $('cr-goallabel'), goaltext: $('cr-goaltext'),
      goalfill: $('cr-goalfill'), goalmark: $('cr-goalmark'),
      chainchip: $('cr-chainchip'), maxchip: $('cr-maxchip'), leftchip: $('cr-leftchip'),
      banner: $('cr-banner'), hint: $('cr-hint'), legend: $('cr-legend'), guide: $('cr-guide'),
      overlay: $('cr-overlay'), card: $('cr-card')
    };

    const view = { W: 390, H: 760, dpr: 1 };
    let field = { x: 12, y: 162, w: 366, h: 540 };
    let S = null;
    let raf = 0;
    let lastTs = 0;
    let destroyed = false;
    let bannerTimer = 0;
    let hintHidden = false;
    let coreSeq = 1;
    const hudCache = Object.create(null);
    const DEBUG = /[?&]debug=1/.test(location.search);
    const hover = { x: 0, y: 0, on: false, type: 'mouse' };
    const aim = { active: false, pid: null, x: 0, y: 0, inside: false, type: 'mouse' };

    /* ---------------- state ---------------- */
    function blankState() {
      return {
        mode: 'menu', overlay: 'menu', isEndless: false,
        stage: 1, goal: 0, total: 0, exploded: 0,
        sparksLeft: 0, sparksTotal: 0,
        early: false, coreR: CORE_R, sparkR: SPARK_R, blastScale: 1,
        tutorial: { active: false, x: 0, y: 0, nx: 0, ny: 0 },
        score: 0, stagePts: 0, maxChain: 0, stageMaxChain: 0, chain: 0,
        runExploded: 0, runSparks: 0,
        cores: [], rings: [], beams: [], particles: [], floaters: [], sparkFx: [],
        cascade: false, cascadeT: 0, lastSpark: null,
        stars: 0, pct: 0, newBest: false,
        pendingOverlay: null,
        shake: 0, flash: 0, chainFlash: 0, chainPop: 0,
        t: 0, time: 0
      };
    }

    /* ---------------- sizing ---------------- */
    function computeField() {
      const r = root.getBoundingClientRect();
      const W = Math.max(280, Math.round(r.width || window.innerWidth));
      const H = Math.max(320, Math.round(r.height || window.innerHeight));
      view.W = W; view.H = H;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      view.dpr = dpr;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      let top = 162;
      const cr = el.legend ? el.legend.getBoundingClientRect() : null;
      const hr = el.hint ? el.hint.getBoundingClientRect() : null;
      const chips = el.chainchip.parentElement ? el.chainchip.parentElement.getBoundingClientRect() : null;
      if (chips && chips.bottom > 40) top = Math.round(chips.bottom + 12);
      let bottom = 54;
      const topOfFooter = Math.min(
        cr && cr.top < H ? cr.top : H,
        hr && hr.top < H && hr.height > 0 ? hr.top : H
      );
      if (topOfFooter < H - 20 && topOfFooter > H * 0.6) bottom = Math.round(H - topOfFooter + 8);
      field = { x: 12, y: top, w: W - 24, h: Math.max(200, H - top - bottom) };
    }

    function resize() {
      computeField();
      if (S && S.cores.length) {
        for (const c of S.cores) {
          c.x = field.x + c.nx * field.w;
          c.y = field.y + c.ny * field.h;
        }
      }
      if (S && S.tutorial && S.tutorial.active) {
        S.tutorial.x = field.x + S.tutorial.nx * field.w;
        S.tutorial.y = field.y + S.tutorial.ny * field.h;
      }
    }

    /* ---------------- input ---------------- */
    function pointerPos(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function pointInField(x, y, pad) {
      pad = pad || 0;
      return x >= field.x - pad && x <= field.x + field.w + pad && y >= field.y - pad && y <= field.y + field.h + pad;
    }
    function previewPoint() {
      if (aim.active) return { x: aim.x, y: aim.y, inside: aim.inside, source: 'aim' };
      if (hover.on) {
        const inside = pointInField(hover.x, hover.y, AIM_CANCEL_PAD);
        if (!inside) return null;          // 마우스가 필드 밖에 있을 때는 미리보기 숨김
        return { x: hover.x, y: hover.y, inside: true, source: 'hover' };
      }
      return null;
    }
    /* SPARK 폭발 반경 안에서 첫 폭발에 바로 닿는(점화되는) 유휴 코어 목록 — igniteInRadius 와 같은 판정식 */
    function previewAt(pt) {
      if (!pt || !S) return null;
      const cp = clampToField(pt.x, pt.y);
      const R = S.sparkR || SPARK_R;
      const ids = [];
      if (pt.inside) {
        for (const c of S.cores) {
          if (c.state !== 'idle') continue;
          const dx = c.x - cp.x, dy = c.y - cp.y;
          const rr = R + c.r * 0.45;
          if (dx * dx + dy * dy <= rr * rr) ids.push(c.id);
        }
      }
      return {
        x: Math.round(cp.x), y: Math.round(cp.y), rawX: Math.round(pt.x), rawY: Math.round(pt.y),
        inside: !!pt.inside, source: pt.source || '', count: ids.length, ids: ids
      };
    }
    function onPointerDown(e) {
      audioUnlock();
      if (!S || S.mode !== 'playing' || S.cascade || S.sparksLeft <= 0) return;
      if (typeof e.button === 'number' && e.button !== 0) return;
      if (aim.active) return;                       // 멀티터치: 두 번째 손가락은 무시
      const p = pointerPos(e);
      // 누르는 순간 기폭하지 않고 "조준"을 시작 — 끌어서 위치를 잡고 떼는 순간 기폭
      aim.active = true; aim.pid = e.pointerId; aim.type = e.pointerType || 'mouse';
      aim.x = p.x; aim.y = p.y;
      aim.inside = pointInField(p.x, p.y, AIM_CANCEL_PAD);
      hover.x = p.x; hover.y = p.y; hover.type = aim.type; hover.on = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    }
    function onPointerMove(e) {
      const p = pointerPos(e);
      hover.x = p.x; hover.y = p.y; hover.on = true; hover.type = e.pointerType || 'mouse';
      if (aim.active && aim.pid === e.pointerId) {
        aim.x = p.x; aim.y = p.y;
        aim.inside = pointInField(p.x, p.y, AIM_CANCEL_PAD);
      }
    }
    function onPointerUp(e) {
      if (!aim.active || aim.pid !== e.pointerId) return;
      const p = pointerPos(e);
      const inside = pointInField(p.x, p.y, AIM_CANCEL_PAD);
      const wasTouch = (e.pointerType || aim.type) !== 'mouse';
      aim.active = false; aim.pid = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
      if (wasTouch) hover.on = false;
      if (S && S.mode === 'playing' && !S.cascade && S.sparksLeft > 0) {
        if (inside) {
          const cp = clampToField(p.x, p.y);
          tryPlaceSpark(cp.x, cp.y);
        } else {
          banner('기폭 취소 — 범위 안에서 떼면 기폭!', false, 1100);
          sfx('ui');
        }
      }
      e.preventDefault();
    }
    function onPointerCancel(e) {
      if (aim.active && aim.pid === e.pointerId) { aim.active = false; aim.pid = null; }
      if ((e.pointerType || aim.type) !== 'mouse') hover.on = false;
    }
    function onPointerLeave(e) {
      if (aim.active) {
        if (e && typeof e.clientX === 'number') {
          const p = pointerPos(e);
          aim.x = p.x; aim.y = p.y;
          aim.inside = pointInField(p.x, p.y, AIM_CANCEL_PAD);
        }
        return;
      }
      hover.on = false;
    }
    function onContextMenu(e) { e.preventDefault(); }

    function onKeyDown(e) {
      audioUnlock();
      const k = (e.key || '').toLowerCase();
      if (k === 'escape') { exitToArcade(); return; }
      if (k === 'r') {
        if (S.mode === 'fail' || S.mode === 'clear') retryRun();
        else if (S.mode === 'endlessover') startEndless();
        return;
      }
      if (k === 'm') {
        audioToggle(); syncMuteBtn();
        if (window.FluxUI && window.FluxUI.paintMute) window.FluxUI.paintMute();
      }
    }
    function onBlur() {
      aim.active = false; aim.pid = null; hover.on = false;
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);

    /* ---------------- audio / exit ---------------- */
    function syncMuteBtn() {
      if (!el.mute) return;
      const m = audioMuted();
      el.mute.textContent = m ? '🔇' : '🔊';
      el.mute.classList.toggle('off', m);
    }
    el.mute.addEventListener('click', () => {
      audioToggle(); syncMuteBtn();
      if (window.FluxUI && window.FluxUI.paintMute) window.FluxUI.paintMute();
    });
    function exitToArcade() {
      if (opts.onExit) opts.onExit();
    }
    el.back.addEventListener('click', () => { sfx('ui'); exitToArcade(); });

    /* ---------------- banner ---------------- */
    function banner(text, warn, ms) {
      el.banner.textContent = text;
      el.banner.classList.toggle('warn', !!warn);
      el.banner.classList.add('show');
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => el.banner.classList.remove('show'), ms || 1600);
    }

    /* ---------------- layout ---------------- */
    function gridPositions(cols, rows, count, rnd, space) {
      const Sx = Math.min(field.w / (cols + 0.2), field.h / (rows + 0.2), space || 86);
      const cx = field.x + field.w / 2, cy = field.y + field.h / 2;
      const cells = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push({ c, r });
      for (let i = cells.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        const tmp = cells[i]; cells[i] = cells[j]; cells[j] = tmp;
      }
      const out = [];
      const take = Math.min(count, cells.length);
      for (let i = 0; i < take; i++) {
        const cell = cells[i];
        let x = cx + (cell.c - (cols - 1) / 2) * Sx + (rnd() * 2 - 1) * 0.15 * Sx;
        let y = cy + (cell.r - (rows - 1) / 2) * Sx + (rnd() * 2 - 1) * 0.15 * Sx;
        x = clamp(x, field.x + 28, field.x + field.w - 28);
        y = clamp(y, field.y + 28, field.y + field.h - 28);
        out.push({ x, y });
      }
      return out;
    }

    function makeCore(x, y, type, r) {
      return {
        id: coreSeq++, type, x, y, r: r || CORE_R,
        state: 'idle', fuse: 0, fuseMax: TYPES[type].fuse,
        flash: 0, pop: 0, pulse: Math.random() * TAU,
        nx: (x - field.x) / field.w, ny: (y - field.y) / field.h
      };
    }
    function syncNorm(c) {
      c.nx = (c.x - field.x) / field.w;
      c.ny = (c.y - field.y) / field.h;
    }

    function buildStageCores(stageNo, coreR) {
      const def = STAGE_DEFS[clamp(stageNo, 1, MAX_STAGE) - 1];
      const rnd = mulberry32(stageNo * 7919 + 4242);
      const pos = gridPositions(def.cols, def.rows, def.n, rnd, def.space);
      const bag = [];
      for (const t in def.mix) { for (let i = 0; i < def.mix[t]; i++) bag.push(t); }
      while (bag.length < pos.length) bag.push('plasma');
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        const tmp = bag[i]; bag[i] = bag[j]; bag[j] = tmp;
      }
      return pos.map((p, i) => makeCore(p.x, p.y, bag[i] || 'plasma', coreR));
    }

    function pickEndlessType(rnd) {
      const r = rnd();
      if (r < 0.52) return 'plasma';
      if (r < 0.72) return 'beam';
      if (r < 0.86) return 'magnet';
      return 'amp';
    }

    function buildEndlessCores() {
      const rnd = Math.random;
      const pos = gridPositions(4, 6, ENDLESS_CORES, rnd, 86);
      return pos.map((p) => makeCore(p.x, p.y, pickEndlessType(rnd)));
    }

    function randomFreeSpot(minDist) {
      for (let k = 0; k < 80; k++) {
        const x = rand(field.x + 30, field.x + field.w - 30);
        const y = rand(field.y + 30, field.y + field.h - 30);
        let ok = true;
        for (const c of S.cores) {
          if (c.state === 'gone') continue;
          if (Math.hypot(c.x - x, c.y - y) < minDist) { ok = false; break; }
        }
        if (ok) return { x, y };
      }
      return null;
    }

    /* ---------------- stage flow ---------------- */
    function clearFx() {
      S.rings.length = 0; S.beams.length = 0; S.particles.length = 0;
      S.floaters.length = 0; S.sparkFx.length = 0;
    }

    function runStage(n, o) {
      o = o || {};
      n = clamp(Math.floor(n || 1), 1, MAX_STAGE);
      const def = STAGE_DEFS[n - 1];
      const early = n <= EARLY_STAGE;
      coreSeq = 1;
      const cores = buildStageCores(n, early ? EARLY_CORE_R : CORE_R);
      if (!S) S = blankState();
      if (o.resetScore) { S.score = 0; S.maxChain = 0; }
      S.isEndless = false;
      S.stage = n;
      S.early = early;
      S.coreR = early ? EARLY_CORE_R : CORE_R;
      S.sparkR = early ? EARLY_SPARK_R : SPARK_R;
      S.blastScale = early ? EARLY_BLAST_SCALE : 1;
      S.goal = def.goal;
      S.sparksLeft = def.sparks; S.sparksTotal = def.sparks;
      S.total = cores.length; S.exploded = 0;
      S.stagePts = 0; S.stageMaxChain = 0; S.chain = 0;
      S.cores = cores;
      clearFx();
      S.cascade = false; S.cascadeT = 0; S.lastSpark = null;
      S.pct = 0; S.stars = 0; S.newBest = false;
      S.pendingOverlay = null; S.flash = 0; S.shake = 0; S.chainFlash = 0;
      S.mode = 'playing'; S.overlay = null;
      hideOverlay();
      hintHidden = false; el.hint.classList.remove('hide');
      // STAGE 1 입문: 추천 기폭 지점에 반짝이는 튜토리얼 링 (첫 기폭 시 사라짐)
      S.tutorial = { active: false, x: 0, y: 0, nx: 0, ny: 0 };
      if (n === 1) {
        const spot = findBestSpark();
        if (spot) {
          S.tutorial = {
            active: true, x: spot.x, y: spot.y,
            nx: (spot.x - field.x) / field.w, ny: (spot.y - field.y) / field.h
          };
        }
      }
      el.guide.hidden = !(n === 1);
      syncMuteBtn();
      audioUnlock();
      banner('STAGE ' + pad2(n) + ' — 끌어서 떼면 기폭! 목표 ' + def.goal + '%', false, 2200);
      for (const k in hudCache) delete hudCache[k];
      updateHud();
    }

    function startEndless() {
      coreSeq = 1;
      const cores = buildEndlessCores();
      if (!S) S = blankState();
      S.isEndless = true;
      S.stage = 0; S.goal = 0;
      S.early = false; S.coreR = CORE_R; S.sparkR = SPARK_R; S.blastScale = 1;
      S.tutorial = { active: false, x: 0, y: 0, nx: 0, ny: 0 };
      el.guide.hidden = true;
      S.sparksLeft = ENDLESS_SPARKS; S.sparksTotal = ENDLESS_SPARKS;
      S.total = cores.length; S.exploded = 0;
      S.stagePts = 0; S.stageMaxChain = 0; S.chain = 0;
      S.runExploded = 0; S.runSparks = 0;
      S.cores = cores;
      clearFx();
      S.score = 0; S.maxChain = 0;
      S.cascade = false; S.cascadeT = 0; S.lastSpark = null;
      S.pct = 0; S.stars = 0; S.newBest = false;
      S.pendingOverlay = null; S.flash = 0; S.shake = 0; S.chainFlash = 0;
      S.mode = 'playing'; S.overlay = null;
      hideOverlay();
      hintHidden = false; el.hint.classList.remove('hide');
      syncMuteBtn();
      audioUnlock();
      banner('♾ ENDLESS — 기폭 ' + ENDLESS_SPARKS + '회! 필드를 다 털면 +1 보너스', false, 2400);
      sfx('chainEndless');
      for (const k in hudCache) delete hudCache[k];
      updateHud();
    }

    function retryRun() {
      if (!S) return;
      if (S.isEndless) { startEndless(); return; }
      S.score = Math.max(0, S.score - S.stagePts);
      runStage(S.stage);
    }
    function nextStage() {
      if (!S) return;
      if (S.stage >= MAX_STAGE) { startEndless(); return; }
      runStage(S.stage + 1);
    }

    /* ---------------- spark & cascade ---------------- */
    function clampToField(x, y) {
      return {
        x: clamp(x, field.x + 6, field.x + field.w - 6),
        y: clamp(y, field.y + 6, field.y + field.h - 6)
      };
    }

    function tryPlaceSpark(x, y) {
      if (!S || S.mode !== 'playing' || S.cascade || S.sparksLeft <= 0) return false;
      const p = clampToField(x, y);
      S.sparksLeft--;
      S.cascade = true; S.cascadeT = 0; S.chain = 0;
      if (S.isEndless) S.runSparks++;
      S.lastSpark = { x: p.x, y: p.y };
      S.sparkFx.push({ x: p.x, y: p.y, t: 0, hit: false });
      S.shake = Math.max(S.shake, 4);
      if (S.tutorial && S.tutorial.active) S.tutorial.active = false;
      el.guide.hidden = true;
      hintHidden = true; el.hint.classList.add('hide');
      el.banner.classList.remove('show');
      sfx('chainSpark');
      updateHud();
      return true;
    }

    function igniteCore(c) {
      if (c.state !== 'idle') return false;
      const T = TYPES[c.type];
      c.state = 'armed';
      c.fuse = T.fuse;
      c.fuseMax = T.fuse;
      c.flash = 1;
      if (c.type === 'magnet') sfx('chainMagnet');
      return true;
    }

    function igniteInRadius(x, y, R) {
      let any = false;
      for (const c of S.cores) {
        if (c.state !== 'idle') continue;
        const dx = c.x - x, dy = c.y - y;
        const rr = R + c.r * 0.45;
        if (dx * dx + dy * dy <= rr * rr) {
          if (igniteCore(c)) any = true;
        }
      }
      return any;
    }

    function floater(x, y, text, color, size) {
      S.floaters.push({
        x: clamp(x, 44, view.W - 44), y: clamp(y, 30, view.H - 24),
        text, color: color || '#fff', size: size || 14, life: 0.95, max: 0.95, vy: -42
      });
    }

    function explodeCore(c) {
      if (c.state === 'gone') return;
      const T = TYPES[c.type];
      c.state = 'gone'; c.pop = 0.0001; c.flash = 1;
      S.chain++;
      S.cascadeT = 0;
      if (S.chain > S.maxChain) S.maxChain = S.chain;
      if (S.chain > S.stageMaxChain) S.stageMaxChain = S.chain;
      if (S.isEndless) S.runExploded++;
      let pts = Math.round(100 * (1 + 0.25 * (S.chain - 1)));
      if (T.mult) pts *= T.mult;
      S.score += pts; S.stagePts += pts; S.exploded++;
      S.chainFlash = 1; S.chainPop = S.chain;

      floater(c.x, c.y - 24, '+' + fmt(pts), T.color, T.mult ? 17 : 14);
      if (S.chain >= 5 && S.chain % 5 === 0) floater(c.x, c.y - 46, 'CHAIN ×' + S.chain + '!', '#ffffff', 15);

      const R = T.blast * (S.blastScale || 1);
      S.rings.push({ x: c.x, y: c.y, r0: 10, maxR: R, life: 0, dur: 0.42, color: T.color, width: T.key === 'magnet' ? 6 : 4 });
      const n = T.key === 'magnet' ? 28 : T.key === 'amp' ? 22 : 14;
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU), s = rand(70, 330);
        S.particles.push({
          x: c.x, y: c.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
          life: rand(0.28, 0.68), max: 0.68, size: rand(1.8, 4.2),
          color: i % 3 === 0 ? '#ffffff' : T.color, type: 'dot'
        });
      }
      S.particles.push({
        x: c.x, y: c.y, vx: 0, vy: 0, life: 0.3, max: 0.3,
        size: T.key === 'magnet' ? 12 : 7, color: '#ffffff', type: 'flare'
      });
      S.shake = Math.max(S.shake, Math.min(16, 5 + S.chain * 0.45 + (T.key === 'magnet' ? 6 : 0)));
      S.flash = Math.max(S.flash, T.key === 'magnet' ? 0.22 : T.key === 'amp' ? 0.14 : 0.05);

      sfx('chainPop', S.chain);
      if (T.key === 'beam') sfx('chainBeam');
      else if (T.key === 'magnet') sfx('chainMagnetPop');
      else if (T.key === 'amp') sfx('chainAmp');

      if (T.key === 'beam') {
        S.beams.push({ x: c.x, y: c.y, life: 0, dur: 0.36, color: T.color });
        igniteInRadius(c.x, c.y, R);
        const lane = T.lane * (S.blastScale || 1);
        for (const o of S.cores) {
          if (o.state !== 'idle') continue;
          if (Math.abs(o.y - c.y) <= lane || Math.abs(o.x - c.x) <= lane) igniteCore(o);
        }
      } else {
        igniteInRadius(c.x, c.y, R);
      }
    }

    function endCascade() {
      S.cascade = false;
      S.chainFlash = Math.max(S.chainFlash, 0.4);
      if (S.isEndless) { endlessAfterCascade(); return; }
      const pct = S.total ? Math.round((S.exploded / S.total) * 100) : 0;
      S.pct = pct;
      if (pct >= S.goal) { stageClear(pct); return; }
      if (S.sparksLeft > 0) {
        S.mode = 'playing';
        banner('폭발 ' + pct + '% · 기폭 ' + S.sparksLeft + '번 남음 — 목표 ' + S.goal + '%!', false, 1900);
        sfx('ui');
        return;
      }
      stageFail(pct);
    }

    function stageClear(pct) {
      const stars = pct >= 100 ? 3 : pct >= Math.min(100, S.goal + 12) ? 2 : 1;
      S.stars = stars; S.pct = pct; S.mode = 'clear'; S.overlay = 'clear';
      const best = loadBest();
      const newBest = S.score > best.score;
      saveBest({
        score: Math.max(best.score, S.score),
        maxChain: Math.max(best.maxChain, S.maxChain),
        bestStage: Math.max(best.bestStage, S.stage)
      });
      S.newBest = newBest;
      S.flash = Math.max(S.flash, 0.3);
      sfx('chainFanfare');
      S.pendingOverlay = { kind: 'clear', at: S.t + 0.5 };
    }

    function stageFail(pct) {
      S.pct = pct; S.mode = 'fail'; S.overlay = 'fail';
      const best = loadBest();
      const committed = Math.max(0, S.score - S.stagePts);
      saveBest({
        score: Math.max(best.score, committed),
        maxChain: Math.max(best.maxChain, S.maxChain),
        bestStage: best.bestStage
      });
      S.newBest = false;
      sfx('chainFail');
      S.pendingOverlay = { kind: 'fail', at: S.t + 0.4 };
    }

    function endlessAfterCascade() {
      const idleCount = S.cores.filter((c) => c.state === 'idle').length;
      if (idleCount === 0) {
        S.sparksLeft++;
        if (S.sparksLeft > S.sparksTotal) S.sparksTotal = S.sparksLeft;
        banner('FIELD CLEAR BONUS! 기폭 +1 ⚡', false, 1700);
        sfx('chainFanfare');
        coreSeq = 1;
        S.cores = buildEndlessCores();
        S.total = S.cores.length; S.exploded = 0;
        S.mode = 'playing';
        return;
      }
      if (S.sparksLeft <= 0) { endlessOver(); return; }
      // 필드에 새 코어 4개 보충
      for (let i = 0; i < 4; i++) {
        const spot = randomFreeSpot(54);
        if (spot) { S.cores.push(makeCore(spot.x, spot.y, pickEndlessType(Math.random))); S.total++; }
      }
      S.mode = 'playing';
      banner('기폭 ' + S.sparksLeft + '회 남음 — 다음 SPARK!', false, 1200);
    }

    function endlessOver() {
      S.mode = 'endlessover'; S.overlay = 'endless';
      const best = loadBest();
      const newBest = S.score > best.score;
      saveBest({
        score: Math.max(best.score, S.score),
        maxChain: Math.max(best.maxChain, S.maxChain),
        bestStage: best.bestStage
      });
      S.newBest = newBest;
      sfx('chainFail');
      S.pendingOverlay = { kind: 'endless', at: S.t + 0.4 };
    }

    /* ---------------- simulation (for debug auto-spark) ---------------- */
    function simulateChain(x, y) {
      // 실제 updateCores/explodeCore 와 같은 규칙을 dt=0.02초로 재현하는 미니 시뮬레이션
      // (인력 코어의 흡인 이동까지 반영해 예측이 실제 연쇄와 거의 일치한다).
      const sim = [];
      for (const c of S.cores) {
        if (c.state !== 'idle') continue;
        sim.push({ id: c.id, x: c.x, y: c.y, type: c.type, r: c.r, state: 'idle', fuse: 0 });
      }
      const sparkR = S.sparkR || SPARK_R;
      const blastScale = S.blastScale || 1;
      let exploded = 0;
      for (const c of sim) {
        const dx = c.x - x, dy = c.y - y;
        const rr = sparkR + c.r * 0.45;
        if (dx * dx + dy * dy <= rr * rr) { c.state = 'armed'; c.fuse = TYPES[c.type].fuse; }
      }
      const dt = 0.02;
      for (let step = 0; step < 600; step++) {
        let anyArmed = false;
        for (const c of sim) {
          if (c.state !== 'armed') continue;
          anyArmed = true;
          const T = TYPES[c.type];
          if (T.key === 'magnet') {
            for (const o of sim) {
              if (o.state !== 'idle') continue;
              const dx = c.x - o.x, dy = c.y - o.y;
              const d = Math.hypot(dx, dy) || 1;
              if (d < T.pullR) {
                const k = 1 - d / T.pullR;
                const spd = 320 * (0.45 + 0.55 * k);
                const stepLen = Math.min(d - 4, spd * dt);
                o.x += (dx / d) * stepLen; o.y += (dy / d) * stepLen;
              }
            }
          }
          c.fuse -= dt;
          if (c.fuse <= 0) {
            c.state = 'gone'; exploded++;
            const R = T.blast * blastScale;
            for (const o of sim) {
              if (o.state !== 'idle') continue;
              const dx = o.x - c.x, dy = o.y - c.y;
              const rr = R + o.r * 0.45;
              let hit = dx * dx + dy * dy <= rr * rr;
              if (!hit && T.key === 'beam' && (Math.abs(o.y - c.y) <= T.lane * blastScale || Math.abs(o.x - c.x) <= T.lane * blastScale)) hit = true;
              if (hit) { o.state = 'armed'; o.fuse = TYPES[o.type].fuse; }
            }
          }
        }
        if (!anyArmed) break;
      }
      return exploded;
    }

    function findBestSpark() {
      const cores = S.cores.filter((c) => c.state === 'idle');
      if (!cores.length) return null;
      let best = null;
      const centX = field.x + field.w / 2, centY = field.y + field.h / 2;
      const tryPt = (x, y) => {
        const p = clampToField(x, y);
        const n = simulateChain(p.x, p.y);
        const direct = previewAt({ x: p.x, y: p.y, inside: true });
        const dcount = direct ? direct.count : 0;
        const dist = Math.hypot(p.x - centX, p.y - centY);
        // 연쇄 수 우선 → 첫 폭발에 직접 닿는 코어 수 → 필드 중앙에 가까운 순
        if (!best || n > best.count
          || (n === best.count && dcount > best.direct)
          || (n === best.count && dcount === best.direct && dist < best.dist)) {
          best = { x: p.x, y: p.y, count: n, direct: dcount, dist: dist };
        }
      };
      for (const c of cores) tryPt(c.x, c.y);
      for (let i = 0; i < cores.length; i++) {
        for (let j = i + 1; j < cores.length; j++) {
          const d = Math.hypot(cores[i].x - cores[j].x, cores[i].y - cores[j].y);
          if (d <= (S.sparkR || SPARK_R) * 2 + 18) tryPt((cores[i].x + cores[j].x) / 2, (cores[i].y + cores[j].y) / 2);
        }
      }
      return best;
    }

    /* ---------------- update ---------------- */
    function updateSparks(dt) {
      for (const sp of S.sparkFx) {
        sp.t += dt;
        if (!sp.hit && sp.t >= SPARK_FUSE) {
          sp.hit = true;
          const SR = S.sparkR || SPARK_R;
          S.rings.push({ x: sp.x, y: sp.y, r0: 8, maxR: SR, life: 0, dur: 0.34, color: '#ffffff', width: 3 });
          S.rings.push({ x: sp.x, y: sp.y, r0: 4, maxR: SR * 0.7, life: 0, dur: 0.26, color: '#7df9ff', width: 2 });
          S.flash = Math.max(S.flash, 0.08);
          for (let i = 0; i < 10; i++) {
            const a = rand(0, TAU), s = rand(60, 210);
            S.particles.push({
              x: sp.x, y: sp.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
              life: rand(0.2, 0.45), max: 0.45, size: rand(1.5, 3), color: '#eaffff', type: 'dot'
            });
          }
          S.cascadeT = 0;
          igniteInRadius(sp.x, sp.y, SR);
        }
      }
      for (let i = S.sparkFx.length - 1; i >= 0; i--) {
        if (S.sparkFx[i].hit && S.sparkFx[i].t > 0.45) S.sparkFx.splice(i, 1);
      }
    }

    function updateCores(dt) {
      for (const c of S.cores) {
        if (c.state !== 'armed') continue;
        const T = TYPES[c.type];
        if (T.key === 'magnet') {
          const pullR = T.pullR;
          for (const o of S.cores) {
            if (o.state !== 'idle') continue;
            const dx = c.x - o.x, dy = c.y - o.y;
            const d = Math.hypot(dx, dy) || 1;
            if (d < pullR) {
              const k = 1 - d / pullR;
              const spd = 320 * (0.45 + 0.55 * k);
              const step = Math.min(d - 4, spd * dt);
              o.x += (dx / d) * step; o.y += (dy / d) * step;
              syncNorm(o);
              if (Math.random() < dt * 26) {
                S.particles.push({
                  x: o.x + rand(-8, 8), y: o.y + rand(-8, 8),
                  vx: (dx / d) * 90, vy: (dy / d) * 90,
                  life: 0.3, max: 0.3, size: rand(1.2, 2.4), color: T.color, type: 'dot'
                });
              }
            }
          }
        }
        c.fuse -= dt;
        if (c.fuse <= 0) explodeCore(c);
      }
    }

    function updateFx(dt) {
      for (let i = S.rings.length - 1; i >= 0; i--) {
        const r = S.rings[i]; r.life += dt;
        if (r.life >= r.dur) S.rings.splice(i, 1);
      }
      for (let i = S.beams.length - 1; i >= 0; i--) {
        const b = S.beams[i]; b.life += dt;
        if (b.life >= b.dur) S.beams.splice(i, 1);
      }
      for (let i = S.particles.length - 1; i >= 0; i--) {
        const p = S.particles[i]; p.life -= dt;
        if (p.life <= 0) { S.particles.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= (1 - 2.6 * dt); p.vy *= (1 - 2.6 * dt);
      }
      if (S.particles.length > 560) S.particles.splice(0, S.particles.length - 560);
      for (let i = S.floaters.length - 1; i >= 0; i--) {
        const f = S.floaters[i]; f.life -= dt; f.y += f.vy * dt; f.vy *= (1 - 1.5 * dt);
        if (f.life <= 0) S.floaters.splice(i, 1);
      }
      let removeGone = false;
      for (const c of S.cores) {
        if (c.state === 'gone') { c.pop += dt; if (c.pop >= POP_FADE) removeGone = true; }
        if (c.flash > 0) c.flash = Math.max(0, c.flash - dt * 4);
      }
      if (removeGone) S.cores = S.cores.filter((c) => !(c.state === 'gone' && c.pop >= POP_FADE));
      S.shake = Math.max(0, S.shake - dt * 36);
      S.flash = Math.max(0, S.flash - dt * 1.6);
      S.chainFlash = Math.max(0, S.chainFlash - dt * 2.4);
      if (!hintHidden && S.mode === 'playing' && S.time > 7) {
        hintHidden = true; el.hint.classList.add('hide');
      }
    }

    function step(dt) {
      S.t += dt;
      updateFx(dt);
      if (S.mode === 'playing') {
        S.time += dt;
        updateSparks(dt);
        updateCores(dt);
        if (S.cascade) {
          S.cascadeT += dt;
          let anyArmed = false;
          for (const c of S.cores) if (c.state === 'armed') { anyArmed = true; break; }
          let anySpark = false;
          for (const sp of S.sparkFx) if (!sp.hit) { anySpark = true; break; }
          if (!anyArmed && !anySpark && S.cascadeT > 0.32) endCascade();
        }
      }
      if (S.pendingOverlay && S.t >= S.pendingOverlay.at) {
        const kind = S.pendingOverlay.kind;
        S.pendingOverlay = null;
        showOverlay(kind);
      }
      updateHud();
    }

    /* ---------------- overlays ---------------- */
    function hideOverlay() {
      el.overlay.hidden = true;
      S.overlay = null;
    }

    function showOverlay(kind) {
      el.overlay.hidden = false;
      S.overlay = kind;
      el.hint.classList.add('hide');
      el.guide.hidden = true;
      aim.active = false; aim.pid = null;
      const best = loadBest();
      const bestLine = 'BEST <b>' + fmt(best.score) + '</b> · MAX CHAIN <b>×' + fmt(best.maxChain) +
        '</b> · BEST STAGE <b>' + (best.bestStage ? pad2(best.bestStage) : '—') + '</b>';
      let html = '';

      if (kind === 'menu') {
        S.mode = 'menu';
        const cont = best.bestStage > 0 && best.bestStage < MAX_STAGE ? best.bestStage + 1 : 0;
        html = `
          <div class="cr-rkicker">DRAG · AIM · BOOM</div>
          <h2 class="cr-rtitle" id="cr-rtitle">CHAIN REACTOR</h2>
          <div class="cr-rkr">체인 리액터 — 끌어서 조준, 떼면 기폭 퍼즐</div>
          <p class="cr-rsub">화면을 <b>누르고 끌어</b> <b>SPARK</b> 폭발 범위를 맞춘 뒤 <b>떼면</b> 그 자리에 기폭! 범위 안의 코어가 밝게 빛난다. 기폭 횟수 안에 목표 비율 이상 터뜨려라. <b>피하기 0%</b> — 생각할 것은 100%.</p>
          <div class="cr-types">
            <div class="cr-type" style="--tc:#3da5ff"><i></i><b>플라즈마</b><span>기본 원형 폭발</span></div>
            <div class="cr-type" style="--tc:#ffe45c"><i></i><b>빔</b><span>가로·세로 레이저로 먼 코어 점화</span></div>
            <div class="cr-type" style="--tc:#ff5bd6"><i></i><b>인력</b><span>0.4초 흡인 후 큰 폭발</span></div>
            <div class="cr-type" style="--tc:#a6ff4d"><i></i><b>증폭</b><span>반경 +30% · 점수 ×2</span></div>
          </div>
          <div class="cr-bestline">${bestLine}</div>
          <div class="cr-rbtns">
            <button class="cr-rbtn primary" type="button" data-act="start">▶ STAGE 01 시작</button>
            ${cont ? `<button class="cr-rbtn" type="button" data-act="continue" data-stage="${cont}">▶ 이어서 STAGE ${pad2(cont)}</button>` : ''}
            <button class="cr-rbtn" type="button" data-act="endless">♾ 무한 챌린지 · ENDLESS</button>
            <button class="cr-rbtn ghost" type="button" data-act="exit">◀ 아케이드로</button>
          </div>`;
      } else if (kind === 'clear') {
        const stars = S.stars;
        const starHtml = [1, 2, 3].map((n) => `<span class="${n <= stars ? 'on' : ''}">★</span>`).join('');
        const last = S.stage >= MAX_STAGE;
        html = `
          <div class="cr-rkicker">STAGE CLEAR</div>
          <h2 class="cr-rtitle" id="cr-rtitle">${last ? 'ALL CLEAR!' : 'STAGE ' + pad2(S.stage) + ' CLEAR!'}</h2>
          <div class="cr-stars" aria-label="${stars}성">${starHtml}</div>
          <p class="cr-rsub">${last ? '15개 스테이지를 모두 정복했어요! 이제 무한 챌린지에 도전해 보세요.' : '연쇄 폭발 성공! 다음 스테이지는 더 높은 목표와 새로운 코어 조합이 기다려요.'}</p>
          <div class="cr-stats">
            <div><span>SCORE</span><b>${fmt(S.score)}</b></div>
            <div><span>STAGE SCORE</span><b>+${fmt(S.stagePts)}</b></div>
            <div><span>MAX CHAIN</span><b>×${fmt(S.maxChain)}</b></div>
            <div><span>폭발</span><b>${S.exploded}/${S.total} · ${S.pct}%</b></div>
          </div>
          ${S.newBest ? '<div class="cr-newbest">★ NEW BEST ★</div>' : ''}
          <div class="cr-rbtns">
            ${last ? '<button class="cr-rbtn primary" type="button" data-act="endless">♾ 무한 챌린지 도전</button>'
                   : `<button class="cr-rbtn primary" type="button" data-act="next">▶ 다음 스테이지 · STAGE ${pad2(S.stage + 1)}</button>`}
            <button class="cr-rbtn" type="button" data-act="retry">🔄 다시 도전</button>
            <button class="cr-rbtn ghost" type="button" data-act="exit">◀ 아케이드로</button>
          </div>`;
      } else if (kind === 'fail') {
        const lack = Math.max(1, S.goal - S.pct);
        html = `
          <div class="cr-rkicker">CHAIN BROKEN</div>
          <h2 class="cr-rtitle" id="cr-rtitle">STAGE ${pad2(S.stage)} FAILED</h2>
          <p class="cr-rsub">목표 ${S.goal}%까지 ${lack}% 부족해요! SPARK 지점을 바꾸면 즉시 재도전!</p>
          <div class="cr-stats">
            <div><span>폭발</span><b>${S.exploded}/${S.total} · ${S.pct}%</b></div>
            <div><span>목표</span><b>${S.goal}%</b></div>
            <div><span>MAX CHAIN</span><b>×${fmt(S.maxChain)}</b></div>
            <div><span>SCORE</span><b>${fmt(Math.max(0, S.score - S.stagePts))}</b></div>
          </div>
          <div class="cr-rbtns">
            <button class="cr-rbtn primary" type="button" data-act="retry">🔄 즉시 재시도 · STAGE ${pad2(S.stage)}</button>
            <button class="cr-rbtn ghost" type="button" data-act="exit">◀ 아케이드로</button>
          </div>`;
      } else if (kind === 'endless') {
        html = `
          <div class="cr-rkicker">ENDLESS OVER</div>
          <h2 class="cr-rtitle" id="cr-rtitle">CHALLENGE END</h2>
          <p class="cr-rsub">기폭 ${S.runSparks}회 동안 코어 ${fmt(S.runExploded)}개를 터뜨렸어요. 다음엔 더 긴 연쇄에 도전!</p>
          <div class="cr-stats">
            <div><span>SCORE</span><b>${fmt(S.score)}</b></div>
            <div><span>MAX CHAIN</span><b>×${fmt(S.maxChain)}</b></div>
            <div><span>기폭 횟수</span><b>${S.runSparks}</b></div>
            <div><span>터뜨린 코어</span><b>${fmt(S.runExploded)}</b></div>
          </div>
          <div class="cr-bestline">${bestLine}</div>
          ${S.newBest ? '<div class="cr-newbest">★ NEW BEST ★</div>' : ''}
          <div class="cr-rbtns">
            <button class="cr-rbtn primary" type="button" data-act="retry">🔄 다시 도전</button>
            <button class="cr-rbtn ghost" type="button" data-act="exit">◀ 아케이드로</button>
          </div>`;
      }

      el.card.className = 'cr-card ' + kind;
      el.card.innerHTML = html;
      el.card.querySelectorAll('[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.getAttribute('data-act');
          if (act !== 'exit') sfx('ui');
          if (act === 'start') runStage(1, { resetScore: true });
          else if (act === 'continue') runStage(parseInt(btn.getAttribute('data-stage'), 10) || 1, { resetScore: true });
          else if (act === 'endless') startEndless();
          else if (act === 'next') nextStage();
          else if (act === 'retry') retryRun();
          else if (act === 'exit') exitToArcade();
        });
      });
      updateHud();
    }

    /* ---------------- HUD ---------------- */
    function setText(node, key, val) {
      if (!node) return;
      if (hudCache[key] !== val) { hudCache[key] = val; node.textContent = val; }
    }
    function setWidth(node, key, pct) {
      if (!node) return;
      const v = pct.toFixed(1) + '%';
      if (hudCache[key] !== v) { hudCache[key] = v; node.style.width = v; }
    }
    function countIdle() {
      let n = 0;
      for (const c of S.cores) if (c.state === 'idle') n++;
      return n;
    }

    function updateHud() {
      if (!S) return;
      setText(el.score, 'score', fmt(S.score));
      setText(el.mode, 'mode', S.isEndless ? '♾ ENDLESS' : 'STAGE ' + pad2(S.stage || 1));

      const spKey = S.sparksLeft + '|' + S.sparksTotal;
      if (hudCache.sparks !== spKey) {
        hudCache.sparks = spKey;
        let dots = '';
        const total = Math.max(S.sparksTotal, S.sparksLeft, 0);
        for (let i = 0; i < total; i++) dots += `<i class="${i < S.sparksLeft ? 'on' : ''}"></i>`;
        el.sparkdots.innerHTML = dots;
      }

      const idle = countIdle();
      if (S.isEndless) {
        setText(el.goallabel, 'glabel', '코어 정리 보너스');
        setText(el.goaltext, 'gtext', '정리 ' + S.exploded + '/' + S.total + ' · 남은 코어 ' + idle);
        setWidth(el.goalfill, 'gfill', S.total ? clamp(S.exploded / S.total, 0, 1) * 100 : 0);
        if (hudCache.gmark !== 'off') { hudCache.gmark = 'off'; el.goalmark.style.display = 'none'; }
      } else {
        setText(el.goallabel, 'glabel', '연쇄 목표 ' + S.goal + '%');
        const pct = S.total ? Math.round((S.exploded / S.total) * 100) : 0;
        setText(el.goaltext, 'gtext', '터뜨림 ' + S.exploded + '/' + S.total + ' · ' + pct + '%');
        setWidth(el.goalfill, 'gfill', clamp(pct, 0, 100));
        const mk = String(S.goal) + '%';
        if (hudCache.gmark !== mk) {
          hudCache.gmark = mk;
          el.goalmark.style.display = 'block';
          el.goalmark.style.left = mk;
        }
      }

      const chainOn = S.chain > 0 && S.mode === 'playing';
      setText(el.chainchip, 'chain', 'CHAIN ×' + S.chain);
      if (hudCache.chainOn !== chainOn) { hudCache.chainOn = chainOn; el.chainchip.classList.toggle('on', chainOn); }
      setText(el.maxchip, 'max', 'MAX ×' + S.maxChain);
      const maxOn = S.maxChain > 0;
      if (hudCache.maxOn !== maxOn) { hudCache.maxOn = maxOn; el.maxchip.classList.toggle('on', maxOn); }
      const leftTxt = S.isEndless ? ('남은 코어 ' + idle) : ('남은 코어 ' + idle + '/' + S.total);
      setText(el.leftchip, 'left', leftTxt);
    }

    /* ============================ DRAW ============================ */
    function drawBackdrop(c) {
      const W = view.W, H = view.H;
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#060716');
      g.addColorStop(0.5, '#0a0a24');
      g.addColorStop(1, '#05050f');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);

      c.save();
      c.strokeStyle = 'rgba(120,160,255,0.055)';
      c.lineWidth = 1;
      c.beginPath();
      const off = (S.t * 10) % 44;
      for (let x = -off; x < W + 44; x += 44) { c.moveTo(x, 0); c.lineTo(x, H); }
      for (let y = -off; y < H + 44; y += 44) { c.moveTo(0, y); c.lineTo(W, y); }
      c.stroke();
      c.restore();

      c.save();
      c.strokeStyle = 'rgba(0,229,255,0.12)';
      c.lineWidth = 1;
      c.setLineDash([10, 10]);
      c.strokeRect(field.x + 0.5, field.y + 0.5, field.w - 1, field.h - 1);
      c.restore();
    }

    function drawBeams(c) {
      for (const b of S.beams) {
        const k = clamp(b.life / b.dur, 0, 1);
        const a = 1 - k;
        c.save();
        c.globalCompositeOperation = 'lighter';
        c.strokeStyle = hexToRgba(b.color, a * 0.55);
        c.shadowColor = b.color; c.shadowBlur = 18;
        c.lineWidth = 14 * a + 2;
        c.beginPath();
        c.moveTo(field.x, b.y); c.lineTo(field.x + field.w, b.y);
        c.moveTo(b.x, field.y); c.lineTo(b.x, field.y + field.h);
        c.stroke();
        c.strokeStyle = 'rgba(255,255,255,' + (a * 0.95).toFixed(3) + ')';
        c.lineWidth = Math.max(1, 4 * a);
        c.beginPath();
        c.moveTo(field.x, b.y); c.lineTo(field.x + field.w, b.y);
        c.moveTo(b.x, field.y); c.lineTo(b.x, field.y + field.h);
        c.stroke();
        c.restore();
      }
    }

    function drawRings(c) {
      for (const r of S.rings) {
        const k = clamp(r.life / r.dur, 0, 1);
        const e = 1 - Math.pow(1 - k, 3);
        const rad = lerp(r.r0, r.maxR, e);
        const a = (1 - k) * 0.85;
        c.save();
        c.strokeStyle = hexToRgba(r.color, a);
        c.shadowColor = r.color; c.shadowBlur = 14;
        c.lineWidth = Math.max(1, (r.width || 3) * (1 - k) + 1);
        c.beginPath(); c.arc(r.x, r.y, Math.max(1, rad), 0, TAU); c.stroke();
        c.restore();
      }
    }

    function drawSymbol(c, type, r) {
      c.save();
      c.strokeStyle = '#ffffff'; c.fillStyle = '#ffffff';
      c.lineCap = 'round'; c.lineJoin = 'round';
      if (type === 'plasma') {
        c.beginPath(); c.arc(0, 0, r * 0.36, 0, TAU); c.fill();
        c.lineWidth = 2;
        c.beginPath(); c.arc(0, 0, r * 0.58, S.t * 2 + 0.4, S.t * 2 + 1.5); c.stroke();
      } else if (type === 'beam') {
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(-r * 0.52, 0); c.lineTo(r * 0.52, 0);
        c.moveTo(0, -r * 0.52); c.lineTo(0, r * 0.52);
        c.stroke();
        c.beginPath(); c.arc(0, 0, r * 0.2, 0, TAU); c.fill();
      } else if (type === 'magnet') {
        c.lineWidth = r * 0.2;
        c.beginPath();
        c.arc(0, r * 0.02, r * 0.4, Math.PI, 0, false);
        c.lineTo(r * 0.4, r * 0.44);
        c.moveTo(-r * 0.4, r * 0.02);
        c.lineTo(-r * 0.4, r * 0.44);
        c.stroke();
      } else if (type === 'amp') {
        c.beginPath();
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 === 0 ? r * 0.62 : r * 0.27;
          const a = -Math.PI / 2 + (i / 10) * TAU;
          const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
          if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.closePath(); c.fill();
      }
      c.restore();
    }

    function drawCores(c) {
      // magnet pull field
      for (const co of S.cores) {
        if (co.state === 'armed' && co.type === 'magnet') {
          const T = TYPES.magnet;
          const k = clamp(co.fuse / co.fuseMax, 0, 1);
          c.save();
          c.strokeStyle = hexToRgba(T.color, 0.25 + 0.45 * (1 - k));
          c.fillStyle = hexToRgba(T.color, 0.05 + 0.07 * (1 - k));
          c.lineWidth = 1.6;
          c.setLineDash([6, 8]);
          c.lineDashOffset = -S.t * 60;
          c.beginPath(); c.arc(co.x, co.y, T.pullR * (0.74 + 0.26 * (1 - k)), 0, TAU); c.fill(); c.stroke();
          c.restore();
        }
      }
      for (const co of S.cores) {
        const T = TYPES[co.type];
        c.save();
        c.translate(co.x, co.y);
        if (co.state === 'gone') {
          const k = clamp(co.pop / POP_FADE, 0, 1);
          c.globalAlpha = Math.max(0, 1 - k);
          c.scale(1 + k * 0.9, 1 + k * 0.9);
          c.fillStyle = hexToRgba(T.color, 0.55);
          c.beginPath(); c.arc(0, 0, co.r, 0, TAU); c.fill();
          c.restore();
          continue;
        }
        const armed = co.state === 'armed';
        const pulse = 1 + (armed ? 0.11 * Math.sin(S.t * 30) : 0.045 * Math.sin(S.t * 2.6 + co.pulse));
        const r = co.r * pulse;
        const g = c.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.3);
        g.addColorStop(0, hexToRgba(T.color, armed ? 0.5 : 0.28));
        g.addColorStop(1, hexToRgba(T.color, 0));
        c.fillStyle = g;
        c.beginPath(); c.arc(0, 0, r * 2.3, 0, TAU); c.fill();

        c.shadowColor = T.color; c.shadowBlur = armed ? 26 : 12;
        const bodyG = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.15, 0, 0, r);
        bodyG.addColorStop(0, armed ? '#ffffff' : hexToRgba(T.glow, 0.95));
        bodyG.addColorStop(0.55, hexToRgba(T.color, 0.92));
        bodyG.addColorStop(1, hexToRgba(T.color, 0.45));
        c.fillStyle = bodyG;
        c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
        c.shadowBlur = 0;
        c.strokeStyle = 'rgba(255,255,255,0.75)';
        c.lineWidth = 1.6;
        c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();

        drawSymbol(c, co.type, r);

        if (armed) {
          const k = clamp(co.fuse / co.fuseMax, 0, 1);
          c.strokeStyle = '#ffffff';
          c.lineWidth = 3;
          c.beginPath();
          c.arc(0, 0, r + 5, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k));
          c.stroke();
          if (co.type === 'magnet') {
            c.strokeStyle = hexToRgba('#ffffff', 0.2 + 0.5 * (1 - k));
            c.lineWidth = 2;
            c.beginPath(); c.arc(0, 0, r + 10 + (1 - k) * 16, 0, TAU); c.stroke();
          }
          if (co.flash > 0) {
            c.fillStyle = 'rgba(255,255,255,' + (co.flash * 0.55).toFixed(3) + ')';
            c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
          }
        }
        c.restore();
      }
    }

    function drawParticles(c) {
      c.save();
      for (const p of S.particles) {
        const a = clamp(p.life / p.max, 0, 1);
        if (p.type === 'flare') {
          const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 6);
          g.addColorStop(0, hexToRgba(p.color, a));
          g.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = g;
          c.beginPath(); c.arc(p.x, p.y, p.size * 6, 0, TAU); c.fill();
        } else {
          c.fillStyle = hexToRgba(p.color, a);
          c.beginPath(); c.arc(p.x, p.y, p.size * a + 0.5, 0, TAU); c.fill();
        }
      }
      c.restore();
    }

    function drawFloaters(c) {
      c.save();
      c.textAlign = 'center';
      for (const f of S.floaters) {
        const a = clamp(f.life / f.max, 0, 1);
        c.globalAlpha = Math.min(1, a * 1.6);
        c.font = '900 ' + f.size + 'px "Pretendard", system-ui, sans-serif';
        c.fillStyle = f.color;
        c.shadowColor = f.color; c.shadowBlur = 8;
        c.fillText(f.text, f.x, f.y);
      }
      c.restore();
    }

    function drawSparkFx(c) {
      for (const sp of S.sparkFx) {
        if (sp.hit) continue;
        const k = clamp(sp.t / SPARK_FUSE, 0, 1);
        c.save();
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = '#ffffff';
        c.shadowColor = '#7df9ff'; c.shadowBlur = 22;
        c.beginPath(); c.arc(sp.x, sp.y, 6 + k * 10, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(125,249,255,0.85)';
        c.lineWidth = 2;
        c.beginPath(); c.arc(sp.x, sp.y, 22 + k * 34, 0, TAU); c.stroke();
        c.restore();
      }
      if (S.lastSpark && S.mode === 'playing' && S.sparksLeft > 0 && !S.cascade) {
        c.save();
        c.strokeStyle = 'rgba(125,249,255,0.28)';
        c.lineWidth = 1.2;
        c.setLineDash([5, 7]);
        c.beginPath(); c.arc(S.lastSpark.x, S.lastSpark.y, S.sparkR || SPARK_R, 0, TAU); c.stroke();
        c.restore();
      }
    }

    function roundRectPath(c, x, y, w, h, r) {
      c.beginPath();
      if (typeof c.roundRect === 'function') { c.roundRect(x, y, w, h, r); return; }
      c.moveTo(x + r, y);
      c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
      c.closePath();
    }

    /* STAGE 1 입문 — 추천 기폭 지점에 은은하게 반짝이는 튜토리얼 링 (첫 기폭 시 사라짐) */
    function drawTutorial(c) {
      const tut = S.tutorial;
      if (!tut || !tut.active || S.mode !== 'playing' || S.cascade || S.sparksLeft <= 0) return;
      if (aim.active) return;                  // 조준 중에는 미리보기 원에 집중
      const R = S.sparkR || SPARK_R;
      const t = S.t;
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
      const a = 0.42 + 0.36 * pulse;
      c.save();
      c.globalCompositeOperation = 'lighter';
      const g = c.createRadialGradient(tut.x, tut.y, R * 0.15, tut.x, tut.y, R * 1.15);
      g.addColorStop(0, 'rgba(255,228,92,' + (0.15 + 0.08 * pulse).toFixed(3) + ')');
      g.addColorStop(0.7, 'rgba(0,229,255,' + (0.05 + 0.05 * pulse).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(tut.x, tut.y, R * 1.15, 0, TAU); c.fill();
      // 바깥 회전 점선 링
      c.strokeStyle = 'rgba(255,228,92,' + a.toFixed(3) + ')';
      c.shadowColor = '#ffe45c'; c.shadowBlur = 14;
      c.lineWidth = 2.4;
      c.setLineDash([10, 8]);
      c.lineDashOffset = -t * 42;
      c.beginPath(); c.arc(tut.x, tut.y, R + 8 + pulse * 3, 0, TAU); c.stroke();
      // 안쪽 반짝 링
      c.shadowColor = '#00e5ff';
      c.strokeStyle = 'rgba(125,249,255,' + (a * 0.9).toFixed(3) + ')';
      c.lineWidth = 1.5;
      c.setLineDash([4, 10]);
      c.lineDashOffset = t * 30;
      c.beginPath(); c.arc(tut.x, tut.y, R + 2, 0, TAU); c.stroke();
      c.setLineDash([]);
      c.shadowBlur = 0;
      // 반짝이는 스파클
      for (let i = 0; i < 6; i++) {
        const ang = t * 0.9 + i * (TAU / 6);
        const rr = R + 8 + Math.sin(t * 3 + i) * 4;
        const sx = tut.x + Math.cos(ang) * rr, sy = tut.y + Math.sin(ang) * rr;
        c.fillStyle = 'rgba(255,255,255,' + (0.3 + 0.45 * Math.abs(Math.sin(t * 5 + i * 1.7))).toFixed(3) + ')';
        c.beginPath(); c.arc(sx, sy, Math.max(0.6, 1.8 + 1.1 * Math.sin(t * 6 + i)), 0, TAU); c.fill();
      }
      c.restore();

      // "여기서 시작!" 라벨
      c.save();
      const label = '👆 여기서 누르고 끌어서 조준!';
      c.font = '800 12px "Pretendard", system-ui, sans-serif';
      c.textAlign = 'center';
      const tw = c.measureText(label).width + 22;
      const lx = clamp(tut.x, tw / 2 + 8, view.W - tw / 2 - 8);
      let ly = tut.y - R - 22;
      let above = true;
      if (ly < field.y + 16) { ly = tut.y + R + 30; above = false; }
      c.fillStyle = 'rgba(6, 9, 24, 0.86)';
      c.strokeStyle = 'rgba(255,228,92,0.85)';
      c.lineWidth = 1.2;
      roundRectPath(c, lx - tw / 2, ly - 12, tw, 24, 12);
      c.fill(); c.stroke();
      c.fillStyle = '#fff3a3';
      c.fillText(label, lx, ly + 4);
      c.fillStyle = 'rgba(255,228,92,0.85)';
      c.beginPath();
      const dir = above ? 1 : -1;
      c.moveTo(tut.x - 6, ly + dir * 12); c.lineTo(tut.x + 6, ly + dir * 12); c.lineTo(tut.x, ly + dir * 21);
      c.closePath(); c.fill();
      c.restore();
    }

    /* 손가락/커서 조준 미리보기 — SPARK 폭발 반경 점선 원 + 첫 폭발에 닿는 코어 밝게 하이라이트 */
    function drawAim(c) {
      if (!S || S.mode !== 'playing' || S.cascade || S.sparksLeft <= 0) return;
      const pt = previewPoint();
      if (!pt) return;
      const R = S.sparkR || SPARK_R;
      const pv = previewAt(pt);
      const hitIds = new Set(pv ? pv.ids : []);
      const canceled = !pt.inside;
      const x = clamp(pt.x, 8, view.W - 8);
      const y = clamp(pt.y, 8, view.H - 8);

      c.save();
      // 범위 안쪽 은은한 발광
      if (!canceled) {
        c.globalCompositeOperation = 'lighter';
        const halo = c.createRadialGradient(x, y, R * 0.2, x, y, R);
        halo.addColorStop(0, 'rgba(125,249,255,0.14)');
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = halo;
        c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill();
      }
      c.restore();

      c.save();
      if (!canceled) { c.shadowColor = '#00e5ff'; c.shadowBlur = 12; }
      c.strokeStyle = canceled ? 'rgba(255,91,214,0.7)' : 'rgba(125,249,255,0.95)';
      c.lineWidth = aim.active ? 2.3 : 1.7;
      c.setLineDash([7, 6]);
      c.lineDashOffset = -S.t * 34;
      c.beginPath(); c.arc(x, y, R, 0, TAU); c.stroke();
      c.setLineDash([]);
      c.shadowBlur = 0;
      // 안쪽 링 + 조준 십자
      c.strokeStyle = canceled ? 'rgba(255,91,214,0.45)' : 'rgba(125,249,255,0.4)';
      c.lineWidth = 1;
      c.beginPath(); c.arc(x, y, Math.max(4, R * 0.36), 0, TAU); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.92)';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(x - 9, y); c.lineTo(x + 9, y);
      c.moveTo(x, y - 9); c.lineTo(x, y + 9);
      c.stroke();
      c.fillStyle = '#ffffff';
      c.beginPath(); c.arc(x, y, 2.6, 0, TAU); c.fill();
      c.restore();

      // 첫 폭발에 바로 닿는 코어 하이라이트 — 연결선 + 밝은 흰 링
      if (!canceled) {
        const pulse = 0.5 + 0.5 * Math.sin(S.t * 7);
        c.save();
        c.globalCompositeOperation = 'lighter';
        for (const co of S.cores) {
          if (co.state !== 'idle' || !hitIds.has(co.id)) continue;
          c.strokeStyle = 'rgba(255,255,255,' + (0.35 + 0.35 * pulse).toFixed(3) + ')';
          c.lineWidth = 1.4;
          c.setLineDash([3, 4]);
          c.beginPath(); c.moveTo(x, y); c.lineTo(co.x, co.y); c.stroke();
          c.setLineDash([]);
          const hg = c.createRadialGradient(co.x, co.y, co.r * 0.5, co.x, co.y, co.r * 2.3);
          hg.addColorStop(0, 'rgba(255,255,255,0.5)');
          hg.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = hg;
          c.beginPath(); c.arc(co.x, co.y, co.r * 2.3, 0, TAU); c.fill();
          c.strokeStyle = '#ffffff';
          c.lineWidth = 3;
          c.beginPath(); c.arc(co.x, co.y, co.r + 5 + pulse * 2.5, 0, TAU); c.stroke();
          c.strokeStyle = 'rgba(255,228,92,0.9)';
          c.lineWidth = 1.6;
          c.beginPath(); c.arc(co.x, co.y, co.r + 10 + pulse * 2.5, 0, TAU); c.stroke();
        }
        c.restore();
      }

      // 라벨
      const n = pv ? pv.count : 0;
      let label;
      if (canceled) label = '✕ 여기서 떼면 취소';
      else if (aim.active) label = n > 0 ? '떼면 기폭! · 코어 ' + n + '개' : '떼면 기폭! · 코어 없음';
      else label = n > 0 ? '누르면 기폭 · 코어 ' + n + '개' : '코어를 범위 안으로!';
      c.save();
      c.font = '800 12px "Pretendard", system-ui, sans-serif';
      c.textAlign = 'center';
      const tw = c.measureText(label).width + 18;
      const lx = clamp(x, tw / 2 + 6, view.W - tw / 2 - 6);
      let ly = y + R + 20;
      if (ly > view.H - 58) ly = y - R - 12;
      if (ly < 40) ly = y + R + 20;
      c.fillStyle = 'rgba(6, 9, 24, 0.84)';
      c.strokeStyle = canceled ? 'rgba(255,91,214,0.7)' : (n > 0 ? 'rgba(125,249,255,0.75)' : 'rgba(255,228,92,0.65)');
      c.lineWidth = 1;
      roundRectPath(c, lx - tw / 2, ly - 11, tw, 22, 11);
      c.fill(); c.stroke();
      c.fillStyle = canceled ? '#ff9ae8' : (n > 0 ? '#eaffff' : '#ffe45c');
      c.fillText(label, lx, ly + 4);
      c.restore();
    }

    function drawChainPop(c) {
      if (S.chainFlash <= 0.02 || S.chainPop < 2) return;
      const k = S.chainFlash;
      c.save();
      c.globalAlpha = Math.min(1, k * 1.3);
      c.textAlign = 'center';
      const size = 24 + Math.min(26, S.chainPop * 1.4) + k * 8;
      c.font = '900 ' + size + 'px "Arial Black", "Pretendard", system-ui, sans-serif';
      c.fillStyle = '#ffffff';
      c.shadowColor = '#00e5ff'; c.shadowBlur = 18;
      c.fillText('CHAIN ×' + S.chainPop, view.W / 2, field.y + 36 - (1 - k) * 10);
      c.restore();
    }

    function draw() {
      const c = ctx;
      c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      drawBackdrop(c);
      c.save();
      if (S.shake > 0.3) c.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
      drawBeams(c);
      drawRings(c);
      drawTutorial(c);
      drawCores(c);
      drawParticles(c);
      drawSparkFx(c);
      drawFloaters(c);
      drawAim(c);
      drawChainPop(c);
      c.restore();
      if (S.flash > 0.02) {
        c.fillStyle = 'rgba(220,245,255,' + (S.flash * 0.35).toFixed(3) + ')';
        c.fillRect(0, 0, view.W, view.H);
      }
    }

    /* ---------------- main loop ---------------- */
    function frame(ts) {
      if (destroyed) return;
      raf = requestAnimationFrame(frame);
      if (document.hidden) { lastTs = ts; return; }
      if (!lastTs) lastTs = ts;
      let dt = (ts - lastTs) / 1000;
      lastTs = ts;
      if (dt > 0.05) dt = 0.05;
      if (dt <= 0) dt = 0.001;
      step(dt);
      draw();
    }

    /* ---------------- public state ---------------- */
    function getStateInternal() {
      if (!S) return null;
      let idle = 0, armed = 0;
      for (const c of S.cores) {
        if (c.state === 'idle') idle++;
        else if (c.state === 'armed') armed++;
      }
      return {
        mode: S.mode, overlay: el.overlay.hidden ? null : S.overlay, stage: S.stage, isEndless: S.isEndless, goal: S.goal,
        pct: S.total ? Math.round((S.exploded / S.total) * 100) : 0,
        exploded: S.exploded, total: S.total, idle, armed,
        chain: S.chain, maxChain: S.maxChain, score: S.score, stagePts: S.stagePts,
        sparksLeft: S.sparksLeft, sparksTotal: S.sparksTotal, cascade: S.cascade,
        stars: S.stars, time: +S.time.toFixed(2), runSparks: S.runSparks,
        mod: { early: !!S.early, coreR: S.coreR || CORE_R, sparkR: S.sparkR || SPARK_R, blastScale: S.blastScale || 1 },
        field: { x: field.x, y: field.y, w: field.w, h: field.h },
        aim: {
          active: aim.active, x: Math.round(aim.x), y: Math.round(aim.y), inside: aim.inside,
          hoverOn: hover.on, hoverX: Math.round(hover.x), hoverY: Math.round(hover.y)
        },
        preview: previewAt(previewPoint()),
        tutorial: {
          active: !!(S.tutorial && S.tutorial.active),
          x: Math.round(S.tutorial ? S.tutorial.x : 0), y: Math.round(S.tutorial ? S.tutorial.y : 0)
        },
        guideVisible: !!(el.guide && !el.guide.hidden),
        cores: S.cores.map((c) => ({ id: c.id, x: Math.round(c.x), y: Math.round(c.y), type: c.type, state: c.state })),
        best: loadBest()
      };
    }

    /* ---------------- debug hooks (only with ?debug=1) ---------------- */
    function installDebug() {
      if (!DEBUG) return;
      window.FluxDebug = {
        menu: function () { showOverlay('menu'); return S.mode; },
        start: function (n) { runStage(n || 1, { resetScore: true }); return S.stage; },
        next: function () { nextStage(); return S.stage; },
        endless: function () { startEndless(); return true; },
        spark: function (x, y) { return tryPlaceSpark(x, y); },
        sparkAt: function (coreIndex, ox, oy) {
          const list = S.cores.filter((c) => c.state === 'idle');
          const c = list[clamp(coreIndex || 0, 0, list.length - 1)];
          if (!c) return false;
          return tryPlaceSpark(c.x + (ox || 0), c.y + (oy || 0));
        },
        simulate: function (x, y) { return simulateChain(x, y); },
        preview: function (x, y) { return previewAt({ x: x, y: y, inside: pointInField(x, y, AIM_CANCEL_PAD), source: 'debug' }); },
        aim: function (x, y, active) {
          hover.x = x; hover.y = y; hover.on = true; hover.type = 'mouse';
          if (active) {
            aim.active = true; aim.pid = -1; aim.type = 'mouse'; aim.x = x; aim.y = y;
            aim.inside = pointInField(x, y, AIM_CANCEL_PAD);
          }
          return previewAt(previewPoint());
        },
        cancelAim: function () { aim.active = false; aim.pid = null; hover.on = false; return true; },
        autoSpark: function () {
          if (!S || S.mode !== 'playing' || S.cascade) return null;
          const spot = findBestSpark();
          if (!spot) return null;
          const ok = tryPlaceSpark(spot.x, spot.y);
          return ok ? { x: Math.round(spot.x), y: Math.round(spot.y), predicted: spot.count } : null;
        },
        win: function () {
          if (!S || S.mode !== 'playing') return false;
          for (const c of S.cores) if (c.state === 'idle') igniteCore(c);
          S.cascade = true; S.cascadeT = 0;
          return true;
        },
        fail: function () {
          if (!S || S.mode !== 'playing') return false;
          S.sparksLeft = 0; S.cascade = true; S.cascadeT = 0;
          return true;
        },
        state: function () { return getStateInternal(); }
      };
    }
    function uninstallDebug() {
      if (DEBUG) { try { delete window.FluxDebug; } catch (e) { window.FluxDebug = undefined; } }
    }

    /* ---------------- boot ---------------- */
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('contextmenu', onContextMenu);

    S = blankState();
    computeField();
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => resize());
      ro.observe(root);
      root._ro = ro;
    } else {
      window.addEventListener('resize', resize);
    }
    syncMuteBtn();
    showOverlay('menu');
    installDebug();
    raf = requestAnimationFrame(frame);

    return {
      getState: getStateInternal,
      destroy: function () {
        destroyed = true;
        cancelAnimationFrame(raf);
        clearTimeout(bannerTimer);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerCancel);
        canvas.removeEventListener('pointerleave', onPointerLeave);
        canvas.removeEventListener('contextmenu', onContextMenu);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('blur', onBlur);
        if (root._ro) { try { root._ro.disconnect(); } catch (e) {} }
        else window.removeEventListener('resize', resize);
        uninstallDebug();
      }
    };
  }

  /* ============================ REGISTER ============================ */
  FA.register({
    id: 'chain-reactor',
    order: 4,
    no: '04',
    badge: 'NEW',
    icon: '💥',
    title: 'CHAIN REACTOR',
    kr: '체인 리액터',
    sub: '끌어서 떼면 기폭 · 연쇄 폭파 퍼즐',
    comboLabel: 'MAX CHAIN',
    tags: ['원탭 연쇄 폭발', '특수 코어 4종', '스테이지 1~15', '♾ 무한 챌린지'],
    desc: '피하기 0% — 화면을 누르고 끌어 SPARK 폭발 범위를 맞춘 뒤 떼면 그 자리에 기폭! 범위 안의 코어가 밝게 빛나고, 연쇄 폭발이 퍼지며 코어들이 팡! 팡! 팡! 터진다. 🔵 플라즈마(기본 폭발) · ⚡ 빔(가로·세로 레이저 점화) · 🧲 인력(0.4초 흡인 후 큰 폭발) · 🌟 증폭(반경 +30% · 점수 ×2). 기폭 횟수 안에 목표 연쇄 비율을 터뜨리면 3스타 클리어, 스테이지 1~15와 ♾ 무한 챌린지(ENDLESS)를 정복하라!',
    bestExtra: [{ key: 'bestStage', label: 'BEST STAGE' }],
    getBest: function () {
      const b = loadBest();
      return { score: b.score, combo: b.maxChain, maxChain: b.maxChain, bestStage: b.bestStage };
    },
    mount: mount
  });
})();
