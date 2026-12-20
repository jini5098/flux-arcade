/* TITLE 09: NEON BREAKER — Power-Up & Multiball Arcade Brick Breaker */
(() => {
  'use strict';

  const W = 400, H = 620;
  const BEST_KEY = 'flux.best.neon-breaker';
  const BRICK_COLS = 8;
  const BRICK_W = 42, BRICK_H = 18, BRICK_GAP = 5, OFF_X = 15, OFF_Y = 64;

  let container = null, ctxApi = null;
  let canvas = null, ctx = null;
  let rafId = 0, lastT = 0;

  let level = 1, score = 0, best = 0, lives = 3, combo = 0;
  let gameOver = false;
  let paddle = { x: W / 2, y: H - 46, w: 94, h: 14, wideTimer: 0 };
  let balls = [];
  let bricks = [];
  let powerups = [];
  let particles = [];
  let keys = { left: false, right: false };

  function loadBest() {
    try { best = Number(JSON.parse(localStorage.getItem(BEST_KEY) || '{}').score || 0); }
    catch (_) { best = 0; }
  }
  function saveBest(s) {
    if (s <= best) return;
    best = s;
    try { localStorage.setItem(BEST_KEY, JSON.stringify({ score: best, updatedAt: Date.now() })); } catch (_) {}
    if (window.FluxArcade && window.FluxArcade.refreshLauncherBest) window.FluxArcade.refreshLauncherBest();
  }

  function sfx(type) {
    const A = window.FluxAudio;
    if (!A || (A.isMuted && A.isMuted())) return;
    try {
      if (type === 'hit' && A.tone) A.tone(420 + Math.min(combo, 12) * 35, 0.04, 'triangle', 0.11);
      if (type === 'pad' && A.tone) A.tone(260, 0.05, 'sine', 0.13);
      if (type === 'pwr' && A.chord) A.chord([523.25, 659.25, 783.99], 0.16, 'sine', 0.14);
      if (type === 'clear' && A.chord) A.chord([523.25, 659.25, 783.99, 1046.5], 0.28, 'sine', 0.16);
      if (type === 'lost' && A.tone) A.tone(150, 0.22, 'sawtooth', 0.12);
    } catch (_) {}
  }

  function spawnBall(x, y, vx, vy, pierce = 0) {
    balls.push({ x, y, vx, vy, r: 7.5, pierce });
  }

  function buildLevel(lv) {
    bricks = [];
    powerups = [];
    const rows = Math.min(7, 4 + Math.floor((lv - 1) / 1));
    const palette = ['#ff4ecd', '#a855f7', '#00f0ff', '#4ade80', '#ffd166', '#fb7185', '#38bdf8'];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < BRICK_COLS; c++) {
        if (lv % 2 === 0 && (r + c) % 4 === 0 && r > 0) continue;
        const hp = (r === 0 && lv >= 2) || (r === 1 && lv >= 4) ? 2 : 1;
        bricks.push({
          x: OFF_X + c * (BRICK_W + BRICK_GAP),
          y: OFF_Y + r * (BRICK_H + BRICK_GAP),
          w: BRICK_W,
          h: BRICK_H,
          hp,
          maxHp: hp,
          color: palette[r % palette.length]
        });
      }
    }
  }

  function resetRound() {
    paddle.x = W / 2;
    paddle.w = 94;
    paddle.wideTimer = 0;
    balls = [];
    const speed = 340 + Math.min(120, (level - 1) * 20);
    const angle = -Math.PI / 2 + (Math.random() * 0.5 - 0.25);
    spawnBall(paddle.x, paddle.y - 14, Math.cos(angle) * speed, Math.sin(angle) * speed);
  }

  function startNewGame() {
    level = 1; score = 0; lives = 3; combo = 0; gameOver = false;
    particles = [];
    buildLevel(level);
    resetRound();
    hideOverlay();
    updateHud();
  }

  function updateHud() {
    if (!container) return;
    container.querySelector('#nb-score').textContent = String(score);
    container.querySelector('#nb-best').textContent = String(best);
    container.querySelector('#nb-lives').textContent = '♥'.repeat(Math.max(0, lives)) || '0';
    container.querySelector('#nb-level').textContent = `LV ${level}`;
  }

  function showOverlay(title, desc, btn) {
    const o = container.querySelector('#nb-overlay');
    o.querySelector('h3').textContent = title;
    o.querySelector('p').textContent = desc;
    o.querySelector('#nb-cta').textContent = btn;
    o.classList.remove('nb-hidden');
  }
  function hideOverlay() {
    const o = container && container.querySelector('#nb-overlay');
    if (o) o.classList.add('nb-hidden');
  }

  function addBurst(x, y, color, n = 8) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 50 + Math.random() * 140;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.42, color });
    }
  }

  function step(dt) {
    if (gameOver) return;

    if (keys.left) paddle.x -= 430 * dt;
    if (keys.right) paddle.x += 430 * dt;
    if (paddle.wideTimer > 0) {
      paddle.wideTimer -= dt;
      if (paddle.wideTimer <= 0) paddle.w = 94;
    }
    paddle.x = Math.max(paddle.w / 2 + 8, Math.min(W - paddle.w / 2 - 8, paddle.x));

    // Powerups
    for (let i = powerups.length - 1; i >= 0; i--) {
      const p = powerups[i];
      p.y += 145 * dt;
      if (p.y > H + 20) { powerups.splice(i, 1); continue; }
      if (Math.abs(p.x - paddle.x) < paddle.w / 2 + 12 && Math.abs(p.y - paddle.y) < 18) {
        sfx('pwr');
        if (p.type === 'multi') {
          const ref = balls[0] || { x: paddle.x, y: paddle.y - 14, vx: 120, vy: -330 };
          spawnBall(ref.x, ref.y, -Math.abs(ref.vx) - 40, -Math.abs(ref.vy));
          spawnBall(ref.x, ref.y, Math.abs(ref.vx) + 40, -Math.abs(ref.vy));
        } else if (p.type === 'wide') {
          paddle.w = 136;
          paddle.wideTimer = 10;
        } else if (p.type === 'pierce') {
          for (const b of balls) b.pierce = 6;
        }
        score += 50;
        saveBest(score);
        updateHud();
        powerups.splice(i, 1);
      }
    }

    // Balls
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.pierce > 0) b.pierce = Math.max(0, b.pierce - dt);

      if (b.x - b.r < 6) { b.x = 6 + b.r; b.vx = Math.abs(b.vx); }
      if (b.x + b.r > W - 6) { b.x = W - 6 - b.r; b.vx = -Math.abs(b.vx); }
      if (b.y - b.r < 6) { b.y = 6 + b.r; b.vy = Math.abs(b.vy); }

      // Paddle bounce
      if (
        b.vy > 0 &&
        b.y + b.r >= paddle.y - paddle.h / 2 &&
        b.y - b.r <= paddle.y + paddle.h / 2 &&
        b.x >= paddle.x - paddle.w / 2 - b.r &&
        b.x <= paddle.x + paddle.w / 2 + b.r
      ) {
        const hitPos = Math.max(-1, Math.min(1, (b.x - paddle.x) / (paddle.w / 2)));
        const sp = Math.hypot(b.vx, b.vy);
        const angle = -Math.PI / 2 + hitPos * 1.05;
        b.vx = Math.cos(angle) * sp;
        b.vy = Math.sin(angle) * sp;
        b.y = paddle.y - paddle.h / 2 - b.r - 1;
        combo = 0;
        sfx('pad');
      }

      // Brick collisions
      for (let j = bricks.length - 1; j >= 0; j--) {
        const br = bricks[j];
        const cx = Math.max(br.x, Math.min(b.x, br.x + br.w));
        const cy = Math.max(br.y, Math.min(b.y, br.y + br.h));
        const dx = b.x - cx, dy = b.y - cy;
        if (dx * dx + dy * dy <= b.r * b.r) {
          if (b.pierce <= 0) {
            if (Math.abs(dx) > Math.abs(dy)) b.vx = -b.vx;
            else b.vy = -b.vy;
          }
          br.hp -= 1;
          combo += 1;
          sfx('hit');
          addBurst(cx, cy, br.color, br.hp <= 0 ? 10 : 4);
          if (br.hp <= 0) {
            score += (30 + combo * 5) * br.maxHp;
            saveBest(score);
            if (Math.random() < 0.22) {
              const types = ['multi', 'wide', 'pierce'];
              powerups.push({ x: br.x + br.w / 2, y: br.y + br.h / 2, type: types[Math.floor(Math.random() * types.length)] });
            }
            bricks.splice(j, 1);
          } else {
            score += 10;
            saveBest(score);
          }
          updateHud();
          if (b.pierce <= 0) break;
        }
      }

      if (b.y - b.r > H + 12) balls.splice(i, 1);
    }

    if (balls.length === 0) {
      lives -= 1;
      combo = 0;
      sfx('lost');
      updateHud();
      if (lives <= 0) {
        gameOver = true;
        showOverlay('GAME OVER', `LV ${level} · 최종 ${score}점 (최고 ${best}점)`, '다시 도전');
      } else {
        resetRound();
      }
    }

    if (!gameOver && bricks.length === 0) {
      level += 1;
      score += 200;
      saveBest(score);
      sfx('clear');
      buildLevel(level);
      resetRound();
      updateHud();
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255, 78, 205, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // Bricks
    for (const br of bricks) {
      ctx.fillStyle = br.hp > 1 ? '#ffffff' : br.color;
      ctx.globalAlpha = br.hp > 1 ? 0.95 : 0.88;
      ctx.beginPath();
      ctx.roundRect(br.x, br.y, br.w, br.h, 5);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (br.hp > 1) {
        ctx.strokeStyle = br.color;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }

    // Powerups
    for (const p of powerups) {
      const col = p.type === 'multi' ? '#00f0ff' : p.type === 'wide' ? '#4ade80' : '#ffd166';
      const label = p.type === 'multi' ? '×3' : p.type === 'wide' ? '↔' : '⚡';
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.roundRect(p.x - 14, p.y - 9, 28, 18, 9); ctx.fill();
      ctx.fillStyle = '#070814';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, p.x, p.y + 0.5);
    }

    // Paddle
    ctx.save();
    ctx.shadowBlur = 14;
    ctx.shadowColor = paddle.wideTimer > 0 ? '#4ade80' : '#00f0ff';
    ctx.fillStyle = paddle.wideTimer > 0 ? '#4ade80' : '#00f0ff';
    ctx.beginPath();
    ctx.roundRect(paddle.x - paddle.w / 2, paddle.y - paddle.h / 2, paddle.w, paddle.h, 7);
    ctx.fill();
    ctx.restore();

    // Balls
    for (const b of balls) {
      ctx.save();
      ctx.shadowBlur = 14;
      ctx.shadowColor = b.pierce > 0 ? '#ffd166' : '#ff4ecd';
      ctx.fillStyle = b.pierce > 0 ? '#ffd166' : '#ffffff';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Particles
    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life / 0.42);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - 2.5, pt.y - 2.5, 5, 5);
    }
    ctx.globalAlpha = 1;
  }

  function loop(now) {
    const dt = Math.min(0.033, (now - lastT) / 1000);
    lastT = now;
    step(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }

  function onPointer(ev) {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    paddle.x = ((ev.clientX - rect.left) / rect.width) * W;
  }
  function onKeyDown(ev) {
    if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') keys.left = true;
    if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') keys.right = true;
  }
  function onKeyUp(ev) {
    if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') keys.left = false;
    if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') keys.right = false;
  }

  function mount(host, api) {
    container = host;
    ctxApi = api || null;
    loadBest();
    host.innerHTML = `
      <div class="nb-screen">
        <div class="nb-hud">
          <div class="nb-hud-l">
            <button id="nb-back" class="nb-btn" type="button">← 허브</button>
            <button id="nb-mute" class="nb-btn" type="button">🔊</button>
          </div>
          <div class="nb-stats">
            <div class="nb-stat"><small>LEVEL</small><b id="nb-level">LV 1</b></div>
            <div class="nb-stat"><small>LIVES</small><b id="nb-lives">♥♥♥</b></div>
            <div class="nb-stat"><small>SCORE</small><b id="nb-score">0</b></div>
            <div class="nb-stat gold"><small>BEST</small><b id="nb-best">0</b></div>
          </div>
        </div>
        <div class="nb-stage-wrap">
          <canvas id="nb-canvas" width="${W}" height="${H}"></canvas>
        </div>
        <div id="nb-overlay" class="nb-overlay nb-hidden">
          <h3>GAME OVER</h3>
          <p></p>
          <button id="nb-cta" class="nb-cta" type="button">다시 도전</button>
        </div>
      </div>
    `;

    canvas = host.querySelector('#nb-canvas');
    ctx = canvas.getContext('2d');

    host.querySelector('#nb-back').addEventListener('click', () => {
      if (ctxApi && typeof ctxApi.onExit === 'function') ctxApi.onExit();
    });
    const muteBtn = host.querySelector('#nb-mute');
    if (window.FluxAudio && window.FluxAudio.isMuted && window.FluxAudio.isMuted()) {
      muteBtn.textContent = '🔇'; muteBtn.classList.add('off');
    }
    muteBtn.addEventListener('click', () => {
      if (window.FluxAudio && window.FluxAudio.toggleMute) {
        const m = window.FluxAudio.toggleMute();
        muteBtn.textContent = m ? '🔇' : '🔊';
        muteBtn.classList.toggle('off', m);
      }
    });

    canvas.addEventListener('pointerdown', onPointer);
    canvas.addEventListener('pointermove', onPointer);
    host.querySelector('#nb-cta').addEventListener('click', startNewGame);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    startNewGame();
    lastT = performance.now();
    rafId = requestAnimationFrame(loop);

    return {
      destroy: () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        container = null; canvas = null; ctx = null; ctxApi = null;
      },
      getState: () => ({ level, score, best, lives, bricks: bricks.length, balls: balls.length, gameOver })
    };
  }

  window.FluxArcade.register({
    id: 'neon-breaker',
    no: '09',
    number: '09',
    title: 'NEON BREAKER',
    kr: '네온 브레이커',
    sub: '멀티볼 & 관통 레이저 벽돌깨기',
    subtitle: '멀티볼 & 관통 레이저 벽돌깨기',
    category: 'action',
    icon: '🧱',
    badge: 'NEW · ARCADE',
    tags: ['벽돌깨기', '멀티볼', '파워업'],
    desc: '패들을 움직여 네온 블록을 부수고 ×3 멀티볼, 패들 확장, 관통 레이저 파워업을 잡으세요!',
    description: '패들을 움직여 네온 블록을 부수고 ×3 멀티볼, 패들 확장, 관통 레이저 파워업을 잡으세요!',
    accent: '#ff4ecd',
    bestKey: BEST_KEY,
    mount
  });
})();
