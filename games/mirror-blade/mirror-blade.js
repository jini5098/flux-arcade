/* ============================================================================
 * FLUX ARCADE · TITLE 03 — MIRROR BLADE (미러 블레이드)
 * 스와이프 일섬 & 결계 절단 액션:
 *  - 화면을 쓱 그으면(PC: 마우스 드래그 / 방향키+Space·클릭) 그 방향·길이로
 *    순간 대시하며 검기 궤적을 남기고 경로상의 적을 베어 넘긴다.
 *  - 대시 중 적 탄환에 부딪히면 피격 대신 황금 검기로 되받아쳐(PARRY) 반사!
 *  - 대시할 때마다 바닥에 빛나는 거울 선분이 남고(최근 5개), 선분이 서로
 *    교차해 닫힌 도형(삼각형/사각형)을 만들면 안의 모든 적을 일섬 처형(MIRROR SEAL)!
 *  - 스킬: ⚡ 섀도우 크로스(십자 전방위 참격) / 💠 미러 템페스트(무적 난무)
 *  - WAVE 5 보스 PRISM SAMURAI 격파 → STAGE CLEAR! → ♾ 계속 도전(ENDLESS)
 * ========================================================================== */
(function () {
  'use strict';
  const FA = window.FluxArcade;
  if (!FA) return;

  const TAU = Math.PI * 2;
  const BEST_KEY = 'flux.best.mirror-blade';
  const WAVE_LEN = 16;           // seconds per wave
  const BOSS_WAVE = 5;           // PRISM SAMURAI wave
  const MAX_SEGS = 5;            // mirror segments kept on the floor
  const SEG_LIFE = 11;           // seconds a mirror segment stays
  const DASH_MIN = 66;           // shortest dash distance
  const DASH_MAX = 250;          // longest dash distance
  const DASH_SPEED = 1900;       // px / s
  const DASH_CD = 0.14;          // dash cooldown
  const KB_DASH_DIST = 190;      // keyboard Space dash distance
  const CROSS_CD = 9;            // shadow cross cooldown
  const TEMPEST_CD = 15;         // mirror tempest cooldown
  const TEMPEST_DUR = 3.0;       // mirror tempest duration
  const SEAL_MIN_AREA = 1700;    // minimum closed polygon area (px^2)
  const GOLD = '#ffd24d';
  const CYAN = '#7df9ff';
  const VIOLET = '#b07bff';
  const ROSE = '#ff4d8d';
  const WHITE = '#ffffff';

  /* ---------------- helpers ---------------- */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  const fmt = (n) => Math.round(n).toLocaleString('ko-KR');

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

  function pointSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  /* segment-segment intersection with a small endpoint tolerance (px) */
  function segIntersection(a, b, tol) {
    const x1 = a.x1, y1 = a.y1, x2 = a.x2, y2 = a.y2;
    const x3 = b.x1, y3 = b.y1, x4 = b.x2, y4 = b.y2;
    const rx = x2 - x1, ry = y2 - y1, sx = x4 - x3, sy = y4 - y3;
    const den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return null;
    const qpx = x3 - x1, qpy = y3 - y1;
    const t = (qpx * sy - qpy * sx) / den;
    const u = (qpx * ry - qpy * rx) / den;
    const la = Math.hypot(rx, ry) || 1, lb = Math.hypot(sx, sy) || 1;
    const ta = (tol == null ? 3.5 : tol) / la, tb = (tol == null ? 3.5 : tol) / lb;
    if (t < -ta || t > 1 + ta || u < -tb || u > 1 + tb) return null;
    const tc = clamp(t, 0, 1), uc = clamp(u, 0, 1);
    return { x: x1 + rx * tc, y: y1 + ry * tc, t: tc, u: uc };
  }

  function polygonArea(pts) {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      s += a.x * b.y - b.x * a.y;
    }
    return s / 2;
  }

  function pointInPolygon(x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      const hit = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }

  /* find every bounded face (closed polygon) formed by the current mirror lines */
  function detectClosedShapes(segs) {
    const out = [];
    const n = segs.length;
    if (n < 3) return out;
    const nodes = [];
    function nodeOf(x, y) {
      for (let i = 0; i < nodes.length; i++) {
        if (Math.hypot(nodes[i].x - x, nodes[i].y - y) <= 4) return i;
      }
      nodes.push({ x: x, y: y });
      return nodes.length - 1;
    }
    const spts = segs.map(function (s) {
      return [{ t: 0, id: nodeOf(s.x1, s.y1) }, { t: 1, id: nodeOf(s.x2, s.y2) }];
    });
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const it = segIntersection(segs[i], segs[j]);
        if (!it) continue;
        const id = nodeOf(it.x, it.y);
        spts[i].push({ t: it.t, id: id });
        spts[j].push({ t: it.u, id: id });
      }
    }
    const edges = [];
    const ekey = Object.create(null);
    for (let i = 0; i < n; i++) {
      spts[i].sort(function (p, q) { return p.t - q.t; });
      for (let k = 0; k + 1 < spts[i].length; k++) {
        const a = spts[i][k], b = spts[i][k + 1];
        if (a.id === b.id) continue;
        const key = Math.min(a.id, b.id) + '-' + Math.max(a.id, b.id);
        if (ekey[key]) continue;
        ekey[key] = true;
        edges.push({ u: a.id, v: b.id, seg: i });
      }
    }
    if (!edges.length) return out;

    const adj = nodes.map(function () { return []; });
    edges.forEach(function (e, ei) {
      adj[e.u].push({ to: e.v, ei: ei, ang: Math.atan2(nodes[e.v].y - nodes[e.u].y, nodes[e.v].x - nodes[e.u].x) });
      adj[e.v].push({ to: e.u, ei: ei, ang: Math.atan2(nodes[e.u].y - nodes[e.v].y, nodes[e.u].x - nodes[e.v].x) });
    });
    adj.forEach(function (a) { a.sort(function (p, q) { return p.ang - q.ang; }); });

    const visited = Object.create(null);
    for (let ei = 0; ei < edges.length; ei++) {
      for (let dir = 0; dir < 2; dir++) {
        if (visited[ei + ':' + dir]) continue;
        const e0 = edges[ei];
        const from = dir === 0 ? e0.u : e0.v;
        const to = dir === 0 ? e0.v : e0.u;
        let f = from, t = to, curEi = ei;
        const pts = [nodes[from]];
        const segIds = {};
        segIds[segs[edges[ei].seg].id] = true;
        let ok = false, guard = 0, count = 1;
        while (guard++ < 64) {
          const fKey = curEi + ':' + (edges[curEi].u === f ? 0 : 1);
          if (visited[fKey]) break;
          visited[fKey] = true;
          const list = adj[t];
          let backIdx = -1;
          for (let q = 0; q < list.length; q++) { if (list[q].ei === curEi) { backIdx = q; break; } }
          if (backIdx < 0) break;
          const next = list[(backIdx - 1 + list.length) % list.length];
          f = t; t = next.to; curEi = next.ei;
          segIds[segs[edges[curEi].seg].id] = true;
          count++;
          if (f === from && t === to) { ok = true; break; }
          pts.push(nodes[f]);
        }
        if (!ok || pts.length < 3 || count < 3) continue;
        const area = polygonArea(pts);       // bounded faces walk positive in this rule
        if (area < SEAL_MIN_AREA) continue;
        const ids = Object.keys(segIds).map(Number);
        out.push({ pts: pts.map(function (p) { return { x: p.x, y: p.y }; }), area: area, segIds: ids, sides: ids.length });
      }
    }
    return out;
  }

  function loadBest() {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      if (!raw) return { score: 0, combo: 0, seals: 0, parries: 0 };
      const v = JSON.parse(raw);
      if (typeof v === 'number') return { score: v, combo: 0, seals: 0, parries: 0 };
      return {
        score: Number(v.score) || 0, combo: Number(v.combo) || 0,
        seals: Number(v.seals) || 0, parries: Number(v.parries) || 0
      };
    } catch (e) { return { score: 0, combo: 0, seals: 0, parries: 0 }; }
  }
  function saveBest(b) {
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify({
        score: b.score, combo: b.combo, seals: b.seals || 0, parries: b.parries || 0
      }));
    } catch (e) {}
  }

  /* ---------------- DOM template ---------------- */
  function template() {
    return `
<div class="ms-root" id="ms-root" data-mode="playing">
  <canvas id="ms-canvas" aria-label="MIRROR BLADE 게임 화면"></canvas>
  <div class="ms-ui">
    <div class="ms-top">
      <button class="ms-btn ms-back" id="ms-back" type="button" aria-label="아케이드로 돌아가기">◀ <span>ARCADE</span></button>
      <div class="ms-score"><span class="ms-k">SCORE</span><b id="ms-score">0</b></div>
      <button class="ms-btn ms-mute" id="ms-mute" type="button" aria-label="음소거 전환">🔊</button>
    </div>
    <div class="ms-wave">
      <span class="ms-wave-name">WAVE <b id="ms-wave">01</b></span>
      <div class="ms-wave-track"><i id="ms-wavefill"></i></div>
      <span class="ms-wave-sec" id="ms-wavetime">16.0s</span>
    </div>
    <div class="ms-sub">
      <div class="ms-hp" aria-label="체력"><i id="ms-hpfill"></i><em id="ms-hptext">100</em></div>
      <div class="ms-chips">
        <span class="ms-chip parry" id="ms-parrychip">✦ PARRY ×0</span>
        <span class="ms-chip seal" id="ms-sealchip">🪞 SEAL ×0</span>
        <span class="ms-chip combo" id="ms-combochip">COMBO 0</span>
      </div>
    </div>
    <div class="ms-boss" id="ms-boss" hidden>
      <span class="ms-boss-name">⚠ PRISM SAMURAI ⚠</span>
      <div class="ms-boss-track"><i id="ms-bossfill"></i></div>
    </div>
    <div class="ms-banner" id="ms-banner" aria-live="polite"></div>
    <div class="ms-hint" id="ms-hint">화면을 쓱 그어 <b>대시 일섬!</b><br><b>대시 중 탄막 = 패리 반사 · 거울 선분 교차 = 결계 절단</b></div>
    <div class="ms-skills">
      <button class="ms-skill cross" id="ms-cross" type="button" aria-label="섀도우 크로스 (Q)">
        <span class="ms-skill-ico">⚡</span><span class="ms-skill-name">섀도우 크로스</span><i class="ms-cd" id="ms-crosscd"></i>
      </button>
      <button class="ms-skill tempest" id="ms-tempest" type="button" aria-label="미러 템페스트 (E)">
        <span class="ms-skill-ico">💠</span><span class="ms-skill-name">미러 템페스트</span><i class="ms-cd" id="ms-tempestcd"></i>
      </button>
    </div>
    <div class="ms-overlay" id="ms-result" hidden>
      <div class="ms-card" id="ms-card" role="dialog" aria-modal="true" aria-labelledby="ms-rtitle">
        <div class="ms-rkicker" id="ms-rkicker">RESULT</div>
        <h2 class="ms-rtitle" id="ms-rtitle">GAME OVER</h2>
        <p class="ms-rsub" id="ms-rsub"></p>
        <div class="ms-stats">
          <div><span>SCORE</span><b id="ms-rscore">0</b></div>
          <div><span>BEST</span><b id="ms-rbest">0</b></div>
          <div><span>WAVE</span><b id="ms-rwave">01</b></div>
          <div><span>PARRY</span><b id="ms-rparry">0</b></div>
          <div><span>SEAL</span><b id="ms-rseals">0</b></div>
          <div><span>MAX COMBO</span><b id="ms-rcombo">0</b></div>
          <div><span>KILLS</span><b id="ms-rkills">0</b></div>
          <div><span>TIME</span><b id="ms-rtime">0s</b></div>
        </div>
        <div class="ms-newbest" id="ms-newbest" hidden>★ NEW BEST ★</div>
        <div class="ms-rbtns">
          <button class="ms-rbtn primary" id="ms-continue" type="button" hidden>♾ 계속 도전 · ENDLESS</button>
          <button class="ms-rbtn primary" id="ms-retry" type="button">🔄 다시 도전</button>
          <button class="ms-rbtn" id="ms-exit" type="button">◀ 아케이드로</button>
        </div>
      </div>
    </div>
  </div>
</div>`;
  }

  /* ============================ MOUNT ============================ */
  function mount(stage, opts) {
    opts = opts || {};
    stage.innerHTML = template();

    const $ = (id) => document.getElementById(id);
    const root = $('ms-root');
    const canvas = $('ms-canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    const el = {
      score: $('ms-score'), wave: $('ms-wave'), wavefill: $('ms-wavefill'), wavetime: $('ms-wavetime'),
      hpfill: $('ms-hpfill'), hptext: $('ms-hptext'),
      parrychip: $('ms-parrychip'), sealchip: $('ms-sealchip'), combochip: $('ms-combochip'),
      boss: $('ms-boss'), bossfill: $('ms-bossfill'),
      banner: $('ms-banner'), hint: $('ms-hint'),
      cross: $('ms-cross'), tempest: $('ms-tempest'), crosscd: $('ms-crosscd'), tempestcd: $('ms-tempestcd'),
      result: $('ms-result'), card: $('ms-card'), rtitle: $('ms-rtitle'), rkicker: $('ms-rkicker'), rsub: $('ms-rsub'),
      rscore: $('ms-rscore'), rbest: $('ms-rbest'), rwave: $('ms-rwave'), rparry: $('ms-rparry'),
      rseals: $('ms-rseals'), rcombo: $('ms-rcombo'), rkills: $('ms-rkills'), rtime: $('ms-rtime'),
      newbest: $('ms-newbest'), cont: $('ms-continue'), retry: $('ms-retry'), exit: $('ms-exit'),
      back: $('ms-back'), mute: $('ms-mute')
    };

    const view = { W: 390, H: 700, dpr: 1 };
    const input = { keys: Object.create(null), pointer: null };
    let S = null;
    let raf = 0;
    let lastTs = 0;
    let destroyed = false;
    let bannerTimer = 0;
    let hintHidden = false;
    const hudCache = Object.create(null);
    const DEBUG = /[?&]debug=1/.test(location.search);

    /* ---------------- state ---------------- */
    function makeStars(W, H) {
      const arr = [];
      for (let i = 0; i < 76; i++) {
        arr.push({ x: Math.random() * W, y: Math.random() * H, z: rand(0.25, 1), tw: rand(0, TAU) });
      }
      return arr;
    }

    function newState() {
      const W = view.W, H = view.H;
      return {
        mode: 'playing',
        t: 0, time: 0,
        wave: 1, waveTime: 0, waveDur: WAVE_LEN, endless: false,
        player: {
          x: W / 2, y: H * 0.62, r: 11, hp: 100, maxHp: 100, iframes: 0.9, flash: 0,
          aimX: 0, aimY: -1, aimAng: -Math.PI / 2, dash: null, dashCd: 0, dashGrace: 0
        },
        segs: [], segSeq: 0,
        eBullets: [], bullets: [], enemies: [], particles: [], floaters: [], rings: [], slashes: [], stars: makeStars(W, H),
        crossCd: 0, crossCount: 0,
        tempest: 0, tempestCd: 0, tempestCount: 0, tempestTimer: 0, tempestDashes: 0,
        score: 0, combo: 0, comboTimer: 0, maxCombo: 0, kills: 0,
        parries: 0, seals: 0, maxSeals: 0, lastSealSides: 0, dashes: 0,
        spawnTimer: 0.45,
        boss: null, bossSpawned: false, bossDefeated: false, seenTypes: {},
        shake: 0, flash: 0, hitStop: 0, sealFlash: 0,
        pendingResult: null, resultShown: false
      };
    }

    /* ---------------- sizing ---------------- */
    function resize() {
      const r = root.getBoundingClientRect();
      const W = Math.max(280, Math.round(r.width || window.innerWidth));
      const H = Math.max(320, Math.round(r.height || window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      view.W = W; view.H = H; view.dpr = dpr;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (S) {
        S.player.x = clamp(S.player.x, 18, W - 18);
        S.player.y = clamp(S.player.y, 18, H - 18);
        S.stars = makeStars(W, H);
      }
    }

    /* ---------------- input ---------------- */
    function kbVector() {
      let dx = 0, dy = 0;
      const k = input.keys;
      if (k['a'] || k['arrowleft']) dx -= 1;
      if (k['d'] || k['arrowright']) dx += 1;
      if (k['w'] || k['arrowup']) dy -= 1;
      if (k['s'] || k['arrowdown']) dy += 1;
      return { x: dx, y: dy };
    }
    function kbAimActive() {
      const v = kbVector();
      return !!(v.x || v.y);
    }
    function keyboardDash() {
      const v = kbVector();
      const p = S && S.player;
      if (!p) return;
      if (v.x || v.y) {
        const l = Math.hypot(v.x, v.y);
        startDash((v.x / l) * KB_DASH_DIST, (v.y / l) * KB_DASH_DIST);
      } else {
        startDash(p.aimX * KB_DASH_DIST, p.aimY * KB_DASH_DIST);
      }
    }

    function canvasPos(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function onPointerDown(e) {
      audioUnlock();
      if (S.mode !== 'playing') return;
      if (input.pointer && input.pointer.id !== e.pointerId) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const p = canvasPos(e);
      input.pointer = { id: e.pointerId, sx: p.x, sy: p.y, x: p.x, y: p.y };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    }
    function onPointerMove(e) {
      const pt = input.pointer;
      if (!pt || pt.id !== e.pointerId) return;
      const p = canvasPos(e);
      pt.x = p.x; pt.y = p.y;
      e.preventDefault();
    }
    function onPointerUp(e) {
      const pt = input.pointer;
      if (!pt || pt.id !== e.pointerId) return;
      input.pointer = null;
      e.preventDefault();
      if (!S || S.mode !== 'playing') return;
      const dx = pt.x - pt.sx, dy = pt.y - pt.sy;
      const len = Math.hypot(dx, dy);
      if (len >= 14) {
        startDash(dx, dy);
      } else {
        const pl = S.player;
        startDash(pt.x - pl.x, pt.y - pl.y);
      }
    }
    function onKeyDown(e) {
      audioUnlock();
      const k = (e.key || '').toLowerCase();
      if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' || k === ' ') e.preventDefault();
      if (k === ' ') { if (!e.repeat) keyboardDash(); return; }
      if (k === 'q') { if (!e.repeat) useCross(); return; }
      if (k === 'e') { if (!e.repeat) useTempest(); return; }
      if (k === 'escape') { exitToArcade(); return; }
      input.keys[k] = true;
    }
    function onKeyUp(e) {
      const k = (e.key || '').toLowerCase();
      input.keys[k] = false;
    }
    function onBlur() {
      input.keys = Object.create(null);
      input.pointer = null;
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    /* ---------------- audio / exit ---------------- */
    function syncMuteBtn() {
      if (!el.mute) return;
      const m = audioMuted();
      el.mute.textContent = m ? '🔇' : '🔊';
      el.mute.classList.toggle('off', m);
    }
    el.mute.addEventListener('click', function () {
      audioToggle();
      syncMuteBtn();
      if (window.FluxUI && window.FluxUI.paintMute) window.FluxUI.paintMute();
    });
    function exitToArcade() {
      if (opts.onExit) opts.onExit();
    }
    el.back.addEventListener('click', function () { sfx('ui'); exitToArcade(); });
    el.cross.addEventListener('click', function (e) { e.preventDefault(); audioUnlock(); useCross(); });
    el.tempest.addEventListener('click', function (e) { e.preventDefault(); audioUnlock(); useTempest(); });
    el.retry.addEventListener('click', function () { sfx('ui'); hideResult(); resetRun(); });
    el.cont.addEventListener('click', function () { sfx('ui'); continueEndless(); });
    el.exit.addEventListener('click', function () { sfx('ui'); exitToArcade(); });

    /* ---------------- banner / hint ---------------- */
    function banner(text, warn, ms) {
      el.banner.textContent = text;
      el.banner.classList.toggle('warn', !!warn);
      el.banner.classList.add('show');
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(function () { el.banner.classList.remove('show'); }, ms || 1600);
    }

    /* ---------------- particles / fx ---------------- */
    function spark(x, y, color, speed) {
      const a = rand(0, TAU), s = speed == null ? rand(40, 180) : rand(speed * 0.4, speed);
      return { x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.18, 0.42), max: 0.42, size: rand(1.5, 3.2), color: color, type: 'spark' };
    }
    function explosion(x, y, color, n) {
      n = n || 14;
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU), s = rand(50, 300);
        S.particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.7), max: 0.7, size: rand(2, 4.6), color: color, type: 'dot' });
      }
      S.particles.push({ x: x, y: y, vx: 0, vy: 0, life: 0.28, max: 0.28, size: n > 20 ? 7 : 4, color: '#ffffff', type: 'flare' });
    }
    function floater(x, y, text, color, size) {
      S.floaters.push({ x: clamp(x, 56, view.W - 56), y: clamp(y, 26, view.H - 20), text: text, color: color || '#9dff4d', size: size || 14, life: 0.95, max: 0.95, vy: -44 });
    }
    function ring(type, x, y, r0, maxR, dur, color) {
      S.rings.push({ type: type, x: x, y: y, r0: r0, maxR: maxR, r: r0, dur: dur, life: 0, color: color });
    }

    function updateFx(dt) {
      for (let i = S.particles.length - 1; i >= 0; i--) {
        const p = S.particles[i];
        p.life -= dt;
        if (p.life <= 0) { S.particles.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= (1 - 2.4 * dt); p.vy *= (1 - 2.4 * dt);
      }
      if (S.particles.length > 520) S.particles.splice(0, S.particles.length - 520);
      for (let i = S.floaters.length - 1; i >= 0; i--) {
        const f = S.floaters[i];
        f.life -= dt; f.y += f.vy * dt; f.vy *= (1 - 1.6 * dt);
        if (f.life <= 0) S.floaters.splice(i, 1);
      }
      for (let i = S.rings.length - 1; i >= 0; i--) {
        const r = S.rings[i];
        r.life += dt;
        const k = clamp(r.life / r.dur, 0, 1);
        const eOut = 1 - Math.pow(1 - k, 3);
        r.r = lerp(r.r0 == null ? 10 : r.r0, r.maxR, eOut);
        if (r.life >= r.dur) S.rings.splice(i, 1);
      }
      for (let i = S.slashes.length - 1; i >= 0; i--) {
        const s = S.slashes[i];
        s.life -= dt;
        if (s.life <= 0) S.slashes.splice(i, 1);
      }
      for (const st of S.stars) {
        st.y += (6 + st.z * 16) * dt;
        if (st.y > view.H + 2) { st.y = -2; st.x = Math.random() * view.W; }
      }
      S.shake = Math.max(0, S.shake - dt * 34);
      S.flash = Math.max(0, S.flash - dt * 2.2);
      S.sealFlash = Math.max(0, S.sealFlash - dt * 1.5);
      S.player.flash = Math.max(0, S.player.flash - dt * 3.5);
      if (!hintHidden && S.time > 6.5) { hintHidden = true; el.hint.classList.add('hide'); }
    }

    /* ---------------- score / combo ---------------- */
    function comboMult() {
      return Math.min(5, 1 + Math.floor(S.combo / 5) * 0.5);
    }
    function bumpCombo(n) {
      S.combo += n;
      S.comboTimer = 2.8;
      if (S.combo > S.maxCombo) S.maxCombo = S.combo;
    }

    /* ---------------- dash & slash ---------------- */
    function startDash(dx, dy) {
      if (!S || S.mode !== 'playing') return false;
      const p = S.player;
      if (p.dash || p.dashCd > 0) return false;
      const rawLen = Math.hypot(dx, dy);
      if (rawLen < 4) return false;
      const ux = dx / rawLen, uy = dy / rawLen;
      const dist = clamp(rawLen, DASH_MIN, DASH_MAX);
      const ex = clamp(p.x + ux * dist, 16, view.W - 16);
      const ey = clamp(p.y + uy * dist, 16, view.H - 16);
      const realDist = Math.hypot(ex - p.x, ey - p.y);
      if (realDist < 16) return false;
      p.aimX = ux; p.aimY = uy; p.aimAng = Math.atan2(uy, ux);
      const dur = clamp(realDist / DASH_SPEED, 0.07, 0.18);
      p.dash = {
        sx: p.x, sy: p.y, ex: ex, ey: ey, ux: ux, uy: uy, dist: realDist,
        t: 0, dur: dur, hitSet: [], parried: 0, slain: 0
      };
      p.dashCd = DASH_CD;
      p.iframes = Math.max(p.iframes, dur + 0.2);
      S.dashes++;
      sfx('bladeDash');
      for (let i = 0; i < 5; i++) S.particles.push(spark(p.x, p.y, i % 2 ? CYAN : WHITE, 150));
      return true;
    }

    function updatePlayer(dt) {
      const p = S.player;
      const kv = kbVector();
      if (kv.x || kv.y) {
        const l = Math.hypot(kv.x, kv.y);
        p.aimX = kv.x / l; p.aimY = kv.y / l; p.aimAng = Math.atan2(p.aimY, p.aimX);
      }
      p.iframes = Math.max(0, p.iframes - dt);
      if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
      if (p.dashGrace > 0) p.dashGrace = Math.max(0, p.dashGrace - dt);
      const d = p.dash;
      if (d) {
        const px = p.x, py = p.y;
        d.t += dt;
        const k = clamp(d.t / d.dur, 0, 1);
        p.x = lerp(d.sx, d.ex, k);
        p.y = lerp(d.sy, d.ey, k);
        slashSegment(px, py, p.x, p.y, { dmg: 44 + S.wave * 5, hitSet: d.hitSet, ux: d.ux, uy: d.uy });
        if (Math.random() < 0.85) {
          S.particles.push({
            x: p.x + rand(-5, 5), y: p.y + rand(-5, 5),
            vx: -d.ux * rand(30, 110) + rand(-20, 20), vy: -d.uy * rand(30, 110) + rand(-20, 20),
            life: 0.24, max: 0.24, size: rand(1.4, 2.8), color: Math.random() < 0.5 ? CYAN : WHITE, type: 'spark'
          });
        }
        if (k >= 1) {
          p.dash = null;
          p.dashGrace = 0.12;
          S.slashes.push({ type: 'slash', x1: d.sx, y1: d.sy, x2: d.ex, y2: d.ey, life: 0.24, max: 0.24, color: CYAN, width: 12 });
          ring('pop', p.x, p.y, 5, 28, 0.2, CYAN);
          addMirrorSegment(d.sx, d.sy, d.ex, d.ey);
        }
      }
    }

    /* slash along a segment: hits enemies on the line (once per hitSet), parries bullets on it */
    function slashSegment(ax, ay, bx, by, o) {
      o = o || {};
      const dmg = o.dmg != null ? o.dmg : (44 + S.wave * 5);
      const hitSet = o.hitSet || null;
      const hits = [];
      for (let i = S.enemies.length - 1; i >= 0; i--) {
        const e = S.enemies[i];
        if (!e || e.hp <= 0) continue;
        if (hitSet && hitSet.indexOf(e) >= 0) continue;
        if (pointSegDist(e.x, e.y, ax, ay, bx, by) <= e.r + 26) {
          if (hitSet) hitSet.push(e);
          hits.push(e);
        }
      }
      for (const e of hits) {
        if (e.hp <= 0) continue;
        let d = dmg, blocked = false;
        if (e.type === 'shield' && o.ux != null) {
          const dot = o.ux * Math.cos(e.faceAng) + o.uy * Math.sin(e.faceAng);
          if (dot < -0.25) blocked = true;
        }
        if (blocked) {
          sfx('mirrorBreak');
          floater(e.x, e.y - e.r - 14, 'GUARD', '#d7c2ff', 12);
          S.particles.push(spark(e.x, e.y, '#d7c2ff', 170));
          hurtEnemy(e, d * 0.22, e.x, e.y, '#d7c2ff', true);
        } else {
          sfx('bladeSlash');
          hurtEnemy(e, d, e.x, e.y, o.color || CYAN, false);
        }
        if (hits.indexOf(e) >= 0 && o.onHit) o.onHit(e, blocked);
      }
      for (let i = S.eBullets.length - 1; i >= 0; i--) {
        const b = S.eBullets[i];
        if (pointSegDist(b.x, b.y, ax, ay, bx, by) <= b.r + 17) {
          parryBullet(b, i);
        }
      }
    }

    function parryBullet(b, idx) {
      const ei = idx >= 0 && S.eBullets[idx] === b ? idx : S.eBullets.indexOf(b);
      if (ei < 0) return;
      S.eBullets.splice(ei, 1);
      const tgt = nearestEnemy(b.x, b.y);
      let ang;
      if (tgt) ang = Math.atan2(tgt.y - b.y, tgt.x - b.x);
      else if (b.vx || b.vy) ang = Math.atan2(-b.vy, -b.vx) + rand(-0.3, 0.3);
      else ang = rand(0, TAU);
      const offs = tgt && tgt.type === 'boss' ? [-0.04, 0.04] : [0];
      for (const off of offs) {
        S.bullets.push({
          x: b.x, y: b.y, vx: Math.cos(ang + off) * 860, vy: Math.sin(ang + off) * 860,
          r: 5.4, dmg: 34 + S.wave * 3, color: GOLD, owner: 'parry', life: 1.25, pierce: 1, hit: []
        });
      }
      S.parries++;
      S.score += 25;
      bumpCombo(1);
      sfx('parry');
      S.particles.push(spark(b.x, b.y, GOLD, 230));
      ring('pop', b.x, b.y, 4, 26, 0.2, GOLD);
      if (S.parries % 5 === 1) floater(b.x, b.y - 18, 'PARRY!', GOLD, 14);
    }

    /* ---------------- mirror seal ---------------- */
    function addMirrorSegment(x1, y1, x2, y2) {
      if (Math.hypot(x2 - x1, y2 - y1) < 20) return;
      S.segs.push({ id: ++S.segSeq, x1: x1, y1: y1, x2: x2, y2: y2, life: SEG_LIFE, max: SEG_LIFE, born: S.t });
      while (S.segs.length > MAX_SEGS) S.segs.shift();
      resolveSeals(S.segs[S.segs.length - 1].id, 0);
    }

    function resolveSeals(newestId, depth) {
      if (depth > 4) return;
      const faces = detectClosedShapes(S.segs);
      const mine = faces.filter(function (f) { return f.segIds.indexOf(newestId) >= 0; });
      if (!mine.length) return;
      mine.sort(function (a, b) { return b.area - a.area; });
      const face = mine[0];
      triggerSeal(face);
      const used = {};
      face.segIds.forEach(function (id) { used[id] = true; });
      S.segs = S.segs.filter(function (s) { return !used[s.id]; });
      resolveSeals(newestId, depth + 1);
    }

    function triggerSeal(face) {
      const poly = face.pts;
      const sides = face.sides || face.segIds.length;
      let cx = 0, cy = 0;
      poly.forEach(function (p) { cx += p.x; cy += p.y; });
      cx /= poly.length; cy /= poly.length;
      let rmax = 40;
      poly.forEach(function (p) { rmax = Math.max(rmax, Math.hypot(p.x - cx, p.y - cy)); });

      S.seals++;
      if (S.seals > S.maxSeals) S.maxSeals = S.seals;
      S.lastSealSides = sides;
      bumpCombo(3);
      let executed = 0;
      const targets = S.enemies.slice();
      for (const e of targets) {
        if (!e || e.hp <= 0) continue;
        if (!pointInPolygon(e.x, e.y, poly)) continue;
        if (e.type === 'boss') {
          hurtEnemy(e, 600 + S.wave * 100, e.x, e.y, GOLD, true);
          floater(e.x, e.y - 34, 'SEAL CUT!', GOLD, 18);
        } else {
          executed++;
          killEnemy(e, { executed: true, color: GOLD, silent: true });
        }
      }
      const bonus = 600 + sides * 200 + S.wave * 60 + executed * 150;
      S.score += bonus;
      if (executed > 0) bumpCombo(executed * 2);
      S.comboTimer = 3.4;
      S.flash = Math.max(S.flash, 0.55);
      S.shake = Math.max(S.shake, 22);
      S.hitStop = Math.max(S.hitStop, 0.07);
      S.sealFlash = 1;
      S.slashes.push({ type: 'seal', pts: poly.map(function (p) { return { x: p.x, y: p.y }; }), cx: cx, cy: cy, r: rmax, life: 0.75, max: 0.75 });
      sfx('sealBreak');
      banner('🪞 MIRROR SEAL — 결계 절단!', false, 1500);
      floater(cx, clamp(cy - 30, 40, view.H - 30), '+' + fmt(bonus), GOLD, 20);
      for (const v of poly) {
        for (let k = 0; k < 7; k++) S.particles.push(spark(v.x, v.y, k % 2 ? GOLD : WHITE, 260));
      }
      ring('seal', cx, cy, 12, rmax * 1.5, 0.55, GOLD);
      ring('seal', cx, cy, 8, rmax * 1.05, 0.4, CYAN);
      if (executed > 0) floater(cx, clamp(cy + 8, 30, view.H - 20), '일섬 처형 ×' + executed, WHITE, 15);
    }

    function updateSegs(dt) {
      for (let i = S.segs.length - 1; i >= 0; i--) {
        const s = S.segs[i];
        s.life -= dt;
        if (s.life <= 0) S.segs.splice(i, 1);
      }
    }

    /* ---------------- enemies ---------------- */
    const ENEMY_BASE = {
      charger: { r: 12, hp: 34, speed: 138, score: 120, dmg: 12, color: '#ff4d6d' },
      gunner: { r: 13, hp: 46, speed: 66, score: 190, dmg: 10, color: '#ff9248' },
      shield: { r: 17, hp: 104, speed: 44, score: 280, dmg: 14, color: '#b07bff' }
    };

    function nearestEnemy(x, y) {
      let best = null, bd = Infinity;
      for (const e of S.enemies) {
        if (!e || e.hp <= 0) continue;
        const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    }

    function pushEBullet(x, y, vx, vy, r, dmg, color, kind) {
      if (S.eBullets.length >= 420) return;
      S.eBullets.push({ x: x, y: y, vx: vx, vy: vy, r: r || 5, dmg: dmg || 8, color: color || '#ff4d6d', kind: kind || 'orb', life: 9 });
    }

    function makeEnemy(type, x, y) {
      const W = S.wave;
      const buff = 1 + (W - 1) * 0.13 + (S.endless ? 0.25 + Math.max(0, W - 5) * 0.05 : 0);
      const base = ENEMY_BASE[type] || ENEMY_BASE.charger;
      const hp = base.hp * buff;
      S.seenTypes[type] = true;
      return {
        type: type, x: x, y: y, r: base.r, hp: hp, maxHp: hp, speed: base.speed,
        score: base.score, dmg: base.dmg, color: base.color,
        ang: rand(0, TAU), faceAng: rand(0, TAU), seed: rand(0, 100),
        dir: Math.random() < 0.5 ? 1 : -1,
        state: 'chase', stateT: rand(0.3, 0.9), dashAim: 0,
        fireTimer: rand(0.9, 2.0), alt: false, flash: 0
      };
    }

    function edgeSpawn() {
      const W = view.W, H = view.H, m = 28;
      const side = Math.floor(Math.random() * 4);
      if (side === 0) return { x: rand(10, W - 10), y: -m };
      if (side === 1) return { x: W + m, y: rand(10, H - 10) };
      if (side === 2) return { x: rand(10, W - 10), y: H + m };
      return { x: -m, y: rand(10, H - 10) };
    }

    function spawnPool(wave) {
      if (wave <= 1) return [['charger', 1]];
      if (wave === 2) return [['charger', 0.58], ['gunner', 0.42]];
      if (wave === 3) return [['charger', 0.4], ['gunner', 0.35], ['shield', 0.25]];
      return [['charger', 0.34], ['gunner', 0.36], ['shield', 0.30]];
    }
    function pickType(pool) {
      let r = Math.random(), out = pool[0][0];
      for (const item of pool) { if (r < item[1]) { out = item[0]; break; } r -= item[1]; }
      return out;
    }

    function spawnLogic(dt) {
      if (S.boss || S.pendingResult) return;
      S.spawnTimer -= dt;
      if (S.spawnTimer > 0) return;
      if (S.enemies.length >= 18) { S.spawnTimer = 0.45; return; }
      const interval = clamp(1.22 - (S.wave - 1) * 0.09 - S.time * 0.002, 0.52, 1.22);
      S.spawnTimer = interval;
      const pool = spawnPool(S.wave);
      const pos = edgeSpawn();
      S.enemies.push(makeEnemy(pickType(pool), pos.x, pos.y));
      const roll = Math.random();
      if (roll < (S.wave >= 2 ? 0.48 : 0.3)) {
        const pos2 = edgeSpawn();
        S.enemies.push(makeEnemy(pickType(pool), pos2.x, pos2.y));
      }
      if (S.wave >= 4 && roll < 0.16) {
        const pos3 = edgeSpawn();
        S.enemies.push(makeEnemy(pickType(pool), pos3.x, pos3.y));
      }
    }

    function waveBannerText(n) {
      if (n === 1) return 'WAVE 01 — 스와이프 대시로 적을 베어라!';
      if (n === 2) return 'WAVE 02 — 탄막형 거너 출현 · 대시로 패리!';
      if (n === 3) return 'WAVE 03 — 방패형 실드너 출현 · 뒤를 노려라!';
      if (n === 4) return 'WAVE 04 — 혼성 부대 출현!';
      return '♾ ENDLESS WAVE ' + pad2(n);
    }

    function nextWave() {
      S.wave++;
      S.waveTime = 0;
      S.waveDur = WAVE_LEN;
      if (S.wave === BOSS_WAVE && !S.bossDefeated) { spawnBoss(false); return; }
      if (S.endless && S.wave % 5 === 0) { spawnBoss(true); return; }
      banner(waveBannerText(S.wave), S.wave === 3, 1800);
      sfx('waveUp');
      ring('surge', S.player.x, S.player.y, 10, 180, 0.5, CYAN);
    }

    function updateWaves(dt) {
      if (S.boss || S.pendingResult) return;
      S.waveTime += dt;
      if (S.waveTime >= S.waveDur) nextWave();
    }

    /* ---------------- boss: PRISM SAMURAI ---------------- */
    function spawnBoss(rebirth) {
      if (S.boss) return;
      S.bossSpawned = true;
      const W = view.W, H = view.H;
      const hp = 1500 + S.wave * 90 + (S.bossDefeated ? 800 : 0);
      const boss = {
        type: 'boss', x: W / 2, y: -70, r: 44, hp: hp, maxHp: hp, speed: 70,
        score: 6000 + S.wave * 300, dmg: 22, color: ROSE,
        ang: 0, phase: 0, stage: 1, flash: 0,
        ringTimer: 1.7, spiralTimer: 0.5, aimedTimer: 1.3, summonTimer: 7.5,
        dashCd: 5.0, dashState: 0, dashT: 0, dashAim: 0,
        entered: false, spiralAngle: 0
      };
      S.enemies.push(boss);
      S.boss = boss;
      S.seenTypes.boss = true;
      el.boss.hidden = false;
      S.shake = 16; S.flash = 0.45;
      banner(rebirth ? '⚠ PRISM SAMURAI — REBIRTH ⚠' : '⚠ PRISM SAMURAI ⚠', true, 2400);
      sfx('bossWarn');
    }

    function forceBoss() {
      if (!S || S.mode !== 'playing' || S.boss) return false;
      S.wave = BOSS_WAVE;
      S.waveTime = 0;
      S.waveDur = WAVE_LEN;
      S.enemies.length = 0;
      S.eBullets.length = 0;
      spawnBoss(false);
      return true;
    }

    function onBossDown() {
      el.boss.hidden = true;
      S.bossSpawned = false;
      S.bossDefeated = true;
      S.boss = null;
      S.pendingResult = { at: S.t + 1.2, clear: true };
      S.flash = 0.95; S.shake = 26;
      banner('🏆 PRISM SAMURAI DOWN!', false, 1500);
      sfx('clear');
      for (const e of S.enemies.slice()) explosion(e.x, e.y, e.color, 12);
      S.enemies.length = 0;
      let n = 0;
      for (const b of S.eBullets) { S.particles.push(spark(b.x, b.y, GOLD, 140)); S.score += 10; n++; }
      S.eBullets.length = 0;
      if (n) S.parries += n;
    }

    function updateBoss(b, dt, d, dx, dy) {
      const p = S.player, W = view.W, H = view.H;
      b.phase += dt;
      b.ang += dt * 1.15;
      b.flash = Math.max(0, b.flash - dt * 6);
      const ratio = b.hp / b.maxHp;
      const ph = ratio < 0.25 ? 3 : ratio < 0.55 ? 2 : 1;
      if (ph !== b.stage) {
        b.stage = ph;
        S.shake = Math.max(S.shake, 14);
        S.flash = Math.max(S.flash, 0.35);
        banner(ph === 2 ? '⚠ PRISM SAMURAI 2 PHASE — PRISM STORM' : '⚠ PRISM SAMURAI FINAL PHASE — IAI ZERO', true, 1400);
        sfx('bossWarn');
        b.spiralAngle = rand(0, TAU);
      }
      const homeY = clamp(H * 0.24, 110, H * 0.4);
      if (!b.entered) {
        b.y += 240 * dt;
        if (b.y >= homeY) { b.y = homeY; b.entered = true; }
        return;
      }

      if (b.dashState === 1) {
        b.dashT -= dt;
        b.dashAim = b.dashAim;
        if (b.dashT <= 0) { b.dashState = 2; b.dashT = 0.34; sfx('bladeDash'); }
        return;
      }
      if (b.dashState === 2) {
        b.x = clamp(b.x + Math.cos(b.dashAim) * 780 * dt, 40, W - 40);
        b.y = clamp(b.y + Math.sin(b.dashAim) * 780 * dt, 92, H - 40);
        b.dashT -= dt;
        S.particles.push({ x: b.x, y: b.y, vx: rand(-30, 30), vy: rand(-30, 30), life: 0.25, max: 0.25, size: rand(2, 3.6), color: ROSE, type: 'dot' });
        if (b.dashT <= 0) { b.dashState = 0; b.dashCd = b.stage >= 3 ? 3.8 : 5.2; }
        return;
      }

      const targetX = clamp(lerp(W * 0.5, p.x, 0.5) + Math.sin(b.phase * 0.6) * 100, 70, W - 70);
      const targetY = homeY + Math.sin(b.phase * 0.9) * 26;
      b.x += (targetX - b.x) * clamp(dt * 1.4, 0, 0.06);
      b.y += (targetY - b.y) * clamp(dt * 1.4, 0, 0.06);

      b.dashCd -= dt;
      if (b.dashCd <= 0) {
        b.dashState = 1;
        b.dashT = 0.7;
        b.dashAim = Math.atan2(p.y - b.y, p.x - b.x);
        floater(b.x, b.y - b.r - 26, 'IAI!', GOLD, 15);
        sfx('bladeDash');
        return;
      }

      b.ringTimer -= dt;
      if (b.ringTimer <= 0) {
        b.ringTimer = 2.5 - (b.stage - 1) * 0.4;
        const n = 12 + (b.stage - 1) * 3;
        const spd = 118 + S.wave * 5;
        for (let k = 0; k < n; k++) {
          const a = b.ang + (k / n) * TAU;
          pushEBullet(b.x + Math.cos(a) * b.r * 0.8, b.y + Math.sin(a) * b.r * 0.8, Math.cos(a) * spd, Math.sin(a) * spd, 5.5, 9, '#ff4d8d', 'bossRing');
        }
        sfx('echoShoot');
      }
      if (b.stage >= 2) {
        b.spiralTimer -= dt;
        if (b.spiralTimer <= 0) {
          b.spiralTimer = b.stage === 2 ? 0.17 : 0.12;
          b.spiralAngle += b.stage === 2 ? 0.4 : 0.52;
          const spd = 105 + S.wave * 4;
          const arms = b.stage === 2 ? 2 : 4;
          for (let k = 0; k < arms; k++) {
            const a = b.spiralAngle + (k / arms) * TAU;
            pushEBullet(b.x, b.y, Math.cos(a) * spd, Math.sin(a) * spd, 5, 8, '#ff8fd8', 'bossSpiral');
          }
        }
      }
      b.aimedTimer -= dt;
      if (b.aimedTimer <= 0) {
        b.aimedTimer = 2.8 - (b.stage - 1) * 0.35;
        const a = Math.atan2(p.y - b.y, p.x - b.x);
        const shots = b.stage >= 3 ? [-0.3, -0.15, 0, 0.15, 0.3] : [-0.18, 0, 0.18];
        for (const o of shots) pushEBullet(b.x, b.y, Math.cos(a + o) * 250, Math.sin(a + o) * 250, 5, 11, '#ffb020', 'bossAimed');
        sfx('shoot');
      }
      b.summonTimer -= dt;
      if (b.summonTimer <= 0) {
        b.summonTimer = 8.5;
        const kinds = b.stage === 1 ? ['charger', 'charger'] : b.stage === 2 ? ['gunner', 'charger'] : ['gunner', 'shield'];
        for (const k of kinds) {
          const pos = edgeSpawn();
          S.enemies.push(makeEnemy(k, pos.x, pos.y));
        }
        floater(b.x, b.y - b.r - 22, 'SUMMON', '#ffb3c8', 13);
      }
    }

    /* ---------------- combat ---------------- */
    function hurtEnemy(e, dmg, x, y, color, silent) {
      if (!e || e.hp <= 0) return;
      e.hp -= dmg;
      e.flash = 1;
      if (!silent) {
        if (e.type === 'boss') sfx('bossHit'); else sfx('hit');
        if (Math.random() < 0.6) S.particles.push(spark(x, y, color || e.color, 180));
      }
      if (e.hp <= 0) killEnemy(e, { color: color, silent: silent });
    }

    function killEnemy(e, o) {
      o = o || {};
      const i = S.enemies.indexOf(e);
      if (i < 0) return;
      S.enemies.splice(i, 1);
      S.kills++;
      bumpCombo(o.executed ? 1 : 1);
      const pts = Math.round(e.score * comboMult()) + (o.executed ? 150 : 0);
      S.score += pts;
      const big = e.type === 'boss' || e.type === 'shield';
      floater(e.x, e.y, '+' + fmt(pts), e.type === 'boss' ? GOLD : big ? GOLD : '#9dff4d', e.type === 'boss' ? 24 : big ? 18 : 14);
      explosion(e.x, e.y, o.color || e.color, e.type === 'boss' ? 80 : e.type === 'shield' ? 22 : 14);
      if (!o.silent) sfx('kill');
      S.shake = Math.max(S.shake, e.type === 'boss' ? 26 : e.type === 'shield' ? 8 : 3);
      if (e.type === 'boss') onBossDown();
    }

    function damagePlayer(amount) {
      const p = S.player;
      if (S.mode !== 'playing') return;
      if (p.iframes > 0 || p.dash || S.tempest > 0) return;
      p.hp -= amount;
      p.iframes = 0.9;
      p.flash = 1;
      S.combo = 0; S.comboTimer = 0;
      S.shake = Math.max(S.shake, 10);
      S.flash = Math.max(S.flash, 0.3);
      sfx('hurt');
      floater(p.x, p.y - 22, '-' + Math.round(amount), '#ff6b8f', 15);
      explosion(p.x, p.y, '#ff6b8f', 8);
      if (p.hp <= 0) { p.hp = 0; gameOver(); }
    }

    function gameOver() {
      S.mode = 'over';
      S.pendingResult = { at: S.t + 0.95, clear: false };
      S.shake = 20; S.flash = 0.6;
      explosion(S.player.x, S.player.y, CYAN, 40);
      sfx('gameover');
      banner('MIRROR SHATTERED', true, 1400);
    }

    /* ---------------- skills ---------------- */
    function updateSkills(dt) {
      if (S.crossCd > 0) S.crossCd = Math.max(0, S.crossCd - dt);
      if (S.tempestCd > 0) S.tempestCd = Math.max(0, S.tempestCd - dt);
    }

    function useCross() {
      if (!S || S.mode !== 'playing' || S.crossCd > 0) return false;
      S.crossCd = CROSS_CD;
      S.crossCount++;
      const p = S.player;
      const L = 300;
      sfx('shadowCross');
      S.flash = Math.max(S.flash, 0.3);
      S.shake = Math.max(S.shake, 12);
      S.slashes.push({ type: 'cross', x: p.x, y: p.y, len: L, life: 0.45, max: 0.45 });
      const angs = [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4];
      for (const e of S.enemies.slice()) {
        if (!e || e.hp <= 0) continue;
        let hit = Math.hypot(e.x - p.x, e.y - p.y) <= 72 + e.r;
        if (!hit) {
          for (const a of angs) {
            const card = (a === 0 || Math.abs(a - Math.PI / 2) < 1e-6);
            const wd = (card ? 40 : 30) + e.r;
            const ex = p.x + Math.cos(a) * L, ey = p.y + Math.sin(a) * L;
            const fx = p.x - Math.cos(a) * L, fy = p.y - Math.sin(a) * L;
            if (pointSegDist(e.x, e.y, p.x, p.y, ex, ey) <= wd || pointSegDist(e.x, e.y, p.x, p.y, fx, fy) <= wd) { hit = true; break; }
          }
        }
        if (hit) hurtEnemy(e, 110 + S.wave * 9, e.x, e.y, CYAN, false);
      }
      for (let i = S.eBullets.length - 1; i >= 0; i--) {
        const b = S.eBullets[i];
        if (Math.hypot(b.x - p.x, b.y - p.y) <= 190 + b.r) parryBullet(b, i);
      }
      floater(p.x, clamp(p.y - 36, 40, view.H - 20), '⚡ SHADOW CROSS', CYAN, 16);
      ring('surge', p.x, p.y, 10, 190, 0.4, CYAN);
      return true;
    }

    function useTempest() {
      if (!S || S.mode !== 'playing' || S.tempestCd > 0 || S.tempest > 0) return false;
      S.tempest = TEMPEST_DUR;
      S.tempestCd = TEMPEST_CD;
      S.tempestCount++;
      S.tempestTimer = 0;
      S.player.iframes = Math.max(S.player.iframes, TEMPEST_DUR + 0.2);
      banner('💠 MIRROR TEMPEST — 무적 난무!', false, 1400);
      sfx('mirrorTempest');
      S.flash = Math.max(S.flash, 0.35);
      S.shake = Math.max(S.shake, 14);
      return true;
    }

    function updateTempest(dt) {
      if (S.tempest <= 0) return;
      const p = S.player;
      S.tempest = Math.max(0, S.tempest - dt);
      p.iframes = Math.max(p.iframes, 0.12);
      for (let i = S.eBullets.length - 1; i >= 0; i--) {
        const b = S.eBullets[i];
        if (Math.hypot(b.x - p.x, b.y - p.y) <= 70 + b.r) parryBullet(b, i);
      }
      S.tempestTimer -= dt;
      if (S.tempestTimer <= 0 && S.tempest > 0) {
        S.tempestTimer = 0.13;
        tempestStrike();
      }
    }

    function tempestStrike() {
      const p = S.player;
      let tx, ty;
      if (S.enemies.length) {
        const arr = S.enemies.slice().sort(function (a, b) {
          return Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y);
        });
        const tgt = arr[Math.floor(Math.random() * Math.min(3, arr.length))];
        tx = tgt.x + rand(-8, 8); ty = tgt.y + rand(-8, 8);
      } else {
        const a = rand(0, TAU), rr = rand(80, 170);
        tx = p.x + Math.cos(a) * rr; ty = p.y + Math.sin(a) * rr;
      }
      tx = clamp(tx, 18, view.W - 18);
      ty = clamp(ty, 18, view.H - 18);
      const sx = p.x, sy = p.y;
      const len = Math.hypot(tx - sx, ty - sy) || 1;
      const ux = (tx - sx) / len, uy = (ty - sy) / len;
      slashSegment(sx, sy, tx, ty, { dmg: 40 + S.wave * 4, ux: ux, uy: uy, color: VIOLET });
      S.slashes.push({ type: 'slash', x1: sx, y1: sy, x2: tx, y2: ty, life: 0.22, max: 0.22, color: VIOLET, width: 14 });
      for (let k = 0; k < 6; k++) {
        S.particles.push(spark(lerp(sx, tx, k / 5), lerp(sy, ty, k / 5), k % 2 ? VIOLET : WHITE, 150));
      }
      p.x = tx; p.y = ty; p.aimX = ux; p.aimY = uy; p.aimAng = Math.atan2(uy, ux);
      S.tempestDashes++;
      sfx('tempestHit');
    }

    /* ---------------- combat updates ---------------- */
    function updateEnemies(dt) {
      const p = S.player;
      for (let i = S.enemies.length - 1; i >= 0; i--) {
        const e = S.enemies[i];
        if (!e) continue;
        e.flash = Math.max(0, e.flash - dt * 5);
        const dx = p.x - e.x, dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;

        if (e.type === 'charger') {
          if (e.state === 'chase') {
            const ang = Math.atan2(dy, dx) + Math.sin(S.time * 4 + e.seed) * 0.25;
            e.x += Math.cos(ang) * e.speed * dt;
            e.y += Math.sin(ang) * e.speed * dt;
            e.faceAng = ang;
            e.stateT -= dt;
            if (d < 215 && e.stateT <= 0) { e.state = 'windup'; e.stateT = 0.42; e.dashAim = Math.atan2(dy, dx); }
          } else if (e.state === 'windup') {
            e.stateT -= dt;
            if (e.stateT <= 0) { e.state = 'dash'; e.stateT = 0.34; }
          } else if (e.state === 'dash') {
            e.x += Math.cos(e.dashAim) * 430 * dt;
            e.y += Math.sin(e.dashAim) * 430 * dt;
            e.faceAng = e.dashAim;
            e.stateT -= dt;
            if (e.stateT <= 0) { e.state = 'chase'; e.stateT = 0.9; }
          } else {
            e.stateT -= dt;
            if (e.stateT <= 0) e.state = 'chase';
          }
        } else if (e.type === 'gunner') {
          const want = 190;
          const radial = clamp((d - want) / 70, -1, 1);
          const vx = (dx / d) * radial + (-dy / d) * e.dir * 0.85;
          const vy = (dy / d) * radial + (dx / d) * e.dir * 0.85;
          const l = Math.hypot(vx, vy) || 1;
          e.x += (vx / l) * e.speed * dt;
          e.y += (vy / l) * e.speed * dt;
          e.faceAng = Math.atan2(dy, dx);
          e.fireTimer -= dt;
          if (e.fireTimer <= 0 && d < 680) {
            if (e.alt) {
              e.alt = false;
              e.fireTimer = rand(2.5, 3.2);
              const n = clamp(6 + Math.floor(S.wave * 0.8), 7, 11);
              const off = rand(0, TAU);
              const spd = 120 + S.wave * 6;
              for (let k = 0; k < n; k++) {
                const a = off + (k / n) * TAU;
                pushEBullet(e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r, Math.cos(a) * spd, Math.sin(a) * spd, 5, 8, '#ff5c7a', 'ring');
              }
              sfx('echoShoot');
            } else {
              e.alt = true;
              e.fireTimer = rand(2.0, 2.6);
              const a = Math.atan2(dy, dx);
              const spd = 170 + S.wave * 7;
              for (const o of [-0.18, 0, 0.18]) {
                pushEBullet(e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r, Math.cos(a + o) * spd, Math.sin(a + o) * spd, 4.6, 8, '#ff9248', 'aim');
              }
              sfx('shoot');
            }
          }
        } else if (e.type === 'shield') {
          const want = 150;
          const radial = clamp((d - want) / 90, -1, 1);
          const vx = (dx / d) * radial + (-dy / d) * e.dir * 0.35;
          const vy = (dy / d) * radial + (dx / d) * e.dir * 0.35;
          const l = Math.hypot(vx, vy) || 1;
          e.x += (vx / l) * e.speed * dt;
          e.y += (vy / l) * e.speed * dt;
          const target = Math.atan2(dy, dx);
          let diff = target - e.faceAng;
          while (diff > Math.PI) diff -= TAU;
          while (diff < -Math.PI) diff += TAU;
          e.faceAng += clamp(diff, -2.3 * dt, 2.3 * dt);
          e.fireTimer -= dt;
          if (e.fireTimer <= 0 && d < 520) {
            e.fireTimer = rand(3.2, 4.0);
            const a = Math.atan2(dy, dx);
            const spd = 130 + S.wave * 5;
            for (const o of [-0.24, 0, 0.24]) {
              pushEBullet(e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r, Math.cos(a + o) * spd, Math.sin(a + o) * spd, 4.8, 8, '#c77dff', 'shieldFan');
            }
            sfx('echoShoot');
          }
        } else if (e.type === 'boss') {
          updateBoss(e, dt, d, dx, dy);
        }

        e.x = clamp(e.x, -36, view.W + 36);
        e.y = clamp(e.y, -36, view.H + 36);
        if (e.type !== 'boss' && (e.state !== 'dash' || e.type !== 'charger')) {
          if (d < e.r + p.r - 2) damagePlayer(e.dmg);
        } else if (d < e.r + p.r - 2) {
          damagePlayer(e.dmg);
        }
      }
    }

    function updateBullets(dt) {
      const p = S.player, W = view.W, H = view.H;

      /* ---- parried gold bullets ---- */
      for (let i = S.bullets.length - 1; i >= 0; i--) {
        const b = S.bullets[i];
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        if (b.life <= 0 || b.x < -40 || b.x > W + 40 || b.y < -40 || b.y > H + 40) { S.bullets.splice(i, 1); continue; }
        let removed = false;
        for (let j = S.enemies.length - 1; j >= 0; j--) {
          const e = S.enemies[j];
          if (!e || e.hp <= 0) continue;
          const rr = e.r + b.r;
          const dx = b.x - e.x, dy = b.y - e.y;
          if (dx * dx + dy * dy <= rr * rr) {
            if (b.hit && b.hit.indexOf(e) >= 0) continue;
            S.particles.push(spark(b.x, b.y, b.color, 150));
            hurtEnemy(e, b.dmg, b.x, b.y, b.color, false);
            if (b.pierce > 0) {
              b.pierce--;
              if (!b.hit) b.hit = [];
              b.hit.push(e);
            } else {
              S.bullets.splice(i, 1);
              removed = true;
            }
            break;
          }
        }
        if (removed) continue;
      }

      /* ---- enemy bullets ---- */
      for (let i = S.eBullets.length - 1; i >= 0; i--) {
        const b = S.eBullets[i];
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        if (b.life <= 0 || b.x < -40 || b.x > W + 40 || b.y < -40 || b.y > H + 40) { S.eBullets.splice(i, 1); continue; }
        const rr = p.r + b.r + 4;
        const dx = b.x - p.x, dy = b.y - p.y;
        if (dx * dx + dy * dy <= rr * rr) {
          if (p.dash || p.dashGrace > 0 || S.tempest > 0) {
            parryBullet(b, i);
          } else if (p.iframes > 0) {
            // invulnerable after damage — bullet passes through
          } else {
            damagePlayer(b.dmg);
            S.particles.push(spark(b.x, b.y, b.color, 180));
            S.eBullets.splice(i, 1);
          }
        }
      }
    }

    /* ---------------- result / reset ---------------- */
    function finishRun() {
      const pend = S.pendingResult;
      S.pendingResult = null;
      if (S.resultShown) return;
      S.resultShown = true;
      const clear = !!(pend && pend.clear);
      S.mode = clear ? 'clear' : 'over';
      input.pointer = null;

      const prevBest = loadBest();
      const isNewBest = S.score > prevBest.score;
      const best = {
        score: Math.max(prevBest.score, S.score),
        combo: Math.max(prevBest.combo, S.maxCombo),
        seals: Math.max(prevBest.seals || 0, S.seals),
        parries: Math.max(prevBest.parries || 0, S.parries)
      };
      saveBest(best);

      el.card.classList.toggle('clear', clear);
      el.rkicker.textContent = clear ? 'STAGE CLEAR' : 'RESULT';
      el.rtitle.textContent = clear ? 'STAGE CLEAR!' : 'GAME OVER';
      el.rsub.textContent = clear
        ? 'PRISM SAMURAI 격파 완료! 거울 결계로 전장을 일섬했어요. 계속 도전하면 ENDLESS 웨이브가 이어져요.'
        : '미러 블레이드가 부러졌어요. 대시로 적 탄막에 부딪혀 패리(PARRY)하고, 거울 선분을 교차시켜 결계 절단을 노려요!';
      el.rscore.textContent = fmt(S.score);
      el.rbest.textContent = fmt(best.score);
      el.rwave.textContent = pad2(S.wave);
      el.rparry.textContent = fmt(S.parries);
      el.rseals.textContent = fmt(S.seals);
      el.rcombo.textContent = fmt(S.maxCombo);
      el.rkills.textContent = fmt(S.kills);
      el.rtime.textContent = Math.round(S.time) + 's';
      el.newbest.hidden = !isNewBest;
      el.cont.hidden = !clear;
      el.retry.classList.toggle('primary', !clear);
      el.result.hidden = false;
      if (clear) sfx('clear');
    }

    function hideResult() { el.result.hidden = true; }

    function continueEndless() {
      if (S.mode !== 'clear') return;
      el.result.hidden = true;
      el.cont.hidden = true;
      S.resultShown = false;
      S.pendingResult = null;
      S.mode = 'playing';
      S.endless = true;
      S.wave = S.wave + 1;
      S.waveTime = 0;
      S.waveDur = WAVE_LEN;
      S.boss = null;
      S.bossSpawned = false;
      S.player.hp = Math.min(S.player.maxHp, S.player.hp + 35);
      S.player.iframes = 1.4;
      banner('♾ ENDLESS WAVE ' + pad2(S.wave) + ' — 계속 도전!', false, 1800);
      sfx('waveUp');
      ring('surge', S.player.x, S.player.y, 10, 220, 0.6, GOLD);
    }

    function resetRun() {
      hintHidden = false;
      for (const k in hudCache) delete hudCache[k];
      S = newState();
      el.boss.hidden = true;
      el.hint.classList.remove('hide');
      el.banner.classList.remove('show');
      el.result.hidden = true;
      el.cont.hidden = true;
      el.retry.classList.add('primary');
      el.cross.classList.remove('cooling', 'active');
      el.tempest.classList.remove('cooling', 'active');
      el.crosscd.textContent = '';
      el.tempestcd.textContent = '';
      syncMuteBtn();
      audioUnlock();
      banner('WAVE 01 — 스와이프 대시로 적을 베어라!', false, 2200);
      ring('pop', S.player.x, S.player.y, 8, 120, 0.5, CYAN);
    }

    /* ---------------- HUD ---------------- */
    function setText(node, key, val) {
      if (!node) return;
      if (hudCache[key] !== val) { hudCache[key] = val; node.textContent = val; }
    }
    function updateHud() {
      setText(el.score, 'score', fmt(S.score));
      setText(el.wave, 'wave', pad2(S.wave));
      if (S.boss) {
        setText(el.wavetime, 'wavetime', 'BOSS');
        const bw = (clamp(S.boss.hp / S.boss.maxHp, 0, 1) * 100).toFixed(1) + '%';
        if (hudCache.wavefill !== bw) { hudCache.wavefill = bw; el.wavefill.style.width = bw; }
        if (hudCache.boss !== bw) { hudCache.boss = bw; el.bossfill.style.width = bw; }
      } else {
        const remain = Math.max(0, S.waveDur - S.waveTime);
        setText(el.wavetime, 'wavetime', remain.toFixed(1) + 's');
        const fw = (clamp(S.waveTime / S.waveDur, 0, 1) * 100).toFixed(1) + '%';
        if (hudCache.wavefill !== fw) { hudCache.wavefill = fw; el.wavefill.style.width = fw; }
      }

      const hpPct = clamp(S.player.hp / S.player.maxHp, 0, 1) * 100;
      const hw = hpPct.toFixed(1) + '%';
      if (hudCache.hp !== hw) { hudCache.hp = hw; el.hpfill.style.width = hw; }
      setText(el.hptext, 'hptext', String(Math.ceil(S.player.hp)));

      setText(el.parrychip, 'parrychip', '✦ PARRY ×' + S.parries);
      if (hudCache.parryOn !== (S.parries > 0)) {
        hudCache.parryOn = S.parries > 0;
        el.parrychip.classList.toggle('on', S.parries > 0);
      }
      setText(el.sealchip, 'sealchip', '🪞 SEAL ×' + S.seals);
      if (hudCache.sealOn !== (S.seals > 0)) {
        hudCache.sealOn = S.seals > 0;
        el.sealchip.classList.toggle('on', S.seals > 0);
      }
      const mult = comboMult();
      const cc = S.combo > 0 ? 'COMBO ' + S.combo + (mult > 1 ? ' ×' + mult : '') : 'COMBO 0';
      setText(el.combochip, 'combochip', cc);
      if (hudCache.comboOn !== (S.combo > 0)) {
        hudCache.comboOn = S.combo > 0;
        el.combochip.classList.toggle('on', S.combo > 0);
      }

      const crossOn = S.crossCd > 0;
      if (hudCache.crossOn !== crossOn) { hudCache.crossOn = crossOn; el.cross.classList.toggle('cooling', crossOn); }
      if (crossOn) setText(el.crosscd, 'crosscd', String(Math.ceil(S.crossCd)));
      else if (hudCache.crosscd !== '') { hudCache.crosscd = ''; el.crosscd.textContent = ''; }

      const tempOn = S.tempest > 0;
      const tempCool = !tempOn && S.tempestCd > 0;
      if (hudCache.tempOn !== tempOn) { hudCache.tempOn = tempOn; el.tempest.classList.toggle('active', tempOn); }
      if (hudCache.tempCool !== tempCool) { hudCache.tempCool = tempCool; el.tempest.classList.toggle('cooling', tempCool); }
      if (tempOn) setText(el.tempestcd, 'tempestcd', '난무');
      else if (tempCool) setText(el.tempestcd, 'tempestcd', String(Math.ceil(S.tempestCd)));
      else if (hudCache.tempestcd !== '') { hudCache.tempestcd = ''; el.tempestcd.textContent = ''; }
    }

    /* ============================ DRAW ============================ */
    function drawWorld(c) {
      const W = view.W, H = view.H;
      for (const st of S.stars) {
        const a = 0.16 + 0.5 * st.z * (0.6 + 0.4 * Math.sin(S.t * 2 + st.tw));
        c.save();
        c.translate(st.x, st.y);
        c.rotate(st.tw + S.t * 0.3 * st.z);
        c.fillStyle = 'rgba(200,240,255,' + a.toFixed(3) + ')';
        const s = 0.9 * st.z + 0.5;
        c.fillRect(-s, -s, s * 2, s * 2);
        c.restore();
      }
      const cx = W / 2, cy = H * 0.46, base = Math.min(W, H) * 0.34;
      c.save();
      c.translate(cx, cy);
      for (let i = 0; i < 3; i++) {
        c.save();
        c.rotate(S.t * (0.05 + i * 0.022) * (i % 2 ? -1 : 1) + i * 0.5);
        c.strokeStyle = 'rgba(125,249,255,' + (0.065 + i * 0.015).toFixed(3) + ')';
        c.lineWidth = 1.2;
        const rr = base * (0.75 + i * 0.33);
        c.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * TAU;
          const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
          if (k === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.closePath(); c.stroke();
        if (i === 1) {
          c.fillStyle = 'rgba(255,255,255,0.5)';
          for (let k = 0; k < 4; k++) {
            const a = (k / 4) * TAU + S.t * 0.4;
            c.beginPath(); c.arc(Math.cos(a) * rr, Math.sin(a) * rr, 1.8, 0, TAU); c.fill();
          }
        }
        c.restore();
      }
      c.restore();
      c.strokeStyle = 'rgba(125,249,255,0.03)';
      c.lineWidth = 1;
      c.beginPath();
      for (let x = -H + ((S.t * 14) % 72); x < W + H; x += 72) { c.moveTo(x, 0); c.lineTo(x + H * 0.62, H); }
      c.stroke();
    }

    function drawSegs(c) {
      for (const s of S.segs) {
        const fade = clamp(s.life / 1.4, 0, 1);
        const born = clamp((S.t - s.born) / 0.12, 0, 1);
        const a = Math.min(fade, born);
        if (a <= 0.01) continue;
        c.save();
        c.lineCap = 'round';
        c.globalCompositeOperation = 'lighter';
        c.strokeStyle = 'rgba(125,249,255,' + (0.07 * a).toFixed(3) + ')';
        c.lineWidth = 26;
        c.beginPath(); c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); c.stroke();
        c.strokeStyle = 'rgba(125,249,255,' + (0.22 * a).toFixed(3) + ')';
        c.lineWidth = 13;
        c.beginPath(); c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); c.stroke();
        c.strokeStyle = 'rgba(170,244,255,' + (0.8 * a).toFixed(3) + ')';
        c.lineWidth = 3.2;
        c.beginPath(); c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,' + (0.95 * a).toFixed(3) + ')';
        c.lineWidth = 1.3;
        c.beginPath(); c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); c.stroke();
        // travelling shimmer dashes
        c.setLineDash([4, 16]);
        c.lineDashOffset = -S.t * 90;
        c.strokeStyle = 'rgba(255,255,255,' + (0.65 * a).toFixed(3) + ')';
        c.lineWidth = 2;
        c.beginPath(); c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); c.stroke();
        c.setLineDash([]);
        // endpoint diamonds
        c.fillStyle = 'rgba(255,255,255,' + (0.9 * a).toFixed(3) + ')';
        for (const pt of [{ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }]) {
          c.save(); c.translate(pt.x, pt.y); c.rotate(Math.PI / 4); c.fillRect(-3.2, -3.2, 6.4, 6.4); c.restore();
        }
        c.restore();
      }
    }

    function drawEnemies(c) {
      // telegraphs / auras first
      for (const e of S.enemies) {
        if (e.type === 'charger' && e.state === 'windup') {
          const k = clamp(1 - e.stateT / 0.42, 0, 1);
          c.save();
          c.strokeStyle = 'rgba(255,210,77,' + (0.2 + 0.6 * k).toFixed(3) + ')';
          c.lineWidth = 2;
          c.setLineDash([6, 6]);
          c.beginPath();
          c.moveTo(e.x, e.y);
          c.lineTo(e.x + Math.cos(e.dashAim) * 120, e.y + Math.sin(e.dashAim) * 120);
          c.stroke();
          c.setLineDash([]);
          c.strokeStyle = 'rgba(255,110,140,' + (0.5 + 0.4 * k).toFixed(3) + ')';
          c.beginPath(); c.arc(e.x, e.y, e.r + 6 + (1 - k) * 10, 0, TAU); c.stroke();
          c.restore();
        } else if (e.type === 'boss' && e.dashState === 1 && e.dashWarn !== -1) {
          const k = clamp(1 - e.dashT / 0.7, 0, 1);
          c.save();
          c.strokeStyle = 'rgba(255,210,77,' + (0.2 + 0.55 * k).toFixed(3) + ')';
          c.fillStyle = 'rgba(255,77,141,' + (0.08 + 0.16 * k).toFixed(3) + ')';
          c.lineWidth = 2 + k * 2;
          c.setLineDash([12, 8]);
          const ex = e.x + Math.cos(e.dashAim) * 800, ey = e.y + Math.sin(e.dashAim) * 800;
          c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(ex, ey); c.stroke();
          c.setLineDash([]);
          c.restore();
        }
      }
      for (const e of S.enemies) {
        if (e.type === 'boss') { drawBoss(c, e); continue; }
        const fl = e.flash > 0.2;
        c.save();
        c.translate(e.x, e.y);
        c.lineWidth = 2.2;
        if (e.type === 'charger') {
          c.rotate(e.faceAng);
          c.fillStyle = fl ? '#ffd6dd' : hexToRgba(e.color, 0.85);
          c.strokeStyle = e.color;
          c.beginPath();
          c.moveTo(e.r + 5, 0); c.lineTo(-e.r * 0.8, -e.r * 0.8); c.lineTo(-e.r * 0.3, 0); c.lineTo(-e.r * 0.8, e.r * 0.8);
          c.closePath(); c.fill(); c.stroke();
          if (e.state === 'windup') {
            c.fillStyle = '#ffd24d';
            c.beginPath(); c.arc(0, 0, 3.2, 0, TAU); c.fill();
          }
        } else if (e.type === 'gunner') {
          c.rotate(e.ang);
          c.strokeStyle = e.color;
          c.fillStyle = fl ? '#ffe2cc' : hexToRgba(e.color, 0.75);
          c.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU;
            const px = Math.cos(a) * e.r, py = Math.sin(a) * e.r;
            if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
          }
          c.closePath(); c.fill(); c.stroke();
          c.strokeStyle = 'rgba(255,240,220,0.9)';
          c.lineWidth = 1.6;
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * TAU;
            c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * (e.r - 2), Math.sin(a) * (e.r - 2)); c.stroke();
          }
        } else if (e.type === 'shield') {
          c.fillStyle = fl ? '#f1e0ff' : hexToRgba(e.color, 0.72);
          c.strokeStyle = e.color;
          c.beginPath(); c.arc(0, 0, e.r * 0.82, 0, TAU); c.fill(); c.stroke();
          c.strokeStyle = 'rgba(255,220,255,0.9)'; c.lineWidth = 1.6;
          c.beginPath(); c.rect(-e.r * 0.34, -e.r * 0.34, e.r * 0.68, e.r * 0.68); c.stroke();
          // frontal energy shield arc
          c.save();
          c.rotate(e.faceAng);
          c.strokeStyle = 'rgba(176,123,255,0.32)';
          c.lineWidth = 11;
          c.beginPath(); c.arc(0, 0, e.r + 7, -1.05, 1.05); c.stroke();
          c.strokeStyle = '#e2c8ff';
          c.lineWidth = 5;
          c.beginPath(); c.arc(0, 0, e.r + 7, -1.05, 1.05); c.stroke();
          c.strokeStyle = 'rgba(255,255,255,0.85)';
          c.lineWidth = 1.6;
          c.beginPath(); c.arc(0, 0, e.r + 7, -0.8, 0.8); c.stroke();
          c.restore();
        }
        c.restore();
        if (e.hp < e.maxHp && e.maxHp > 0) {
          const bw = Math.max(16, e.r * 2.2);
          const pct = clamp(e.hp / e.maxHp, 0, 1);
          c.save();
          c.fillStyle = 'rgba(0,0,0,0.55)';
          c.fillRect(e.x - bw / 2, e.y - e.r - 12, bw, 3);
          c.fillStyle = e.color;
          c.fillRect(e.x - bw / 2, e.y - e.r - 12, bw * pct, 3);
          c.restore();
        }
      }
    }

    function drawBoss(c, b) {
      const hue = (S.t * 70) % 360;
      c.save();
      c.translate(b.x, b.y);
      const g = c.createRadialGradient(0, 0, b.r * 0.4, 0, 0, b.r * 2.1);
      g.addColorStop(0, 'hsla(' + hue.toFixed(0) + ',100%,70%,0.3)');
      g.addColorStop(1, 'hsla(' + hue.toFixed(0) + ',100%,70%,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, b.r * 2.1, 0, TAU); c.fill();

      for (let i = 0; i < 3; i++) {
        c.save();
        c.rotate(b.ang * (i % 2 ? -1 : 1) * (0.8 + i * 0.3));
        const hcol = 'hsl(' + ((hue + i * 120) % 360).toFixed(0) + ',100%,74%)';
        const rr = b.r * (1.28 + i * 0.18);
        c.strokeStyle = 'hsla(' + ((hue + i * 120) % 360).toFixed(0) + ',100%,72%,0.22)';
        c.lineWidth = 9;
        c.beginPath(); c.arc(0, 0, rr, i * 1.2, i * 1.2 + 1.5); c.stroke();
        c.beginPath(); c.arc(0, 0, rr, i * 1.2 + Math.PI, i * 1.2 + Math.PI + 1.5); c.stroke();
        c.strokeStyle = hcol;
        c.lineWidth = 2.6;
        c.beginPath(); c.arc(0, 0, rr, i * 1.2, i * 1.2 + 1.5); c.stroke();
        c.beginPath(); c.arc(0, 0, rr, i * 1.2 + Math.PI, i * 1.2 + Math.PI + 1.5); c.stroke();
        c.restore();
      }

      c.save();
      c.rotate(b.ang * 0.4);
      c.fillStyle = b.flash > 0.2 ? '#ffffff' : '#1a0a2e';
      c.strokeStyle = ROSE; c.lineWidth = 3;
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + Math.PI / 6;
        const px = Math.cos(a) * b.r, py = Math.sin(a) * b.r;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath(); c.fill(); c.stroke();
      c.restore();

      const core = c.createRadialGradient(0, 0, 2, 0, 0, b.r * 0.62);
      core.addColorStop(0, '#ffffff');
      core.addColorStop(0.35, 'hsl(' + hue.toFixed(0) + ',100%,80%)');
      core.addColorStop(0.8, 'hsla(' + hue.toFixed(0) + ',100%,60%,0.7)');
      core.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = core;
      c.beginPath(); c.arc(0, 0, b.r * 0.62, 0, TAU); c.fill();

      // katana sheen
      c.save();
      c.rotate(b.ang * 1.6);
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.lineWidth = 2.4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(b.r * 0.55, 0); c.lineTo(b.r * 1.45, 0); c.stroke();
      c.restore();

      c.font = '900 10px "Pretendard", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillStyle = '#ffc2d9';
      c.fillText(b.stage >= 3 ? 'PRISM SAMURAI · FINAL' : 'PRISM SAMURAI', 0, -b.r - 18);
      c.restore();

      if (b.dashState === 1) {
        const k = clamp(1 - b.dashT / 0.7, 0, 1);
        c.save();
        c.strokeStyle = 'rgba(255,210,77,' + (0.25 + 0.6 * k).toFixed(3) + ')';
        c.lineWidth = 2 + k * 2.4;
        c.setLineDash([12, 8]);
        c.lineDashOffset = -S.t * 120;
        c.beginPath();
        c.moveTo(b.x, b.y);
        c.lineTo(b.x + Math.cos(b.dashAim) * 800, b.y + Math.sin(b.dashAim) * 800);
        c.stroke();
        c.setLineDash([]);
        c.restore();
      }
    }

    function drawBullets(c) {
      for (const b of S.bullets) {
        c.save();
        c.lineCap = 'round';
        c.strokeStyle = hexToRgba(b.color, 0.26);
        c.lineWidth = b.r * 2.5;
        c.beginPath();
        c.moveTo(b.x, b.y);
        c.lineTo(b.x - b.vx * 0.03, b.y - b.vy * 0.03);
        c.stroke();
        c.strokeStyle = b.color;
        c.lineWidth = b.r * 0.95;
        c.beginPath();
        c.moveTo(b.x, b.y);
        c.lineTo(b.x - b.vx * 0.03, b.y - b.vy * 0.03);
        c.stroke();
        c.restore();
        c.fillStyle = '#ffffff';
        c.beginPath(); c.arc(b.x, b.y, b.r * 0.52, 0, TAU); c.fill();
      }
      const groups = {};
      for (const b of S.eBullets) (groups[b.color] = groups[b.color] || []).push(b);
      for (const col in groups) {
        c.save();
        c.fillStyle = hexToRgba(col, 0.25);
        for (const b of groups[col]) { c.beginPath(); c.arc(b.x, b.y, b.r * 1.9, 0, TAU); c.fill(); }
        c.fillStyle = col;
        for (const b of groups[col]) { c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.fill(); }
        c.fillStyle = 'rgba(255,255,255,0.92)';
        for (const b of groups[col]) { c.beginPath(); c.arc(b.x, b.y, b.r * 0.4, 0, TAU); c.fill(); }
        c.restore();
      }
    }

    function drawSlashes(c) {
      for (const s of S.slashes) {
        const a = clamp(s.life / s.max, 0, 1);
        c.save();
        if (s.type === 'slash') {
          c.lineCap = 'round';
          c.globalCompositeOperation = 'lighter';
          c.strokeStyle = hexToRgba(s.color || CYAN, 0.2 * a);
          c.lineWidth = (s.width || 10) * 2.1 * (0.6 + 0.4 * a);
          c.beginPath(); c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); c.stroke();
          c.strokeStyle = hexToRgba(s.color || CYAN, 0.55 * a);
          c.lineWidth = (s.width || 10) * (0.6 + 0.4 * a);
          c.beginPath(); c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); c.stroke();
          c.strokeStyle = 'rgba(255,255,255,' + (0.9 * a).toFixed(3) + ')';
          c.lineWidth = Math.max(1.2, (s.width || 10) * 0.28);
          c.beginPath(); c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); c.stroke();
        } else if (s.type === 'cross') {
          const grow = 1 + (1 - a) * 0.25;
          c.lineCap = 'round';
          c.globalCompositeOperation = 'lighter';
          for (let i = 0; i < 4; i++) {
            const ang = (i / 4) * Math.PI;
            const dx = Math.cos(ang), dy = Math.sin(ang);
            const w = (i % 2 === 0) ? 16 : 9;
            const L = s.len * grow;
            c.strokeStyle = hexToRgba(CYAN, 0.16 * a);
            c.lineWidth = (w * a + 2) * 2.3;
            c.beginPath(); c.moveTo(s.x - dx * L, s.y - dy * L); c.lineTo(s.x + dx * L, s.y + dy * L); c.stroke();
            c.strokeStyle = hexToRgba(CYAN, 0.5 * a);
            c.lineWidth = w * a + 2;
            c.beginPath(); c.moveTo(s.x - dx * L, s.y - dy * L); c.lineTo(s.x + dx * L, s.y + dy * L); c.stroke();
            c.strokeStyle = 'rgba(255,255,255,' + (0.95 * a).toFixed(3) + ')';
            c.lineWidth = Math.max(1.2, w * 0.3 * a);
            c.beginPath(); c.moveTo(s.x - dx * L, s.y - dy * L); c.lineTo(s.x + dx * L, s.y + dy * L); c.stroke();
          }
        } else if (s.type === 'seal') {
          c.globalCompositeOperation = 'lighter';
          c.beginPath();
          s.pts.forEach(function (p, i) { if (i === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); });
          c.closePath();
          c.fillStyle = 'rgba(255,210,77,' + (0.18 * a).toFixed(3) + ')';
          c.fill();
          c.strokeStyle = hexToRgba(GOLD, 0.2 * a);
          c.lineWidth = (7 * a + 2) * 2.4;
          c.stroke();
          c.strokeStyle = hexToRgba(GOLD, 0.85 * a);
          c.lineWidth = 7 * a + 2;
          c.stroke();
          c.strokeStyle = 'rgba(255,255,255,' + (0.95 * a).toFixed(3) + ')';
          c.lineWidth = 2.2;
          c.stroke();
          const rr = s.r || 80;
          c.strokeStyle = 'rgba(255,255,255,' + (0.8 * a).toFixed(3) + ')';
          c.lineWidth = 5 * a + 1;
          c.beginPath(); c.moveTo(s.cx - rr, s.cy - rr * 0.7); c.lineTo(s.cx + rr, s.cy + rr * 0.7); c.stroke();
        }
        c.restore();
      }
    }

    function drawPlayer(c) {
      const p = S.player;
      if (S.mode === 'over' && !S.resultShown) return;
      if (S.tempest > 0) {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(S.t * 14);
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 3; i++) {
          c.strokeStyle = 'rgba(200,160,255,' + (0.16 - i * 0.03).toFixed(3) + ')';
          c.lineWidth = (5 - i) * 3;
          c.beginPath(); c.arc(0, 0, 58 + i * 12, i * 2.1, i * 2.1 + 1.4); c.stroke();
          c.strokeStyle = 'rgba(200,160,255,' + (0.55 - i * 0.12).toFixed(3) + ')';
          c.lineWidth = 5 - i;
          c.beginPath(); c.arc(0, 0, 58 + i * 12, i * 2.1, i * 2.1 + 1.4); c.stroke();
        }
        c.restore();
      }
      const d = p.dash;
      if (d) {
        c.save();
        c.lineCap = 'round';
        c.globalCompositeOperation = 'lighter';
        c.strokeStyle = 'rgba(125,249,255,0.12)';
        c.lineWidth = 42;
        c.beginPath(); c.moveTo(d.sx, d.sy); c.lineTo(p.x, p.y); c.stroke();
        c.strokeStyle = 'rgba(125,249,255,0.35)';
        c.lineWidth = 20;
        c.beginPath(); c.moveTo(d.sx, d.sy); c.lineTo(p.x, p.y); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.92)';
        c.lineWidth = 5;
        c.beginPath(); c.moveTo(d.sx, d.sy); c.lineTo(p.x, p.y); c.stroke();
        c.restore();
      }
      const blink = p.iframes > 0 && !p.dash && S.tempest <= 0 && Math.floor(S.t * 22) % 2 === 0;
      c.save();
      if (blink) c.globalAlpha = 0.5;
      if (kbAimActive()) {
        const ax = p.x + p.aimX * 52, ay = p.y + p.aimY * 52;
        c.save();
        c.strokeStyle = 'rgba(125,249,255,0.65)'; c.lineWidth = 2; c.setLineDash([5, 5]);
        c.beginPath(); c.moveTo(p.x + p.aimX * 20, p.y + p.aimY * 20); c.lineTo(ax, ay); c.stroke();
        c.setLineDash([]);
        c.fillStyle = 'rgba(255,255,255,0.85)';
        c.beginPath();
        c.moveTo(ax + p.aimX * 8, ay + p.aimY * 8);
        c.lineTo(ax - p.aimY * 5, ay + p.aimX * 5);
        c.lineTo(ax + p.aimY * 5, ay - p.aimX * 5);
        c.closePath(); c.fill();
        c.restore();
      }
      c.save();
      c.translate(p.x, p.y);
      c.strokeStyle = 'rgba(125,249,255,0.18)'; c.lineWidth = 8;
      c.beginPath(); c.arc(0, 0, 19, S.t * 1.5, S.t * 1.5 + 2.1); c.stroke();
      c.beginPath(); c.arc(0, 0, 19, S.t * 1.5 + Math.PI, S.t * 1.5 + Math.PI + 2.1); c.stroke();
      c.strokeStyle = 'rgba(125,249,255,0.9)'; c.lineWidth = 2.4;
      c.beginPath(); c.arc(0, 0, 19, S.t * 1.5, S.t * 1.5 + 2.1); c.stroke();
      c.beginPath(); c.arc(0, 0, 19, S.t * 1.5 + Math.PI, S.t * 1.5 + Math.PI + 2.1); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 3; i++) {
        const a = S.t * 2.6 + (i / 3) * TAU;
        c.save();
        c.translate(Math.cos(a) * 25, Math.sin(a) * 25);
        c.rotate(a);
        c.fillRect(-2.6, -2.6, 5.2, 5.2);
        c.restore();
      }
      c.rotate(p.aimAng);
      c.strokeStyle = 'rgba(125,249,255,0.3)'; c.lineWidth = 9; c.lineCap = 'round';
      c.beginPath(); c.moveTo(10, 0); c.lineTo(27, 0); c.stroke();
      c.strokeStyle = '#eaffff'; c.lineWidth = 2.6; c.lineCap = 'round';
      c.beginPath(); c.moveTo(10, 0); c.lineTo(27, 0); c.stroke();
      c.strokeStyle = 'rgba(255,210,77,0.9)'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(7, 0); c.lineTo(11, 0); c.stroke();
      c.rotate(-p.aimAng);
      c.fillStyle = p.flash > 0.3 ? '#ff9db0' : '#f2fdff';
      c.beginPath(); c.arc(0, 0, 9.5, 0, TAU); c.fill();
      c.fillStyle = CYAN;
      c.beginPath(); c.arc(0, 0, 5, 0, TAU); c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath(); c.arc(-1.8, -1.8, 2, 0, TAU); c.fill();
      c.restore();
      c.restore();
    }

    function drawSwipePreview(c) {
      const pt = input.pointer;
      if (!pt || S.mode !== 'playing') return;
      const p = S.player;
      const dx = pt.x - pt.sx, dy = pt.y - pt.sy;
      const len = Math.hypot(dx, dy);
      if (len < 14) return;
      const ux = dx / len, uy = dy / len;
      const dist = clamp(len, DASH_MIN, DASH_MAX);
      const ex = clamp(p.x + ux * dist, 16, view.W - 16), ey = clamp(p.y + uy * dist, 16, view.H - 16);
      c.save();
      c.strokeStyle = 'rgba(125,249,255,0.55)';
      c.lineWidth = 2; c.setLineDash([7, 6]);
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(ex, ey); c.stroke();
      c.setLineDash([]);
      c.fillStyle = 'rgba(125,249,255,0.22)';
      c.beginPath(); c.arc(ex, ey, 10, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.beginPath(); c.arc(ex, ey, 10, 0, TAU); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.35)';
      c.lineWidth = 3;
      c.beginPath(); c.moveTo(pt.sx, pt.sy); c.lineTo(pt.x, pt.y); c.stroke();
      c.restore();
    }

    function drawRings(c) {
      for (const r of S.rings) {
        const k = clamp(r.life / r.dur, 0, 1);
        const alpha = (1 - k) * (r.type === 'seal' ? 0.95 : 0.82);
        c.save();
        c.globalCompositeOperation = 'lighter';
        c.strokeStyle = hexToRgba(r.color, alpha * 0.22);
        c.lineWidth = r.type === 'seal' ? (9 * (1 - k) + 3) * 2.6 : (3.4 * (1 - k) + 1) * 3;
        c.beginPath(); c.arc(r.x, r.y, Math.max(1, r.r), 0, TAU); c.stroke();
        c.strokeStyle = hexToRgba(r.color, alpha);
        c.lineWidth = r.type === 'seal' ? (9 * (1 - k) + 3) : (3.4 * (1 - k) + 1);
        c.beginPath(); c.arc(r.x, r.y, Math.max(1, r.r), 0, TAU); c.stroke();
        if (r.type === 'seal') {
          c.strokeStyle = 'rgba(255,255,255,' + (alpha * 0.8).toFixed(3) + ')';
          c.lineWidth = 2;
          c.beginPath(); c.arc(r.x, r.y, Math.max(1, r.r * 0.86), 0, TAU); c.stroke();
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
          g.addColorStop(0, hexToRgba(p.color === '#ffffff' ? '#ffffff' : p.color, a));
          g.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = g;
          c.beginPath(); c.arc(p.x, p.y, p.size * 6, 0, TAU); c.fill();
        } else if (p.type === 'spark') {
          c.strokeStyle = hexToRgba(p.color, a);
          c.lineWidth = 1.8;
          c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); c.stroke();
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
        c.fillStyle = 'rgba(0,0,0,0.55)';
        c.fillText(f.text, f.x + 1.5, f.y + 2);
        c.fillStyle = f.color;
        c.fillText(f.text, f.x, f.y);
      }
      c.restore();
    }

    function draw() {
      const W = view.W, H = view.H;
      const c = ctx;
      c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#060818');
      g.addColorStop(0.5, '#0a1028');
      g.addColorStop(1, '#050716');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);

      c.save();
      if (S.shake > 0.3) c.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
      drawWorld(c);
      drawSegs(c);
      drawEnemies(c);
      drawBullets(c);
      drawSlashes(c);
      drawPlayer(c);
      drawRings(c);
      drawParticles(c);
      drawFloaters(c);
      drawSwipePreview(c);
      c.restore();

      if (S.flash > 0.02) {
        c.fillStyle = 'rgba(225,245,255,' + (S.flash * 0.42).toFixed(3) + ')';
        c.fillRect(0, 0, W, H);
      }
      if (S.sealFlash > 0.02) {
        const a = S.sealFlash * 0.22;
        const fg = c.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, Math.max(W, H) * 0.7);
        fg.addColorStop(0, 'rgba(255,210,77,' + a.toFixed(3) + ')');
        fg.addColorStop(1, 'rgba(255,210,77,0)');
        c.save();
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = fg;
        c.fillRect(0, 0, W, H);
        c.restore();
      }
      if (S.player.flash > 0.02 && S.mode === 'playing') {
        c.fillStyle = 'rgba(255,70,120,' + (S.player.flash * 0.22).toFixed(3) + ')';
        c.fillRect(0, 0, W, H);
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
      S.t += dt;

      if (S.mode === 'playing') {
        if (S.hitStop > 0) {
          S.hitStop -= dt;
        } else {
          S.time += dt;
          updateSkills(dt);
          updateTempest(dt);
          updateWaves(dt);
          updatePlayer(dt);
          updateEnemies(dt);
          updateBullets(dt);
          spawnLogic(dt);
          updateSegs(dt);
          if (S.comboTimer > 0) { S.comboTimer -= dt; if (S.comboTimer <= 0) S.combo = 0; }
        }
      }
      updateFx(dt);
      if (S.pendingResult && S.t >= S.pendingResult.at) finishRun();
      updateHud();
      draw();
    }

    /* ---------------- debug hooks (only with ?debug=1) ---------------- */
    function installDebug() {
      if (!DEBUG) return;
      window.FluxDebug = {
        dash: function (dx, dy) { return startDash(dx, dy); },
        dashTo: function (x, y) { return startDash(x - S.player.x, y - S.player.y); },
        spawn: function (type, x, y) {
          if (S.mode !== 'playing') return 0;
          const e = makeEnemy(type || 'charger',
            clamp(typeof x === 'number' ? x : view.W / 2 + rand(-60, 60), 24, view.W - 24),
            clamp(typeof y === 'number' ? y : view.H * 0.4, 70, view.H - 60));
          S.enemies.push(e);
          return S.enemies.length;
        },
        bullets: function (n, x, y, r) {
          if (S.mode !== 'playing') return 0;
          const count = Math.max(1, Math.floor(n || 8));
          const cx = typeof x === 'number' ? x : S.player.x;
          const cy = typeof y === 'number' ? y : S.player.y;
          const rad = typeof r === 'number' ? r : 28;
          for (let i = 0; i < count; i++) {
            const a = (i / count) * TAU;
            S.eBullets.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad, vx: 0, vy: 0, r: 5, dmg: 7, color: '#ff4d6d', kind: 'dbg', life: 9 });
          }
          return S.eBullets.length;
        },
        cross: function () { return useCross(); },
        tempest: function () { return useTempest(); },
        boss: function () { return forceBoss(); },
        win: function () { if (S.mode === 'playing' && S.boss) hurtEnemy(S.boss, 9999999, S.boss.x, S.boss.y, '#fff', true); },
        hurt: function (n) {
          if (S.mode === 'playing') {
            S.player.iframes = 0; S.player.dash = null; S.tempest = 0;
            damagePlayer(n == null ? 999 : n);
          }
        },
        wave: function (n) {
          if (S.mode !== 'playing') return;
          const w = clamp(Math.floor(n || 1), 1, 99);
          S.wave = w; S.waveTime = 0;
          if (w >= BOSS_WAVE && w % BOSS_WAVE === 0) forceBoss();
        },
        resetCd: function () { if (S) { S.crossCd = 0; S.tempestCd = 0; S.player.dashCd = 0; } },
        clearEnemies: function () { if (S) { S.enemies.length = 0; S.eBullets.length = 0; S.spawnTimer = 1.2; return true; } return false; },
        state: function () {
          return {
            dashes: S.dashes, segs: S.segs.length, parries: S.parries, seals: S.seals,
            crossCd: S.crossCd, tempest: S.tempest, tempestCd: S.tempestCd,
            wave: S.wave, enemies: S.enemies.length, enemyBullets: S.eBullets.length
          };
        }
      };
    }
    function uninstallDebug() {
      if (DEBUG) { try { delete window.FluxDebug; } catch (e) { window.FluxDebug = undefined; } }
    }

    /* ---------------- boot ---------------- */
    resize();
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(function () { resize(); });
      ro.observe(root);
      root._ro = ro;
    } else {
      window.addEventListener('resize', resize);
    }
    resetRun();
    installDebug();
    syncMuteBtn();
    raf = requestAnimationFrame(frame);

    return {
      getState: function () {
        if (!S) return null;
        return {
          mode: S.mode, time: +S.time.toFixed(2), wave: S.wave, waveTime: +S.waveTime.toFixed(2), waveDur: S.waveDur,
          score: S.score, hp: Math.round(S.player.hp), combo: S.combo, maxCombo: S.maxCombo, kills: S.kills,
          parries: S.parries, seals: S.seals, maxSeals: S.maxSeals, lastSealSides: S.lastSealSides, dashes: S.dashes,
          segs: S.segs.length, dashing: !!S.player.dash,
          crossCd: +Math.max(0, S.crossCd).toFixed(2), crossCount: S.crossCount,
          tempest: +Math.max(0, S.tempest).toFixed(2), tempestCd: +Math.max(0, S.tempestCd).toFixed(2),
          tempestCount: S.tempestCount, tempestDashes: S.tempestDashes,
          enemies: S.enemies.length, bullets: S.bullets.length, enemyBullets: S.eBullets.length,
          player: { x: Math.round(S.player.x), y: Math.round(S.player.y) },
          enemyList: S.enemies.slice(0, 14).map(function (e) { return { type: e.type, x: Math.round(e.x), y: Math.round(e.y), r: e.r, hp: Math.round(e.hp) }; }),
          bulletList: S.eBullets.slice(0, 24).map(function (b) { return { x: Math.round(b.x), y: Math.round(b.y), r: b.r }; }),
          boss: !!S.boss, bossHp: S.boss ? Math.round(S.boss.hp) : null, bossMaxHp: S.boss ? Math.round(S.boss.maxHp) : null,
          bossSpawned: S.bossSpawned, endless: S.endless,
          seenTypes: Object.assign({}, S.seenTypes),
          resultShown: S.resultShown
        };
      },
      destroy: function () {
        destroyed = true;
        cancelAnimationFrame(raf);
        clearTimeout(bannerTimer);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerUp);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        if (root._ro) { try { root._ro.disconnect(); } catch (e) {} }
        else window.removeEventListener('resize', resize);
        uninstallDebug();
      }
    };
  }

  /* ============================ REGISTER ============================ */
  FA.register({
    id: 'mirror-blade',
    order: 3,
    no: '03',
    badge: 'NEW',
    icon: '⚔️',
    title: 'MIRROR BLADE',
    kr: '미러 블레이드',
    sub: '스와이프 일섬 & 결계 절단 액션',
    tags: ['스와이프 대시 일섬', '탄막 패리 반사', '거울 결계 절단', '보스 PRISM SAMURAI'],
    desc: '화면을 쓱 그으면 그 방향·길이로 순간 대시하며 검기 궤적이 적을 벤다. 대시 중 적 탄막에 부딪히면 피격 대신 황금 검기로 되받아쳐(PARRY) 반사! 대시마다 바닥에 남는 거울 선분(최근 5개)이 교차해 삼각형·사각형을 만들면 결계 절단(MIRROR SEAL)으로 안의 모든 적을 일섬 처형한다. ⚡ 섀도우 크로스 · 💠 미러 템페스트, WAVE 5 보스 PRISM SAMURAI를 격파하면 STAGE CLEAR!',
    bestExtra: [{ key: 'seals', label: 'MAX SEAL' }],
    getBest: loadBest,
    mount: mount
  });
})();
