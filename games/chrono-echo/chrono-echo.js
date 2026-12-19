/* ============================================================================
 * FLUX ARCADE · TITLE 01 — CHRONO ECHO (크로노 에코)
 * 시간 분신 협동 액션: 12초마다 시간 루프가 한 바퀴 돌고, 방금 지나간 루프의
 * 내 움직임·공격·스킬이 홀로그램 '시간 분신(에코)'으로 되감겨 현재의 나와
 * 함께 싸운다. 가까이서 궤적이 겹치면 번개 '공명 콤보'가 이어져 추가 피해!
 * ========================================================================== */
(function () {
  'use strict';
  const FA = window.FluxArcade;
  if (!FA) return;

  const TAU = Math.PI * 2;
  const LOOP_LEN = 12;          // seconds per time loop
  const MAX_ECHOES = 4;         // player + 4 echoes = 5 fighters max
  const BOSS_LOOP = 5;          // Warden appears after 5 completed loops (60s)
  const BEST_KEY = 'flux.best.chrono-echo';
  const PULSE_CD = 7;
  const OVER_CD = 16;
  const OVER_DUR = 6;
  const ECHO_COLORS = ['#ff2bd6', '#9dff4d', '#ffb020', '#9b7bff'];

  /* ---------------- helpers ---------------- */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
  const audio = () => window.FluxAudio || { shoot() {}, echoShoot() {}, hit() {}, kill() {}, bossHit() {}, hurt() {}, pulse() {}, overdrive() {}, resonance() {}, loopRewind() {}, bossWarn() {}, gameover() {}, clear() {}, ui() {}, unlock() {}, get muted() { return false; }, toggle() { return false; } };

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

  function loadBest() {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      if (!raw) return { score: 0, combo: 0 };
      const v = JSON.parse(raw);
      if (typeof v === 'number') return { score: v, combo: 0 };
      return { score: Number(v.score) || 0, combo: Number(v.combo) || 0 };
    } catch (e) { return { score: 0, combo: 0 }; }
  }
  function saveBest(b) {
    try { localStorage.setItem(BEST_KEY, JSON.stringify({ score: b.score, combo: b.combo })); } catch (e) {}
  }

  /* ---------------- DOM template ---------------- */
  function template() {
    return `
<div class="ce-root" id="ce-root" data-mode="playing">
  <canvas id="ce-canvas" aria-label="CHRONO ECHO 게임 화면"></canvas>
  <div class="ce-ui">
    <div class="ce-top">
      <button class="ce-btn ce-back" id="ce-back" type="button" aria-label="아케이드로 돌아가기">◀ <span>ARCADE</span></button>
      <div class="ce-score"><span class="ce-k">SCORE</span><b id="ce-score">0</b></div>
      <button class="ce-btn ce-mute" id="ce-mute" type="button" aria-label="음소거 전환">🔊</button>
    </div>
    <div class="ce-loop">
      <span class="ce-loop-name">LOOP <b id="ce-loop">01</b></span>
      <div class="ce-loop-track"><i id="ce-loopfill"></i></div>
      <span class="ce-loop-sec" id="ce-looptime">12.0s</span>
    </div>
    <div class="ce-sub">
      <div class="ce-hp" aria-label="체력"><i id="ce-hpfill"></i><em id="ce-hptext">100</em></div>
      <div class="ce-chips">
        <span class="ce-chip echo" id="ce-echochip">◈ ECHO ×0</span>
        <span class="ce-chip res" id="ce-reschip">⚡ RES ×0</span>
        <span class="ce-chip combo" id="ce-combochip">COMBO 0</span>
      </div>
    </div>
    <div class="ce-boss" id="ce-boss" hidden>
      <span class="ce-boss-name">⚠ CHRONO WARDEN ⚠</span>
      <div class="ce-boss-track"><i id="ce-bossfill"></i></div>
    </div>
    <div class="ce-banner" id="ce-banner" aria-live="polite"></div>
    <div class="ce-hint" id="ce-hint">화면을 드래그해 이동 · 자동 조준 사격<br><b>12초마다 과거의 분신이 합류 · 가까이 붙으면 공명 콤보 ⚡</b></div>
    <div class="ce-skills">
      <button class="ce-skill pulse" id="ce-pulse" type="button" aria-label="타임 펄스 (Space)">
        <span class="ce-skill-ico">⚡</span><span class="ce-skill-name">타임 펄스</span><i class="ce-cd" id="ce-pulsecd"></i>
      </button>
      <button class="ce-skill over" id="ce-overdrive" type="button" aria-label="에코 폭주 (Shift)">
        <span class="ce-skill-ico">🌀</span><span class="ce-skill-name">에코 폭주</span><i class="ce-cd" id="ce-overdcd"></i>
      </button>
    </div>
    <div class="ce-overlay" id="ce-result" hidden>
      <div class="ce-card" id="ce-card" role="dialog" aria-modal="true" aria-labelledby="ce-rtitle">
        <div class="ce-rkicker" id="ce-rkicker">RESULT</div>
        <h2 class="ce-rtitle" id="ce-rtitle">GAME OVER</h2>
        <p class="ce-rsub" id="ce-rsub"></p>
        <div class="ce-stats">
          <div><span>SCORE</span><b id="ce-rscore">0</b></div>
          <div><span>BEST</span><b id="ce-rbest">0</b></div>
          <div><span>LOOPS</span><b id="ce-rloops">0</b></div>
          <div><span>MAX COMBO</span><b id="ce-rcombo">0</b></div>
          <div><span>ECHOES</span><b id="ce-rechoes">0</b></div>
          <div><span>KILLS</span><b id="ce-rkills">0</b></div>
          <div><span>MAX RESONANCE</span><b id="ce-rres">0</b></div>
          <div><span>TIME</span><b id="ce-rtime">0s</b></div>
        </div>
        <div class="ce-newbest" id="ce-newbest" hidden>★ NEW BEST ★</div>
        <div class="ce-rbtns">
          <button class="ce-rbtn primary" id="ce-retry" type="button">🔄 다시 도전</button>
          <button class="ce-rbtn" id="ce-exit" type="button">◀ 아케이드로</button>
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
    const root = $('ce-root');
    const canvas = $('ce-canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    const el = {
      score: $('ce-score'), loop: $('ce-loop'), loopfill: $('ce-loopfill'), looptime: $('ce-looptime'),
      hpfill: $('ce-hpfill'), hptext: $('ce-hptext'),
      echochip: $('ce-echochip'), reschip: $('ce-reschip'), combochip: $('ce-combochip'),
      boss: $('ce-boss'), bossfill: $('ce-bossfill'),
      banner: $('ce-banner'), hint: $('ce-hint'),
      pulse: $('ce-pulse'), over: $('ce-overdrive'), pulsecd: $('ce-pulsecd'), overdcd: $('ce-overdcd'),
      result: $('ce-result'), card: $('ce-card'), rtitle: $('ce-rtitle'), rkicker: $('ce-rkicker'), rsub: $('ce-rsub'),
      rscore: $('ce-rscore'), rbest: $('ce-rbest'), rloops: $('ce-rloops'), rcombo: $('ce-rcombo'),
      rechoes: $('ce-rechoes'), rkills: $('ce-rkills'), rres: $('ce-rres'), rtime: $('ce-rtime'),
      newbest: $('ce-newbest'), retry: $('ce-retry'), exit: $('ce-exit'),
      back: $('ce-back'), mute: $('ce-mute')
    };

    const view = { W: 390, H: 700, dpr: 1 };
    const input = { joy: null, keys: Object.create(null) };
    let S = null;
    let echoSerial = 0;
    let raf = 0;
    let lastTs = 0;
    let destroyed = false;
    let pausedByHide = false;
    let bannerTimer = 0;
    let hintHidden = false;
    const hudCache = Object.create(null);
    const DEBUG = /[?&]debug=1/.test(location.search);

    /* ---------------- state ---------------- */
    function makeStars(W, H) {
      const arr = [];
      for (let i = 0; i < 74; i++) {
        arr.push({ x: Math.random() * W, y: Math.random() * H, z: rand(0.25, 1), tw: rand(0, TAU) });
      }
      return arr;
    }

    function newState() {
      const W = view.W, H = view.H;
      return {
        mode: 'playing',
        t: 0, time: 0, loopTime: 0, loopIndex: 0,
        echoesSummoned: 0,
        player: { x: W / 2, y: H * 0.6, vx: 0, vy: 0, r: 13, hp: 100, maxHp: 100, iframes: 0, flash: 0, aim: -Math.PI / 2 },
        echoes: [],
        record: { moves: [[0, W / 2, H * 0.6]], events: [] },
        enemies: [], bullets: [], eBullets: [], particles: [], floaters: [], rings: [],
        stars: makeStars(W, H),
        score: 0, combo: 0, comboTimer: 0, maxCombo: 0, kills: 0,
        links: [], maxLinks: 0, prevLinkKeys: '', prevLinkCount: 0, playerBonus: 1,
        fireTimer: 0, spawnTimer: 1.0,
        cooldowns: { pulse: 0, overdrive: 0 }, overdrive: 0,
        shake: 0, flash: 0,
        boss: null, bossSpawned: false,
        pendingResult: null, resultShown: false,
        started: false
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
      audio().unlock();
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
      audio().unlock();
      const k = (e.key || '').toLowerCase();
      if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' || k === ' ') e.preventDefault();
      if (k === ' ') { if (!e.repeat) usePulse(); return; }
      if (k === 'shift') { if (!e.repeat) useOverdrive(); return; }
      if (k === 'escape') { exitToArcade(); return; }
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

    /* ---------------- audio helpers ---------------- */
    function syncMuteBtn() {
      if (!el.mute) return;
      const m = audio().muted;
      el.mute.textContent = m ? '🔇' : '🔊';
      el.mute.classList.toggle('off', m);
    }
    el.mute.addEventListener('click', () => {
      audio().toggle();
      syncMuteBtn();
      if (window.FluxUI && window.FluxUI.paintMute) window.FluxUI.paintMute();
    });
    function exitToArcade() {
      if (opts.onExit) opts.onExit();
    }
    el.back.addEventListener('click', () => { audio().ui(); exitToArcade(); });

    el.pulse.addEventListener('click', (e) => { e.preventDefault(); audio().unlock(); usePulse(); });
    el.over.addEventListener('click', (e) => { e.preventDefault(); audio().unlock(); useOverdrive(); });
    el.retry.addEventListener('click', () => { audio().ui(); hideResult(); resetRun(); });
    el.exit.addEventListener('click', () => { audio().ui(); exitToArcade(); });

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
      S.floaters.push({ x, y, text, color: color || '#9dff4d', size: size || 14, life: 0.9, max: 0.9, vy: -44 });
    }
    function updateFx(dt) {
      // particles
      for (let i = S.particles.length - 1; i >= 0; i--) {
        const p = S.particles[i];
        p.life -= dt;
        if (p.life <= 0) { S.particles.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= (1 - 2.4 * dt); p.vy *= (1 - 2.4 * dt);
      }
      if (S.particles.length > 460) S.particles.splice(0, S.particles.length - 460);
      // floaters
      for (let i = S.floaters.length - 1; i >= 0; i--) {
        const f = S.floaters[i];
        f.life -= dt; f.y += f.vy * dt; f.vy *= (1 - 1.6 * dt);
        if (f.life <= 0) S.floaters.splice(i, 1);
      }
      // rings
      updateRings(dt);
      // stars
      for (const st of S.stars) {
        st.y += (6 + st.z * 16) * dt;
        if (st.y > view.H + 2) { st.y = -2; st.x = Math.random() * view.W; }
      }
      // shake & flash
      S.shake = Math.max(0, S.shake - dt * 34);
      S.flash = Math.max(0, S.flash - dt * 2.2);
      S.player.flash = Math.max(0, S.player.flash - dt * 3.5);
      if (!hintHidden && S.time > 4.5) { hintHidden = true; el.hint.classList.add('hide'); }
    }

    /* ---------------- recording / echoes ---------------- */
    function completeLoop() {
      const p = S.player;
      echoSerial++;
      const idx = (echoSerial - 1) % ECHO_COLORS.length;
      const snap = {
        id: echoSerial,
        name: 'E' + (((echoSerial - 1) % 4) + 1),
        color: ECHO_COLORS[idx],
        moves: S.record.moves,
        events: S.record.events,
        mPtr: 0, evPtr: 0,
        x: p.x, y: p.y, bonus: 1, pulse: 0
      };
      S.echoes.push(snap);
      if (S.echoes.length > MAX_ECHOES) S.echoes.shift();
      S.echoesSummoned++;
      S.loopIndex++;
      S.loopTime = 0;
      S.record = { moves: [[0, p.x, p.y]], events: [] };
      for (const e of S.echoes) { e.mPtr = 0; e.evPtr = 0; }

      // time-loop heal
      p.hp = Math.min(p.maxHp, p.hp + 8);
      S.flash = 0.55;
      S.shake = Math.max(S.shake, 7);
      S.rings.push({ type: 'surge', x: p.x, y: p.y, r: 12, maxR: Math.max(view.W, view.H) * 0.62, life: 0, dur: 0.65, color: '#00e5ff' });
      S.rings.push({ type: 'surge', x: p.x, y: p.y, r: 8, maxR: 190, life: 0, dur: 0.45, color: snap.color });
      audio().loopRewind();
      banner('TIME LOOP ' + pad2(S.loopIndex + 1) + ' · ' + snap.name + ' SYNC', false, 1700);
      floater(p.x, p.y - 30, 'ECHO ×' + S.echoes.length, snap.color, 15);

      if (S.loopIndex >= BOSS_LOOP && !S.bossSpawned) {
        setTimeout(() => { if (!destroyed && S && S.mode === 'playing') spawnBoss(); }, 900);
      }
    }

    function sampleEcho(e, t) {
      const m = e.moves;
      if (!m || !m.length) return { x: view.W / 2, y: view.H / 2 };
      while (e.mPtr < m.length - 1 && m[e.mPtr + 1][0] <= t) e.mPtr++;
      const a = m[e.mPtr];
      const b = m[Math.min(e.mPtr + 1, m.length - 1)];
      if (b === a || b[0] <= a[0]) return { x: a[1], y: a[2] };
      const k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
      return { x: lerp(a[1], b[1], k), y: lerp(a[2], b[2], k) };
    }

    function updateEchoes(dt) {
      for (const e of S.echoes) {
        const pos = sampleEcho(e, S.loopTime);
        e.x = pos.x; e.y = pos.y;
        while (e.evPtr < e.events.length && e.events[e.evPtr].t <= S.loopTime) {
          const ev = e.events[e.evPtr++];
          if (ev.type === 'shot') {
            const tgt = nearestEnemy(e.x, e.y);
            if (tgt) {
              const ang = Math.atan2(tgt.y - e.y, tgt.x - e.x);
              const dmg = 8.4 * (e.bonus || 1) * (S.overdrive > 0 ? 1.2 : 1);
              if (S.overdrive > 0) {
                for (const off of [-0.15, 0, 0.15]) shootBullet(e.x, e.y, ang + off, dmg * 0.8, e.color, 580, 4, 'echo');
              } else {
                shootBullet(e.x, e.y, ang, dmg, e.color, 560, 4, 'echo');
              }
              audio().echoShoot();
            }
          } else if (ev.type === 'pulse') {
            castPulse(e.x, e.y, e.color, 34 * (e.bonus || 1), true);
          } else if (ev.type === 'overdrive') {
            for (let k = 0; k < 9; k++) shootBullet(e.x, e.y, (k / 9) * TAU + e.id, 14, e.color, 430, 4.5, 'echo');
            S.rings.push({ type: 'surge', x: e.x, y: e.y, r: 10, maxR: 160, life: 0, dur: 0.42, color: e.color });
            audio().resonance();
          }
        }
      }
    }

    /* ---------------- entities ---------------- */
    function nearestEnemy(x, y) {
      let best = null, bd = Infinity;
      for (const e of S.enemies) {
        const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    }

    function shootBullet(x, y, ang, dmg, color, speed, r, owner) {
      S.bullets.push({ x: x + Math.cos(ang) * 10, y: y + Math.sin(ang) * 10, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, r: r || 4.5, dmg, color: color || '#7df9ff', owner: owner || 'player', life: 1.6 });
    }

    function makeEnemy(type, x, y) {
      const L = S.loopIndex;
      const scale = 1 + L * 0.22;
      const base = {
        drifter: { r: 12, hp: 24, speed: 86, score: 100, dmg: 10, color: '#ff2bd6' },
        orbiter: { r: 13, hp: 36, speed: 74, score: 150, dmg: 8, color: '#ffb020' },
        brute: { r: 22, hp: 115, speed: 46, score: 300, dmg: 18, color: '#ff4d6d' }
      }[type] || { r: 12, hp: 24, speed: 86, score: 100, dmg: 10, color: '#ff2bd6' };
      const hp = base.hp * (type === 'brute' ? 1 + L * 0.18 : scale);
      return {
        type, x, y, r: base.r, hp, maxHp: hp, speed: base.speed * (type === 'brute' ? 1 : 1 + L * 0.04),
        score: base.score, dmg: base.dmg, color: base.color,
        ang: rand(0, TAU), seed: rand(0, 100), dir: Math.random() < 0.5 ? 1 : -1,
        fireTimer: rand(1.2, 2.4), stasis: 0, flash: 0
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

    function spawnLogic(dt) {
      if (S.bossSpawned) return;
      S.spawnTimer -= dt;
      if (S.spawnTimer > 0) return;
      const nonBoss = S.enemies.length;
      if (nonBoss >= 24) { S.spawnTimer = 0.5; return; }
      const L = S.loopIndex;
      const interval = clamp(1.65 - L * 0.2 - S.time * 0.005, 0.62, 1.65);
      S.spawnTimer = interval;
      const roll = Math.random();
      let type = 'drifter';
      if (L >= 1 && roll < 0.14) type = 'brute';
      else if (S.time > 5 && roll < 0.46) type = 'orbiter';
      let pos = edgeSpawn();
      S.enemies.push(makeEnemy(type, pos.x, pos.y));
      if (L >= 2 && Math.random() < 0.35) {
        pos = edgeSpawn();
        S.enemies.push(makeEnemy(Math.random() < 0.7 ? 'drifter' : 'orbiter', pos.x, pos.y));
      }
    }

    function spawnBoss() {
      if (S.bossSpawned) return;
      S.bossSpawned = true;
      const W = view.W;
      const hp = 2200;
      const boss = {
        type: 'boss', x: W / 2, y: Math.min(120, view.H * 0.2), r: 42, hp, maxHp: hp, speed: 44,
        score: 3000, dmg: 26, color: '#ff2b5e', ang: 0, seed: 0, stasis: 0, flash: 0,
        fireTimer: 1.6, aimedTimer: 1.0, summonTimer: 7, phase: 0
      };
      S.enemies.push(boss);
      S.boss = boss;
      el.boss.hidden = false;
      S.shake = 14; S.flash = 0.45;
      banner('⚠ CHRONO WARDEN APPROACHING ⚠', true, 2400);
      audio().bossWarn();
    }

    function hurtEnemy(e, dmg, x, y, color, silent) {
      if (!e || e.hp <= 0) return;
      e.hp -= dmg;
      e.flash = 1;
      if (!silent) {
        if (e.type === 'boss') audio().bossHit(); else audio().hit();
        if (Math.random() < 0.6) S.particles.push(spark(x, y, color || e.color, 180));
      }
      if (e.hp <= 0) killEnemy(e);
    }

    function comboMult() {
      return Math.min(5, 1 + Math.floor(S.combo / 5) * 0.5);
    }

    function killEnemy(e) {
      const i = S.enemies.indexOf(e);
      if (i >= 0) S.enemies.splice(i, 1);
      if (e.type === 'boss') S.boss = null;
      S.combo++;
      S.comboTimer = 2.6;
      S.kills++;
      if (S.combo > S.maxCombo) S.maxCombo = S.combo;
      const pts = Math.round(e.score * comboMult());
      S.score += pts;
      const big = e.type === 'boss' || e.type === 'brute';
      floater(e.x, e.y, '+' + fmt(pts), big ? '#ffd24d' : '#9dff4d', e.type === 'boss' ? 24 : big ? 18 : 14);
      explosion(e.x, e.y, e.color, e.type === 'boss' ? 70 : e.type === 'brute' ? 26 : 14);
      audio().kill();
      S.shake = Math.max(S.shake, e.type === 'boss' ? 26 : e.type === 'brute' ? 9 : 3);
      if (e.type === 'brute') {
        S.rings.push({ type: 'boom', x: e.x, y: e.y, r: 12, maxR: 92, life: 0, dur: 0.35, color: e.color });
      }
      if (e.type === 'boss') onBossDown();
    }

    function onBossDown() {
      el.boss.hidden = true;
      S.pendingResult = { at: S.t + 1.15, clear: true };
      S.flash = 0.9; S.shake = 24;
      banner('🏆 CHRONO WARDEN DOWN!', false, 1500);
      audio().clear();
      for (const e of S.enemies.slice()) explosion(e.x, e.y, e.color, 12);
      S.enemies.length = 0;
      for (const b of S.eBullets) S.particles.push(spark(b.x, b.y, '#ff5c7a', 120));
      S.eBullets.length = 0;
    }

    function damagePlayer(amount, src) {
      const p = S.player;
      if (p.iframes > 0 || S.mode !== 'playing') return;
      p.hp -= amount;
      p.iframes = 0.85;
      p.flash = 1;
      S.combo = 0; S.comboTimer = 0;
      S.shake = Math.max(S.shake, 10);
      S.flash = Math.max(S.flash, 0.3);
      audio().hurt();
      floater(p.x, p.y - 22, '-' + Math.round(amount), '#ff5c7a', 15);
      explosion(p.x, p.y, '#ff5c7a', 8);
      if (p.hp <= 0) { p.hp = 0; gameOver(); }
    }

    function gameOver() {
      S.mode = 'over';
      S.pendingResult = { at: S.t + 0.95, clear: false };
      S.shake = 20; S.flash = 0.6;
      explosion(S.player.x, S.player.y, '#00e5ff', 40);
      audio().gameover();
      banner('TIME COLLAPSED', true, 1400);
    }

    /* ---------------- skills ---------------- */
    function castPulse(x, y, color, dmg, fromEcho) {
      const maxR = 240;
      S.rings.push({ type: 'pulse', x, y, r: 14, maxR, life: 0, dur: 0.5, color: color || '#00e5ff', hit: new Set(), dmg: dmg || 55, fromEcho: !!fromEcho });
      S.shake = Math.max(S.shake, 8);
      S.flash = Math.max(S.flash, 0.22);
      audio().pulse();
    }
    function usePulse() {
      if (!S || S.mode !== 'playing' || S.cooldowns.pulse > 0) return;
      S.cooldowns.pulse = PULSE_CD;
      castPulse(S.player.x, S.player.y, '#00e5ff', 55 * (S.playerBonus || 1), false);
      S.record.events.push({ t: S.loopTime, type: 'pulse' });
      S.particles.push({ x: S.player.x, y: S.player.y, vx: 0, vy: 0, life: 0.3, max: 0.3, size: 8, color: '#ffffff', type: 'flare' });
    }
    function useOverdrive() {
      if (!S || S.mode !== 'playing' || S.cooldowns.overdrive > 0) return;
      S.cooldowns.overdrive = OVER_CD;
      S.overdrive = OVER_DUR;
      audio().overdrive();
      banner('🌀 ECHO OVERDRIVE!', false, 1400);
      S.shake = Math.max(S.shake, 8);
      S.rings.push({ type: 'surge', x: S.player.x, y: S.player.y, r: 10, maxR: 230, life: 0, dur: 0.5, color: '#ff2bd6' });
      S.record.events.push({ t: S.loopTime, type: 'overdrive' });
    }

    function updateSkills(dt) {
      if (S.cooldowns.pulse > 0) S.cooldowns.pulse = Math.max(0, S.cooldowns.pulse - dt);
      if (S.cooldowns.overdrive > 0) S.cooldowns.overdrive = Math.max(0, S.cooldowns.overdrive - dt);
      if (S.overdrive > 0) S.overdrive = Math.max(0, S.overdrive - dt);
    }

    function updateRings(dt) {
      for (let i = S.rings.length - 1; i >= 0; i--) {
        const r = S.rings[i];
        r.life += dt;
        const k = clamp(r.life / r.dur, 0, 1);
        const eOut = 1 - Math.pow(1 - k, 3);
        r.r = lerp(r.type === 'pulse' ? 14 : 10, r.maxR, eOut);
        if (r.type === 'pulse') {
          for (let j = S.enemies.length - 1; j >= 0; j--) {
            const en = S.enemies[j];
            if (r.hit.has(en)) continue;
            const d = Math.hypot(en.x - r.x, en.y - r.y);
            if (d <= r.r + en.r) {
              r.hit.add(en);
              hurtEnemy(en, r.dmg, en.x, en.y, r.color, false);
              if (en.hp > 0) {
                const a = Math.atan2(en.y - r.y, en.x - r.x);
                if (en.type !== 'boss') { en.x += Math.cos(a) * 26; en.y += Math.sin(a) * 26; }
                en.stasis = Math.max(en.stasis || 0, en.type === 'boss' ? 0.7 : 1.5);
              }
              S.particles.push(spark(en.x, en.y, r.color, 220));
            }
          }
          for (let j = S.eBullets.length - 1; j >= 0; j--) {
            const b = S.eBullets[j];
            if (Math.hypot(b.x - r.x, b.y - r.y) <= r.r + 7) {
              S.particles.push(spark(b.x, b.y, '#7df9ff', 120));
              S.eBullets.splice(j, 1);
              S.score += 5;
            }
          }
        }
        if (r.life >= r.dur) S.rings.splice(i, 1);
      }
    }

    /* ---------------- player ---------------- */
    function updatePlayer(dt) {
      const p = S.player;
      const jv = joyVector();
      const sp = 270 * (S.overdrive > 0 ? 1.12 : 1);
      const k = 1 - Math.pow(0.0006, dt);
      p.vx = lerp(p.vx, jv.x * sp, k);
      p.vy = lerp(p.vy, jv.y * sp, k);
      p.x = clamp(p.x + p.vx * dt, 16, view.W - 16);
      p.y = clamp(p.y + p.vy * dt, 16, view.H - 16);
      p.iframes = Math.max(0, p.iframes - dt);

      // engine trail sparks
      if (Math.hypot(p.vx, p.vy) > 60 && Math.random() < dt * 42) {
        S.particles.push({ x: p.x + rand(-4, 4), y: p.y + rand(-4, 4), vx: -p.vx * 0.12 + rand(-14, 14), vy: -p.vy * 0.12 + rand(-14, 14), life: 0.3, max: 0.3, size: rand(1.4, 2.6), color: '#00e5ff', type: 'dot' });
      }

      // record movement for the next echo
      S.record.moves.push([S.loopTime, p.x, p.y]);

      // auto-aim + auto-fire
      const tgt = nearestEnemy(p.x, p.y);
      if (tgt) p.aim = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      S.fireTimer -= dt;
      if (S.fireTimer <= 0 && tgt) {
        const od = S.overdrive > 0;
        S.fireTimer = od ? 0.085 : 0.155;
        const dmg = 12 * (S.playerBonus || 1) * (od ? 1.15 : 1);
        if (od) {
          for (const off of [-0.17, 0, 0.17]) shootBullet(p.x, p.y, p.aim + off, dmg, '#7df9ff', 660, 4.5, 'player');
        } else {
          shootBullet(p.x, p.y, p.aim, dmg, '#7df9ff', 660, 4.5, 'player');
        }
        S.record.events.push({ t: S.loopTime, type: 'shot' });
        audio().shoot();
      }
    }

    /* ---------------- enemies ---------------- */
    function updateEnemies(dt) {
      const p = S.player;
      for (let i = S.enemies.length - 1; i >= 0; i--) {
        const e = S.enemies[i];
        const sf = e.stasis > 0 ? 0.28 : 1;
        e.stasis = Math.max(0, e.stasis - dt);
        e.flash = Math.max(0, e.flash - dt * 6);
        const dx = p.x - e.x, dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;

        if (e.type === 'drifter') {
          const wob = Math.sin(S.time * 3.2 + e.seed) * 0.36;
          const ang = Math.atan2(dy, dx) + wob;
          e.ang = ang;
          e.x += Math.cos(ang) * e.speed * sf * dt;
          e.y += Math.sin(ang) * e.speed * sf * dt;
        } else if (e.type === 'orbiter') {
          const want = 190;
          const radial = clamp((d - want) / 70, -1, 1);
          let vx = (dx / d) * radial + (-dy / d) * e.dir * 0.85;
          let vy = (dy / d) * radial + (dx / d) * e.dir * 0.85;
          const l = Math.hypot(vx, vy) || 1;
          e.x += (vx / l) * e.speed * sf * dt;
          e.y += (vy / l) * e.speed * sf * dt;
          e.ang += dt * 1.7;
          e.fireTimer -= dt * sf;
          if (e.fireTimer <= 0 && d < 620) {
            e.fireTimer = rand(1.9, 2.8);
            const a = Math.atan2(dy, dx);
            const spd = 160 + S.loopIndex * 12;
            S.eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 5, dmg: 8, life: 7, color: '#ffb020' });
          }
        } else if (e.type === 'brute') {
          e.ang += dt * 0.8;
          e.x += (dx / d) * e.speed * sf * dt;
          e.y += (dy / d) * e.speed * sf * dt;
        } else if (e.type === 'boss') {
          updateBoss(e, dt, sf, d, dx, dy);
        }

        // contact damage
        if (d < e.r + p.r - 2) damagePlayer(e.dmg, e);
      }
    }

    function updateBoss(b, dt, sf, d, dx, dy) {
      const p = S.player;
      b.ang += dt * 0.9;
      b.phase += dt;
      const want = 205;
      const radial = clamp((d - want) / 90, -1, 1);
      let vx = (dx / d) * radial + (-dy / d) * Math.cos(b.phase * 0.9) * 0.8;
      let vy = (dy / d) * radial + (dx / d) * Math.cos(b.phase * 0.9) * 0.8;
      const l = Math.hypot(vx, vy) || 1;
      b.x = clamp(b.x + (vx / l) * b.speed * sf * dt, 54, view.W - 54);
      b.y = clamp(b.y + (vy / l) * b.speed * sf * dt, 100, view.H - 70);

      b.fireTimer -= dt * sf;
      if (b.fireTimer <= 0) {
        b.fireTimer = 1.75;
        const n = 10, off = b.ang;
        for (let k = 0; k < n; k++) {
          const a = off + (k / n) * TAU;
          S.eBullets.push({ x: b.x + Math.cos(a) * b.r * 0.8, y: b.y + Math.sin(a) * b.r * 0.8, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, r: 5.5, dmg: 9, life: 8, color: '#ff3c6e' });
        }
        audio().shoot();
      }
      b.aimedTimer -= dt * sf;
      if (b.aimedTimer <= 0) {
        b.aimedTimer = 1.05;
        const a = Math.atan2(p.y - b.y, p.x - b.x);
        for (const o of [-0.17, 0.17]) {
          S.eBullets.push({ x: b.x, y: b.y, vx: Math.cos(a + o) * 250, vy: Math.sin(a + o) * 250, r: 5, dmg: 11, life: 8, color: '#ff7b3d' });
        }
        audio().echoShoot();
      }
      b.summonTimer -= dt;
      if (b.summonTimer <= 0) {
        b.summonTimer = 7.5;
        for (let k = 0; k < 2; k++) {
          const a = rand(0, TAU);
          const sx = clamp(b.x + Math.cos(a) * 90, 20, view.W - 20);
          const sy = clamp(b.y + Math.sin(a) * 90, 20, view.H - 20);
          S.enemies.push(makeEnemy('drifter', sx, sy));
        }
        floater(b.x, b.y - 50, 'SUMMON', '#ff8fa3', 13);
      }
    }

    /* ---------------- bullets ---------------- */
    function updateBullets(dt) {
      const p = S.player;
      for (let i = S.bullets.length - 1; i >= 0; i--) {
        const b = S.bullets[i];
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        if (b.life <= 0 || b.x < -30 || b.x > view.W + 30 || b.y < -30 || b.y > view.H + 30) { S.bullets.splice(i, 1); continue; }
        for (let j = S.enemies.length - 1; j >= 0; j--) {
          const e = S.enemies[j];
          const rr = e.r + b.r;
          const dx = b.x - e.x, dy = b.y - e.y;
          if (dx * dx + dy * dy <= rr * rr) {
            S.particles.push(spark(b.x, b.y, b.color, 150));
            hurtEnemy(e, b.dmg, b.x, b.y, b.color, false);
            S.bullets.splice(i, 1);
            break;
          }
        }
      }
      for (let i = S.eBullets.length - 1; i >= 0; i--) {
        const b = S.eBullets[i];
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        if (b.life <= 0 || b.x < -40 || b.x > view.W + 40 || b.y < -40 || b.y > view.H + 40) { S.eBullets.splice(i, 1); continue; }
        const rr = p.r + b.r - 2;
        const dx = b.x - p.x, dy = b.y - p.y;
        if (dx * dx + dy * dy <= rr * rr) {
          damagePlayer(b.dmg, b);
          S.particles.push(spark(b.x, b.y, b.color, 180));
          S.eBullets.splice(i, 1);
        }
      }
    }

    /* ---------------- resonance ---------------- */
    function updateResonance(dt) {
      const p = S.player;
      const nodes = [{ isPlayer: true, x: p.x, y: p.y, color: '#00e5ff', bonus: 1 }];
      for (const e of S.echoes) nodes.push({ isPlayer: false, x: e.x, y: e.y, color: e.color, echo: e, bonus: 1 });
      const R = S.overdrive > 0 ? 235 : 168;
      const R2 = R * R;
      const links = [];
      const keys = [];
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i], b = nodes[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          if (dx * dx + dy * dy <= R2) {
            links.push({ a, b, seed: (i * 11 + j * 17) % 89 });
            keys.push(i + '-' + j);
            a.bonus += 0.12; b.bonus += 0.12;
          }
        }
      }
      S.links = links;
      S.playerBonus = nodes[0].bonus;
      for (const n of nodes) if (n.echo) n.echo.bonus = n.bonus;
      if (links.length > S.maxLinks) S.maxLinks = links.length;

      const keyStr = keys.join(',');
      if (keyStr !== S.prevLinkKeys) {
        if (links.length > S.prevLinkCount) audio().resonance();
        S.prevLinkKeys = keyStr;
        S.prevLinkCount = links.length;
      }

      if (!links.length || !S.enemies.length) return;
      for (const l of links) {
        for (let k = S.enemies.length - 1; k >= 0; k--) {
          const e = S.enemies[k];
          const d = pointSegDist(e.x, e.y, l.a.x, l.a.y, l.b.x, l.b.y);
          if (d < e.r + 15) {
            hurtEnemy(e, 30 * dt, e.x, e.y, '#7df9ff', true);
            if (Math.random() < dt * 10) S.particles.push(spark(e.x + rand(-8, 8), e.y + rand(-8, 8), '#bff8ff', 90));
          }
        }
      }
    }

    /* ---------------- loop / result ---------------- */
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
      const best = { score: Math.max(prevBest.score, S.score), combo: Math.max(prevBest.combo, S.maxCombo) };
      saveBest(best);

      el.card.classList.toggle('clear', clear);
      el.rkicker.textContent = clear ? 'STAGE CLEAR' : 'RESULT';
      el.rtitle.textContent = clear ? 'STAGE CLEAR!' : 'GAME OVER';
      el.rsub.textContent = clear
        ? 'CHRONO WARDEN 격파 완료! 시간의 루프를 완전히 정복했어요.'
        : '시간 루프가 무너졌어요. 다음엔 분신과 더 가까이 붙어 공명 콤보를 노려 봐요!';
      el.rscore.textContent = fmt(S.score);
      el.rbest.textContent = fmt(best.score);
      el.rloops.textContent = String(S.loopIndex);
      el.rcombo.textContent = String(S.maxCombo);
      el.rechoes.textContent = String(S.echoesSummoned);
      el.rkills.textContent = String(S.kills);
      el.rres.textContent = '×' + String(S.maxLinks);
      el.rtime.textContent = Math.round(S.time) + 's';
      el.newbest.hidden = !isNewBest;
      el.result.hidden = false;
      if (clear) audio().clear();
    }

    function hideResult() {
      el.result.hidden = true;
    }

    function resetRun() {
      echoSerial = 0;
      hintHidden = false;
      for (const k in hudCache) delete hudCache[k];
      S = newState();
      el.boss.hidden = true;
      el.hint.classList.remove('hide');
      el.banner.classList.remove('show');
      el.result.hidden = true;
      el.pulse.classList.remove('cooling');
      el.over.classList.remove('cooling', 'overdrive-on');
      audio().unlock();
      banner('LOOP 01 — 12초 뒤 과거의 내가 ECHO가 된다', false, 2200);
      S.rings.push({ type: 'surge', x: S.player.x, y: S.player.y, r: 8, maxR: 150, life: 0, dur: 0.5, color: '#00e5ff' });
    }

    /* ---------------- HUD ---------------- */
    function setText(node, key, val) {
      if (!node) return;
      if (hudCache[key] !== val) { hudCache[key] = val; node.textContent = val; }
    }
    function updateHud() {
      setText(el.score, 'score', fmt(S.score));
      setText(el.loop, 'loop', pad2(S.loopIndex + 1));
      setText(el.looptime, 'looptime', Math.max(0, LOOP_LEN - S.loopTime).toFixed(1) + 's');
      const fillPct = clamp(S.loopTime / LOOP_LEN, 0, 1) * 100;
      const fw = fillPct.toFixed(1) + '%';
      if (hudCache.fill !== fw) { hudCache.fill = fw; el.loopfill.style.width = fw; }
      const hpPct = clamp(S.player.hp / S.player.maxHp, 0, 1) * 100;
      const hw = hpPct.toFixed(1) + '%';
      if (hudCache.hp !== hw) { hudCache.hp = hw; el.hpfill.style.width = hw; }
      setText(el.hptext, 'hptext', String(Math.ceil(S.player.hp)));

      const ec = '◈ ECHO ×' + S.echoes.length;
      setText(el.echochip, 'echochip', ec);
      if (hudCache.echoOn !== (S.echoes.length > 0)) { hudCache.echoOn = S.echoes.length > 0; el.echochip.classList.toggle('on', S.echoes.length > 0); }

      const rc = '⚡ RES ×' + S.links.length;
      setText(el.reschip, 'reschip', rc);
      if (hudCache.resOn !== (S.links.length > 0)) { hudCache.resOn = S.links.length > 0; el.reschip.classList.toggle('on', S.links.length > 0); }

      const mult = comboMult();
      const cc = S.combo > 0 ? 'COMBO ' + S.combo + (mult > 1 ? ' ×' + mult : '') : 'COMBO 0';
      setText(el.combochip, 'combochip', cc);
      if (hudCache.comboOn !== (S.combo > 0)) { hudCache.comboOn = S.combo > 0; el.combochip.classList.toggle('on', S.combo > 0); }

      // skills
      const pc = S.cooldowns.pulse > 0;
      if (hudCache.pc !== pc) { hudCache.pc = pc; el.pulse.classList.toggle('cooling', pc); }
      if (pc) setText(el.pulsecd, 'pulsecd', String(Math.ceil(S.cooldowns.pulse)));
      const oc = S.cooldowns.overdrive > 0;
      if (hudCache.oc !== oc) { hudCache.oc = oc; el.over.classList.toggle('cooling', oc); }
      if (oc) setText(el.overdcd, 'overdcd', String(Math.ceil(S.cooldowns.overdrive)));
      const odOn = S.overdrive > 0;
      if (hudCache.odOn !== odOn) { hudCache.odOn = odOn; el.over.classList.toggle('overdrive-on', odOn); }

      if (S.boss) {
        const bp = clamp(S.boss.hp / S.boss.maxHp, 0, 1) * 100;
        const bw = bp.toFixed(1) + '%';
        if (hudCache.boss !== bw) { hudCache.boss = bw; el.bossfill.style.width = bw; }
      }
    }

    /* ---------------- draw ---------------- */
    function drawChronoRing(c) {
      const W = view.W, H = view.H;
      const cx = W / 2, cy = H * 0.46;
      const R = Math.min(W, H) * 0.36;
      c.save();
      c.lineWidth = 1.5;
      c.strokeStyle = 'rgba(0,229,255,0.10)';
      c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU - Math.PI / 2;
        const r1 = R + 6, r2 = R + (i % 3 === 0 ? 16 : 11);
        c.strokeStyle = 'rgba(0,229,255,' + (i % 3 === 0 ? '0.24' : '0.13') + ')';
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        c.stroke();
      }
      // loop progress arc (clockwise from top)
      const prog = clamp(S.loopTime / LOOP_LEN, 0, 1);
      c.lineWidth = 2.5;
      c.strokeStyle = 'rgba(0,229,255,0.34)';
      c.shadowColor = '#00e5ff'; c.shadowBlur = 10;
      c.beginPath();
      c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + prog * TAU);
      c.stroke();
      c.restore();
    }

    function drawWorld(c) {
      const W = view.W, H = view.H;
      // stars
      for (const st of S.stars) {
        const a = 0.22 + 0.5 * st.z * (0.6 + 0.4 * Math.sin(S.t * 2 + st.tw));
        c.fillStyle = 'rgba(160,235,255,' + a.toFixed(3) + ')';
        c.fillRect(st.x, st.y, 1 + st.z * 1.6, 1 + st.z * 1.6);
      }
      // grid
      c.strokeStyle = 'rgba(0,229,255,0.04)';
      c.lineWidth = 1;
      c.beginPath();
      for (let x = (S.t * 6) % 52; x < W; x += 52) { c.moveTo(x, 0); c.lineTo(x, H); }
      for (let y = (S.t * 10) % 52; y < H; y += 52) { c.moveTo(0, y); c.lineTo(W, y); }
      c.stroke();

      drawChronoRing(c);
    }

    function drawEchoTrails(c) {
      for (const e of S.echoes) {
        const m = e.moves;
        if (!m || !m.length) continue;
        const start = Math.max(0, e.mPtr - 48);
        c.save();
        c.lineCap = 'round'; c.lineJoin = 'round';
        c.strokeStyle = hexToRgba(e.color, 0.22);
        c.lineWidth = 2.4;
        c.beginPath();
        c.moveTo(m[start][1], m[start][2]);
        for (let k = start + 1; k <= e.mPtr; k++) c.lineTo(m[k][1], m[k][2]);
        c.lineTo(e.x, e.y);
        c.stroke();
        c.strokeStyle = hexToRgba(e.color, 0.5);
        c.lineWidth = 1;
        c.stroke();
        c.restore();
      }
    }

    function drawResonance(c) {
      if (!S.links.length) return;
      c.save();
      c.lineCap = 'round';
      for (const l of S.links) {
        const a = l.a, b = l.b;
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const segs = 7;
        const path = () => {
          c.beginPath();
          c.moveTo(a.x, a.y);
          for (let k = 1; k < segs; k++) {
            const t = k / segs;
            const jit = Math.sin(S.t * 42 + k * 2.3 + l.seed) * 8 * Math.sin(Math.PI * t);
            c.lineTo(a.x + dx * t + nx * jit, a.y + dy * t + ny * jit);
          }
          c.lineTo(b.x, b.y);
        };
        c.shadowColor = '#00e5ff'; c.shadowBlur = 16;
        c.strokeStyle = 'rgba(0,229,255,0.55)';
        c.lineWidth = 4;
        path(); c.stroke();
        c.shadowBlur = 8;
        c.strokeStyle = 'rgba(215,252,255,0.95)';
        c.lineWidth = 1.6;
        path(); c.stroke();
        // midpoint resonance node
        const mx = a.x + dx * 0.5 + nx * Math.sin(S.t * 20 + l.seed) * 3;
        const my = a.y + dy * 0.5 + ny * Math.sin(S.t * 20 + l.seed) * 3;
        c.fillStyle = 'rgba(190,250,255,0.95)';
        c.beginPath(); c.arc(mx, my, 2.6 + Math.sin(S.t * 16 + l.seed) * 1.2, 0, TAU); c.fill();
      }
      c.restore();
    }

    function drawEnemies(c) {
      for (const e of S.enemies) {
        c.save();
        c.translate(e.x, e.y);
        const fl = e.flash;
        if (e.stasis > 0) {
          c.strokeStyle = 'rgba(0,229,255,0.5)';
          c.lineWidth = 1.5;
          c.beginPath(); c.arc(0, 0, e.r + 6, 0, TAU); c.stroke();
        }
        if (e.type === 'drifter') {
          c.rotate(e.ang + Math.PI / 2);
          c.shadowColor = e.color; c.shadowBlur = 14;
          c.fillStyle = fl > 0.2 ? '#ffffff' : 'rgba(60,10,50,0.92)';
          c.strokeStyle = e.color; c.lineWidth = 2.2;
          c.beginPath();
          c.moveTo(0, -e.r - 3); c.lineTo(e.r, 0); c.lineTo(0, e.r + 1); c.lineTo(-e.r, 0); c.closePath();
          c.fill(); c.stroke();
          c.shadowBlur = 0;
          c.fillStyle = e.color;
          c.beginPath(); c.arc(0, 0, 3.2, 0, TAU); c.fill();
        } else if (e.type === 'orbiter') {
          c.rotate(e.ang);
          c.shadowColor = e.color; c.shadowBlur = 14;
          c.fillStyle = fl > 0.2 ? '#ffffff' : 'rgba(60,36,4,0.92)';
          c.strokeStyle = e.color; c.lineWidth = 2.2;
          c.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * TAU;
            if (k === 0) c.moveTo(Math.cos(a) * e.r, Math.sin(a) * e.r); else c.lineTo(Math.cos(a) * e.r, Math.sin(a) * e.r);
          }
          c.closePath(); c.fill(); c.stroke();
          c.shadowBlur = 0;
          c.strokeStyle = e.color; c.lineWidth = 1.4;
          c.beginPath(); c.arc(0, 0, e.r * 0.45, 0, TAU); c.stroke();
          c.fillStyle = e.color;
          c.beginPath(); c.arc(0, 0, 2.8, 0, TAU); c.fill();
        } else if (e.type === 'brute') {
          c.rotate(e.ang);
          c.shadowColor = e.color; c.shadowBlur = 18;
          c.fillStyle = fl > 0.2 ? '#ffffff' : 'rgba(52,8,20,0.94)';
          c.strokeStyle = e.color; c.lineWidth = 3;
          c.beginPath();
          for (let k = 0; k < 4; k++) {
            const a = (k / 4) * TAU + Math.PI / 4;
            if (k === 0) c.moveTo(Math.cos(a) * e.r, Math.sin(a) * e.r); else c.lineTo(Math.cos(a) * e.r, Math.sin(a) * e.r);
          }
          c.closePath(); c.fill(); c.stroke();
          c.shadowBlur = 0;
          c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1.6;
          c.beginPath(); c.moveTo(-e.r * 0.4, 0); c.lineTo(e.r * 0.4, 0); c.moveTo(0, -e.r * 0.4); c.lineTo(0, e.r * 0.4); c.stroke();
          c.fillStyle = e.color;
          c.beginPath(); c.arc(0, 0, 4.2, 0, TAU); c.fill();
        } else if (e.type === 'boss') {
          c.rotate(e.ang * 0.4);
          const pulse = 1 + Math.sin(S.t * 5) * 0.04;
          c.shadowColor = '#ff2b5e'; c.shadowBlur = 26;
          c.fillStyle = fl > 0.2 ? 'rgba(255,235,235,0.95)' : 'rgba(42,6,26,0.95)';
          c.strokeStyle = '#ff2b5e'; c.lineWidth = 3.5;
          c.beginPath();
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * TAU;
            const rr = (k % 2 === 0 ? e.r : e.r * 0.72) * pulse;
            if (k === 0) c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
          }
          c.closePath(); c.fill(); c.stroke();
          c.shadowBlur = 12;
          c.strokeStyle = '#ffb020'; c.lineWidth = 2;
          c.beginPath(); c.arc(0, 0, e.r * 0.46, 0, TAU); c.stroke();
          c.shadowBlur = 0;
          c.fillStyle = '#ffd6d6';
          c.beginPath(); c.arc(0, 0, e.r * 0.2 + Math.sin(S.t * 8) * 1.5, 0, TAU); c.fill();
        }
        c.restore();

        // hp bar for non-boss enemies
        if (e.type !== 'boss' && e.hp < e.maxHp) {
          const w = e.r * 2.2;
          c.fillStyle = 'rgba(0,0,0,0.55)';
          c.fillRect(e.x - w / 2, e.y - e.r - 9, w, 3);
          c.fillStyle = e.color;
          c.fillRect(e.x - w / 2, e.y - e.r - 9, w * clamp(e.hp / e.maxHp, 0, 1), 3);
        }
      }
    }

    function drawBullets(c) {
      c.save();
      // player bullets (grouped glow)
      c.shadowColor = '#00e5ff'; c.shadowBlur = 10;
      c.fillStyle = '#e6fdff';
      for (const b of S.bullets) {
        if (b.owner !== 'player') continue;
        const a = Math.atan2(b.vy, b.vx);
        c.save(); c.translate(b.x, b.y); c.rotate(a);
        c.beginPath(); c.ellipse(0, 0, b.r * 2.2, b.r * 0.9, 0, 0, TAU); c.fill();
        c.restore();
      }
      // echo bullets grouped by color
      const byColor = {};
      for (const b of S.bullets) {
        if (b.owner === 'player') continue;
        (byColor[b.color] = byColor[b.color] || []).push(b);
      }
      for (const col in byColor) {
        c.shadowColor = col; c.shadowBlur = 10;
        c.fillStyle = '#ffffff';
        for (const b of byColor[col]) {
          c.beginPath(); c.arc(b.x, b.y, b.r * 0.95, 0, TAU); c.fill();
          c.fillStyle = hexToRgba(col, 0.9);
          c.beginPath(); c.arc(b.x, b.y, b.r * 1.5, 0, TAU); c.globalAlpha = 0.35; c.fill(); c.globalAlpha = 1;
          c.fillStyle = '#ffffff';
        }
      }
      // enemy bullets
      const eb = {};
      for (const b of S.eBullets) (eb[b.color] = eb[b.color] || []).push(b);
      for (const col in eb) {
        c.shadowColor = col; c.shadowBlur = 12;
        c.fillStyle = col;
        for (const b of eb[col]) { c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.fill(); }
        c.shadowBlur = 0;
        c.fillStyle = 'rgba(255,255,255,0.9)';
        for (const b of eb[col]) { c.beginPath(); c.arc(b.x, b.y, b.r * 0.42, 0, TAU); c.fill(); }
      }
      c.restore();
    }

    function drawEchoes(c) {
      for (const e of S.echoes) {
        const fl = 0.72 + 0.12 * Math.sin(S.t * 14 + e.id);
        c.save();
        c.translate(e.x, e.y);
        c.globalAlpha = fl;
        // hologram body
        c.shadowColor = e.color; c.shadowBlur = 18;
        c.fillStyle = hexToRgba(e.color, 0.22);
        c.strokeStyle = e.color; c.lineWidth = 2;
        c.beginPath(); c.arc(0, 0, 19, 0, TAU); c.fill(); c.stroke();
        // rotating dashed ring
        c.save();
        c.rotate(S.t * 1.6 + e.id);
        c.setLineDash([6, 5]);
        c.lineWidth = 1.6;
        c.strokeStyle = hexToRgba(e.color, 0.95);
        c.beginPath(); c.arc(0, 0, 24, 0, TAU); c.stroke();
        c.restore();
        // inner core
        c.shadowBlur = 0;
        c.fillStyle = hexToRgba(e.color, 0.85);
        c.beginPath();
        c.moveTo(0, -8); c.lineTo(8, 0); c.lineTo(0, 8); c.lineTo(-8, 0); c.closePath();
        c.fill();
        // scanline
        const scan = ((S.t * 24 + e.id * 7) % 36) - 18;
        c.strokeStyle = hexToRgba(e.color, 0.65);
        c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(-17, scan); c.lineTo(17, scan); c.stroke();
        c.restore();
        // label
        c.save();
        c.globalAlpha = 0.95;
        c.font = '900 10px "Pretendard", system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillStyle = e.color;
        c.shadowColor = e.color; c.shadowBlur = 8;
        c.fillText(e.name, e.x, e.y - 30);
        c.restore();
      }
    }

    function drawPlayer(c) {
      const p = S.player;
      if (S.mode === 'over' && !S.resultShown) return;
      const blink = p.iframes > 0 && Math.floor(S.t * 22) % 2 === 0;
      c.save();
      if (blink) c.globalAlpha = 0.5;
      // overdrive aura
      if (S.overdrive > 0) {
        c.save();
        c.rotate(S.t * 3);
        c.strokeStyle = 'rgba(255,43,214,0.8)'; c.lineWidth = 2;
        c.shadowColor = '#ff2bd6'; c.shadowBlur = 14;
        c.setLineDash([10, 8]);
        c.beginPath(); c.arc(p.x, p.y, 27 + Math.sin(S.t * 8) * 2, 0, TAU); c.stroke();
        c.restore();
      }
      // outer rotating arcs
      c.save();
      c.translate(p.x, p.y);
      c.shadowColor = '#00e5ff'; c.shadowBlur = 16;
      c.strokeStyle = 'rgba(0,229,255,0.9)'; c.lineWidth = 2.4;
      c.beginPath(); c.arc(0, 0, 20, S.t * 1.2, S.t * 1.2 + 2.1); c.stroke();
      c.beginPath(); c.arc(0, 0, 20, S.t * 1.2 + Math.PI, S.t * 1.2 + Math.PI + 2.1); c.stroke();
      // aim needle
      c.rotate(p.aim);
      c.strokeStyle = 'rgba(190,250,255,0.9)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(12, 0); c.lineTo(23, 0); c.stroke();
      c.rotate(-p.aim);
      // core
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
        const alpha = (1 - k) * 0.85;
        c.save();
        if (r.type === 'pulse') {
          c.shadowColor = r.color; c.shadowBlur = 18;
          c.strokeStyle = hexToRgba(r.color, alpha);
          c.lineWidth = 5 * (1 - k) + 1.5;
          c.beginPath(); c.arc(r.x, r.y, r.r, 0, TAU); c.stroke();
          c.strokeStyle = hexToRgba('#ffffff', alpha * 0.7);
          c.lineWidth = 1.4;
          c.beginPath(); c.arc(r.x, r.y, r.r * 0.9, 0, TAU); c.stroke();
        } else if (r.type === 'surge') {
          c.strokeStyle = hexToRgba(r.color, alpha * 0.8);
          c.lineWidth = 3 * (1 - k) + 1;
          c.shadowColor = r.color; c.shadowBlur = 12;
          c.beginPath(); c.arc(r.x, r.y, r.r, 0, TAU); c.stroke();
        } else {
          c.strokeStyle = hexToRgba(r.color, alpha);
          c.lineWidth = 3;
          c.beginPath(); c.arc(r.x, r.y, r.r, 0, TAU); c.stroke();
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
      c.strokeStyle = 'rgba(0,229,255,0.55)';
      c.fillStyle = 'rgba(0,229,255,0.07)';
      c.lineWidth = 2;
      c.beginPath(); c.arc(j.ox, j.oy, max, 0, TAU); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(0,229,255,0.22)';
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(j.ox - max, j.oy); c.lineTo(j.ox + max, j.oy); c.moveTo(j.ox, j.oy - max); c.lineTo(j.ox, j.oy + max); c.stroke();
      c.strokeStyle = 'rgba(190,250,255,0.95)';
      c.fillStyle = 'rgba(0,229,255,0.38)';
      c.lineWidth = 2.4;
      c.shadowColor = '#00e5ff'; c.shadowBlur = 14;
      c.beginPath(); c.arc(j.ox + dx, j.oy + dy, 22, 0, TAU); c.fill(); c.stroke();
      c.restore();
    }

    function draw() {
      const W = view.W, H = view.H;
      const c = ctx;
      c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      // background gradient
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#070718');
      g.addColorStop(0.5, '#0a0a24');
      g.addColorStop(1, '#05050f');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);

      c.save();
      if (S.shake > 0.3) c.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
      drawWorld(c);
      drawEchoTrails(c);
      drawResonance(c);
      drawEnemies(c);
      drawBullets(c);
      drawEchoes(c);
      drawPlayer(c);
      drawRings(c);
      drawParticles(c);
      drawFloaters(c);
      drawJoystick(c);
      c.restore();

      if (S.flash > 0.02) {
        c.fillStyle = 'rgba(190,248,255,' + (S.flash * 0.42).toFixed(3) + ')';
        c.fillRect(0, 0, W, H);
      }
      if (S.player.flash > 0.02 && S.mode === 'playing') {
        c.fillStyle = 'rgba(255,60,110,' + (S.player.flash * 0.22).toFixed(3) + ')';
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
        S.time += dt;
        S.loopTime += dt;
        if (S.loopTime >= LOOP_LEN) completeLoop();
        updateSkills(dt);
        updatePlayer(dt);
        updateEchoes(dt);
        updateResonance(dt);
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
        hurt: function (n) { if (S.mode === 'playing') { S.player.iframes = 0; damagePlayer(n == null ? 999 : n, null); } },
        win: function () { if (S.mode === 'playing' && S.boss) hurtEnemy(S.boss, 999999, S.boss.x, S.boss.y, '#fff', true); },
        boss: function () { if (S.mode === 'playing') spawnBoss(); },
        echoCount: function () { return S.echoes.length; }
      };
    }
    function uninstallDebug() { if (DEBUG) { try { delete window.FluxDebug; } catch (e) { window.FluxDebug = undefined; } } }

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
          mode: S.mode, time: +S.time.toFixed(2), loopTime: +S.loopTime.toFixed(2), loopIndex: S.loopIndex,
          echoes: S.echoes.length, links: S.links.length, maxLinks: S.maxLinks,
          score: S.score, hp: S.player.hp, combo: S.combo, maxCombo: S.maxCombo, kills: S.kills,
          enemies: S.enemies.length, bullets: S.bullets.length, eBullets: S.eBullets.length,
          player: { x: Math.round(S.player.x), y: Math.round(S.player.y) },
          shotsRecorded: S.record.events.filter(function (x) { return x.type === 'shot'; }).length,
          eventsRecorded: S.record.events.length,
          recordedMoves: S.record.moves.length,
          echoesSummoned: S.echoesSummoned,
          boss: !!S.boss, bossHp: S.boss ? Math.round(S.boss.hp) : null,
          overdrive: +S.overdrive.toFixed(2),
          cooldowns: { pulse: +Math.max(0, S.cooldowns.pulse).toFixed(2), overdrive: +Math.max(0, S.cooldowns.overdrive).toFixed(2) },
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
    id: 'chrono-echo',
    order: 1,
    no: '01',
    badge: 'NEW',
    title: 'CHRONO ECHO',
    kr: '크로노 에코',
    sub: '시간 분신 협동 액션',
    tags: ['12초 타임 루프', '에코 분신 최대 4', '공명 콤보', '보스 CHRONO WARDEN'],
    desc: '12초마다 시간이 되감긴다. 과거 루프에서 내가 움직이고 쏘고 스킬을 쓴 그대로, 홀로그램 분신 "에코"가 되어 지금의 나와 함께 싸운다. 루프가 쌓일수록 최대 5명이 동시에 탄막을 퍼붓고, 분신과 가까이 겹치면 번개 공명 콤보가 터져 추가 피해를 준다. 5루프가 끝나면 CHRONO WARDEN이 나타난다 — 격파하면 CLEAR!',
    getBest: loadBest,
    mount: mount
  });
})();
