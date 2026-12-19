/* ============================================================================
 * FLUX ARCADE · TITLE 02 — GRAVITY SLING (그래비티 슬링)
 * 중력 궤도 역습 액션: 중력 코어(싱귤러리티)를 전개해 적의 빨간 탄막을
 * 휘어잡아 시안/골드 탄환으로 역전(CONVERT!)하고, 코어에 흡수된 에너지가
 * 가득 차면 초신성(Supernova)으로 화면 전체의 적과 탄막을 쓸어버린다.
 * WAVE 5의 SINGULARITY TITAN을 격파하면 STAGE CLEAR! (계속 도전 ENDLESS)
 * ========================================================================== */
(function () {
  'use strict';
  const FA = window.FluxArcade;
  if (!FA) return;

  const TAU = Math.PI * 2;
  const BEST_KEY = 'flux.best.gravity-sling';
  const WAVE_LEN = 16;          // seconds per wave
  const BOSS_WAVE = 5;          // SINGULARITY TITAN wave
  const CORE_CD = 7;            // gravity core cooldown
  const CORE_DUR = 5;           // gravity core lifetime
  const CORE_PULL_R = 190;      // gravity field radius
  const CORE_CAPTURE_R = 34;    // enemy bullet capture radius
  const CORE_GRAV = 1500;       // gravity acceleration scale
  const NOVA_MAX = 100;         // supernova charge cap
  const GOLD = '#ffd24d';
  const CYAN = '#7df9ff';
  const VIOLET = '#8a6bff';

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

  function loadBest() {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      if (!raw) return { score: 0, combo: 0, conversions: 0 };
      const v = JSON.parse(raw);
      if (typeof v === 'number') return { score: v, combo: 0, conversions: 0 };
      return { score: Number(v.score) || 0, combo: Number(v.combo) || 0, conversions: Number(v.conversions) || 0 };
    } catch (e) { return { score: 0, combo: 0, conversions: 0 }; }
  }
  function saveBest(b) {
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify({ score: b.score, combo: b.combo, conversions: b.conversions || 0 }));
    } catch (e) {}
  }

  /* ---------------- DOM template ---------------- */
  function template() {
    return `
<div class="gs-root" id="gs-root" data-mode="playing">
  <canvas id="gs-canvas" aria-label="GRAVITY SLING 게임 화면"></canvas>
  <div class="gs-ui">
    <div class="gs-top">
      <button class="gs-btn gs-back" id="gs-back" type="button" aria-label="아케이드로 돌아가기">◀ <span>ARCADE</span></button>
      <div class="gs-score"><span class="gs-k">SCORE</span><b id="gs-score">0</b></div>
      <button class="gs-btn gs-mute" id="gs-mute" type="button" aria-label="음소거 전환">🔊</button>
    </div>
    <div class="gs-wave">
      <span class="gs-wave-name">WAVE <b id="gs-wave">01</b></span>
      <div class="gs-wave-track"><i id="gs-wavefill"></i></div>
      <span class="gs-wave-sec" id="gs-wavetime">16.0s</span>
    </div>
    <div class="gs-sub">
      <div class="gs-hp" aria-label="체력"><i id="gs-hpfill"></i><em id="gs-hptext">100</em></div>
      <div class="gs-chips">
        <span class="gs-chip conv" id="gs-convchip">⟳ CONVERT ×0</span>
        <span class="gs-chip combo" id="gs-combochip">COMBO 0</span>
        <span class="gs-chip nova" id="gs-novachip">💥 0%</span>
      </div>
    </div>
    <div class="gs-boss" id="gs-boss" hidden>
      <span class="gs-boss-name">⚠ SINGULARITY TITAN ⚠</span>
      <div class="gs-boss-track"><i id="gs-bossfill"></i></div>
    </div>
    <div class="gs-banner" id="gs-banner" aria-live="polite"></div>
    <div class="gs-hint" id="gs-hint">드래그로 이동 · 자동 조준 사격<br><b>🌀 중력 코어로 적 탄막을 역전(CONVERT) · 💥 초신성으로 화면 정리</b></div>
    <div class="gs-skills">
      <button class="gs-skill core" id="gs-core" type="button" aria-label="중력 코어 (Space)">
        <span class="gs-skill-ico">🌀</span><span class="gs-skill-name">중력 코어</span><i class="gs-cd" id="gs-corecd"></i>
      </button>
      <button class="gs-skill nova" id="gs-nova" type="button" aria-label="초신성 (Shift)">
        <span class="gs-skill-ico">💥</span><span class="gs-skill-name">초신성</span><i class="gs-cd" id="gs-novacd">0%</i>
      </button>
    </div>
    <div class="gs-overlay" id="gs-result" hidden>
      <div class="gs-card" id="gs-card" role="dialog" aria-modal="true" aria-labelledby="gs-rtitle">
        <div class="gs-rkicker" id="gs-rkicker">RESULT</div>
        <h2 class="gs-rtitle" id="gs-rtitle">GAME OVER</h2>
        <p class="gs-rsub" id="gs-rsub"></p>
        <div class="gs-stats">
          <div><span>SCORE</span><b id="gs-rscore">0</b></div>
          <div><span>BEST</span><b id="gs-rbest">0</b></div>
          <div><span>WAVE</span><b id="gs-rwave">01</b></div>
          <div><span>CONVERT</span><b id="gs-rconv">0</b></div>
          <div><span>MAX COMBO</span><b id="gs-rcombo">0</b></div>
          <div><span>KILLS</span><b id="gs-rkills">0</b></div>
          <div><span>SUPERNOVA</span><b id="gs-rnova">0</b></div>
          <div><span>TIME</span><b id="gs-rtime">0s</b></div>
        </div>
        <div class="gs-newbest" id="gs-newbest" hidden>★ NEW BEST ★</div>
        <div class="gs-rbtns">
          <button class="gs-rbtn primary" id="gs-continue" type="button" hidden>♾ 계속 도전 · ENDLESS</button>
          <button class="gs-rbtn primary" id="gs-retry" type="button">🔄 다시 도전</button>
          <button class="gs-rbtn" id="gs-exit" type="button">◀ 아케이드로</button>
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
    const root = $('gs-root');
    const canvas = $('gs-canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    const el = {
      score: $('gs-score'), wave: $('gs-wave'), wavefill: $('gs-wavefill'), wavetime: $('gs-wavetime'),
      hpfill: $('gs-hpfill'), hptext: $('gs-hptext'),
      convchip: $('gs-convchip'), combochip: $('gs-combochip'), novachip: $('gs-novachip'),
      boss: $('gs-boss'), bossfill: $('gs-bossfill'),
      banner: $('gs-banner'), hint: $('gs-hint'),
      core: $('gs-core'), nova: $('gs-nova'), corecd: $('gs-corecd'), novacd: $('gs-novacd'),
      result: $('gs-result'), card: $('gs-card'), rtitle: $('gs-rtitle'), rkicker: $('gs-rkicker'), rsub: $('gs-rsub'),
      rscore: $('gs-rscore'), rbest: $('gs-rbest'), rwave: $('gs-rwave'), rconv: $('gs-rconv'),
      rcombo: $('gs-rcombo'), rkills: $('gs-rkills'), rnova: $('gs-rnova'), rtime: $('gs-rtime'),
      newbest: $('gs-newbest'), cont: $('gs-continue'), retry: $('gs-retry'), exit: $('gs-exit'),
      back: $('gs-back'), mute: $('gs-mute')
    };

    const view = { W: 390, H: 700, dpr: 1 };
    const input = { joy: null, keys: Object.create(null) };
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
      for (let i = 0; i < 84; i++) {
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
        player: { x: W / 2, y: H * 0.62, vx: 0, vy: 0, r: 13, hp: 100, maxHp: 100, iframes: 0, flash: 0, aim: -Math.PI / 2 },
        bullets: [], eBullets: [], enemies: [], particles: [], floaters: [], rings: [], stars: makeStars(W, H),
        cores: [], coreCd: 0, coreTotal: 0, coreAbsorbed: 0,
        nova: 0, novaCount: 0, novaCleared: 0, novaHits: 0, novaFx: 0, novaAt: { x: W / 2, y: H / 2 },
        score: 0, combo: 0, comboTimer: 0, maxCombo: 0, kills: 0,
        conversions: 0, boostedShots: 0, shotsFired: 0,
        fireTimer: 0.2, spawnTimer: 0.3,
        boss: null, bossSpawned: false, bossDefeated: false, seenTypes: {},
        shake: 0, flash: 0,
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
    function joyVector() {
      let dx = 0, dy = 0;
      const k = input.keys;
      if (k['a'] || k['arrowleft']) dx -= 1;
      if (k['d'] || k['arrowright']) dx += 1;
      if (k['w'] || k['arrowup']) dy -= 1;
      if (k['s'] || k['arrowdown']) dy += 1;
      if (input.joy) {
        const jx = input.joy.x - input.joy.ox, jy = input.joy.y - input.joy.oy;
        const len = Math.hypot(jx, jy);
        if (len > 7) {
          const m = Math.min(len, 52) / 52;
          dx += (jx / len) * m; dy += (jy / len) * m;
        }
      }
      const l = Math.hypot(dx, dy);
      if (l > 1) { dx /= l; dy /= l; }
      return { x: dx, y: dy, mag: Math.min(l, 1) };
    }

    function pointerPos(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function onPointerDown(e) {
      audioUnlock();
      if (S.mode !== 'playing') return;
      if (input.joy && input.joy.id !== e.pointerId) return;
      const p = pointerPos(e);
      input.joy = { id: e.pointerId, ox: p.x, oy: p.y, x: p.x, y: p.y };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    }
    function onPointerMove(e) {
      if (!input.joy || input.joy.id !== e.pointerId) return;
      const p = pointerPos(e);
      input.joy.x = p.x; input.joy.y = p.y;
      e.preventDefault();
    }
    function onPointerUp(e) {
      if (input.joy && input.joy.id === e.pointerId) {
        input.joy = null;
        e.preventDefault();
      }
    }
    function onKeyDown(e) {
      audioUnlock();
      const k = (e.key || '').toLowerCase();
      if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' || k === ' ') e.preventDefault();
      if (k === ' ') { if (!e.repeat) useCore(); return; }
      if (k === 'shift') { if (!e.repeat) useNova(); return; }
      if (k === 'escape') { exitToArcade(); return; }
      if (k === 'p' || k === 'r') return;
      input.keys[k] = true;
    }
    function onKeyUp(e) {
      const k = (e.key || '').toLowerCase();
      input.keys[k] = false;
    }
    function onBlur() { input.keys = Object.create(null); input.joy = null; }

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    /* ---------------- audio / exit ----------------            */
    function syncMuteBtn() {
      if (!el.mute) return;
      const m = audioMuted();
      el.mute.textContent = m ? '🔇' : '🔊';
      el.mute.classList.toggle('off', m);
    }
    el.mute.addEventListener('click', () => {
      audioToggle();
      syncMuteBtn();
      if (window.FluxUI && window.FluxUI.paintMute) window.FluxUI.paintMute();
    });
    function exitToArcade() {
      if (opts.onExit) opts.onExit();
    }
    el.back.addEventListener('click', () => { sfx('ui'); exitToArcade(); });

    el.core.addEventListener('click', (e) => { e.preventDefault(); audioUnlock(); useCore(); });
    el.nova.addEventListener('click', (e) => { e.preventDefault(); audioUnlock(); useNova(); });
    el.retry.addEventListener('click', () => { sfx('ui'); hideResult(); resetRun(); });
    el.cont.addEventListener('click', () => { sfx('ui'); continueEndless(); });
    el.exit.addEventListener('click', () => { sfx('ui'); exitToArcade(); });

    /* ---------------- banner / hint ---------------- */
    function banner(text, warn, ms) {
      el.banner.textContent = text;
      el.banner.classList.toggle('warn', !!warn);
      el.banner.classList.add('show');
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => el.banner.classList.remove('show'), ms || 1600);
    }

    /* ---------------- particles / fx ---------------- */
    function spark(x, y, color, speed) {
      const a = rand(0, TAU), s = speed == null ? rand(40, 180) : rand(speed * 0.4, speed);
      return { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.18, 0.42), max: 0.42, size: rand(1.5, 3.2), color, type: 'spark' };
    }
    function explosion(x, y, color, n) {
      n = n || 14;
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU), s = rand(50, 300);
        S.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.7), max: 0.7, size: rand(2, 4.6), color, type: 'dot' });
      }
      S.particles.push({ x, y, vx: 0, vy: 0, life: 0.28, max: 0.28, size: n > 20 ? 7 : 4, color: '#ffffff', type: 'flare' });
    }
    function floater(x, y, text, color, size) {
      S.floaters.push({ x: clamp(x, 46, view.W - 46), y: clamp(y, 24, view.H - 20), text, color: color || '#9dff4d', size: size || 14, life: 0.95, max: 0.95, vy: -44 });
    }
    function ring(type, x, y, r0, maxR, dur, color) {
      S.rings.push({ type, x, y, r0, maxR, r: r0, dur, life: 0, color });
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
      updateRings(dt);
      for (const st of S.stars) {
        st.y += (6 + st.z * 16) * dt;
        if (st.y > view.H + 2) { st.y = -2; st.x = Math.random() * view.W; }
      }
      S.shake = Math.max(0, S.shake - dt * 34);
      S.flash = Math.max(0, S.flash - dt * 2.2);
      S.novaFx = Math.max(0, S.novaFx - dt * 1.5);
      S.player.flash = Math.max(0, S.player.flash - dt * 3.5);
      if (!hintHidden && S.time > 5.5) { hintHidden = true; el.hint.classList.add('hide'); }
    }

    function updateRings(dt) {
      for (let i = S.rings.length - 1; i >= 0; i--) {
        const r = S.rings[i];
        r.life += dt;
        const k = clamp(r.life / r.dur, 0, 1);
        const eOut = 1 - Math.pow(1 - k, 3);
        r.r = lerp(r.r0 == null ? 10 : r.r0, r.maxR, eOut);
        if (r.life >= r.dur) S.rings.splice(i, 1);
      }
    }

    /* ---------------- score / combo ---------------- */
    function comboMult() {
      return Math.min(5, 1 + Math.floor(S.combo / 5) * 0.5);
    }

    /* ---------------- supernova charge ---------------- */
    function addNova(amount) {
      if (!S || S.nova >= NOVA_MAX) return;
      const prev = S.nova;
      S.nova = Math.min(NOVA_MAX, S.nova + amount);
      if (prev < NOVA_MAX && S.nova >= NOVA_MAX) {
        sfx('novaReady');
        floater(S.player.x, S.player.y - 34, '💥 SUPERNOVA READY!', GOLD, 15);
      }
    }

    /* ---------------- enemies ---------------- */
    function nearestEnemy(x, y) {
      let best = null, bd = Infinity;
      for (const e of S.enemies) {
        const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    }

    function shootBullet(x, y, ang, dmg, color, speed, r, owner) {
      S.bullets.push({
        x: x + Math.cos(ang) * 12, y: y + Math.sin(ang) * 12,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
        r: r || 4.5, dmg, color: color || CYAN, owner: owner || 'player',
        life: 1.5, pierce: 0, hit: [], boosted: false
      });
    }

    function pushEBullet(x, y, vx, vy, r, dmg, color, kind) {
      if (S.eBullets.length >= 460) return;
      S.eBullets.push({ x, y, vx, vy, r: r || 5, dmg: dmg || 8, color: color || '#ff4d5a', kind: kind || 'orb', life: 8, pulled: 0 });
    }

    function makeEnemy(type, x, y) {
      const W = S.wave;
      const buff = 1 + (W - 1) * 0.14 + (S.endless ? 0.25 : 0);
      const base = {
        drifter: { r: 12, hp: 30, speed: 88, score: 100, dmg: 10, color: '#ff3b5c' },
        spitter: { r: 14, hp: 44, speed: 64, score: 180, dmg: 12, color: '#ff7b3d' },
        sniper: { r: 12, hp: 36, speed: 72, score: 220, dmg: 12, color: '#ffb020' },
        jammer: { r: 17, hp: 78, speed: 50, score: 280, dmg: 14, color: '#a06bff' }
      }[type] || { r: 12, hp: 26, speed: 86, score: 100, dmg: 10, color: '#ff3b5c' };
      const hp = base.hp * buff;
      S.seenTypes[type] = true;
      return {
        type, x, y, r: base.r, hp, maxHp: hp, speed: base.speed * (W >= 4 ? 1.08 : 1),
        score: base.score, dmg: base.dmg, color: base.color,
        ang: rand(0, TAU), seed: rand(0, 100), dir: Math.random() < 0.5 ? 1 : -1,
        fireTimer: type === 'drifter' ? rand(0.5, 1.3) : rand(1.1, 2.2), stasis: 0, flash: 0,
        aiming: false, aim: 0, chargeT: 0, auraR: type === 'jammer' ? 112 : 0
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
      if (wave <= 1) return [['drifter', 1]];
      if (wave === 2) return [['drifter', 0.62], ['spitter', 0.38]];
      if (wave === 3) return [['drifter', 0.50], ['spitter', 0.30], ['sniper', 0.20]];
      if (wave === 4) return [['drifter', 0.42], ['spitter', 0.28], ['sniper', 0.18], ['jammer', 0.12]];
      return [['drifter', 0.36], ['spitter', 0.30], ['sniper', 0.20], ['jammer', 0.14]];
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
      if (S.enemies.length >= 24) { S.spawnTimer = 0.45; return; }
      const interval = clamp(1.15 - (S.wave - 1) * 0.09 - S.time * 0.002, 0.5, 1.15);
      S.spawnTimer = interval;
      const pool = spawnPool(S.wave);
      const pos = edgeSpawn();
      S.enemies.push(makeEnemy(pickType(pool), pos.x, pos.y));
      const roll = Math.random();
      if (roll < (S.wave >= 2 ? 0.5 : 0.35)) {
        const pos2 = edgeSpawn();
        S.enemies.push(makeEnemy(pickType(pool), pos2.x, pos2.y));
      }
      if (S.wave >= 4 && roll < 0.18) {
        const pos3 = edgeSpawn();
        S.enemies.push(makeEnemy(pickType(pool), pos3.x, pos3.y));
      }
    }

    function waveBannerText(n) {
      if (n === 1) return 'WAVE 01 — 중력 코어로 적 탄막을 역전하라!';
      if (n === 2) return 'WAVE 02 — 다방향 탄막 적 출현';
      if (n === 3) return 'WAVE 03 — 저격수 출현';
      if (n === 4) return 'WAVE 04 — 중력 방해자 출현';
      return '♾ ENDLESS WAVE ' + pad2(n);
    }

    function nextWave() {
      S.wave++;
      S.waveTime = 0;
      S.waveDur = WAVE_LEN;
      if (S.wave === BOSS_WAVE && !S.bossDefeated) { spawnBoss(false); return; }
      if (S.endless && S.wave % 5 === 0) { spawnBoss(true); return; }
      banner(waveBannerText(S.wave), S.wave === 4, 1800);
      sfx('waveUp');
      ring('surge', S.player.x, S.player.y, 10, 180, 0.5, CYAN);
    }

    function updateWaves(dt) {
      if (S.boss || S.pendingResult) return;
      S.waveTime += dt;
      if (S.waveTime >= S.waveDur) nextWave();
    }

    /* ---------------- gravity core ---------------- */
    function isJammed(x, y) {
      for (const e of S.enemies) {
        if (e.type !== 'jammer' || e.hp <= 0) continue;
        const dx = x - e.x, dy = y - e.y;
        if (dx * dx + dy * dy <= e.auraR * e.auraR) return true;
      }
      return false;
    }

    function pickCoreSpot() {
      const W = view.W, H = view.H;
      const minX = 46, maxX = W - 46, minY = 128, maxY = Math.max(minY + 40, H - 150);
      const cands = [];
      for (const e of S.enemies) cands.push({ x: e.x, y: e.y, w: e.type === 'boss' ? 1.7 : 1 });
      for (const b of S.eBullets) cands.push({ x: b.x, y: b.y, w: 0.55 });
      cands.push({ x: S.player.x, y: S.player.y, w: 1.25 });
      let best = null, bestScore = 0;
      for (const c of cands) {
        let sc = 0;
        for (const b of S.eBullets) {
          const dx = b.x - c.x, dy = b.y - c.y;
          if (dx * dx + dy * dy < 170 * 170) sc += 2.4;
        }
        for (const e of S.enemies) {
          const dx = e.x - c.x, dy = e.y - c.y;
          if (dx * dx + dy * dy < 170 * 170) sc += (e.type === 'spitter' || e.type === 'sniper' || e.type === 'boss') ? 1.5 : 1.0;
        }
        sc *= c.w;
        if (sc > bestScore) { bestScore = sc; best = c; }
      }
      if (best) return { x: clamp(best.x, minX, maxX), y: clamp(best.y, minY, maxY) };
      const p = S.player;
      const tgt = nearestEnemy(p.x, p.y);
      const a = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : p.aim;
      return { x: clamp(bestScore > 0 ? p.x : p.x + Math.cos(a) * 70, minX, maxX), y: clamp(bestScore > 0 ? p.y : p.y + Math.sin(a) * 70, minY, maxY) };
    }

    function useCore(spot) {
      if (!S || S.mode !== 'playing' || S.coreCd > 0) return false;
      S.coreCd = CORE_CD;
      const sp = spot || pickCoreSpot();
      S.cores.push({
        x: sp.x, y: sp.y, pullR: CORE_PULL_R, capR: CORE_CAPTURE_R,
        dur: CORE_DUR, life: 0, angle: rand(0, TAU), spin: 3.4, absorbed: 0
      });
      S.coreTotal++;
      sfx('gravityCore');
      floater(sp.x, sp.y - 34, '🌀 GRAVITY CORE', CYAN, 15);
      ring('place', sp.x, sp.y, 10, CORE_PULL_R, 0.5, VIOLET);
      S.shake = Math.max(S.shake, 5);
      return true;
    }

    function updateCores(dt) {
      for (let i = S.cores.length - 1; i >= 0; i--) {
        const c = S.cores[i];
        c.life += dt;
        c.angle += dt * c.spin;
        if (c.life >= c.dur) {
          ring('place', c.x, c.y, c.pullR * 0.8, 10, 0.32, VIOLET);
          S.cores.splice(i, 1);
          continue;
        }
        for (let j = S.enemies.length - 1; j >= 0; j--) {
          const e = S.enemies[j];
          if (!e || e.hp <= 0) continue;
          const dx = c.x - e.x, dy = c.y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d >= c.pullR) continue;
          const k = 1 - d / c.pullR;
          if (e.type !== 'boss') {
            const pull = (e.type === 'jammer' ? 24 : 78) * k;
            e.x += (dx / d) * pull * dt;
            e.y += (dy / d) * pull * dt;
          }
          if (e.type !== 'jammer' || d < c.pullR * 0.45) {
            hurtEnemy(e, (e.type === 'boss' ? 10 : 22) * dt, e.x, e.y, VIOLET, true);
          }
        }
        addNova(dt * 1.6);
        sfx('gravityHum');
      }
    }

    function convertBullet(eb, core) {
      const tgt = nearestEnemy(eb.x, eb.y);
      const a = tgt ? Math.atan2(tgt.y - eb.y, tgt.x - eb.x) : Math.atan2(eb.vy, eb.vx) + Math.PI / 2;
      const spd = 760;
      const dmg = 26 + S.wave * 3;
      const offs = tgt && tgt.type === 'boss' ? [-0.05, 0.05] : [0];
      for (const off of offs) {
        S.bullets.push({
          x: eb.x, y: eb.y, vx: Math.cos(a + off) * spd, vy: Math.sin(a + off) * spd,
          r: 5.2, dmg, color: GOLD, owner: 'convert', life: 1.25, pierce: 1, hit: [], boosted: false
        });
      }
      S.conversions++;
      S.coreAbsorbed++;
      if (core) core.absorbed++;
      S.score += 25;
      addNova(10);
      sfx('convert');
      S.particles.push(spark(eb.x, eb.y, GOLD, 220));
      if (S.conversions % 5 === 1) floater(core ? core.x : eb.x, (core ? core.y : eb.y) - 34, 'CONVERT!', GOLD, 15);
      ring('pop', eb.x, eb.y, 4, 28, 0.22, GOLD);
    }

    /* ---------------- supernova ---------------- */
    function useNova() {
      if (!S || S.mode !== 'playing') return false;
      if (S.nova < NOVA_MAX) {
        floater(S.player.x, S.player.y - 30, '💥 충전 ' + Math.floor(S.nova) + '%', '#ffb3c2', 12);
        return false;
      }
      S.nova = 0;
      S.novaCount++;
      S.flash = 1; S.shake = 32;
      sfx('supernova');
      banner('💥 SUPERNOVA!', false, 1400);
      const c = S.cores.length ? S.cores[0] : { x: S.player.x, y: S.player.y };
      const R = Math.max(view.W, view.H) * 1.15;
      S.novaFx = 1; S.novaAt.x = c.x; S.novaAt.y = c.y;
      ring('nova', c.x, c.y, 20, R, 0.95, GOLD);
      ring('nova', c.x, c.y, 10, R * 0.82, 0.72, CYAN);
      ring('surge', c.x, c.y, 10, 280, 0.5, VIOLET);
      let cleared = 0;
      for (let i = S.eBullets.length - 1; i >= 0; i--) {
        const b = S.eBullets[i];
        S.particles.push(spark(b.x, b.y, GOLD, 220));
        S.score += 10;
        cleared++;
        const tgt = nearestEnemy(b.x, b.y);
        if (tgt) {
          const a = Math.atan2(tgt.y - b.y, tgt.x - b.x);
          S.bullets.push({
            x: b.x, y: b.y, vx: Math.cos(a) * 720, vy: Math.sin(a) * 720,
            r: 5, dmg: 22 + S.wave * 2, color: GOLD, owner: 'convert', life: 1.15, pierce: 1, hit: [], boosted: false
          });
        }
      }
      S.eBullets.length = 0;
      S.novaCleared += cleared;
      S.conversions += cleared;
      const dmg = 150 + S.wave * 22;
      let hits = 0;
      for (const e of S.enemies.slice()) {
        if (!e || e.hp <= 0) continue;
        hits++;
        hurtEnemy(e, e.type === 'boss' ? dmg * 1.8 : dmg, e.x, e.y, GOLD, false);
      }
      S.novaHits += hits;
      for (let i = 0; i < 46; i++) {
        const a = rand(0, TAU), s = rand(160, 620);
        S.particles.push({ x: c.x, y: c.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.35, 0.85), max: 0.85, size: rand(2, 5), color: i % 2 ? GOLD : CYAN, type: 'spark' });
      }
      S.particles.push({ x: c.x, y: c.y, vx: 0, vy: 0, life: 0.4, max: 0.4, size: 18, color: '#ffffff', type: 'flare' });
      return true;
    }

    /* ---------------- boss ---------------- */
    function spawnBoss(rebirth) {
      if (S.boss) return;
      S.bossSpawned = true;
      const W = view.W, H = view.H;
      const hp = 1600 + S.wave * 120 + (S.bossDefeated ? 900 : 0);
      const boss = {
        type: 'boss', x: W / 2, y: -70, r: 46, hp, maxHp: hp, speed: 46,
        score: 5000 + S.wave * 200, dmg: 26, color: '#ff2b5e',
        ang: 0, phase: 0, stage: 1, flash: 0, stasis: 0, seed: 0,
        ringTimer: 1.6, spiralTimer: 0.4, aimedTimer: 1.2, summonTimer: 8.0,
        pullTimer: 0, pullCd: 8.0, entered: false, spiralAngle: 0
      };
      S.enemies.push(boss);
      S.boss = boss;
      S.seenTypes.boss = true;
      el.boss.hidden = false;
      S.shake = 16; S.flash = 0.45;
      banner(rebirth ? '⚠ SINGULARITY TITAN — REBIRTH ⚠' : '⚠ SINGULARITY TITAN ⚠', true, 2400);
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
      banner('🏆 SINGULARITY TITAN DOWN!', false, 1500);
      sfx('clear');
      for (const e of S.enemies.slice()) explosion(e.x, e.y, e.color, 12);
      S.enemies.length = 0;
      let n = 0;
      for (const b of S.eBullets) { S.particles.push(spark(b.x, b.y, GOLD, 140)); S.score += 10; n++; }
      S.eBullets.length = 0;
      if (n) { S.conversions += n; S.novaCleared += n; }
    }

    function updateBoss(b, dt, sf, d, dx, dy) {
      const p = S.player, W = view.W, H = view.H;
      b.phase += dt * sf;
      b.ang += dt * 1.1;
      b.flash = Math.max(0, b.flash - dt * 6);
      const ratio = b.hp / b.maxHp;
      const ph = ratio < 0.25 ? 3 : ratio < 0.55 ? 2 : 1;
      if (ph !== b.stage) {
        b.stage = ph;
        S.shake = Math.max(S.shake, 14); S.flash = Math.max(S.flash, 0.35);
        banner(ph === 2 ? '⚠ TITAN 2 PHASE — SPIRAL BARRAGE' : '⚠ TITAN FINAL PHASE — OVERLOAD', true, 1300);
        sfx('bossWarn');
        b.spiralAngle = rand(0, TAU);
      }
      const homeY = clamp(H * 0.24, 120, H * 0.4);
      if (!b.entered) {
        b.y += 260 * dt;
        if (b.y >= homeY) { b.y = homeY; b.entered = true; }
        return;
      }
      const targetX = clamp(lerp(W * 0.5, p.x, 0.45) + Math.sin(b.phase * 0.55) * 90, 64, W - 64);
      const targetY = homeY + Math.sin(b.phase * 0.8) * 26;
      b.x += (targetX - b.x) * clamp(dt * 1.4, 0, 0.06);
      b.y += (targetY - b.y) * clamp(dt * 1.4, 0, 0.06);

      b.ringTimer -= dt * sf;
      if (b.ringTimer <= 0) {
        b.ringTimer = 2.3 - (b.stage - 1) * 0.35;
        const n = 12 + (b.stage - 1) * 3;
        const spd = 128 + S.wave * 5;
        for (let k = 0; k < n; k++) {
          const a = b.ang + (k / n) * TAU;
          pushEBullet(b.x + Math.cos(a) * b.r * 0.8, b.y + Math.sin(a) * b.r * 0.8, Math.cos(a) * spd, Math.sin(a) * spd, 5.5, 9, '#ff3c6e', 'bossRing');
        }
        sfx('echoShoot');
      }
      if (b.stage >= 2) {
        b.spiralTimer -= dt * sf;
        if (b.spiralTimer <= 0) {
          b.spiralTimer = b.stage === 2 ? 0.14 : 0.10;
          b.spiralAngle += b.stage === 2 ? 0.42 : 0.55;
          const spd = 110 + S.wave * 4;
          for (const off of [0, Math.PI]) {
            const a = b.spiralAngle + off;
            pushEBullet(b.x, b.y, Math.cos(a) * spd, Math.sin(a) * spd, 5, 8, '#ff7b3d', 'bossSpiral');
          }
        }
      }
      b.aimedTimer -= dt * sf;
      if (b.aimedTimer <= 0) {
        b.aimedTimer = 2.9 - (b.stage - 1) * 0.35;
        const a = Math.atan2(p.y - b.y, p.x - b.x);
        const shots = b.stage >= 3 ? [-0.3, -0.15, 0, 0.15, 0.3] : [-0.16, 0, 0.16];
        for (const o of shots) pushEBullet(b.x, b.y, Math.cos(a + o) * 255, Math.sin(a + o) * 255, 5, 11, '#ff5c2b', 'bossAimed');
        sfx('shoot');
      }
      b.summonTimer -= dt;
      if (b.summonTimer <= 0) {
        b.summonTimer = 8.5;
        const kinds = b.stage === 1 ? ['drifter', 'drifter'] : b.stage === 2 ? ['spitter', 'sniper'] : ['jammer', 'spitter'];
        for (const k of kinds) {
          const pos = edgeSpawn();
          S.enemies.push(makeEnemy(k, pos.x, pos.y));
        }
        floater(b.x, b.y - 64, 'SUMMON', '#ff8fa3', 13);
      }
      if (b.stage >= 2) {
        b.pullCd -= dt;
        if (b.pullCd <= 0 && b.pullTimer <= 0) {
          b.pullCd = 9;
          b.pullTimer = 1.4;
          floater(b.x, b.y - 64, 'GRAVITY PULSE', GOLD, 13);
        }
      }
      if (b.pullTimer > 0) {
        b.pullTimer -= dt;
        const pull = 135 * dt;
        p.x = clamp(p.x - (dx / d) * pull * 0.9, 16, W - 16);
        p.y = clamp(p.y - (dy / d) * pull * 0.9, 16, H - 16);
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
      if (e.hp <= 0) killEnemy(e);
    }

    function killEnemy(e) {
      const i = S.enemies.indexOf(e);
      if (i >= 0) S.enemies.splice(i, 1);
      S.combo++;
      S.comboTimer = 2.6;
      S.kills++;
      if (S.combo > S.maxCombo) S.maxCombo = S.combo;
      const pts = Math.round(e.score * comboMult());
      S.score += pts;
      let inCore = false;
      for (const c of S.cores) {
        const dx = e.x - c.x, dy = e.y - c.y;
        if (dx * dx + dy * dy < c.pullR * c.pullR) { inCore = true; break; }
      }
      if (inCore) addNova(e.type === 'boss' ? 40 : 8);
      const big = e.type === 'boss' || e.type === 'jammer';
      floater(e.x, e.y, '+' + fmt(pts), e.type === 'boss' ? GOLD : big ? GOLD : '#9dff4d', e.type === 'boss' ? 24 : big ? 18 : 14);
      explosion(e.x, e.y, e.color, e.type === 'boss' ? 80 : e.type === 'jammer' ? 22 : 14);
      sfx('kill');
      S.shake = Math.max(S.shake, e.type === 'boss' ? 26 : e.type === 'jammer' ? 8 : 3);
      if (e.type === 'boss') onBossDown();
    }

    function damagePlayer(amount) {
      const p = S.player;
      if (p.iframes > 0 || S.mode !== 'playing') return;
      p.hp -= amount;
      p.iframes = 0.9;
      p.flash = 1;
      S.combo = 0; S.comboTimer = 0;
      S.shake = Math.max(S.shake, 10);
      S.flash = Math.max(S.flash, 0.3);
      sfx('hurt');
      floater(p.x, p.y - 22, '-' + Math.round(amount), '#ff5c7a', 15);
      explosion(p.x, p.y, '#ff5c7a', 8);
      if (p.hp <= 0) { p.hp = 0; gameOver(); }
    }

    function gameOver() {
      S.mode = 'over';
      S.pendingResult = { at: S.t + 0.95, clear: false };
      S.shake = 20; S.flash = 0.6;
      explosion(S.player.x, S.player.y, CYAN, 40);
      sfx('gameover');
      banner('SINGULARITY COLLAPSED', true, 1400);
    }

    function updateSkills(dt) {
      if (S.coreCd > 0) S.coreCd = Math.max(0, S.coreCd - dt);
    }

    function updatePlayer(dt) {
      const p = S.player;
      const jv = joyVector();
      const sp = 268;
      const k = 1 - Math.pow(0.0006, dt);
      p.vx = lerp(p.vx, jv.x * sp, k);
      p.vy = lerp(p.vy, jv.y * sp, k);
      p.x = clamp(p.x + p.vx * dt, 16, view.W - 16);
      p.y = clamp(p.y + p.vy * dt, 16, view.H - 16);
      p.iframes = Math.max(0, p.iframes - dt);

      if (Math.hypot(p.vx, p.vy) > 60 && Math.random() < dt * 42) {
        S.particles.push({ x: p.x + rand(-4, 4), y: p.y + rand(-4, 4), vx: -p.vx * 0.12 + rand(-14, 14), vy: -p.vy * 0.12 + rand(-14, 14), life: 0.3, max: 0.3, size: rand(1.4, 2.6), color: CYAN, type: 'dot' });
      }

      const tgt = nearestEnemy(p.x, p.y);
      if (tgt) p.aim = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      S.fireTimer -= dt;
      if (S.fireTimer <= 0 && tgt) {
        S.fireTimer = 0.155;
        const dmg = 12 + Math.min(6, S.wave * 0.6);
        shootBullet(p.x, p.y, p.aim, dmg, CYAN, 660, 4.5, 'player');
        S.shotsFired++;
        sfx('shoot');
      }
    }

    function updateEnemies(dt) {
      const p = S.player;
      for (let i = S.enemies.length - 1; i >= 0; i--) {
        const e = S.enemies[i];
        if (!e) continue;
        const sf = e.stasis > 0 ? 0.28 : 1;
        e.stasis = Math.max(0, e.stasis - dt);
        e.stasis = Math.max(0, e.stasis);
        const dx = p.x - e.x, dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;

        if (e.type === 'drifter') {
          const wob = Math.sin(S.time * 3.2 + e.seed) * 0.36;
          const ang = Math.atan2(dy, dx) + wob;
          e.ang = ang;
          e.x += Math.cos(ang) * e.speed * sf * dt;
          e.y += Math.sin(ang) * e.speed * sf * dt;
          e.fireTimer -= dt * sf;
          if (e.fireTimer <= 0 && d < 780) {
            e.fireTimer = rand(2.1, 3.2);
            const a = Math.atan2(dy, dx);
            const spd = 142 + S.wave * 6;
            pushEBullet(e.x, e.y, Math.cos(a) * spd, Math.sin(a) * spd, 4.5, 7, '#ff4d5a', 'aim');
          }
        } else if (e.type === 'spitter') {
          const want = 205;
          const radial = clamp((d - want) / 70, -1, 1);
          const vx = (dx / d) * radial + (-dy / d) * e.dir * 0.8;
          const vy = (dy / d) * radial + (dx / d) * e.dir * 0.8;
          const l = Math.hypot(vx, vy) || 1;
          e.x += (vx / l) * e.speed * sf * dt;
          e.y += (vy / l) * e.speed * sf * dt;
          e.ang += dt * 1.4;
          e.fireTimer -= dt * sf;
          if (e.fireTimer <= 0 && d < 640) {
            e.fireTimer = rand(2.3, 3.0);
            const n = clamp(5 + Math.floor(S.wave * 0.8), 6, 10);
            const off = e.ang;
            const spd = 128 + S.wave * 7;
            for (let k = 0; k < n; k++) {
              const a = off + (k / n) * TAU;
              pushEBullet(e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r, Math.cos(a) * spd, Math.sin(a) * spd, 5, 8, '#ff7b3d', 'ring');
            }
            sfx('echoShoot');
          }
        } else if (e.type === 'sniper') {
          const want = 290;
          const radial = clamp((d - want) / 90, -1, 1);
          const vx = (dx / d) * radial + (-dy / d) * e.dir * 0.55;
          const vy = (dy / d) * radial + (dx / d) * e.dir * 0.55;
          const l = Math.hypot(vx, vy) || 1;
          if (e.aiming) {
            e.chargeT += dt;
            e.x += (vx / l) * e.speed * 0.35 * sf * dt;
            e.y += (vy / l) * e.speed * 0.35 * sf * dt;
            if (e.chargeT >= 0.95) {
              e.aiming = false; e.chargeT = 0; e.fireTimer = rand(3.0, 3.8);
              const spd = 400 + S.wave * 10;
              pushEBullet(e.x + Math.cos(e.aim) * (e.r + 4), e.y + Math.sin(e.aim) * (e.r + 4), Math.cos(e.aim) * spd, Math.sin(e.aim) * spd, 5.5, 12, '#ffd24d', 'snipe');
              sfx('shoot');
              ring('surge', e.x, e.y, 4, 44, 0.25, '#ffd24d');
            }
          } else {
            e.x += (vx / l) * e.speed * sf * dt;
            e.y += (vy / l) * e.speed * sf * dt;
            e.fireTimer -= dt * sf;
            if (e.fireTimer <= 0 && d < 700) {
              e.aiming = true; e.chargeT = 0; e.aim = Math.atan2(dy, dx);
            }
          }
          e.ang += dt * 2;
        } else if (e.type === 'jammer') {
          const want = 235;
          const radial = clamp((d - want) / 90, -1, 1);
          const vx = (dx / d) * radial + (-dy / d) * e.dir * 0.5;
          const vy = (dy / d) * radial + (dx / d) * e.dir * 0.5;
          const l = Math.hypot(vx, vy) || 1;
          e.x += (vx / l) * e.speed * sf * dt;
          e.y += (vy / l) * e.speed * sf * dt;
          e.ang += dt * 1.0;
          e.fireTimer -= dt * sf;
          if (e.fireTimer <= 0 && d < 560) {
            e.fireTimer = rand(3.2, 4.3);
            const a = Math.atan2(dy, dx);
            for (const o of [-0.26, 0, 0.26]) {
              pushEBullet(e.x, e.y, Math.cos(a + o) * 126, Math.sin(a + o) * 126, 4.8, 8, '#c77dff', 'jam');
            }
          }
        } else if (e.type === 'boss') {
          updateBoss(e, dt, sf, d, dx, dy);
        }

        if (d < e.r + p.r - 2) damagePlayer(e.dmg);
      }
    }

    function updateBullets(dt) {
      const p = S.player, W = view.W, H = view.H;

      /* ---- player + converted (gold) bullets ---- */
      for (let i = S.bullets.length - 1; i >= 0; i--) {
        const b = S.bullets[i];
        if (S.cores.length) {
          for (const c of S.cores) {
            const cdx = c.x - b.x, cdy = c.y - b.y;
            const cd = Math.hypot(cdx, cdy) || 1;
            if (cd < c.pullR) {
              if (!b.boosted) {
                b.boosted = true;
                b.dmg *= 1.3;
                b.pierce = Math.max(b.pierce, 1);
                S.boostedShots++;
              }
              const fall = 0.5 + 0.7 * (1 - cd / c.pullR);
              b.vx += (cdx / cd) * CORE_GRAV * 0.8 * fall * dt;
              b.vy += (cdy / cd) * CORE_GRAV * 0.8 * fall * dt;
              const sp = Math.hypot(b.vx, b.vy);
              if (sp > 820) { b.vx *= 820 / sp; b.vy *= 820 / sp; }
            }
          }
        }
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
              if (b.hit) b.hit.push(e); else b.hit = [e];
            } else {
              S.bullets.splice(i, 1);
              removed = true;
            }
            break;
          }
        }
        if (removed) continue;
      }

      /* ---- enemy bullets: gravity pull → CONVERT! ---- */
      for (let i = S.eBullets.length - 1; i >= 0; i--) {
        const b = S.eBullets[i];
        let captured = false;
        if (S.cores.length && !isJammed(b.x, b.y)) {
          for (let ci = 0; ci < S.cores.length; ci++) {
            const c = S.cores[ci];
            const cdx = c.x - b.x, cdy = c.y - b.y;
            const cd = Math.hypot(cdx, cdy) || 1;
            if (cd < c.pullR) {
              const fall = 0.55 + 0.85 * (1 - cd / c.pullR);
              b.vx += (cdx / cd) * CORE_GRAV * fall * dt;
              b.vy += (cdy / cd) * CORE_GRAV * fall * dt;
              const sp = Math.hypot(b.vx, b.vy);
              if (sp > 430) { b.vx *= 430 / sp; b.vy *= 430 / sp; }
              b.pulled = 1;
              if (cd < c.capR + b.r) {
                convertBullet(b, c);
                S.eBullets.splice(i, 1);
                captured = true;
                break;
              }
            }
          }
        }
        if (captured) continue;
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        if (b.life <= 0 || b.x < -40 || b.x > W + 40 || b.y < -40 || b.y > H + 40) { S.eBullets.splice(i, 1); continue; }
        const rr = p.r + b.r - 2;
        const dx = b.x - p.x, dy = b.y - p.y;
        if (dx * dx + dy * dy <= rr * rr) {
          damagePlayer(b.dmg);
          S.particles.push(spark(b.x, b.y, b.color, 180));
          S.eBullets.splice(i, 1);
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
      input.joy = null;

      const prevBest = loadBest();
      const isNewBest = S.score > prevBest.score;
      const best = {
        score: Math.max(prevBest.score, S.score),
        combo: Math.max(prevBest.combo, S.maxCombo),
        conversions: Math.max(prevBest.conversions || 0, S.conversions)
      };
      saveBest(best);

      el.card.classList.toggle('clear', clear);
      el.rkicker.textContent = clear ? 'STAGE CLEAR' : 'RESULT';
      el.rtitle.textContent = clear ? 'STAGE CLEAR!' : 'GAME OVER';
      el.rsub.textContent = clear
        ? 'SINGULARITY TITAN 격파 완료! 중력의 궤도를 완전히 뒤집었어요. 계속 도전하면 ENDLESS 웨이브가 이어져요.'
        : '중력 코어가 무너졌어요. 적 탄막이 몰려올 때 🌀 중력 코어로 역전(CONVERT!)하고 💥 초신성으로 쓸어버려요!';
      el.rscore.textContent = fmt(S.score);
      el.rbest.textContent = fmt(best.score);
      el.rwave.textContent = pad2(S.wave);
      el.rconv.textContent = fmt(S.conversions);
      el.rcombo.textContent = fmt(S.maxCombo);
      el.rkills.textContent = fmt(S.kills);
      el.rnova.textContent = String(S.novaCount);
      el.rtime.textContent = Math.round(S.time) + 's';
      el.newbest.hidden = !isNewBest;
      el.cont.hidden = !clear;
      el.retry.classList.toggle('primary', !clear);
      el.result.hidden = false;
      if (clear) sfx('clear');
    }

    function hideResult() {
      el.result.hidden = true;
    }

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
      addNova(35);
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
      el.core.classList.remove('cooling', 'active');
      el.nova.classList.remove('charged');
      el.novacd.textContent = '0%';
      syncMuteBtn();
      audioUnlock();
      banner('WAVE 01 — 중력 코어로 적 탄막을 역전하라!', false, 2200);
      ring('place', S.player.x, S.player.y, 8, 150, 0.5, VIOLET);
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

      const cv = '⟳ CONVERT ×' + S.conversions;
      setText(el.convchip, 'convchip', cv);
      if (hudCache.convOn !== (S.conversions > 0)) {
        hudCache.convOn = S.conversions > 0;
        el.convchip.classList.toggle('on', S.conversions > 0);
      }
      const mult = comboMult();
      const cc = S.combo > 0 ? 'COMBO ' + S.combo + (mult > 1 ? ' ×' + mult : '') : 'COMBO 0';
      setText(el.combochip, 'combochip', cc);
      if (hudCache.comboOn !== (S.combo > 0)) {
        hudCache.comboOn = S.combo > 0;
        el.combochip.classList.toggle('on', S.combo > 0);
      }

      const pct = Math.floor(S.nova);
      setText(el.novachip, 'novachip', '💥 ' + pct + '%');
      const charged = S.nova >= NOVA_MAX;
      if (hudCache.charged !== charged) {
        hudCache.charged = charged;
        el.novachip.classList.toggle('on', charged);
        el.nova.classList.toggle('charged', charged);
      }
      setText(el.novacd, 'novacd', charged ? 'READY' : pct + '%');

      const cdOn = S.coreCd > 0;
      if (hudCache.coreCdOn !== cdOn) { hudCache.coreCdOn = cdOn; el.core.classList.toggle('cooling', cdOn); }
      if (cdOn) setText(el.corecd, 'corecd', String(Math.ceil(S.coreCd)));
      const coreOn = S.cores.length > 0;
      if (hudCache.coreOn !== coreOn) { hudCache.coreOn = coreOn; el.core.classList.toggle('active', coreOn); }

      if (S.boss) {
        const bp = clamp(S.boss.hp / S.boss.maxHp, 0, 1) * 100;
        const bw2 = bp.toFixed(1) + '%';
        if (hudCache.boss !== bw2) { hudCache.boss = bw2; el.bossfill.style.width = bw2; }
      }
    }

    /* ============================ DRAW ============================ */
    function drawWorld(c) {
      const W = view.W, H = view.H;
      for (const st of S.stars) {
        const a = 0.22 + 0.5 * st.z * (0.6 + 0.4 * Math.sin(S.t * 2 + st.tw));
        c.fillStyle = 'rgba(190,220,255,' + a.toFixed(3) + ')';
        c.fillRect(st.x, st.y, 1 + st.z * 1.6, 1 + st.z * 1.6);
      }
      const cx = W / 2, cy = H * 0.46;
      const base = Math.min(W, H) * 0.3;
      c.save();
      c.translate(cx, cy);
      for (let i = 1; i <= 3; i++) {
        c.save();
        c.rotate(S.t * (0.05 + i * 0.02) * (i % 2 ? 1 : -1));
        c.strokeStyle = 'rgba(138,107,255,' + (0.10 + i * 0.02).toFixed(3) + ')';
        c.lineWidth = 1.2;
        c.beginPath();
        c.ellipse(0, 0, base * i * 0.72, base * i * 0.52, i * 0.7, 0, TAU);
        c.stroke();
        for (let k = 0; k < 3; k++) {
          const a = S.t * (0.5 + k * 0.13) * (i % 2 ? 1 : -1) + k * 2.1 + i;
          c.fillStyle = 'rgba(0,229,255,0.55)';
          c.beginPath();
          c.arc(Math.cos(a) * base * i * 0.72, Math.sin(a) * base * i * 0.52, 1.8, 0, TAU);
          c.fill();
        }
        c.restore();
      }
      c.restore();
      c.strokeStyle = 'rgba(0,229,255,0.035)';
      c.lineWidth = 1;
      c.beginPath();
      for (let x = (S.t * 8) % 56; x < W; x += 56) { c.moveTo(x, 0); c.lineTo(x, H); }
      for (let y = (S.t * 12) % 56; y < H; y += 56) { c.moveTo(0, y); c.lineTo(W, y); }
      c.stroke();
    }

    function drawCores(c) {
      for (const co of S.cores) {
        const fadeIn = clamp(co.life / 0.25, 0, 1);
        const fadeOut = clamp((co.dur - co.life) / 0.45, 0, 1);
        const a = fadeIn * fadeOut;
        c.save();
        c.translate(co.x, co.y);
        const g = c.createRadialGradient(0, 0, 4, 0, 0, co.pullR);
        g.addColorStop(0, 'rgba(138,107,255,' + (0.34 * a).toFixed(3) + ')');
        g.addColorStop(0.45, 'rgba(0,229,255,' + (0.13 * a).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(0,229,255,0)');
        c.fillStyle = g;
        c.beginPath(); c.arc(0, 0, co.pullR, 0, TAU); c.fill();

        c.save();
        c.rotate(-co.angle * 0.6);
        c.strokeStyle = 'rgba(138,107,255,' + (0.75 * a).toFixed(3) + ')';
        c.lineWidth = 1.6;
        c.setLineDash([10, 8]);
        c.beginPath(); c.arc(0, 0, co.pullR, 0, TAU); c.stroke();
        c.restore();

        c.save();
        c.rotate(co.angle);
        c.shadowColor = CYAN; c.shadowBlur = 16;
        c.strokeStyle = 'rgba(125,249,255,' + (0.85 * a).toFixed(3) + ')';
        c.lineWidth = 2.6;
        for (let i = 0; i < 3; i++) {
          const a0 = (i / 3) * TAU;
          c.beginPath(); c.arc(0, 0, 34, a0, a0 + 1.45); c.stroke();
        }
        c.shadowColor = VIOLET;
        c.strokeStyle = 'rgba(138,107,255,' + (0.85 * a).toFixed(3) + ')';
        for (let i = 0; i < 2; i++) {
          const a0 = (i / 2) * TAU + 0.8;
          c.beginPath(); c.arc(0, 0, 55, a0, a0 + 1.2); c.stroke();
        }
        c.restore();

        const core = c.createRadialGradient(0, 0, 2, 0, 0, 24);
        core.addColorStop(0, 'rgba(0,0,0,' + (0.98 * a).toFixed(3) + ')');
        core.addColorStop(0.72, 'rgba(26,10,60,' + (0.95 * a).toFixed(3) + ')');
        core.addColorStop(0.9, 'rgba(125,249,255,' + (0.8 * a).toFixed(3) + ')');
        core.addColorStop(1, 'rgba(125,249,255,0)');
        c.fillStyle = core;
        c.shadowColor = CYAN; c.shadowBlur = 24;
        c.beginPath(); c.arc(0, 0, 24, 0, TAU); c.fill();
        c.restore();

        if (Math.random() < 0.5) {
          const ang = rand(0, TAU), rr = rand(64, co.pullR);
          const px = co.x + Math.cos(ang) * rr, py = co.y + Math.sin(ang) * rr;
          S.particles.push({ x: px, y: py, vx: -Math.cos(ang) * rr * 1.15, vy: -Math.sin(ang) * rr * 1.15, life: 0.38, max: 0.38, size: rand(1.2, 2.4), color: Math.random() < 0.5 ? CYAN : VIOLET, type: 'dot' });
        }
      }
    }

    function drawEnemies(c) {
      // telegraphs & auras first
      for (const e of S.enemies) {
        if (e.type === 'sniper' && e.aiming) {
          const k = clamp(e.chargeT / 0.95, 0, 1);
          c.save();
          c.strokeStyle = 'rgba(255,210,77,' + (0.15 + 0.55 * k).toFixed(3) + ')';
          c.lineWidth = 1 + k * 1.6;
          c.setLineDash([8, 6]);
          c.beginPath();
          c.moveTo(e.x, e.y);
          c.lineTo(e.x + Math.cos(e.aim) * 1400, e.y + Math.sin(e.aim) * 1400);
          c.stroke();
          c.setLineDash([]);
          c.strokeStyle = 'rgba(255,210,77,' + (0.5 + 0.4 * k).toFixed(3) + ')';
          c.lineWidth = 2;
          c.beginPath(); c.arc(e.x, e.y, e.r + 6 + (1 - k) * 14, 0, TAU); c.stroke();
          c.restore();
        } else if (e.type === 'jammer') {
          c.save();
          c.strokeStyle = 'rgba(192,107,255,0.55)';
          c.fillStyle = 'rgba(160,107,255,0.06)';
          c.lineWidth = 1.5;
          c.setLineDash([5, 7]);
          c.beginPath(); c.arc(e.x, e.y, e.auraR, 0, TAU); c.fill(); c.stroke();
          c.restore();
          c.save();
          c.font = '900 8px "Pretendard", system-ui, sans-serif';
          c.textAlign = 'center';
          c.fillStyle = 'rgba(220,170,255,0.85)';
          c.fillText('JAM', e.x, e.y + e.auraR + 12);
          c.restore();
        }
      }
      for (const e of S.enemies) {
        if (e.type === 'boss') { drawBoss(c, e); continue; }
        const fl = e.flash > 0.2;
        c.save();
        c.translate(e.x, e.y);
        c.shadowColor = e.color; c.shadowBlur = 14;
        c.lineWidth = 2.2;
        if (e.type === 'drifter') {
          c.rotate(e.ang);
          c.fillStyle = fl ? '#ffd6dd' : hexToRgba(e.color, 0.85);
          c.strokeStyle = e.color;
          c.beginPath();
          c.moveTo(e.r + 4, 0); c.lineTo(-e.r * 0.7, -e.r * 0.8); c.lineTo(-e.r * 0.25, 0); c.lineTo(-e.r * 0.7, e.r * 0.8);
          c.closePath(); c.fill(); c.stroke();
        } else if (e.type === 'spitter') {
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
          c.shadowBlur = 0;
          c.strokeStyle = 'rgba(255,240,220,0.9)';
          c.lineWidth = 1.6;
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * TAU;
            c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * (e.r - 2), Math.sin(a) * (e.r - 2)); c.stroke();
          }
        } else if (e.type === 'sniper') {
          c.rotate(e.ang);
          c.fillStyle = fl ? '#fff0cc' : hexToRgba(e.color, 0.8);
          c.strokeStyle = e.color;
          c.beginPath();
          c.moveTo(e.r + 5, 0); c.lineTo(-e.r * 0.8, -e.r * 0.75); c.lineTo(-e.r * 0.4, 0); c.lineTo(-e.r * 0.8, e.r * 0.75);
          c.closePath(); c.fill(); c.stroke();
          c.shadowBlur = 0;
          c.strokeStyle = '#fff3c4'; c.lineWidth = 1.4;
          c.beginPath(); c.moveTo(-e.r * 0.45, 0); c.lineTo(e.r * 0.9, 0); c.stroke();
        } else if (e.type === 'jammer') {
          c.rotate(e.ang);
          c.strokeStyle = '#c77dff';
          c.fillStyle = fl ? '#f1e0ff' : 'rgba(160,107,255,0.72)';
          c.beginPath(); c.arc(0, 0, e.r, 0, TAU); c.fill(); c.stroke();
          c.shadowBlur = 0;
          c.strokeStyle = 'rgba(255,220,255,0.9)'; c.lineWidth = 1.6;
          c.beginPath(); c.rect(-e.r * 0.38, -e.r * 0.38, e.r * 0.76, e.r * 0.76); c.stroke();
          c.setLineDash([4, 4]);
          c.beginPath(); c.arc(0, 0, e.r + 5, 0, TAU); c.stroke();
        }
        c.restore();
        if (e.hp < e.maxHp && e.maxHp > 0) {
          const bw = Math.max(16, e.r * 2.2);
          const pct = clamp(e.hp / e.maxHp, 0, 1);
          c.save();
          c.fillStyle = 'rgba(0,0,0,0.55)';
          c.fillRect(e.x - bw / 2, e.y - e.r - 10, bw, 3);
          c.fillStyle = e.color;
          c.fillRect(e.x - bw / 2, e.y - e.r - 10, bw * pct, 3);
          c.restore();
        }
      }
    }

    function drawBoss(c, b) {
      c.save();
      c.translate(b.x, b.y);
      const g = c.createRadialGradient(0, 0, b.r * 0.5, 0, 0, b.r * 1.7);
      g.addColorStop(0, 'rgba(255,43,94,' + (0.35 + 0.15 * Math.sin(S.t * 6)).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,43,94,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, b.r * 1.7, 0, TAU); c.fill();

      c.save();
      c.rotate(b.ang);
      c.strokeStyle = 'rgba(255,210,77,0.9)';
      c.shadowColor = '#ffb020'; c.shadowBlur = 14;
      c.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const a0 = (i / 4) * TAU;
        c.beginPath(); c.arc(0, 0, b.r * 1.18, a0, a0 + 0.85); c.stroke();
      }
      c.restore();

      c.fillStyle = b.flash > 0.2 ? '#ffd0d8' : '#1a0614';
      c.strokeStyle = '#ff2b5e'; c.lineWidth = 3;
      c.shadowColor = '#ff2b5e'; c.shadowBlur = 20;
      c.beginPath(); c.arc(0, 0, b.r, 0, TAU); c.fill(); c.stroke();

      const core = c.createRadialGradient(0, 0, 2, 0, 0, b.r * 0.62);
      core.addColorStop(0, '#000000');
      core.addColorStop(0.55, '#22001a');
      core.addColorStop(0.85, 'rgba(255,43,94,0.85)');
      core.addColorStop(1, 'rgba(255,123,61,0)');
      c.fillStyle = core;
      c.beginPath(); c.arc(0, 0, b.r * 0.62, 0, TAU); c.fill();

      c.fillStyle = '#ffd24d';
      c.beginPath(); c.arc(0, 0, 5 + Math.sin(S.t * 8) * 1.5, 0, TAU); c.fill();

      if (b.pullTimer > 0) {
        c.strokeStyle = 'rgba(255,210,77,0.5)';
        c.lineWidth = 1.6;
        c.setLineDash([6, 8]);
        c.beginPath(); c.arc(0, 0, b.r * 2.1 + Math.sin(S.t * 16) * 6, 0, TAU); c.stroke();
      }
      c.restore();

      c.save();
      c.font = '900 10px "Pretendard", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillStyle = '#ffb3c2';
      c.shadowColor = '#ff2b5e'; c.shadowBlur = 8;
      c.fillText(b.stage >= 3 ? 'SINGULARITY TITAN · FINAL' : 'SINGULARITY TITAN', b.x, b.y - b.r - 16);
      c.restore();
    }

    function drawBullets(c) {
      // player + converted bullets
      for (const b of S.bullets) {
        c.save();
        c.strokeStyle = b.color;
        c.lineWidth = b.r * 0.95;
        c.lineCap = 'round';
        c.shadowColor = b.color; c.shadowBlur = b.owner === 'convert' ? 16 : 10;
        const tail = b.owner === 'convert' ? 0.028 : 0.02;
        c.beginPath();
        c.moveTo(b.x, b.y);
        c.lineTo(b.x - b.vx * tail, b.y - b.vy * tail);
        c.stroke();
        c.restore();
        c.fillStyle = '#ffffff';
        c.beginPath(); c.arc(b.x, b.y, b.r * 0.52, 0, TAU); c.fill();
      }
      // enemy bullets grouped by colour
      const groups = {};
      for (const b of S.eBullets) (groups[b.color] = groups[b.color] || []).push(b);
      for (const col in groups) {
        c.save();
        c.shadowColor = col; c.shadowBlur = 10;
        c.fillStyle = col;
        for (const b of groups[col]) { c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.fill(); }
        c.shadowBlur = 0;
        c.fillStyle = 'rgba(255,255,255,0.92)';
        for (const b of groups[col]) { c.beginPath(); c.arc(b.x, b.y, b.r * 0.4, 0, TAU); c.fill(); }
        c.restore();
      }
    }

    function drawPlayer(c) {
      const p = S.player;
      if (S.mode === 'over' && !S.resultShown) return;
      const blink = p.iframes > 0 && Math.floor(S.t * 22) % 2 === 0;
      c.save();
      if (blink) c.globalAlpha = 0.5;
      c.save();
      c.translate(p.x, p.y);
      c.shadowColor = CYAN; c.shadowBlur = 16;
      c.strokeStyle = 'rgba(0,229,255,0.9)'; c.lineWidth = 2.4;
      c.beginPath(); c.arc(0, 0, 20, S.t * 1.3, S.t * 1.3 + 2.1); c.stroke();
      c.beginPath(); c.arc(0, 0, 20, S.t * 1.3 + Math.PI, S.t * 1.3 + Math.PI + 2.1); c.stroke();
      c.shadowBlur = 0;
      c.strokeStyle = 'rgba(138,107,255,0.75)'; c.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        const a = S.t * 2.4 + (i / 3) * TAU;
        c.beginPath(); c.arc(Math.cos(a) * 26, Math.sin(a) * 26, 2.2, 0, TAU); c.stroke();
      }
      c.rotate(p.aim);
      c.strokeStyle = 'rgba(190,250,255,0.9)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(12, 0); c.lineTo(23, 0); c.stroke();
      c.rotate(-p.aim);
      c.fillStyle = p.flash > 0.3 ? '#ff9db0' : '#eaffff';
      c.beginPath(); c.arc(0, 0, 10.5, 0, TAU); c.fill();
      c.fillStyle = '#00e5ff';
      c.beginPath(); c.arc(0, 0, 5.5, 0, TAU); c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath(); c.arc(-2, -2, 2.2, 0, TAU); c.fill();
      c.restore();
      c.restore();
    }

    function drawRings(c) {
      for (const r of S.rings) {
        const k = clamp(r.life / r.dur, 0, 1);
        const alpha = (1 - k) * (r.type === 'nova' ? 0.95 : 0.82);
        c.save();
        c.strokeStyle = hexToRgba(r.color, alpha);
        c.shadowColor = r.color;
        c.shadowBlur = r.type === 'nova' ? 28 : 12;
        c.lineWidth = r.type === 'nova' ? (9 * (1 - k) + 3) : (3.4 * (1 - k) + 1);
        c.beginPath(); c.arc(r.x, r.y, Math.max(1, r.r), 0, TAU); c.stroke();
        if (r.type === 'nova') {
          c.strokeStyle = 'rgba(255,255,255,' + (alpha * 0.8).toFixed(3) + ')';
          c.lineWidth = 2;
          c.beginPath(); c.arc(r.x, r.y, Math.max(1, r.r * 0.86), 0, TAU); c.stroke();
        } else if (r.type === 'place') {
          c.setLineDash([7, 7]);
          c.strokeStyle = hexToRgba(r.color, alpha * 0.7);
          c.lineWidth = 1.5;
          c.beginPath(); c.arc(r.x, r.y, Math.max(1, r.r * 0.9), 0, TAU); c.stroke();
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
        c.fillStyle = f.color;
        c.shadowColor = f.color; c.shadowBlur = 8;
        c.fillText(f.text, f.x, f.y);
      }
      c.restore();
    }

    function drawJoystick(c) {
      const j = input.joy;
      if (!j) return;
      let dx = j.x - j.ox, dy = j.y - j.oy;
      const len = Math.hypot(dx, dy);
      const max = 52;
      if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
      c.save();
      c.strokeStyle = 'rgba(138,107,255,0.6)';
      c.fillStyle = 'rgba(138,107,255,0.08)';
      c.lineWidth = 2;
      c.beginPath(); c.arc(j.ox, j.oy, max, 0, TAU); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(138,107,255,0.24)';
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(j.ox - max, j.oy); c.lineTo(j.ox + max, j.oy); c.moveTo(j.ox, j.oy - max); c.lineTo(j.ox, j.oy + max); c.stroke();
      c.strokeStyle = 'rgba(190,250,255,0.95)';
      c.fillStyle = 'rgba(0,229,255,0.38)';
      c.lineWidth = 2.4;
      c.shadowColor = CYAN; c.shadowBlur = 14;
      c.beginPath(); c.arc(j.ox + dx, j.oy + dy, 22, 0, TAU); c.fill(); c.stroke();
      c.restore();
    }

    function draw() {
      const W = view.W, H = view.H;
      const c = ctx;
      c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#07061a');
      g.addColorStop(0.5, '#0b0826');
      g.addColorStop(1, '#05040f');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);

      c.save();
      if (S.shake > 0.3) c.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
      drawWorld(c);
      drawCores(c);
      drawEnemies(c);
      drawBullets(c);
      drawPlayer(c);
      drawRings(c);
      drawParticles(c);
      drawFloaters(c);
      drawJoystick(c);
      c.restore();

      if (S.flash > 0.02) {
        c.fillStyle = 'rgba(255,240,190,' + (S.flash * 0.45).toFixed(3) + ')';
        c.fillRect(0, 0, W, H);
      }
      if (S.player.flash > 0.02 && S.mode === 'playing') {
        c.fillStyle = 'rgba(255,60,110,' + (S.player.flash * 0.22).toFixed(3) + ')';
        c.fillRect(0, 0, W, H);
      }
      if (S.novaFx > 0.02) {
        const a = S.novaFx;
        const grow = Math.min(1, (1 - a) * 1.7 + 0.2);
        const rr = Math.max(W, H) * 0.35 + Math.max(W, H) * 0.95 * grow;
        const ng = c.createRadialGradient(S.novaAt.x, S.novaAt.y, 0, S.novaAt.x, S.novaAt.y, rr);
        ng.addColorStop(0, 'rgba(255,255,255,' + (0.62 * a).toFixed(3) + ')');
        ng.addColorStop(0.35, 'rgba(255,210,77,' + (0.42 * a).toFixed(3) + ')');
        ng.addColorStop(0.75, 'rgba(0,229,255,' + (0.17 * a).toFixed(3) + ')');
        ng.addColorStop(1, 'rgba(0,229,255,0)');
        c.save();
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = ng;
        c.fillRect(0, 0, W, H);
        c.restore();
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
        S.time += dt;
        updateSkills(dt);
        updateCores(dt);
        updateWaves(dt);
        updatePlayer(dt);
        updateEnemies(dt);
        updateBullets(dt);
        spawnLogic(dt);
        if (S.comboTimer > 0) { S.comboTimer -= dt; if (S.comboTimer <= 0) S.combo = 0; }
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
        hurt: function (n) { if (S.mode === 'playing') { S.player.iframes = 0; damagePlayer(n == null ? 999 : n); } },
        win: function () { if (S.mode === 'playing' && S.boss) hurtEnemy(S.boss, 9999999, S.boss.x, S.boss.y, '#fff', true); },
        boss: function () { return forceBoss(); },
        wave: function (n) {
          if (S.mode !== 'playing') return;
          const w = clamp(Math.floor(n || 1), 1, 99);
          S.wave = w; S.waveTime = 0;
          if (w >= BOSS_WAVE && w % BOSS_WAVE === 0) forceBoss();
        },
        charge: function (n) { if (S) addNova(n == null ? NOVA_MAX : n); },
        core: function (x, y) {
          if (typeof x === 'number' && typeof y === 'number') {
            return useCore({ x: clamp(x, 46, view.W - 46), y: clamp(y, 128, Math.max(140, view.H - 150)) });
          }
          return useCore();
        },
        nova: function () { return useNova(); },
        spawn: function (type) {
          if (S.mode !== 'playing') return;
          const e = makeEnemy(type || 'spitter', clamp(view.W / 2 + rand(-70, 70), 30, view.W - 30), clamp(view.H * 0.34, 60, view.H - 60));
          S.enemies.push(e);
        },
        bullets: function (n, x, y, r) {
          if (S.mode !== 'playing') return 0;
          const count = Math.max(1, Math.floor(n || 8));
          const cx = typeof x === 'number' ? x : (S.cores.length ? S.cores[0].x : S.player.x);
          const cy = typeof y === 'number' ? y : (S.cores.length ? S.cores[0].y : S.player.y);
          const rad = typeof r === 'number' ? r : 90;
          for (let i = 0; i < count; i++) {
            const a = (i / count) * TAU + rand(-0.1, 0.1);
            pushEBullet(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, -Math.cos(a) * 110, -Math.sin(a) * 110, 5, 7, '#ff4d5a', 'dbg');
          }
          return S.eBullets.length;
        },
        state: function () {
          return {
            conversions: S.conversions, nova: S.nova, coreCd: S.coreCd, coreActive: S.cores.length,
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
      const ro = new ResizeObserver(() => resize());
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
          conversions: S.conversions, coreAbsorbed: S.coreAbsorbed,
          nova: +S.nova.toFixed(1), novaCount: S.novaCount, novaCleared: S.novaCleared, novaHits: S.novaHits,
          coreCd: +Math.max(0, S.coreCd).toFixed(2), coreActive: S.cores.length, coreTotal: S.coreTotal,
          enemies: S.enemies.length, bullets: S.bullets.length, enemyBullets: S.eBullets.length,
          shotsFired: S.shotsFired, boostedShots: S.boostedShots,
          player: { x: Math.round(S.player.x), y: Math.round(S.player.y) },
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
    id: 'gravity-sling',
    order: 2,
    no: '02',
    badge: 'NEW',
    icon: '🌀',
    title: 'GRAVITY SLING',
    kr: '그래비티 슬링',
    sub: '중력 궤도 역습 액션',
    tags: ['중력 코어 역전', '초신성 붕괴', '탄막 역전 CONVERT', '보스 SINGULARITY TITAN'],
    desc: '중력 코어(싱귤러리티)를 펼쳐 적의 빨간 탄막을 휘어잡아 시안·골드 탄환으로 역전(CONVERT!)한다. 코어에 흡수된 에너지가 가득 차면 초신성(Supernova)으로 화면 전체의 적과 탄막을 쓸어버린다. 웨이브가 오를수록 다방향 탄막 적·저격수·중력 방해자가 출동하고, WAVE 5에서 SINGULARITY TITAN이 기다린다 — 격파하면 STAGE CLEAR!',
    getBest: loadBest,
    mount: mount
  });
})();
