/* ============================================================================
 * FLUX ARCADE · TITLE 06 — ROUTE ARCHITECT (루트 아키텍트)
 * 실시간 미로 설계 타워디펜스 — 피하기 0%.
 *
 * 7×9 네온 그리드(상단 입구 PORTAL → 하단 방어 CORE).
 * 빈 타일에 벽/타워를 놓으면 적들의 이동 경로가 BFS 최단 경로로 즉시 재계산되어
 * 빛나는 점선으로 보인다. 길을 완전히 막는 배치는 자동 차단 + 토스트 안내.
 * 플레이어가 지그재그로 미로를 설계해 적을 먼 길로 돌릴수록 타워가 오래 때린다.
 *
 * 타워 4종:
 *   🧱 벽 블록        15G — 값싸게 길을 길게 꼬는 블록 (업그레이드 없음)
 *   ⚡ 펄스 터렛      40G — 빠른 단일 연사 (LV1→2→3: 공격력·사거리·연사↑)
 *   ❄️ 프로스트 코일  55G — 범위 내 적 이동속도 45% 감속 (+ 약한 냉기 피해)
 *   💥 노바 캐논      80G — 느리지만 광역 스플래시 폭발
 * 지은 타워를 탭하면 업그레이드(LV2·LV3) / 판매(70% 환불) 팝업.
 *
 * 웨이브 1~10 (W5 중보스 GATEKEEPER · W10 최종 보스 NEXUS OVERLORD)
 * 준비 시간 카운트다운 또는 ▶ 즉시 시작(조기 시작 보너스 골드) · 1×/2× 배속
 * W10 클리어 시 STAGE CLEAR → ♾ 계속 도전(ENDLESS)
 * 기록: localStorage 'flux.best.route-architect' { score, maxWave }.
 * ========================================================================== */
