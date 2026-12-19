/* TITLE 07: ORBIT PINBALL — 60fps Neon Physics Pinball + Multiball Fever */
(function () {
  'use strict';
  const FA = window.FluxArcade;
  const BEST_KEY = 'flux.best.orbit-pinball';

  function ensureCss() {
    if (document.getElementById('op-css')) return;
    const lk = document.createElement('link');
    lk.id = 'op-css';
    lk.rel = 'stylesheet';
    lk.href = 'games/orbit-pinball/orbit-pinball.css';
    document.head.appendChild(lk);
  }

  function loadBest() {
    try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveBest(st) {
    const prev = loadBest();
    const next = {
      score: Math.max(prev.score || 0, st.score),
      maxCombo: Math.max(prev.maxCombo || 0, st.maxCombo),
      maxMulti: Math.max(prev.maxMulti || 1, st.maxMulti)
    };
    try { localStorage.setItem(BEST_KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }

  function beep(freq, dur, type) {
    const au = window.FluxAudio;
    if (!au || au.muted) return;
    try {
      const ctx = au.ctx || (au.unlock && au.unlock());
      if (!ctx) return;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type || 'triangle';
      o.frequency.setValueAtTime(freq, ctx.currentTime);
      g.gain.setValueAtTime(0.08, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + dur);
    } catch (e) {}
  }

  const W = 380, H = 560;
  const BUMPERS = [
    { x: 190, y: 138, r: 22, pts: 120, col: '#38bdf8' },
    { x: 118, y: 195, r: 20, pts: 100, col: '#f472b6' },
    { x: 262, y: 195, r: 20, pts: 100, col: '#f472b6' },
    { x: 148, y: 278, r: 17, pts: 150, col: '#a78bfa' },
    { x: 232, y: 278, r: 17, pts: 150, col: '#a78bfa' }
  ];
  const TARGETS = [
    { x: 138, y: 78, w: 28, h: 10 },
    { x: 190, y: 66, w: 28, h: 10 },
    { x: 242, y: 78, w: 28, h: 10 }
  ];

  FA.register({
    id: 'orbit-pinball',
    order: 7,
    no: '07',
    genre: 'action',
    badge: 'NEW · PINBALL',
    icon: '🔮',
    title: 'ORBIT PINBALL',
    kr: '오르빗 핀볼',
    sub: '좌우 플리퍼 · 멀티볼 폭주',
    desc: '피하기 없이 튕겨만 주세요! 5개 네온 범퍼로 콤보를 쌓고 상단 타겟 3개를 모두 깨면 멀티볼 피버가 터집니다.',
    tags: ['원탭 핀볼', '물리 탄성', '멀티볼'],
    bestKey: BEST_KEY,
    comboLabel: 'MAX COMBO',
    mount(stage, hooks) {
      ensureCss();
      stage.innerHTML = `
        <div class="op-wrap">
          <header class="op-hud">
            <div class="op-hud-left">
              <button class="op-btn-icon" id="op-back" type="button">← 허브</button>
              <button class="op-btn-icon" id="op-mute" type="button">🔊</button>
            </div>
            <div class="op-stats">
              <div class="op-stat"><span>SCORE</span><b id="op-score">0</b></div>
              <div class="op-stat combo"><span>COMBO</span><b id="op-combo">×1</b></div>
              <div class="op-stat balls"><span>BALLS</span><b id="op-balls">3</b></div>
            </div>
          </header>
          <div class="op-canvas-box">
            <canvas class="op-canvas" id="op-canvas" width="${W}" height="${H}"></canvas>
            <div class="op-overlay" id="op-over" hidden>
              <h3 id="op-over-title">GAME OVER</h3>
              <p id="op-over-desc"></p>
              <button class="op-go-btn" id="op-retry" type="button">다시 굴리기</button>
            </div>
          </div>
          <div class="op-controls">
            <button class="op-flip-btn left" id="op-left" type="button">◀ LEFT FLIP</button>
            <button class="op-flip-btn right" id="op-right" type="button">RIGHT FLIP ▶</button>
          </div>
        </div>`;

      const cv = stage.querySelector('#op-canvas');
      const ctx = cv.getContext('2d');
      const scoreEl = stage.querySelector('#op-score');
      const comboEl = stage.querySelector('#op-combo');
      const ballsEl = stage.querySelector('#op-balls');
      const overEl = stage.querySelector('#op-over');
      const overDesc = stage.querySelector('#op-over-desc');
      const leftBtn = stage.querySelector('#op-left');
      const rightBtn = stage.querySelector('#op-right');
      const muteBtn = stage.querySelector('#op-mute');

      let raf = 0, alive = true, lastT = performance.now();
      const state = {
        score: 0,
        combo: 0,
        maxCombo: 0,
        ballsLeft: 3,
        maxMulti: 1,
        leftDown: false,
        rightDown: false,
        leftAng: 0.42,
        rightAng: Math.PI - 0.42,
        balls: [],
        hits: BUMPERS.map(() => 0),
        targets: TARGETS.map(() => false),
        particles: [],
        bannerT: 0,
        bannerTxt: ''
      };

      function spawnBall(x, y, vx, vy) {
        state.balls.push({
          x: x ?? (W * 0.5 + (Math.random() - 0.5) * 30),
          y: y ?? 110,
          vx: vx ?? (Math.random() > 0.5 ? 130 : -130),
          vy: vy ?? 60,
          r: 8.5,
          trail: []
        });
        state.maxMulti = Math.max(state.maxMulti, state.balls.length);
      }

      function burst(x, y, col, n) {
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 50 + Math.random() * 140;
          state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.38, col });
        }
      }

      function startRun() {
        state.score = 0; state.combo = 0; state.maxCombo = 0;
        state.ballsLeft = 3; state.maxMulti = 1;
        state.balls = []; state.targets = TARGETS.map(() => false);
        state.particles = []; state.bannerT = 1.4; state.bannerTxt = 'ORBIT READY!';
        overEl.hidden = true;
        spawnBall(W * 0.5, 92, 115, 40);
        syncHud();
      }

      function syncHud() {
        scoreEl.textContent = state.score.toLocaleString();
        const mult = Math.min(5, 1 + Math.floor(state.combo / 4));
        comboEl.textContent = state.combo > 0 ? `×${mult} (${state.combo})` : '×1';
        ballsEl.textContent = String(state.ballsLeft);
      }

      function endGame() {
        const best = saveBest(state);
        overDesc.innerHTML = `최종 점수 <b>${state.score.toLocaleString()}</b>점 · 최고 콤보 <b>${state.maxCombo}</b><br>최고 기록 ${best.score.toLocaleString()}점`;
        overEl.hidden = false;
        beep(220, 0.25, 'sawtooth');
      }

      function collideFlipper(b, px, py, ang, len, isActive) {
        const ex = px + Math.cos(ang) * len;
        const ey = py + Math.sin(ang) * len;
        const dx = ex - px, dy = ey - py;
        const l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((b.x - px) * dx + (b.y - py) * dy) / l2));
        const cx = px + dx * t, cy = py + dy * t;
        const nx = b.x - cx, ny = b.y - cy;
        const dist = Math.hypot(nx, ny);
        const minD = b.r + 6.5;
        if (dist < minD && dist > 0.001) {
          const ux = nx / dist, uy = ny / dist;
          b.x = cx + ux * (minD + 0.5);
          b.y = cy + uy * (minD + 0.5);
          const dot = b.vx * ux + b.vy * uy;
          if (dot < 0) {
            b.vx -= 1.85 * dot * ux;
            b.vy -= 1.85 * dot * uy;
          }
          if (isActive) {
            b.vy = Math.min(b.vy, -390 - t * 140);
            b.vx += (px < W / 2 ? 1 : -1) * (60 + t * 90);
            beep(520, 0.06, 'square');
          } else {
            beep(300, 0.04, 'triangle');
          }
        }
      }

      function step(dt) {
        const targetL = state.leftDown ? -0.45 : 0.42;
        const targetR = state.rightDown ? Math.PI + 0.45 : Math.PI - 0.42;
        const prevL = state.leftAng, prevR = state.rightAng;
        state.leftAng += (targetL - state.leftAng) * Math.min(1, dt * 26);
        state.rightAng += (targetR - state.rightAng) * Math.min(1, dt * 26);
        const lSwing = Math.abs(state.leftAng - prevL) > 0.02 && state.leftDown;
        const rSwing = Math.abs(state.rightAng - prevR) > 0.02 && state.rightDown;

        if (state.bannerT > 0) state.bannerT = Math.max(0, state.bannerT - dt);
        for (let i = 0; i < state.hits.length; i++) state.hits[i] = Math.max(0, state.hits[i] - dt * 4);
        for (let i = state.particles.length - 1; i >= 0; i--) {
          const p = state.particles[i];
          p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
          if (p.life <= 0) state.particles.splice(i, 1);
        }

        const grav = 470;
        for (let i = state.balls.length - 1; i >= 0; i--) {
          const b = state.balls[i];
          b.vy += grav * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          const sp = Math.hypot(b.vx, b.vy);
          if (sp > 680) { b.vx *= 680 / sp; b.vy *= 680 / sp; }
          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 7) b.trail.shift();

          // Walls & top arch
          if (b.x < 18 + b.r) { b.x = 18 + b.r; b.vx = Math.abs(b.vx) * 0.9; }
          if (b.x > W - 18 - b.r) { b.x = W - 18 - b.r; b.vx = -Math.abs(b.vx) * 0.9; }
          if (b.y < 22 + b.r) { b.y = 22 + b.r; b.vy = Math.abs(b.vy) * 0.88; }

          // Lower angled side guides into flippers
          if (b.y > 395 && b.y < 495) {
            if (b.x < 105 && b.y > 410 + (b.x - 18) * 0.72) {
              b.y = 410 + (b.x - 18) * 0.72;
              b.vx = Math.max(b.vx, 120); b.vy = -Math.abs(b.vy) * 0.65;
            }
            if (b.x > W - 105 && b.y > 410 + (W - 18 - b.x) * 0.72) {
              b.y = 410 + (W - 18 - b.x) * 0.72;
              b.vx = Math.min(b.vx, -120); b.vy = -Math.abs(b.vy) * 0.65;
            }
          }

          // Bumpers
          for (let j = 0; j < BUMPERS.length; j++) {
            const bm = BUMPERS[j];
            const dx = b.x - bm.x, dy = b.y - bm.y;
            const d = Math.hypot(dx, dy);
            if (d < b.r + bm.r && d > 0.001) {
              const ux = dx / d, uy = dy / d;
              b.x = bm.x + ux * (b.r + bm.r + 1);
              b.y = bm.y + uy * (b.r + bm.r + 1);
              b.vx = ux * 360; b.vy = uy * 360 - 60;
              state.hits[j] = 1;
              state.combo++;
              state.maxCombo = Math.max(state.maxCombo, state.combo);
              const mult = Math.min(5, 1 + Math.floor(state.combo / 4));
              state.score += bm.pts * mult;
              burst(bm.x + ux * bm.r, bm.y + uy * bm.r, bm.col, 8);
              beep(440 + j * 70, 0.07, 'triangle');
              syncHud();
            }
          }

          // Top drop targets -> Multiball!
          for (let j = 0; j < TARGETS.length; j++) {
            const tg = TARGETS[j];
            if (Math.abs(b.x - tg.x) < tg.w * 0.5 + b.r && Math.abs(b.y - tg.y) < tg.h * 0.5 + b.r) {
              b.vy = Math.abs(b.vy) + 90;
              if (!state.targets[j]) {
                state.targets[j] = true;
                state.score += 300;
                burst(tg.x, tg.y, '#fbbf24', 10);
                beep(740, 0.09, 'sine');
                if (state.targets.every(Boolean)) {
                  state.targets = TARGETS.map(() => false);
                  state.score += 1000;
                  state.bannerT = 1.8;
                  state.bannerTxt = '⚡ MULTIBALL FEVER!';
                  if (state.balls.length < 3) spawnBall(W * 0.5, 100, -140, 70);
                  if (state.balls.length < 3) spawnBall(W * 0.5, 100, 140, 70);
                  beep(980, 0.16, 'triangle');
                }
                syncHud();
              }
            }
          }

          // Flippers
          collideFlipper(b, 108, 488, state.leftAng, 74, lSwing || state.leftDown);
          collideFlipper(b, W - 108, 488, state.rightAng, 74, rSwing || state.rightDown);

          // Drain
          if (b.y > H + 24) {
            state.balls.splice(i, 1);
            if (state.balls.length === 0) {
              state.combo = 0;
              state.ballsLeft--;
              syncHud();
              if (state.ballsLeft > 0) {
                state.bannerT = 1.1; state.bannerTxt = `BALL ${4 - state.ballsLeft}`;
                spawnBall(W * 0.5, 92, (Math.random() > 0.5 ? 1 : -1) * 125, 45);
              } else {
                endGame();
              }
            }
          }
        }
      }

      function draw() {
        ctx.clearRect(0, 0, W, H);
        // Subtle grid
        ctx.strokeStyle = 'rgba(56,189,248,0.06)';
        ctx.lineWidth = 1;
        for (let x = 20; x < W; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
        for (let y = 20; y < H; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

        // Borders & lower funnels
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(18, H); ctx.lineTo(18, 22); ctx.lineTo(W - 18, 22); ctx.lineTo(W - 18, H);
        ctx.stroke();
        ctx.strokeStyle = '#64748b';
        ctx.beginPath();
        ctx.moveTo(18, 410); ctx.lineTo(108, 475);
        ctx.moveTo(W - 18, 410); ctx.lineTo(W - 108, 475);
        ctx.stroke();

        // Targets
        TARGETS.forEach((tg, idx) => {
          const on = state.targets[idx];
          ctx.fillStyle = on ? '#fbbf24' : 'rgba(251,191,36,0.28)';
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2;
          ctx.fillRect(tg.x - tg.w / 2, tg.y - tg.h / 2, tg.w, tg.h);
          ctx.strokeRect(tg.x - tg.w / 2, tg.y - tg.h / 2, tg.w, tg.h);
        });

        // Bumpers
        BUMPERS.forEach((bm, idx) => {
          const hit = state.hits[idx];
          const r = bm.r + hit * 5;
          ctx.beginPath(); ctx.arc(bm.x, bm.y, r, 0, Math.PI * 2);
          ctx.fillStyle = hit > 0.1 ? bm.col : 'rgba(15,23,42,0.88)';
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = bm.col;
          ctx.stroke();
          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 11px system-ui';
          ctx.textAlign = 'center';
          ctx.fillText(String(bm.pts), bm.x, bm.y + 4);
        });

        // Flippers
        function drawFlip(px, py, ang, len, col) {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(ang);
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.roundRect(-6, -6, len + 12, 12, 6);
          ctx.fill();
          ctx.restore();
        }
        drawFlip(108, 488, state.leftAng, 74, '#38bdf8');
        drawFlip(W - 108, 488, state.rightAng, 74, '#f472b6');

        // Particles
        state.particles.forEach((p) => {
          ctx.globalAlpha = Math.max(0, p.life / 0.38);
          ctx.fillStyle = p.col;
          ctx.beginPath(); ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2); ctx.fill();
        });
        ctx.globalAlpha = 1;

        // Balls
        state.balls.forEach((b) => {
          b.trail.forEach((tr, ti) => {
            ctx.fillStyle = `rgba(56,189,248,${(ti + 1) * 0.06})`;
            ctx.beginPath(); ctx.arc(tr.x, tr.y, b.r * 0.7, 0, Math.PI * 2); ctx.fill();
          });
          ctx.fillStyle = '#f8fafc';
          ctx.shadowColor = '#38bdf8';
          ctx.shadowBlur = 12;
          ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
          ctx.shadowBlur = 0;
        });

        if (state.bannerT > 0) {
          ctx.fillStyle = 'rgba(251,191,36,0.95)';
          ctx.font = '800 18px system-ui';
          ctx.textAlign = 'center';
          ctx.fillText(state.bannerTxt, W / 2, 355);
        }
      }

      function loop(now) {
        if (!alive) return;
        const dt = Math.min(0.033, (now - lastT) / 1000);
        lastT = now;
        if (overEl.hidden) step(dt);
        draw();
        raf = requestAnimationFrame(loop);
      }

      function setLeft(on) { state.leftDown = on; leftBtn.classList.toggle('active', on); }
      function setRight(on) { state.rightDown = on; rightBtn.classList.toggle('active', on); }

      leftBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); setLeft(true); });
      leftBtn.addEventListener('pointerup', () => setLeft(false));
      leftBtn.addEventListener('pointercancel', () => setLeft(false));
      rightBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); setRight(true); });
      rightBtn.addEventListener('pointerup', () => setRight(false));
      rightBtn.addEventListener('pointercancel', () => setRight(false));

      cv.addEventListener('pointerdown', (e) => {
        const rect = cv.getBoundingClientRect();
        if (e.clientX - rect.left < rect.width * 0.5) setLeft(true); else setRight(true);
      });
      cv.addEventListener('pointerup', () => { setLeft(false); setRight(false); });

      const onKeyDown = (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') setLeft(true);
        if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') setRight(true);
        if (e.key === ' ') { setLeft(true); setRight(true); }
      };
      const onKeyUp = (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') setLeft(false);
        if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') setRight(false);
        if (e.key === ' ') { setLeft(false); setRight(false); }
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);

      stage.querySelector('#op-back').addEventListener('click', () => hooks.onExit());
      stage.querySelector('#op-retry').addEventListener('click', startRun);
      muteBtn.addEventListener('click', () => {
        if (window.FluxAudio) window.FluxAudio.toggle();
        const m = window.FluxAudio ? window.FluxAudio.muted : false;
        muteBtn.textContent = m ? '🔇' : '🔊';
        muteBtn.classList.toggle('off', m);
      });

      startRun();
      raf = requestAnimationFrame(loop);

      return {
        getState() { return { score: state.score, combo: state.combo, ballsLeft: state.ballsLeft, balls: state.balls.length }; },
        destroy() {
          alive = false;
          cancelAnimationFrame(raf);
          window.removeEventListener('keydown', onKeyDown);
          window.removeEventListener('keyup', onKeyUp);
        }
      };
    }
  });
})();