(function () {
  'use strict';
  const FA = window.FluxArcade;
  if (!FA) return;

  const TAU = Math.PI * 2;
  const COLS = 7, ROWS = 9;
  const PORTAL = { c: 3, r: 0 };
  const CORE = { c: 3, r: ROWS - 1 };
  const BEST_KEY = 'flux.best.route-architect';
  const START_GOLD = 100;
  const CORE_MAX = 20;
  const PREP_FIRST = 15;
  const PREP_NEXT = 8;
  const EARLY_RATE = 2;            // 준비 1초당 조기 시작 보너스 골드
  const FINAL_WAVE = 10;
  const MAX_LV = 3;
  const SELL_RATE = 0.7;
  const REJECT_MSG = '길을 완전히 막을 수 없어요!';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('ko-KR');

  /* ---------------- tower defs ---------------- */
  const TOWER_DEFS = {
    wall: {
      key: 'wall', name: '벽 블록', icon: '🧱', cost: 15, maxLv: 1,
      color: '#9fb4d8', desc: '값싸게 길을 길게 꼬는 블록', upgrades: [],
      lv: [{ dmg: 0, range: 0, rate: 0 }]
    },
    pulse: {
      key: 'pulse', name: '펄스 터렛', icon: '⚡', cost: 40, maxLv: MAX_LV,
      color: '#00e5ff', desc: '빠른 단일 연사', upgrades: [35, 60],
      lv: [
        { dmg: 9, range: 2.25, rate: 0.30 },
        { dmg: 15, range: 2.55, rate: 0.26 },
        { dmg: 24, range: 2.85, rate: 0.22 }
      ]
    },
    frost: {
      key: 'frost', name: '프로스트 코일', icon: '❄️', cost: 55, maxLv: MAX_LV,
      color: '#7df9ff', desc: '범위 내 적 이동속도 45% 감속', upgrades: [50, 85],
      lv: [
        { dmg: 2, range: 1.9, rate: 0.6, slow: 0.45 },
        { dmg: 4, range: 2.2, rate: 0.55, slow: 0.50 },
        { dmg: 7, range: 2.5, rate: 0.5, slow: 0.55 }
      ]
    },
    nova: {
      key: 'nova', name: '노바 캐논', icon: '💥', cost: 80, maxLv: MAX_LV,
      color: '#ff9d3d', desc: '느리지만 광역 스플래시 폭발', upgrades: [70, 120],
      lv: [
        { dmg: 30, range: 2.6, rate: 1.55, splash: 1.15 },
        { dmg: 50, range: 2.9, rate: 1.4, splash: 1.35 },
        { dmg: 80, range: 3.2, rate: 1.25, splash: 1.55 }
      ]
    }
  };
  const TOWER_KEYS = ['wall', 'pulse', 'frost', 'nova'];

  /* ---------------- enemy defs ---------------- */
  const ENEMY_TYPES = {
    drone:    { name: '드론', hp: 34, speed: 1.25, bounty: 6, score: 60, dmg: 1, r: 0.25, color: '#ff4d8d' },
    runner:   { name: '러너', hp: 26, speed: 2.05, bounty: 7, score: 70, dmg: 1, r: 0.21, color: '#ffb020' },
    brute:    { name: '브루트', hp: 130, speed: 0.78, bounty: 15, score: 150, dmg: 2, r: 0.34, color: '#b56bff' },
    miniboss: { name: '게이트 키퍼', hp: 620, speed: 0.62, bounty: 60, score: 800, dmg: 4, r: 0.44, color: '#ff2bd6', boss: true },
    boss:     { name: 'NEXUS OVERLORD', hp: 2600, speed: 0.50, bounty: 150, score: 3000, dmg: 10, r: 0.54, color: '#ff2255', boss: true }
  };

  /* ---------------- pathfinding (BFS shortest path) ---------------- */
  function idx(c, r) { return r * COLS + c; }
  function inGrid(c, r) { return c >= 0 && c < COLS && r >= 0 && r < ROWS; }

  function findPath(grid) {
    const prev = new Int32Array(COLS * ROWS).fill(-2);
    const start = idx(PORTAL.c, PORTAL.r), goal = idx(CORE.c, CORE.r);
    prev[start] = -1;
    const q = [start];
    let head = 0;
    const DR = [-1, 0, 1, 0], DC = [0, 1, 0, -1];
    while (head < q.length) {
      const cur = q[head++];
      if (cur === goal) break;
      const cr = Math.floor(cur / COLS), cc = cur % COLS;
      for (let d = 0; d < 4; d++) {
        const nc = cc + DC[d], nr = cr + DR[d];
        if (!inGrid(nc, nr)) continue;
        const ni = idx(nc, nr);
        if (prev[ni] !== -2) continue;
        if (grid[nr][nc]) continue;         // tower / wall blocks movement
        prev[ni] = cur;
        q.push(ni);
      }
    }
    if (prev[goal] === -2) return null;     // no route → placement forbidden
    const path = [];
    let cur = goal;
    while (cur !== -1) {
      path.push({ c: cur % COLS, r: Math.floor(cur / COLS) });
      cur = prev[cur];
    }
    path.reverse();
    return path;
  }

  function pathPoint(path, d) {
    const n = path.length;
    if (!n) return { x: 0, y: 0, dx: 0, dy: 1 };
    if (d <= 0) return { x: path[0].c + 0.5, y: path[0].r + 0.5, dx: 0, dy: 1 };
    const i = Math.floor(d);
    if (i >= n - 1) return { x: path[n - 1].c + 0.5, y: path[n - 1].r + 0.5, dx: 0, dy: 1 };
    const a = path[i], b = path[i + 1];
    const f = d - i;
    return {
      x: (a.c + 0.5) + (b.c - a.c) * f,
      y: (a.r + 0.5) + (b.r - a.r) * f,
      dx: b.c - a.c, dy: b.r - a.r
    };
  }

  /* ---------------- wave composition ---------------- */
  function buildWave(n) {
    const out = [];
    const add = (type, count, start, gap) => {
      for (let i = 0; i < count; i++) out.push({ t: start + i * gap, type: type });
    };
    if (n === 1) add('drone', 6, 0.2, 0.85);
    else if (n === 2) { add('drone', 8, 0.2, 0.7); add('runner', 3, 3.2, 1.1); }
    else if (n === 3) { add('drone', 6, 0.2, 0.75); add('runner', 4, 2.8, 0.85); add('brute', 2, 5.5, 1.4); }
    else if (n === 4) { add('runner', 8, 0.2, 0.55); add('drone', 4, 2.6, 0.7); add('brute', 4, 5.2, 1.1); }
    else if (n === 5) { add('miniboss', 1, 0.4, 0); add('drone', 4, 2.5, 0.8); add('runner', 2, 5.2, 0.9); }
    else if (n === 6) { add('drone', 10, 0.2, 0.6); add('runner', 5, 3.0, 0.75); add('brute', 2, 5.8, 1.3); }
    else if (n === 7) { add('runner', 8, 0.2, 0.5); add('brute', 6, 2.5, 1.0); add('drone', 4, 6.0, 0.7); }
    else if (n === 8) { add('drone', 12, 0.2, 0.5); add('runner', 6, 3.0, 0.65); add('brute', 4, 5.5, 1.0); }
    else if (n === 9) { add('brute', 5, 0.2, 0.9); add('runner', 10, 2.5, 0.55); add('drone', 8, 5.5, 0.6); }
    else if (n === 10) { add('drone', 4, 0.2, 0.7); add('brute', 2, 2.4, 1.2); add('boss', 1, 5.0, 0); add('runner', 4, 6.5, 0.7); }
    else {
      const k = n - 10;
      add('drone', 8 + k * 2, 0.2, Math.max(0.28, 0.62 - k * 0.02));
      add('runner', 4 + k, 3.0, Math.max(0.35, 0.8 - k * 0.03));
      add('brute', 2 + Math.floor(k * 0.8), 4.2, 1.0);
      if (n % 5 === 0) add('boss', 1 + Math.floor(k / 10), 6.0, 2.5);
    }
    out.sort((a, b) => a.t - b.t);
    return out;
  }

  function enemyHpFor(type, wave) {
    const base = ENEMY_TYPES[type];
    if (type === 'boss') return Math.round(base.hp * (wave > 10 ? Math.pow(1.32, wave - 10) : 1));
    if (type === 'miniboss') return Math.round(base.hp * (wave > 10 ? Math.pow(1.3, wave - 10) : 1));
    const k = wave <= 10 ? (1 + 0.15 * (wave - 1)) : (1 + 0.15 * 9) * Math.pow(1.3, wave - 10);
    return Math.round(base.hp * k);
  }

  /* ---------------- best score ---------------- */
  function loadBest() {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      if (!raw) return { score: 0, maxWave: 0 };
      const v = JSON.parse(raw);
      if (typeof v === 'number') return { score: v, maxWave: 0 };
      return { score: Number(v.score) || 0, maxWave: Number(v.maxWave) || 0 };
    } catch (e) { return { score: 0, maxWave: 0 }; }
  }
  function saveBest(b) {
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify({
        score: Math.max(0, Math.round(b.score || 0)),
        maxWave: Math.max(0, Math.round(b.maxWave || 0))
      }));
    } catch (e) {}
  }

  /* ---------------- DOM template ---------------- */
  function template() {
    return `
<div class="ra-root" id="ra-root" data-mode="menu">
  <canvas id="ra-canvas" aria-label="ROUTE ARCHITECT 게임 화면"></canvas>
  <div class="ra-ui">
    <div class="ra-top">
      <button class="ra-btn ra-back" id="ra-back" type="button" aria-label="아케이드로 돌아가기">◀ <span>ARCADE</span></button>
      <div class="ra-wave" id="ra-wave">ROUTE ARCHITECT</div>
      <div class="ra-top-right">
        <button class="ra-btn ra-speed" id="ra-speed" type="button" aria-label="배속 전환">1×</button>
        <button class="ra-btn ra-mute" id="ra-mute" type="button" aria-label="음소거 전환">🔊</button>
      </div>
    </div>
    <div class="ra-stats">
      <div class="ra-stat gold"><span>GOLD</span><b id="ra-gold">100 G</b></div>
      <div class="ra-stat score"><span>SCORE</span><b id="ra-score">0</b></div>
      <div class="ra-stat core"><span><em>CORE</em><b id="ra-hptext">20 / 20</b></span><div class="ra-hp"><i id="ra-hpfill"></i></div></div>
    </div>
    <div class="ra-phase" id="ra-phase">
      <span class="ra-status" id="ra-status">WAVE 1 준비</span>
      <button class="ra-startwave" id="ra-startwave" type="button">▶ 즉시 시작 +30G</button>
    </div>
    <div class="ra-banner" id="ra-banner" aria-live="polite"></div>
    <div class="ra-build" id="ra-build">
      <button class="ra-tower-btn sel" type="button" data-build="wall" aria-label="벽 블록 15G">
        <span class="ic">🧱</span><span class="nm">벽 블록</span><span class="cost">15G</span><span class="key">1</span>
      </button>
      <button class="ra-tower-btn" type="button" data-build="pulse" aria-label="펄스 터렛 40G">
        <span class="ic">⚡</span><span class="nm">펄스 터렛</span><span class="cost">40G</span><span class="key">2</span>
      </button>
      <button class="ra-tower-btn" type="button" data-build="frost" aria-label="프로스트 코일 55G">
        <span class="ic">❄️</span><span class="nm">프로스트</span><span class="cost">55G</span><span class="key">3</span>
      </button>
      <button class="ra-tower-btn" type="button" data-build="nova" aria-label="노바 캐논 80G">
        <span class="ic">💥</span><span class="nm">노바 캐논</span><span class="cost">80G</span><span class="key">4</span>
      </button>
    </div>
    <div class="ra-popup" id="ra-popup" hidden></div>
    <div class="ra-overlay" id="ra-overlay" hidden>
      <div class="ra-card" id="ra-card" role="dialog" aria-modal="true" aria-label="ROUTE ARCHITECT"></div>
    </div>
  </div>
</div>`;
  }

  /* ============================ MOUNT ============================ */
  function mount(stage, opts) {
    opts = opts || {};
    stage.innerHTML = template();

    const $ = (id) => document.getElementById(id);
    const root = $('ra-root');
    const canvas = $('ra-canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    const el = {
      back: $('ra-back'), wave: $('ra-wave'), speed: $('ra-speed'), mute: $('ra-mute'),
      gold: $('ra-gold'), score: $('ra-score'), hptext: $('ra-hptext'), hpfill: $('ra-hpfill'),
      phase: $('ra-phase'), status: $('ra-status'), startwave: $('ra-startwave'),
      banner: $('ra-banner'), build: $('ra-build'), popup: $('ra-popup'),
      overlay: $('ra-overlay'), card: $('ra-card')
    };
    const buildBtns = Array.from(el.build.querySelectorAll('[data-build]'));

    const view = { W: 390, H: 760, dpr: 1 };
    const board = { x: 12, y: 150, cell: 44, w: 308, h: 396 };
    const hover = { c: -1, r: -1 };
    const hudCache = Object.create(null);
    const DEBUG = /[?&]debug=1/.test(location.search);

    let S = null;
    let raf = 0, lastTs = 0, destroyed = false, bannerTimer = 0;

    /* ---------------- state ---------------- */
    function blankState() {
      const grid = [];
      for (let r = 0; r < ROWS; r++) grid.push(new Array(COLS).fill(null));
      return {
        mode: 'menu', overlay: 'menu', phase: 'prep', isEndless: false,
        wave: 1, maxWaveCleared: 0,
        gold: START_GOLD, score: 0, coreHp: CORE_MAX, coreMax: CORE_MAX,
        prepTotal: PREP_FIRST, prepLeft: PREP_FIRST,
        speed: 1, buildType: 'wall',
        grid: grid, towerList: [], path: [], pathLen: 0,
        enemies: [], spawnQueue: [], waveT: 0, waveTotal: 0, waveSpawned: 0, waveKills: 0,
        projectiles: [], particles: [], blasts: [], floaters: [],
        shots: { pulse: 0, nova: 0, frost: 0 }, novaBooms: 0,
        selected: null,
        kills: 0, time: 0, earlyBonusTotal: 0,
        shake: 0, flash: 0, pathFlash: 0, coreFlash: 0, rejectFx: null,
        newBest: false, bestBefore: 0, lastToast: '', enemySeq: 1,
        t: 0
      };
    }

    /* ---------------- audio / exit ---------------- */
    function audioMuted() { return !!(window.FluxAudio && window.FluxAudio.muted); }
    function audioToggle() { if (window.FluxAudio) return window.FluxAudio.toggle(); return false; }
    function audioUnlock() { if (window.FluxAudio && window.FluxAudio.unlock) window.FluxAudio.unlock(); }
    function sfx(name) {
      try {
        const A = window.FluxAudio;
        if (A && typeof A[name] === 'function' && !A.muted) A[name]();
      } catch (e) {}
    }
    function syncMuteBtn() {
      if (!el.mute) return;
      const m = audioMuted();
      el.mute.textContent = m ? '🔇' : '🔊';
      el.mute.classList.toggle('off', m);
    }
    function exitToArcade() {
      if (S && S.mode === 'playing') commitBest();
      if (opts.onExit) opts.onExit();
    }

    /* ---------------- banner / toast ---------------- */
    function banner(text, warn, ms) {
      el.banner.textContent = text;
      el.banner.classList.toggle('warn', !!warn);
      el.banner.classList.add('show');
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => el.banner.classList.remove('show'), ms || 1500);
    }
    function notify(text, warn, ms) {
      if (S) S.lastToast = text;
      banner(text, warn, ms || 1800);
      if (window.FluxUI && typeof window.FluxUI.toast === 'function') {
        window.FluxUI.toast(text, ms || 1800);
      }
    }

    /* ---------------- sizing / geometry ---------------- */
    function measure() {
      const rr = root.getBoundingClientRect();
      view.W = Math.max(280, Math.round(rr.width || window.innerWidth));
      view.H = Math.max(320, Math.round(rr.height || window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      view.dpr = dpr;
      canvas.width = Math.round(view.W * dpr);
      canvas.height = Math.round(view.H * dpr);
      canvas.style.width = view.W + 'px';
      canvas.style.height = view.H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const rootTop = rr.top;
      const pr = el.phase.getBoundingClientRect();
      const br = el.build.getBoundingClientRect();
      const top = Math.max(88, Math.round(pr.bottom - rootTop + 6));
      const bottom = Math.max(top + 160, Math.round(br.top - rootTop - 8));
      const availW = view.W - 12;
      const availH = Math.max(160, bottom - top);
      const cell = Math.max(18, Math.floor(Math.min(availW / COLS, availH / ROWS)));
      board.cell = cell;
      board.w = cell * COLS;
      board.h = cell * ROWS;
      board.x = Math.round((view.W - board.w) / 2);
      board.y = Math.round(top + Math.max(0, (availH - board.h) / 2));
      if (S && S.selected) positionPopup(S.selected.c, S.selected.r);
    }
    function cellCenterPx(c, r) {
      return { x: board.x + (c + 0.5) * board.cell, y: board.y + (r + 0.5) * board.cell };
    }
    function cellFromPx(x, y) {
      const c = Math.floor((x - board.x) / board.cell);
      const r = Math.floor((y - board.y) / board.cell);
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return null;
      return { c: c, r: r };
    }
    const gx2px = (gx) => board.x + gx * board.cell;
    const gy2py = (gy) => board.y + gy * board.cell;
    function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }

    /* ---------------- fx helpers ---------------- */
    function burst(x, y, color, n, sp) {
      if (!S) return;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, v = (0.4 + Math.random() * 0.8) * (sp || 1.4);
        S.particles.push({
          x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          life: 0.35 + Math.random() * 0.25, max: 0.6,
          size: 0.05 + Math.random() * 0.05, color: color
        });
      }
    }
    function floater(x, y, text, color, life) {
      if (!S) return;
      S.floaters.push({ x: x, y: y, text: text, color: color || '#fff', life: life || 0.8, max: life || 0.8 });
    }
    function blast(x, y, maxR, color, life) {
      if (!S) return;
      S.blasts.push({ x: x, y: y, r: 0.2, maxR: maxR, color: color || '#ffb020', life: life || 0.35, max: life || 0.35 });
    }

    function remapEnemies() {
      if (!S || !S.path || S.path.length < 2) return;
      const path = S.path;
      for (let k = 0; k < S.enemies.length; k++) {
        const e = S.enemies[k];
        let bestD = 1e9, bestT = 0;
        for (let i = 0; i < path.length - 1; i++) {
          const ax = path[i].c + 0.5, ay = path[i].r + 0.5;
          const dx = path[i + 1].c - path[i].c, dy = path[i + 1].r - path[i].r;
          let t = ((e.x - ax) * dx + (e.y - ay) * dy);
          t = clamp(t, 0, 1);
          const px = ax + dx * t, py = ay + dy * t;
          const dd = (e.x - px) * (e.x - px) + (e.y - py) * (e.y - py);
          if (dd < bestD) { bestD = dd; bestT = i + t; }
        }
        e.d = bestT;
        const p = pathPoint(path, e.d);
        e.x = p.x; e.y = p.y;
      }
    }

    /* ---------------- placement / popup ---------------- */
    function tryPlace(c, r, type) {
      if (!S || S.mode !== 'playing') return { ok: false, reason: 'mode' };
      type = type || S.buildType;
      const def = TOWER_DEFS[type];
      if (!def) return { ok: false, reason: 'type' };
      if (!inGrid(c, r)) return { ok: false, reason: 'bounds' };
      if ((c === PORTAL.c && r === PORTAL.r) || (c === CORE.c && r === CORE.r)) {
        notify('PORTAL / CORE 타일에는 지을 수 없어요!', true, 1400);
        sfx('raDeny');
        return { ok: false, reason: 'fixed' };
      }
      if (S.grid[r][c]) return { ok: false, reason: 'occupied' };
      if (S.gold < def.cost) {
        notify('골드가 부족해요! ' + def.name + '은(는) ' + def.cost + 'G 필요', true, 1500);
        sfx('raDeny');
        return { ok: false, reason: 'gold', need: def.cost, gold: S.gold };
      }
      // 실시간 BFS 재계산: 임시로 막아 보고 길이 없으면 거부
      S.grid[r][c] = { type: '__ghost' };
      const newPath = findPath(S.grid);
      if (!newPath) {
        S.grid[r][c] = null;
        S.rejectFx = { c: c, r: r, life: 0.65, max: 0.65 };
        S.shake = Math.max(S.shake, 8);
        notify(REJECT_MSG, true, 1900);
        sfx('raDeny');
        return { ok: false, reason: 'blocked', msg: REJECT_MSG };
      }
      const before = S.pathLen;
      const tower = {
        type: type, c: c, r: r, lv: 1, cd: 0, angle: -Math.PI / 2, invested: def.cost,
        kills: 0, totalDmg: 0, flash: 0, recoil: 0, pulse: Math.random() * TAU
      };
      S.grid[r][c] = tower;
      S.towerList.push(tower);
      S.gold -= def.cost;
      S.path = newPath;
      S.pathLen = newPath.length - 1;
      S.pathFlash = 1;
      remapEnemies();
      sfx('raBuild');
      burst(c + 0.5, r + 0.5, def.color, 10, 1.6);
      if (S.pathLen > before) {
        floater(c + 0.5, r + 0.1, '경로 +' + (S.pathLen - before) + '칸!', '#9dff4d', 0.95);
      }
      return { ok: true, type: type, c: c, r: r, cost: def.cost, pathLenBefore: before, pathLenAfter: S.pathLen };
    }

    function selectedTower() {
      if (!S || !S.selected) return null;
      return S.grid[S.selected.r][S.selected.c] || null;
    }
    function upgradeCostOf(t) {
      const def = TOWER_DEFS[t.type];
      if (!def || t.lv >= def.maxLv) return 0;
      return def.upgrades[t.lv - 1] || 0;
    }
    function sellRefundOf(t) { return Math.floor(t.invested * SELL_RATE); }

    function openPopup(c, r) {
      if (!S) return;
      const t = S.grid[r][c];
      if (!t) return;
      S.selected = { c: c, r: r };
      renderPopup();
      sfx('raUi');
    }
    function closePopup() {
      if (S) S.selected = null;
      el.popup.hidden = true;
      el.popup.innerHTML = '';
    }
    function renderPopup() {
      const t = selectedTower();
      if (!t) { closePopup(); return; }
      const def = TOWER_DEFS[t.type];
      const st = def.lv[t.lv - 1];
      const upCost = upgradeCostOf(t);
      const refund = sellRefundOf(t);
      let statLine = '';
      if (t.type === 'wall') {
        statLine = '길을 막는 벽 블록 — 업그레이드 없음';
      } else if (t.type === 'frost') {
        statLine = '감속 ' + Math.round(st.slow * 100) + '% · 범위 ' + st.range.toFixed(2) + '칸 · 공격력 ' + st.dmg;
      } else if (t.type === 'nova') {
        statLine = '공격력 ' + st.dmg + ' · 범위 ' + st.range.toFixed(2) + ' · 폭발 반경 ' + st.splash.toFixed(2) + '칸';
      } else {
        statLine = '공격력 ' + st.dmg + ' · 범위 ' + st.range.toFixed(2) + '칸 · 연사 ' + (1 / st.rate).toFixed(1) + '/초';
      }
      let upBtn = '';
      if (t.type !== 'wall') {
        if (t.lv >= def.maxLv) {
          upBtn = '<button class="ra-pop-btn up maxed" type="button" data-pop="upgrade" disabled>⭐ LV ' + def.maxLv + ' MAX</button>';
        } else {
          upBtn = '<button class="ra-pop-btn up' + (S.gold < upCost ? ' poor' : '') + '" type="button" data-pop="upgrade">⬆ 업그레이드 LV' + (t.lv + 1) + ' · ' + upCost + 'G</button>';
        }
      }
      el.popup.innerHTML = `
        <div class="ra-pop-head">
          <span class="ra-pop-ic">${def.icon}</span>
          <div class="ra-pop-title">
            <b>${def.name}</b>
            <em>LV ${t.lv}${t.type !== 'wall' && t.lv >= def.maxLv ? ' · MAX' : ''}</em>
          </div>
          <button class="ra-pop-x" type="button" data-pop="close" aria-label="닫기">✕</button>
        </div>
        <div class="ra-pop-stat">${statLine}</div>
        <div class="ra-pop-btns">
          ${upBtn}
          <button class="ra-pop-btn sell" type="button" data-pop="sell">💰 판매 +${refund}G <small>(${Math.round(SELL_RATE * 100)}% 환불)</small></button>
        </div>`;
      el.popup.hidden = false;
      positionPopup(t.c, t.r);
      el.popup.querySelectorAll('[data-pop]').forEach((b) => {
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const act = b.getAttribute('data-pop');
          if (act === 'close') { sfx('raUi'); closePopup(); }
          else if (act === 'upgrade') upgradeSelected();
          else if (act === 'sell') sellSelected();
        });
      });
    }
    function positionPopup(c, r) {
      const p = cellCenterPx(c, r);
      const pw = el.popup.offsetWidth || 236;
      const ph = el.popup.offsetHeight || 140;
      const left = clamp(p.x - pw / 2, 8, Math.max(8, view.W - pw - 8));
      const br = el.build.getBoundingClientRect();
      const rootR = root.getBoundingClientRect();
      const buildTop = br.top - rootR.top;
      let top;
      if (p.y + board.cell * 0.5 + 8 + ph < buildTop - 4) top = p.y + board.cell * 0.5 + 8;
      else top = p.y - board.cell * 0.5 - 8 - ph;
      top = clamp(top, 8, Math.max(8, view.H - ph - 8));
      el.popup.style.left = Math.round(left) + 'px';
      el.popup.style.top = Math.round(top) + 'px';
    }

    function upgradeSelected() {
      const t = selectedTower();
      if (!t || !S) return false;
      const def = TOWER_DEFS[t.type];
      if (t.lv >= def.maxLv) return false;
      const cost = upgradeCostOf(t);
      if (S.gold < cost) {
        notify('골드가 부족해요! 업그레이드 ' + cost + 'G 필요', true, 1400);
        sfx('raDeny');
        return false;
      }
      S.gold -= cost;
      t.invested += cost;
      t.lv++;
      t.flash = 1;
      sfx('raUpgrade');
      burst(t.c + 0.5, t.r + 0.5, def.color, 16, 2.2);
      blast(t.c + 0.5, t.r + 0.5, 0.9, def.color, 0.35);
      floater(t.c + 0.5, t.r + 0.05, 'LV ' + t.lv + '!', '#ffe45c', 0.9);
      renderPopup();
      return true;
    }
    function sellSelected() {
      const t = selectedTower();
      if (!t || !S) return 0;
      const refund = sellRefundOf(t);
      S.gold += refund;
      S.grid[t.r][t.c] = null;
      S.towerList = S.towerList.filter((x) => x !== t);
      const np = findPath(S.grid);
      if (np) {
        S.path = np;
        S.pathLen = np.length - 1;
        remapEnemies();
        S.pathFlash = 1;
      }
      closePopup();
      sfx('raSell');
      burst(t.c + 0.5, t.r + 0.5, '#ffd75c', 12, 1.8);
      floater(t.c + 0.5, t.r + 0.05, '+' + refund + 'G', '#ffe45c', 0.9);
      return refund;
    }

    function handleTileTap(c, r) {
      if (!S || S.mode !== 'playing') return;
      if (c === PORTAL.c && r === PORTAL.r) {
        closePopup();
        notify('PORTAL 타일에는 지을 수 없어요!', true, 1300);
        sfx('raDeny');
        return;
      }
      if (c === CORE.c && r === CORE.r) {
        closePopup();
        notify('CORE 타일은 방어 대상이라 지을 수 없어요!', true, 1500);
        sfx('raDeny');
        return;
      }
      const existing = S.grid[r][c];
      if (existing) {
        if (S.selected && S.selected.c === c && S.selected.r === r) { closePopup(); sfx('raUi'); }
        else openPopup(c, r);
        return;
      }
      closePopup();
      tryPlace(c, r, S.buildType);
    }

    /* ---------------- input ---------------- */
    function onPointerDown(e) {
      audioUnlock();
      if (typeof e.button === 'number' && e.button !== 0) return;
      if (!S || S.mode !== 'playing') return;
      const rect = canvas.getBoundingClientRect();
      const cell = cellFromPx(e.clientX - rect.left, e.clientY - rect.top);
      if (!cell) { if (S.selected) closePopup(); return; }
      handleTileTap(cell.c, cell.r);
      e.preventDefault();
    }
    function onPointerMove(e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const rect = canvas.getBoundingClientRect();
      const cell = cellFromPx(e.clientX - rect.left, e.clientY - rect.top);
      hover.c = cell ? cell.c : -1;
      hover.r = cell ? cell.r : -1;
    }
    function onPointerLeave() { hover.c = -1; hover.r = -1; }
    function onContextMenu(e) { e.preventDefault(); }

    function toggleSpeed() {
      if (!S) return 1;
      S.speed = S.speed === 1 ? 2 : 1;
      sfx('raUi');
      syncSpeedBtn();
      return S.speed;
    }
    function onKeyDown(e) {
      audioUnlock();
      const k = (e.key || '').toLowerCase();
      if (k === 'escape') {
        if (S && S.selected) { closePopup(); return; }
        exitToArcade();
        return;
      }
      if (!S) return;
      if (k === '1' || k === '2' || k === '3' || k === '4') {
        const type = TOWER_KEYS[Number(k) - 1];
        S.buildType = type;
        syncBuildButtons();
        sfx('raUi');
      } else if (k === ' ' || k === 'enter') {
        if (S.mode === 'playing' && S.phase === 'prep') { e.preventDefault(); startWaveNow(); }
      } else if (k === 't') {
        toggleSpeed();
      } else if (k === 'm') {
        audioToggle(); syncMuteBtn();
        if (window.FluxUI && window.FluxUI.paintMute) window.FluxUI.paintMute();
      } else if (k === 'r') {
        if (S.mode === 'clear' || S.mode === 'over') startRun();
      }
    }

    /* ---------------- run flow ---------------- */
    function earlyBonusNow() {
      if (!S || S.phase !== 'prep') return 0;
      return Math.max(0, Math.ceil(S.prepLeft * EARLY_RATE));
    }
    function commitBest() {
      if (!S) return null;
      const prev = loadBest();
      const newBest = S.score > prev.score;
      if (newBest) S.newBest = true;
      const best = {
        score: Math.max(prev.score, Math.round(S.score)),
        maxWave: Math.max(prev.maxWave, S.maxWaveCleared)
      };
      saveBest(best);
      return { prev: prev, best: best, newBest: newBest };
    }
    function startRun() {
      const prev = loadBest();
      S = blankState();
      S.bestBefore = prev.score;
      S.mode = 'playing';
      S.overlay = null;
      S.gold = START_GOLD;
      S.coreHp = S.coreMax = CORE_MAX;
      S.wave = 1;
      S.phase = 'prep';
      S.prepTotal = PREP_FIRST;
      S.prepLeft = PREP_FIRST;
      S.buildType = 'wall';
      S.speed = 1;
      S.path = findPath(S.grid);
      S.pathLen = S.path.length - 1;
      hideOverlay();
      closePopup();
      for (const k in hudCache) delete hudCache[k];
      syncBuildButtons();
      syncSpeedBtn();
      refreshHud();
    }
    function startEndless() {
      if (!S || S.mode !== 'clear') return false;
      S.isEndless = true;
      S.mode = 'playing';
      S.overlay = null;
      S.wave = FINAL_WAVE + 1;
      S.phase = 'prep';
      S.prepTotal = PREP_NEXT;
      S.prepLeft = PREP_NEXT;
      S.enemies.length = 0;
      S.projectiles.length = 0;
      S.spawnQueue.length = 0;
      S.waveTotal = 0;
      hideOverlay();
      closePopup();
      for (const k in hudCache) delete hudCache[k];
      sfx('raWaveClear');
      banner('♾ ENDLESS — 무한 웨이브 도전 시작!', false, 1800);
      refreshHud();
      return true;
    }
    function beginWave() {
      if (!S || S.mode !== 'playing') return;
      S.phase = 'wave';
      S.waveT = 0;
      S.spawnQueue = buildWave(S.wave);
      S.waveTotal = S.spawnQueue.length;
      S.waveSpawned = 0;
      S.waveKills = 0;
      S.prepLeft = 0;
      const hasBoss = S.spawnQueue.some((s) => s.type === 'boss');
      const hasMini = S.spawnQueue.some((s) => s.type === 'miniboss');
      if (hasBoss) {
        banner('⚠ WAVE ' + S.wave + ' — 최종 보스 NEXUS OVERLORD 출현!', true, 2400);
        sfx('raBossWarn');
      } else if (hasMini) {
        banner('⚠ WAVE ' + S.wave + ' — 중보스 GATEKEEPER 출현!', true, 2000);
        sfx('raBossWarn');
      } else {
        banner('WAVE ' + S.wave + ' 시작!', false, 1200);
        sfx('raWaveStart');
      }
      S.flash = Math.max(S.flash, 0.25);
    }
    function startWaveNow() {
      if (!S || S.mode !== 'playing' || S.phase !== 'prep') return 0;
      const bonus = earlyBonusNow();
      if (bonus > 0) {
        S.gold += bonus;
        S.earlyBonusTotal += bonus;
        floater(PORTAL.c + 0.5, PORTAL.r + 0.95, '조기 시작 +' + bonus + 'G', '#9dff4d', 1.1);
      }
      beginWave();
      return bonus;
    }
    function endWave() {
      if (!S || S.mode !== 'playing' || S.phase !== 'wave') return;
      S.maxWaveCleared = Math.max(S.maxWaveCleared, S.wave);
      const bonusGold = 25 + S.wave * 5;
      const bonusScore = 100 * S.wave;
      S.gold += bonusGold;
      S.score += bonusScore;
      floater(CORE.c + 0.5, CORE.r - 0.55, 'WAVE ' + S.wave + ' CLEAR +' + bonusGold + 'G', '#9dff4d', 1.4);
      if (!S.isEndless && S.wave >= FINAL_WAVE) {
        S.mode = 'clear';
        S.overlay = 'clear';
        commitBest();
        sfx('raClear');
        showOverlay('clear');
        return;
      }
      S.wave++;
      S.phase = 'prep';
      S.prepTotal = PREP_NEXT;
      S.prepLeft = PREP_NEXT;
      S.spawnQueue = [];
      S.projectiles.length = 0;
      sfx('raWaveClear');
      banner('WAVE ' + S.wave + (S.isEndless ? ' (ENDLESS)' : '') + ' 준비 — 미로를 다시 설계하세요!', false, 1600);
      commitBest();
    }
    function gameOver() {
      if (!S || S.mode !== 'playing') return;
      S.coreHp = 0;
      S.mode = 'over';
      S.overlay = 'over';
      commitBest();
      sfx('raGameOver');
      showOverlay('over');
    }

    function spawnEnemy(type) {
      const base = ENEMY_TYPES[type];
      if (!base) return;
      const hp = enemyHpFor(type, S.wave);
      const wf = 1 + 0.05 * (S.wave - 1);
      const sf = 1 + 0.08 * (S.wave - 1);
      const p0 = pathPoint(S.path, 0);
      S.enemies.push({
        id: S.enemySeq++, type: type,
        hp: hp, maxHp: hp,
        speed: base.speed * (1 + 0.012 * Math.min(S.wave - 1, 20)),
        bounty: Math.round(base.bounty * wf),
        score: Math.round(base.score * sf),
        dmg: base.dmg, r: base.r, color: base.color,
        boss: !!base.boss, name: base.name,
        d: 0, x: p0.x, y: p0.y, dx: 0, dy: 1,
        alive: true, hitFlash: 0, slowed: false
      });
    }

    /* ---------------- combat ---------------- */
    function damageEnemy(e, dmg, tower) {
      if (!e || !e.alive || !S) return;
      e.hp -= dmg;
      e.hitFlash = 1;
      if (tower) tower.totalDmg += dmg;
      if (e.hp <= 0) {
        e.alive = false;
        e.hp = 0;
        const i = S.enemies.indexOf(e);
        if (i >= 0) S.enemies.splice(i, 1);
        S.gold += e.bounty;
        S.score += e.score;
        S.kills++;
        S.waveKills++;
        if (tower) tower.kills++;
        floater(e.x, e.y - 0.15, '+' + e.bounty + 'G', '#ffe45c', 0.7);
        burst(e.x, e.y, e.color, e.boss ? 26 : 9, e.boss ? 3.4 : 1.7);
        if (e.boss) { blast(e.x, e.y, e.r * 3.2, e.color, 0.55); S.shake = Math.max(S.shake, 12); }
        sfx('raKill');
      }
    }

    function updateTowers(gdt) {
      for (let i = 0; i < S.towerList.length; i++) {
        const t = S.towerList[i];
        if (t.flash > 0) t.flash = Math.max(0, t.flash - gdt * 4.5);
        if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - gdt * 6);
        t.pulse += gdt * 2.2;
        if (t.type === 'wall') continue;
        const def = TOWER_DEFS[t.type];
        const st = def.lv[t.lv - 1];
        const tx = t.c + 0.5, ty = t.r + 0.5;
        t.cd -= gdt;
        if (t.type === 'frost') {
          if (t.cd <= 0) {
            t.cd = st.rate;
            let hit = false;
            const list = S.enemies.slice();
            for (let k = 0; k < list.length; k++) {
              const e = list[k];
              if (e.alive && dist2(tx, ty, e.x, e.y) <= st.range * st.range) {
                damageEnemy(e, st.dmg, t);
                hit = true;
              }
            }
            if (hit) { t.flash = 1; S.shots.frost++; sfx('raFrost'); }
          }
          continue;
        }
        if (t.cd > 0) continue;
        let target = null, bestD = -1;
        if (t.type === 'pulse') {
          for (let k = 0; k < S.enemies.length; k++) {
            const e = S.enemies[k];
            if (!e.alive) continue;
            if (dist2(tx, ty, e.x, e.y) <= st.range * st.range && e.d > bestD) { bestD = e.d; target = e; }
          }
          if (!target) continue;
          t.angle = Math.atan2(target.y - ty, target.x - tx);
          t.cd = st.rate; t.flash = 1; t.recoil = 1;
          S.projectiles.push({
            kind: 'pulse', x: tx, y: ty, target: target, tx: target.x, ty: target.y,
            dmg: st.dmg, speed: 11, color: def.color, tower: t, life: 2.5
          });
          S.shots.pulse++;
          sfx('raPulse');
        } else if (t.type === 'nova') {
          let bestCount = -1;
          for (let k = 0; k < S.enemies.length; k++) {
            const e = S.enemies[k];
            if (!e.alive) continue;
            if (dist2(tx, ty, e.x, e.y) > st.range * st.range) continue;
            let cnt = 0;
            for (let j = 0; j < S.enemies.length; j++) {
              const o = S.enemies[j];
              if (o.alive && dist2(e.x, e.y, o.x, o.y) <= st.splash * st.splash) cnt++;
            }
            if (cnt > bestCount || (cnt === bestCount && e.d > bestD)) { bestCount = cnt; bestD = e.d; target = e; }
          }
          if (!target) continue;
          t.angle = Math.atan2(target.y - ty, target.x - tx);
          t.cd = st.rate; t.flash = 1; t.recoil = 1;
          S.projectiles.push({
            kind: 'nova', x: tx, y: ty, target: target, tx: target.x, ty: target.y,
            dmg: st.dmg, splash: st.splash, speed: 7, color: def.color, tower: t, life: 3
          });
          S.shots.nova++;
          sfx('raNova');
        }
      }
    }

    function updateProjectiles(gdt) {
      for (let i = S.projectiles.length - 1; i >= 0; i--) {
        const p = S.projectiles[i];
        p.life -= gdt;
        if (p.life <= 0) { S.projectiles.splice(i, 1); continue; }
        if (p.target && p.target.alive) { p.tx = p.target.x; p.ty = p.target.y; }
        const dx = p.tx - p.x, dy = p.ty - p.y;
        const dist = Math.hypot(dx, dy);
        const stepLen = p.speed * gdt;
        if (dist <= Math.max(stepLen, 0.16)) {
          p.x = p.tx; p.y = p.ty;
          if (p.kind === 'pulse') {
            if (p.target && p.target.alive) {
              damageEnemy(p.target, p.dmg, p.tower);
              burst(p.tx, p.ty, p.color, 4, 1.2);
            }
            S.projectiles.splice(i, 1);
          } else {
            const list = S.enemies.slice();
            for (let k = 0; k < list.length; k++) {
              const e = list[k];
              if (e.alive && dist2(p.x, p.y, e.x, e.y) <= p.splash * p.splash) damageEnemy(e, p.dmg, p.tower);
            }
            blast(p.x, p.y, p.splash, '#ffb020', 0.4);
            burst(p.x, p.y, '#ffcf6a', 16, 2.4);
            S.shake = Math.max(S.shake, 5);
            S.novaBooms++;
            sfx('raNovaBoom');
            S.projectiles.splice(i, 1);
          }
        } else {
          p.x += (dx / dist) * stepLen;
          p.y += (dy / dist) * stepLen;
        }
      }
    }

    function updateEnemies(gdt) {
      for (let i = S.enemies.length - 1; i >= 0; i--) {
        const e = S.enemies[i];
        if (!e.alive) { S.enemies.splice(i, 1); continue; }
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - gdt * 5);
        // frost aura slow
        let slowMult = 1;
        for (let k = 0; k < S.towerList.length; k++) {
          const t = S.towerList[k];
          if (t.type !== 'frost') continue;
          const st = TOWER_DEFS.frost.lv[t.lv - 1];
          if (dist2(t.c + 0.5, t.r + 0.5, e.x, e.y) <= st.range * st.range) {
            slowMult = Math.min(slowMult, 1 - st.slow);
          }
        }
        e.slowed = slowMult < 0.999;
        e.d += e.speed * slowMult * gdt;
        if (e.d >= S.pathLen) {
          S.enemies.splice(i, 1);
          e.alive = false;
          S.coreHp = Math.max(0, S.coreHp - e.dmg);
          S.shake = Math.max(S.shake, 11);
          S.coreFlash = 1;
          floater(CORE.c + 0.5, CORE.r - 0.1, '-' + e.dmg, '#ff4d6d', 0.9);
          burst(CORE.c + 0.5, CORE.r + 0.5, '#ff4d6d', 12, 2);
          sfx('raHurt');
          if (S.coreHp <= 0) { gameOver(); return; }
          continue;
        }
        const pt = pathPoint(S.path, e.d);
        e.x = pt.x; e.y = pt.y; e.dx = pt.dx; e.dy = pt.dy;
      }
    }

    function updateFx(gdt) {
      S.t += gdt;
      if (S.flash > 0) S.flash = Math.max(0, S.flash - gdt * 2.2);
      if (S.pathFlash > 0) S.pathFlash = Math.max(0, S.pathFlash - gdt * 2);
      if (S.coreFlash > 0) S.coreFlash = Math.max(0, S.coreFlash - gdt * 3);
      if (S.rejectFx) { S.rejectFx.life -= gdt; if (S.rejectFx.life <= 0) S.rejectFx = null; }
      for (let i = S.particles.length - 1; i >= 0; i--) {
        const p = S.particles[i];
        p.life -= gdt;
        if (p.life <= 0) { S.particles.splice(i, 1); continue; }
        p.x += p.vx * gdt; p.y += p.vy * gdt;
        p.vx *= 0.92; p.vy = p.vy * 0.92 + 1.4 * gdt;
      }
      for (let i = S.blasts.length - 1; i >= 0; i--) {
        const b = S.blasts[i];
        b.life -= gdt;
        if (b.life <= 0) { S.blasts.splice(i, 1); continue; }
        b.r = b.maxR * (1 - Math.pow(b.life / b.max, 2));
      }
      for (let i = S.floaters.length - 1; i >= 0; i--) {
        const f = S.floaters[i];
        f.life -= gdt; f.y -= gdt * 0.7;
        if (f.life <= 0) S.floaters.splice(i, 1);
      }
    }

    function step(dt) {
      if (!S) return;
      if (S.mode === 'playing') {
        const gdt = dt * S.speed;
        S.time += gdt;
        updateFx(gdt);
        if (S.shake > 0) S.shake = Math.max(0, S.shake - gdt * 26);
        if (S.phase === 'prep') {
          S.prepLeft -= gdt;
          if (S.prepLeft <= 0) { S.prepLeft = 0; beginWave(); }
        }
        if (S.mode === 'playing' && S.phase === 'wave') {
          S.waveT += gdt;
          while (S.spawnQueue.length && S.spawnQueue[0].t <= S.waveT) {
            const sp = S.spawnQueue.shift();
            spawnEnemy(sp.type);
            S.waveSpawned++;
          }
          updateTowers(gdt);
          updateProjectiles(gdt);
          updateEnemies(gdt);
          if (S.mode === 'playing' && S.phase === 'wave' && S.spawnQueue.length === 0 && S.enemies.length === 0) {
            endWave();
          }
        }
      } else {
        updateFx(dt);
        if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 26);
      }
      refreshHud();
    }

    /* ---------------- HUD ---------------- */
    function setTxt(node, key, txt) {
      if (!node) return;
      if (hudCache[key] !== txt) { hudCache[key] = txt; node.textContent = txt; }
    }
    function syncBuildButtons() {
      if (!S) return;
      buildBtns.forEach((b) => {
        const type = b.getAttribute('data-build');
        const def = TOWER_DEFS[type];
        b.classList.toggle('sel', S.buildType === type);
        b.classList.toggle('poor', S.gold < def.cost);
      });
    }
    function syncSpeedBtn() {
      if (!S || !el.speed) return;
      const txt = S.speed + '×';
      if (hudCache.speed !== txt) {
        hudCache.speed = txt;
        el.speed.textContent = txt;
        el.speed.classList.toggle('on', S.speed > 1);
      }
    }
    function refreshHud() {
      if (!S) return;
      setTxt(el.gold, 'gold', fmt(S.gold) + ' G');
      setTxt(el.score, 'score', fmt(S.score));
      setTxt(el.hptext, 'hptext', S.coreHp + ' / ' + S.coreMax);
      const pct = Math.round(clamp(S.coreHp / S.coreMax, 0, 1) * 100) + '%';
      if (hudCache.hpfill !== pct) { hudCache.hpfill = pct; el.hpfill.style.width = pct; }
      const lowHp = S.coreHp <= S.coreMax * 0.3;
      if (hudCache.lowhp !== lowHp) { hudCache.lowhp = lowHp; el.hpfill.classList.toggle('low', lowHp); }
      let wv = 'ROUTE ARCHITECT';
      if (S.mode !== 'menu') wv = S.isEndless ? ('WAVE ' + S.wave + ' · ENDLESS') : ('WAVE ' + S.wave + ' / ' + FINAL_WAVE);
      setTxt(el.wave, 'wave', wv);
      let status = '탭하여 시작';
      let sw = '▶ 즉시 시작';
      let swOff = true;
      if (S.mode === 'clear') status = 'STAGE CLEAR!';
      else if (S.mode === 'over') status = S.isEndless ? 'CHALLENGE END' : 'CORE BREACHED';
      else if (S.mode === 'playing' && S.phase === 'prep') {
        status = 'WAVE ' + S.wave + ' 준비 · ' + Math.max(0, Math.ceil(S.prepLeft)) + '초';
        sw = '▶ 즉시 시작 +' + earlyBonusNow() + 'G';
        swOff = false;
      } else if (S.mode === 'playing') {
        const left = S.enemies.length + S.spawnQueue.length;
        status = 'WAVE ' + S.wave + ' 진행 중 · 남은 적 ' + left + ' / ' + S.waveTotal;
        swOff = true;
      }
      setTxt(el.status, 'status', status);
      setTxt(el.startwave, 'sw', sw);
      if (hudCache.swOff !== swOff) {
        hudCache.swOff = swOff;
        el.startwave.classList.toggle('off', swOff);
        el.startwave.disabled = swOff;
      }
      syncBuildButtons();
      syncSpeedBtn();
      // popup affordability live update
      if (S.selected && !el.popup.hidden) {
        const t = selectedTower();
        if (t) {
          const up = upgradeCostOf(t);
          const can = t.lv < TOWER_DEFS[t.type].maxLv && S.gold >= up;
          const key = t.type + ':' + t.lv + ':' + can;
          if (hudCache.popAff !== key) {
            hudCache.popAff = key;
            const b = el.popup.querySelector('[data-pop="upgrade"]:not(.maxed)');
            if (b) b.classList.toggle('poor', !can);
          }
        }
      }
    }

    /* ---------------- overlays ---------------- */
    function menuHtml() {
      const b = loadBest();
      const bestLine = (b.score > 0 || b.maxWave > 0)
        ? 'BEST SCORE ' + fmt(b.score) + ' · MAX WAVE ' + b.maxWave
        : '아직 기록이 없어요 — 첫 미로를 설계해 보세요!';
      const cards = TOWER_KEYS.map((k) => {
        const d = TOWER_DEFS[k];
        return '<div class="ra-tcard" style="--tc:' + d.color + '"><span class="ic">' + d.icon + '</span><b>' + d.name + '</b><em>' + d.cost + 'G</em><small>' + d.desc + '</small></div>';
      }).join('');
      return `
        <div class="ra-menu">
          <div class="ra-menu-kicker">TITLE 06 · REAL-TIME MAZE TOWER DEFENSE</div>
          <h2 class="ra-menu-title">ROUTE ARCHITECT</h2>
          <p class="ra-menu-sub">빈 타일에 벽·타워를 놓으면 적의 이동 경로가 <b>실시간 BFS</b>로 즉시 다시 그려진다 — 지그재그 미로로 적을 최대한 먼 길로 돌게 하라! <b>피하기 0%</b></p>
          <div class="ra-bestline">${bestLine}</div>
          <div class="ra-tower-grid">${cards}</div>
          <div class="ra-howto">
            <span>🗺 7×9 네온 그리드 · 상단 PORTAL → 하단 CORE</span>
            <span>🚫 길을 완전히 막는 배치는 자동 차단!</span>
            <span>🌊 총 10 웨이브 · W5 중보스 · W10 최종 보스 NEXUS OVERLORD</span>
            <span>▶ 즉시 시작 조기 보너스 골드 · 1× / 2× 배속 · ♾ ENDLESS</span>
          </div>
          <div class="ra-menu-btns">
            <button class="ra-btn-main" type="button" data-act="start">▶ 게임 시작</button>
            <button class="ra-btn-sub" type="button" data-act="exit">◀ 아케이드로</button>
          </div>
        </div>`;
    }
    function clearHtml() {
      const b = loadBest();
      return `
        <div class="ra-result">
          <div class="ra-res-kicker">STAGE CLEAR</div>
          <h2 class="ra-res-title">ALL 10 WAVES CLEARED!</h2>
          <div class="ra-res-sub">NEXUS OVERLORD 격파 — 미로 설계 성공!</div>
          ${S.newBest ? '<div class="ra-newbest show">★ NEW BEST ★</div>' : '<div class="ra-newbest">BEST ' + fmt(b.score) + '</div>'}
          <div class="ra-res-grid">
            <div><span>SCORE</span><b id="ra-r-score">${fmt(S.score)}</b></div>
            <div><span>MAX WAVE</span><b id="ra-r-wave">${S.maxWaveCleared}</b></div>
            <div><span>CORE HP</span><b id="ra-r-hp">${S.coreHp} / ${S.coreMax}</b></div>
            <div><span>처치</span><b id="ra-r-kills">${fmt(S.kills)}</b></div>
          </div>
          <div class="ra-res-btns">
            <button class="ra-btn-main" type="button" data-act="endless">♾ 계속 도전 (ENDLESS)</button>
            <button class="ra-btn-sub" type="button" data-act="retry">🔁 다시 도전</button>
            <button class="ra-btn-sub" type="button" data-act="exit">◀ 아케이드로</button>
          </div>
        </div>`;
    }
    function overHtml() {
      const b = loadBest();
      return `
        <div class="ra-result">
          <div class="ra-res-kicker">${S.isEndless ? 'CHALLENGE END' : 'GAME OVER'}</div>
          <h2 class="ra-res-title">${S.isEndless ? 'ENDLESS RUN OVER' : 'CORE BREACHED'}</h2>
          <div class="ra-res-sub">${S.isEndless ? ('WAVE ' + S.wave + '에서 방어선이 무너졌어요') : ('WAVE ' + S.wave + '에서 코어가 뚫렸어요')}</div>
          ${S.newBest ? '<div class="ra-newbest show">★ NEW BEST ★</div>' : '<div class="ra-newbest">BEST ' + fmt(b.score) + '</div>'}
          <div class="ra-res-grid">
            <div><span>SCORE</span><b id="ra-r-score">${fmt(S.score)}</b></div>
            <div><span>MAX WAVE</span><b id="ra-r-wave">${S.maxWaveCleared}</b></div>
            <div><span>도달 WAVE</span><b>${S.wave}</b></div>
            <div><span>처치</span><b>${fmt(S.kills)}</b></div>
          </div>
          <div class="ra-res-btns">
            <button class="ra-btn-main" type="button" data-act="retry">🔁 다시 도전</button>
            <button class="ra-btn-sub" type="button" data-act="exit">◀ 아케이드로</button>
          </div>
        </div>`;
    }
    function overlayHtml(kind) {
      if (kind === 'clear') return clearHtml();
      if (kind === 'over') return overHtml();
      return menuHtml();
    }
    function showOverlay(kind) {
      if (!S) return;
      el.overlay.hidden = false;
      el.card.innerHTML = overlayHtml(kind);
      el.card.scrollTop = 0;
      el.card.querySelectorAll('[data-act]').forEach((b) => {
        b.addEventListener('click', () => {
          if (window.FluxAudio && window.FluxAudio.ui) window.FluxAudio.ui();
          const act = b.getAttribute('data-act');
          if (act === 'start' || act === 'retry') startRun();
          else if (act === 'endless') startEndless();
          else if (act === 'exit') exitToArcade();
        });
      });
    }
    function hideOverlay() {
      el.overlay.hidden = true;
      el.card.innerHTML = '';
    }

    /* ---------------- drawing ---------------- */
    function rr(c, x, y, w, h, r) {
      const rad = Math.min(r, w / 2, h / 2);
      c.beginPath();
      if (c.roundRect) { c.roundRect(x, y, w, h, rad); return; }
      c.moveTo(x + rad, y);
      c.arcTo(x + w, y, x + w, y + h, rad);
      c.arcTo(x + w, y + h, x, y + h, rad);
      c.arcTo(x, y + h, x, y, rad);
      c.arcTo(x, y, x + w, y, rad);
      c.closePath();
    }

    function draw() {
      const c = ctx, W = view.W, H = view.H;
      const bg = c.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#050612');
      bg.addColorStop(0.5, '#080a22');
      bg.addColorStop(1, '#050612');
      c.fillStyle = bg;
      c.fillRect(0, 0, W, H);
      if (!S) return;
      const cx = board.x + board.w / 2, cy = board.y + board.h / 2;
      const rad = Math.max(board.w, board.h) * 0.78;
      const rg = c.createRadialGradient(cx, cy, 0, cx, cy, rad);
      rg.addColorStop(0, 'rgba(0,229,255,0.10)');
      rg.addColorStop(0.6, 'rgba(138,107,255,0.05)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = rg;
      c.fillRect(0, 0, W, H);

      c.save();
      if (S.shake > 0.3) c.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
      drawBoardBack(c);
      drawPath(c);
      drawTowers(c);
      drawSelection(c);
      drawEnemies(c);
      drawProjectiles(c);
      drawBlasts(c);
      drawParticles(c);
      drawFloaters(c);
      drawBossBar(c);
      c.restore();

      if (S.flash > 0.02) {
        c.fillStyle = 'rgba(220,245,255,' + (S.flash * 0.25).toFixed(3) + ')';
        c.fillRect(0, 0, W, H);
      }
    }

    function drawBoardBack(c) {
      const cell = board.cell;
      c.save();
      c.shadowColor = 'rgba(0,229,255,0.45)';
      c.shadowBlur = 22;
      rr(c, board.x - 5, board.y - 5, board.w + 10, board.h + 10, 14);
      c.fillStyle = 'rgba(6,8,26,0.92)';
      c.fill();
      c.restore();
      rr(c, board.x - 5, board.y - 5, board.w + 10, board.h + 10, 14);
      c.strokeStyle = 'rgba(0,229,255,0.5)';
      c.lineWidth = 1.5;
      c.stroke();

      const onPath = [];
      for (let r = 0; r < ROWS; r++) onPath.push(new Array(COLS).fill(false));
      if (S.path) for (let i = 0; i < S.path.length; i++) onPath[S.path[i].r][S.path[i].c] = true;

      for (let r = 0; r < ROWS; r++) {
        for (let cc = 0; cc < COLS; cc++) {
          const x = board.x + cc * cell, y = board.y + r * cell;
          const isPortal = cc === PORTAL.c && r === PORTAL.r;
          const isCore = cc === CORE.c && r === CORE.r;
          let fill = 'rgba(12,16,44,0.85)';
          let stroke = 'rgba(0,229,255,0.16)';
          if (isPortal) { fill = 'rgba(255,43,214,0.20)'; stroke = 'rgba(255,43,214,0.85)'; }
          else if (isCore) { fill = 'rgba(0,229,255,0.18)'; stroke = 'rgba(0,229,255,0.9)'; }
          else if (onPath[r][cc]) { fill = 'rgba(0,229,255,0.09)'; stroke = 'rgba(0,229,255,0.22)'; }
          const pad = Math.max(1.5, cell * 0.045);
          rr(c, x + pad, y + pad, cell - pad * 2, cell - pad * 2, Math.max(4, cell * 0.14));
          c.fillStyle = fill;
          c.fill();
          c.strokeStyle = stroke;
          c.lineWidth = 1;
          c.stroke();

          if (isPortal) {
            c.save();
            c.translate(x + cell / 2, y + cell / 2);
            const pulse = 0.5 + 0.5 * Math.sin(S.t * 4);
            c.strokeStyle = '#ff6ae0';
            c.lineWidth = 2;
            c.shadowColor = '#ff2bd6';
            c.shadowBlur = 12 + pulse * 8;
            c.beginPath(); c.arc(0, 0, cell * 0.30 + pulse * cell * 0.04, 0, TAU); c.stroke();
            c.beginPath(); c.arc(0, 0, cell * 0.17, 0, TAU); c.stroke();
            c.fillStyle = '#ffe1fb';
            c.font = '700 ' + Math.round(cell * 0.22) + 'px system-ui, sans-serif';
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillText('IN', 0, 1);
            c.restore();
          } else if (isCore) {
            c.save();
            c.translate(x + cell / 2, y + cell / 2);
            const pulse = 0.5 + 0.5 * Math.sin(S.t * 3.2);
            const cf = S.coreFlash || 0;
            c.strokeStyle = cf > 0.05 ? '#ff4d6d' : '#00e5ff';
            c.fillStyle = cf > 0.05 ? 'rgba(255,77,109,0.35)' : 'rgba(0,229,255,0.22)';
            c.lineWidth = 2;
            c.shadowColor = cf > 0.05 ? '#ff4d6d' : '#00e5ff';
            c.shadowBlur = 14 + pulse * 10;
            c.beginPath();
            for (let i = 0; i < 6; i++) {
              const a = Math.PI / 6 + i * Math.PI / 3;
              const px = Math.cos(a) * cell * 0.30, py = Math.sin(a) * cell * 0.30;
              if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
            }
            c.closePath();
            c.fill();
            c.stroke();
            c.fillStyle = '#eaffff';
            c.font = '900 ' + Math.round(cell * 0.22) + 'px system-ui, sans-serif';
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillText(String(S.coreHp), 0, 1);
            c.restore();
          }
        }
      }

      // hover ghost preview
      if (hover.c >= 0 && hover.r >= 0 && S.mode === 'playing' && !S.grid[hover.r][hover.c]
        && !(hover.c === PORTAL.c && hover.r === PORTAL.r) && !(hover.c === CORE.c && hover.r === CORE.r)) {
        const def = TOWER_DEFS[S.buildType];
        const x = board.x + hover.c * cell, y = board.y + hover.r * cell;
        c.save();
        rr(c, x + 2, y + 2, cell - 4, cell - 4, Math.max(4, cell * 0.14));
        c.strokeStyle = S.gold >= def.cost ? 'rgba(157,255,77,0.85)' : 'rgba(255,77,109,0.8)';
        c.lineWidth = 2;
        c.setLineDash([cell * 0.14, cell * 0.1]);
        c.stroke();
        c.setLineDash([]);
        c.globalAlpha = 0.5;
        c.font = Math.round(cell * 0.42) + 'px sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(def.icon, x + cell / 2, y + cell / 2);
        c.restore();
      }
      // rejected placement flash
      if (S.rejectFx) {
        const rx = board.x + S.rejectFx.c * cell, ry = board.y + S.rejectFx.r * cell;
        const a = S.rejectFx.life / S.rejectFx.max;
        c.save();
        c.globalAlpha = a;
        rr(c, rx + 2, ry + 2, cell - 4, cell - 4, Math.max(4, cell * 0.14));
        c.fillStyle = 'rgba(255,60,90,0.35)';
        c.fill();
        c.strokeStyle = '#ff4d6d';
        c.lineWidth = 2.5;
        c.stroke();
        c.beginPath();
        c.moveTo(rx + cell * 0.3, ry + cell * 0.3); c.lineTo(rx + cell * 0.7, ry + cell * 0.7);
        c.moveTo(rx + cell * 0.7, ry + cell * 0.3); c.lineTo(rx + cell * 0.3, ry + cell * 0.7);
        c.stroke();
        c.restore();
      }
    }

    function drawPath(c) {
      if (!S.path || S.path.length < 2) return;
      const cell = board.cell;
      const pxAt = (p) => ({ x: board.x + (p.c + 0.5) * cell, y: board.y + (p.r + 0.5) * cell });
      c.save();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      for (let i = 0; i < S.path.length; i++) {
        const p = pxAt(S.path[i]);
        if (i === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y);
      }
      c.strokeStyle = 'rgba(0,229,255,0.20)';
      c.lineWidth = cell * 0.30;
      c.stroke();
      c.beginPath();
      for (let i = 0; i < S.path.length; i++) {
        const p = pxAt(S.path[i]);
        if (i === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y);
      }
      c.setLineDash([cell * 0.16, cell * 0.20]);
      c.lineDashOffset = -(S.t * cell * 1.25) % (cell * 0.36);
      c.strokeStyle = S.pathFlash > 0.05 ? '#ffffff' : '#8ff6ff';
      c.shadowColor = '#00e5ff';
      c.shadowBlur = 12 + S.pathFlash * 16;
      c.lineWidth = Math.max(2.5, cell * 0.10);
      c.stroke();
      c.setLineDash([]);
      c.restore();
    }

    function drawTowers(c) {
      const cell = board.cell;
      for (let i = 0; i < S.towerList.length; i++) {
        const t = S.towerList[i];
        const def = TOWER_DEFS[t.type];
        const x = board.x + t.c * cell, y = board.y + t.r * cell;
        const cx = x + cell / 2, cy = y + cell / 2;
        const inset = cell * 0.09;
        c.save();
        if (t.type === 'frost') {
          const st = def.lv[t.lv - 1];
          c.save();
          c.beginPath();
          c.arc(cx, cy, st.range * cell, 0, TAU);
          c.fillStyle = 'rgba(125,249,255,0.055)';
          c.fill();
          c.strokeStyle = 'rgba(125,249,255,0.22)';
          c.lineWidth = 1;
          c.setLineDash([cell * 0.12, cell * 0.14]);
          c.lineDashOffset = -S.t * 8;
          c.stroke();
          c.restore();
        }
        if (t.type === 'wall') {
          rr(c, x + inset, y + inset, cell - inset * 2, cell - inset * 2, cell * 0.12);
          const g = c.createLinearGradient(x, y, x + cell, y + cell);
          g.addColorStop(0, '#3a4a72');
          g.addColorStop(1, '#1a2444');
          c.fillStyle = g;
          c.fill();
          c.strokeStyle = '#9fb4d8';
          c.lineWidth = 1.5;
          c.stroke();
          c.save();
          rr(c, x + inset, y + inset, cell - inset * 2, cell - inset * 2, cell * 0.12);
          c.clip();
          c.strokeStyle = 'rgba(159,180,216,0.35)';
          c.lineWidth = 1;
          for (let k = -cell; k < cell * 2; k += cell * 0.22) {
            c.beginPath();
            c.moveTo(x + k, y + inset);
            c.lineTo(x + k + cell, y + cell - inset);
            c.stroke();
          }
          c.restore();
        } else {
          rr(c, x + inset, y + inset, cell - inset * 2, cell - inset * 2, cell * 0.16);
          c.fillStyle = 'rgba(10,14,40,0.95)';
          c.fill();
          c.strokeStyle = def.color;
          c.lineWidth = 1.6;
          c.shadowColor = def.color;
          c.shadowBlur = 8 + (t.flash > 0 ? t.flash * 12 : 0);
          c.stroke();
          c.shadowBlur = 0;
          if (t.type === 'pulse' || t.type === 'nova') {
            const len = cell * (0.30 - t.recoil * 0.12);
            c.save();
            c.translate(cx, cy);
            c.rotate(t.angle);
            c.fillStyle = def.color;
            c.shadowColor = def.color;
            c.shadowBlur = 8;
            rr(c, cell * 0.04, -cell * 0.055, len, cell * 0.11, cell * 0.05);
            c.fill();
            c.restore();
          }
          c.font = Math.round(cell * 0.40) + 'px sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(def.icon, cx, cy + 1);
          if (t.flash > 0.05) {
            c.save();
            c.globalAlpha = t.flash * 0.7;
            c.strokeStyle = def.color;
            c.lineWidth = 2;
            c.beginPath();
            c.arc(cx, cy, cell * (0.30 + (1 - t.flash) * 0.18), 0, TAU);
            c.stroke();
            c.restore();
          }
          if (t.lv > 1) {
            for (let k = 0; k < t.lv; k++) {
              const px = cx + (k - (t.lv - 1) / 2) * cell * 0.14;
              const py = y + cell - inset - cell * 0.11;
              c.beginPath();
              c.arc(px, py, cell * 0.045, 0, TAU);
              c.fillStyle = '#ffe45c';
              c.fill();
            }
          }
        }
        c.restore();
      }
    }

    function drawSelection(c) {
      const t = selectedTower();
      if (!t) return;
      const cell = board.cell;
      const def = TOWER_DEFS[t.type];
      const cx = board.x + (t.c + 0.5) * cell, cy = board.y + (t.r + 0.5) * cell;
      const st = def.lv[t.lv - 1];
      c.save();
      if (t.type !== 'wall' && st.range > 0) {
        c.beginPath();
        c.arc(cx, cy, st.range * cell, 0, TAU);
        c.fillStyle = 'rgba(255,228,92,0.07)';
        c.fill();
        c.strokeStyle = 'rgba(255,228,92,0.65)';
        c.lineWidth = 1.5;
        c.setLineDash([cell * 0.14, cell * 0.12]);
        c.lineDashOffset = -S.t * 10;
        c.stroke();
        c.setLineDash([]);
      }
      const x = board.x + t.c * cell, y = board.y + t.r * cell;
      const m = 2, L = cell * 0.24;
      c.strokeStyle = '#ffe45c';
      c.lineWidth = 2.5;
      c.shadowColor = '#ffe45c';
      c.shadowBlur = 8;
      const corners = [
        [x + m, y + m, 1, 1], [x + cell - m, y + m, -1, 1],
        [x + m, y + cell - m, 1, -1], [x + cell - m, y + cell - m, -1, -1]
      ];
      for (let i = 0; i < corners.length; i++) {
        const px = corners[i][0], py = corners[i][1], sx = corners[i][2], sy = corners[i][3];
        c.beginPath();
        c.moveTo(px + L * sx, py);
        c.lineTo(px, py);
        c.lineTo(px, py + L * sy);
        c.stroke();
      }
      c.restore();
    }

    function drawEnemies(c) {
      const cell = board.cell;
      for (let i = 0; i < S.enemies.length; i++) {
        const e = S.enemies[i];
        const px = board.x + e.x * cell, py = board.y + e.y * cell;
        const R = e.r * cell;
        c.save();
        c.shadowColor = e.color;
        c.shadowBlur = e.boss ? 22 : 10;
        const g = c.createRadialGradient(px - R * 0.3, py - R * 0.3, R * 0.1, px, py, R);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.35, e.color);
        g.addColorStop(1, 'rgba(20,0,30,0.9)');
        c.fillStyle = g;
        c.save();
        if (e.type === 'runner') {
          const ang = Math.atan2(e.dy || 0, e.dx || 1) + Math.PI / 2;
          c.translate(px, py);
          c.rotate(ang);
          c.beginPath();
          c.moveTo(0, -R * 1.2);
          c.lineTo(R, R);
          c.lineTo(-R, R);
          c.closePath();
        } else if (e.type === 'brute' || e.boss) {
          const sides = e.type === 'boss' ? 8 : 6;
          c.beginPath();
          for (let k = 0; k < sides; k++) {
            const a = (k / sides) * TAU + S.t * (e.type === 'boss' ? 0.6 : 0.3);
            const rr2 = R * (e.type === 'boss' ? 1.08 + 0.05 * Math.sin(S.t * 4) : 1.0);
            const qx = px + Math.cos(a) * rr2, qy = py + Math.sin(a) * rr2;
            if (k === 0) c.moveTo(qx, qy); else c.lineTo(qx, qy);
          }
          c.closePath();
        } else {
          c.beginPath();
          c.arc(px, py, R, 0, TAU);
        }
        c.fill();
        if (e.hitFlash > 0.05) {
          c.fillStyle = 'rgba(255,255,255,' + (e.hitFlash * 0.7).toFixed(3) + ')';
          c.fill();
        }
        c.shadowBlur = 0;
        c.strokeStyle = e.slowed ? '#7df9ff' : (e.hitFlash > 0.05 ? '#ffffff' : 'rgba(255,255,255,0.55)');
        c.lineWidth = e.slowed ? 2.2 : 1.2;
        c.stroke();
        c.restore();
        if (e.slowed) {
          c.save();
          c.strokeStyle = 'rgba(125,249,255,0.6)';
          c.lineWidth = 1.5;
          c.beginPath();
          c.arc(px, py, R + 3, 0, TAU);
          c.stroke();
          c.restore();
        }
        c.restore();
        if (!e.boss) {
          const bw = cell * 0.62, bh = Math.max(3, cell * 0.075);
          const bx = px - bw / 2, by = py - R - bh - 3;
          c.fillStyle = 'rgba(0,0,0,0.55)';
          c.fillRect(bx, by, bw, bh);
          const f = clamp(e.hp / e.maxHp, 0, 1);
          c.fillStyle = f > 0.5 ? '#9dff4d' : f > 0.25 ? '#ffb020' : '#ff4d6d';
          c.fillRect(bx, by, bw * f, bh);
        }
      }
    }

    function drawProjectiles(c) {
      const cell = board.cell;
      for (let i = 0; i < S.projectiles.length; i++) {
        const p = S.projectiles[i];
        const px = board.x + p.x * cell, py = board.y + p.y * cell;
        c.save();
        c.shadowColor = p.color;
        c.shadowBlur = 12;
        if (p.kind === 'pulse') {
          const dx = p.tx - p.x, dy = p.ty - p.y;
          const len = Math.hypot(dx, dy) || 1;
          c.strokeStyle = p.color;
          c.lineWidth = Math.max(2, cell * 0.07);
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(px, py);
          c.lineTo(px - (dx / len) * cell * 0.30, py - (dy / len) * cell * 0.30);
          c.stroke();
          c.fillStyle = '#ffffff';
          c.beginPath();
          c.arc(px, py, Math.max(2, cell * 0.06), 0, TAU);
          c.fill();
        } else {
          c.fillStyle = p.color;
          c.beginPath();
          c.arc(px, py, Math.max(3.5, cell * 0.13), 0, TAU);
          c.fill();
          c.fillStyle = '#fff3cf';
          c.beginPath();
          c.arc(px, py, Math.max(1.5, cell * 0.05), 0, TAU);
          c.fill();
        }
        c.restore();
      }
    }
    function drawBlasts(c) {
      const cell = board.cell;
      for (let i = 0; i < S.blasts.length; i++) {
        const b = S.blasts[i];
        const px = board.x + b.x * cell, py = board.y + b.y * cell;
        const a = clamp(b.life / b.max, 0, 1);
        c.save();
        c.globalAlpha = a * 0.9;
        c.strokeStyle = b.color;
        c.lineWidth = Math.max(2, cell * 0.09) * a + 1;
        c.shadowColor = b.color;
        c.shadowBlur = 14;
        c.beginPath();
        c.arc(px, py, b.r * cell, 0, TAU);
        c.stroke();
        c.globalAlpha = a * 0.25;
        c.fillStyle = b.color;
        c.beginPath();
        c.arc(px, py, b.r * cell, 0, TAU);
        c.fill();
        c.restore();
      }
    }
    function drawParticles(c) {
      const cell = board.cell;
      for (let i = 0; i < S.particles.length; i++) {
        const p = S.particles[i];
        const px = board.x + p.x * cell, py = board.y + p.y * cell;
        c.globalAlpha = clamp(p.life / p.max, 0, 1);
        c.fillStyle = p.color;
        c.beginPath();
        c.arc(px, py, p.size * cell, 0, TAU);
        c.fill();
      }
      c.globalAlpha = 1;
    }
    function drawFloaters(c) {
      const cell = board.cell;
      for (let i = 0; i < S.floaters.length; i++) {
        const f = S.floaters[i];
        const px = board.x + f.x * cell, py = board.y + f.y * cell;
        const a = clamp(f.life / f.max, 0, 1);
        c.save();
        c.globalAlpha = Math.min(1, a * 1.6);
        c.font = '900 ' + Math.round(Math.max(11, cell * 0.30)) + 'px "Pretendard", system-ui, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.lineWidth = 3;
        c.strokeStyle = 'rgba(4,6,18,0.85)';
        c.strokeText(f.text, px, py);
        c.fillStyle = f.color;
        c.fillText(f.text, px, py);
        c.restore();
      }
    }
    function drawBossBar(c) {
      let boss = null;
      for (let i = 0; i < S.enemies.length; i++) {
        if (S.enemies[i].boss) { boss = S.enemies[i]; break; }
      }
      if (!boss) return;
      const cell = board.cell;
      const pad = 8;
      const x = board.x + pad, y = board.y + 4, w = board.w - pad * 2, h = Math.max(7, cell * 0.13);
      c.save();
      c.fillStyle = 'rgba(4,6,18,0.82)';
      rr(c, x - 3, y - 2, w + 6, h + 22, 6);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.14)';
      rr(c, x, y + 12, w, h, h / 2);
      c.fill();
      const f = clamp(boss.hp / boss.maxHp, 0, 1);
      const g = c.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, '#ff2255');
      g.addColorStop(1, '#ffb020');
      c.fillStyle = g;
      c.shadowColor = '#ff2255';
      c.shadowBlur = 10;
      rr(c, x, y + 12, Math.max(h, w * f), h, h / 2);
      c.fill();
      c.shadowBlur = 0;
      c.fillStyle = '#ffe1f0';
      c.font = '800 ' + Math.round(Math.max(9, cell * 0.19)) + 'px system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(boss.name + '  ' + fmt(Math.ceil(boss.hp)) + ' / ' + fmt(boss.maxHp), board.x + board.w / 2, y + 6);
      c.restore();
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
      const sel = selectedTower();
      const gridOut = [];
      for (let r = 0; r < ROWS; r++) {
        let row = '';
        for (let cc = 0; cc < COLS; cc++) {
          const t = S.grid[r][cc];
          row += t ? (t.type === 'wall' ? '#' : t.type === 'pulse' ? 'P' : t.type === 'frost' ? 'F' : 'N') : '.';
        }
        gridOut.push(row);
      }
      return {
        mode: S.mode, overlay: el.overlay.hidden ? null : S.overlay,
        phase: S.phase, wave: S.wave, isEndless: S.isEndless,
        waveTotal: S.waveTotal, waveSpawned: S.waveSpawned, waveKills: S.waveKills,
        gold: S.gold, score: S.score, coreHp: S.coreHp, coreMax: S.coreMax,
        speed: S.speed, buildType: S.buildType,
        prepLeft: +S.prepLeft.toFixed(2), prepTotal: S.prepTotal, earlyBonus: earlyBonusNow(),
        pathLen: S.pathLen, path: S.path.map((p) => [p.c, p.r]),
        grid: gridOut,
        towers: S.towerList.map((t) => ({
          c: t.c, r: t.r, type: t.type, lv: t.lv, invested: t.invested, kills: t.kills,
          dmg: Math.round(t.totalDmg), sellRefund: sellRefundOf(t), upgradeCost: upgradeCostOf(t)
        })),
        enemies: S.enemies.map((e) => ({
          id: e.id, type: e.type, hp: Math.round(e.hp), maxHp: e.maxHp, d: +e.d.toFixed(2),
          x: +e.x.toFixed(2), y: +e.y.toFixed(2), slowed: e.slowed, boss: e.boss
        })),
        enemyCount: S.enemies.length, queueLeft: S.spawnQueue.length,
        projectileKinds: S.projectiles.map((p) => p.kind),
        shots: { pulse: S.shots.pulse, nova: S.shots.nova, frost: S.shots.frost }, novaBooms: S.novaBooms,
        popup: sel && S.selected ? {
          c: sel.c, r: sel.r, type: sel.type, lv: sel.lv,
          upgradeCost: upgradeCostOf(sel), sellRefund: sellRefundOf(sel),
          maxLv: TOWER_DEFS[sel.type].maxLv,
          canUpgrade: sel.lv < TOWER_DEFS[sel.type].maxLv && S.gold >= upgradeCostOf(sel)
        } : null,
        popupVisible: !el.popup.hidden,
        board: { x: board.x, y: board.y, cell: board.cell, w: board.w, h: board.h, cols: COLS, rows: ROWS },
        portal: { c: PORTAL.c, r: PORTAL.r }, core: { c: CORE.c, r: CORE.r },
        maxWaveCleared: S.maxWaveCleared, kills: S.kills,
        time: +S.time.toFixed(2), earlyBonusTotal: S.earlyBonusTotal,
        newBest: S.newBest, best: loadBest(), lastToast: S.lastToast,
        toastText: (document.getElementById('toast') || {}).textContent || '',
        popupText: el.popup.hidden ? '' : el.popup.innerText,
        overlayText: el.overlay.hidden ? '' : el.card.innerText
      };
    }

    /* ---------------- debug hooks (only with ?debug=1) ---------------- */
    function installDebug() {
      if (!DEBUG) return;
      window.FluxDebug = {
        menu: function () { if (!S) return null; S.mode = 'menu'; S.overlay = 'menu'; showOverlay('menu'); return S.mode; },
        start: function () { startRun(); return true; },
        state: function () { return getStateInternal(); },
        select: function (type) { if (S && TOWER_DEFS[type]) { S.buildType = type; syncBuildButtons(); return true; } return false; },
        cellPx: function (c, r) { const p = cellCenterPx(c, r); return { x: Math.round(p.x), y: Math.round(p.y) }; },
        tapCell: function (c, r) { handleTileTap(c, r); return getStateInternal(); },
        place: function (c, r, type) { if (!S) return null; if (type && TOWER_DEFS[type]) S.buildType = type; return tryPlace(c, r, type || S.buildType); },
        simulatePlace: function (c, r) {
          if (!S || !inGrid(c, r)) return null;
          if (S.grid[r][c]) return { ok: false, reason: 'occupied' };
          const was = S.grid[r][c];
          S.grid[r][c] = { type: '__sim' };
          const np = findPath(S.grid);
          S.grid[r][c] = was;
          return { ok: !!np, blocked: !np, pathLenBefore: S.pathLen, pathLenAfter: np ? np.length - 1 : -1 };
        },
        upgrade: function () { return upgradeSelected(); },
        sell: function () { return sellSelected(); },
        closePopup: function () { closePopup(); return true; },
        startWave: function () { return startWaveNow(); },
        setSpeed: function (n) { if (!S) return 1; S.speed = Number(n) === 2 ? 2 : 1; syncSpeedBtn(); return S.speed; },
        toggleSpeed: function () { return toggleSpeed(); },
        addGold: function (n) { if (!S) return 0; S.gold = Math.max(0, S.gold + (Number(n) || 0)); return S.gold; },
        setPrep: function (sec) { if (!S) return 0; S.prepLeft = Math.max(0.01, Number(sec) || 0.01); S.prepTotal = Math.max(S.prepTotal, S.prepLeft); return S.prepLeft; },
        jumpWave: function (n) {
          if (!S || S.mode !== 'playing') return false;
          S.wave = Math.max(1, Math.floor(Number(n) || 1));
          S.phase = 'prep';
          S.prepTotal = PREP_NEXT;
          S.prepLeft = PREP_NEXT;
          S.enemies.length = 0;
          S.projectiles.length = 0;
          S.spawnQueue.length = 0;
          S.waveTotal = 0; S.waveSpawned = 0; S.waveKills = 0;
          return S.wave;
        },
        finishWave: function () {
          if (!S || S.mode !== 'playing' || S.phase !== 'wave') return false;
          S.spawnQueue.length = 0;
          const list = S.enemies.slice();
          for (let i = 0; i < list.length; i++) damageEnemy(list[i], 999999, null);
          S.enemies.length = 0;
          S.projectiles.length = 0;
          if (S.mode === 'playing' && S.phase === 'wave') endWave();
          return true;
        },
        killAll: function () {
          if (!S) return 0;
          const list = S.enemies.slice();
          for (let i = 0; i < list.length; i++) damageEnemy(list[i], 999999, null);
          return list.length;
        },
        hurtCore: function (n) {
          if (!S || S.mode !== 'playing') return 0;
          S.coreHp = Math.max(0, S.coreHp - Math.max(0, Number(n) || 0));
          S.coreFlash = 1;
          if (S.coreHp <= 0) gameOver();
          return S.coreHp;
        },
        endless: function () { startEndless(); return S ? S.mode : null; },
        retry: function () { startRun(); return true; },
        exit: function () { exitToArcade(); return true; },
        path: function () { return S ? S.path.map((p) => [p.c, p.r]) : []; }
      };
    }
    function uninstallDebug() {
      if (DEBUG) { try { delete window.FluxDebug; } catch (e) { window.FluxDebug = undefined; } }
    }

    /* ---------------- events & boot ---------------- */
    el.back.addEventListener('click', () => { sfx('raUi'); exitToArcade(); });
    el.mute.addEventListener('click', () => {
      audioToggle();
      syncMuteBtn();
      if (window.FluxUI && window.FluxUI.paintMute) window.FluxUI.paintMute();
    });
    el.speed.addEventListener('click', () => { toggleSpeed(); });
    el.startwave.addEventListener('click', () => {
      if (S && S.mode === 'playing' && S.phase === 'prep') { sfx('raUi'); startWaveNow(); }
    });
    buildBtns.forEach((b) => {
      b.addEventListener('click', () => {
        if (!S) return;
        S.buildType = b.getAttribute('data-build');
        sfx('raUi');
        syncBuildButtons();
      });
    });
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);

    S = blankState();
    S.path = findPath(S.grid);
    S.pathLen = S.path.length - 1;

    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => measure());
      ro.observe(root);
      root._ro = ro;
    } else {
      window.addEventListener('resize', measure);
    }
    syncMuteBtn();
    measure();
    showOverlay('menu');
    installDebug();
    refreshHud();
    raf = requestAnimationFrame(frame);

    return {
      getState: getStateInternal,
      destroy: function () {
        destroyed = true;
        cancelAnimationFrame(raf);
        clearTimeout(bannerTimer);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerleave', onPointerLeave);
        canvas.removeEventListener('contextmenu', onContextMenu);
        window.removeEventListener('keydown', onKeyDown);
        if (root._ro) { try { root._ro.disconnect(); } catch (e) {} }
        else window.removeEventListener('resize', measure);
        uninstallDebug();
      }
    };
  }

  /* ============================ REGISTER ============================ */
  FA.register({
    id: 'route-architect',
    order: 6,
    no: '06',
    badge: 'NEW',
    icon: '🏰',
    title: 'ROUTE ARCHITECT',
    kr: '루트 아키텍트',
    sub: '실시간 미로 설계 · A* 경로 타워디펜스',
    comboLabel: 'MAX WAVE',
    tags: ['실시간 경로 설계', '타워 4종 업그레이드', '10 웨이브 · NEXUS OVERLORD', '♾ 무한 도전'],
    desc: '피하기 0% — 7×9 네온 그리드의 상단 PORTAL에서 하단 CORE로 오는 적들. 빈 타일에 벽·타워를 놓으면 적의 이동 경로가 실시간 BFS로 즉시 다시 계산되어 빛나는 점선으로 보인다! 🧱 벽 블록(15G)으로 길을 지그재그로 꼬고 ⚡ 펄스 터렛(40G) · ❄️ 프로스트 코일(55G · 이동속도 45% 감속) · 💥 노바 캐논(80G · 광역 폭발)으로 요격하라. 길을 완전히 막는 배치는 자동 차단. 타워를 탭하면 LV2·LV3 업그레이드 / 70% 환불 판매. 총 10 웨이브 — W5 중보스 · W10 최종 보스 NEXUS OVERLORD 격파 시 STAGE CLEAR → ♾ ENDLESS!',
    bestExtra: [],
    getBest: function () {
      const b = loadBest();
      return { score: b.score, combo: b.maxWave, maxWave: b.maxWave };
    },
    mount: mount
  });
})();
