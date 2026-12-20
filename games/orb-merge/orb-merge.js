/* TITLE 10: ORB MERGE — Neon Core Physics Drop & Fusion Puzzle */
(() => {
  'use strict';

  const W = 400, H = 620;
  const WALL_L = 18, WALL_R = 382, FLOOR_Y = 594;
  const DROP_Y = 66, DEAD_Y = 128;
  const BEST_KEY = 'flux.best.orb-merge';

  const TIERS = [
    { lv: 1, r: 15, name: 'SPARK',   c1: '#38bdf8', c2: '#0284c7', roman: '1' },
    { lv: 2, r: 20, name: 'QUARK',   c1: '#22d3ee', c2: '#0891b2', roman: '2' },
    { lv: 3, r: 26, name: 'PULSE',   c1: '#2dd4bf', c2: '#0d9488', roman: '3' },
    { lv: 4, r: 32, name: 'EMERALD', c1: '#4ade80', c2: '#16a34a', roman: '4' },
    { lv: 5, r: 39, name: 'VOLT',    c1: '#a3e635', c2: '#65a30d', roman: '5' },
    { lv: 6, r: 46, name: 'SOLAR',   c1: '#facc15', c2: '#ca8a04', roman: '6' },
    { lv: 7, r: 54, name: 'NOVA',    c1: '#fb923c', c2: '#ea580c', roman: '7' },
    { lv: 8, r: 62, name: 'BLAZE',   c1: '#fb7185', c2: '#e11d48', roman: '8' },
    { lv: 9, r: 71, name: 'VOID',    c1: '#e879f9', c2: '#a21caf', roman: '9' },
    { lv: 10, r: 82, name: 'FLUX',   c1: '#ffffff', c2: '#00e5ff', roman: '★' },
  ];

  let container = null, ctxApi = null;
  let canvas = null, ctx = null;
  let rafId = 0, lastT = 0;

  let orbs = [];
  let particles = [];
  let floats = [];
  let nextId = 1;

  let score = 0, best = 0, maxCombo = 0, combo = 0, comboTimer = 0;
  let maxLv = 1, bestMaxLv = 1;
  let curTierIdx = 0, nextTierIdx = 1;
  let aimX = W / 2;
  let dropCooldown = 0;
  let dangerTimer = 0;
  let gameOver = false;
  let pointerActive = false;
  let keys = { left: false, right: false };

  function loadBest() {
    try {
      const d = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
      best = Number(d.score || 0);
      maxCombo = Number(d.combo || 0);
      bestMaxLv = Number(d.maxLv || 1);
    } catch (_) {
      best = 0; maxCombo = 0; bestMaxLv = 1;
    }
  }

  function saveBest() {
    let changed = false;
    if (score > best) { best = score; changed = true; }
    if (combo > maxCombo) { maxCombo = combo; changed = true; }
    if (maxLv > bestMaxLv) { bestMaxLv = maxLv; changed = true; }
    if (!changed) return;
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify({
        score: best, combo: maxCombo, maxLv: bestMaxLv, updatedAt: Date.now()
      }));
    } catch (_) {}
  }

  function sfx(type, lv) {
    const A = window.FluxAudio;
    if (!A || (A.isMuted && A.isMuted())) return;
    try {
      if (type === 'drop' && A.tone) A.tone(240, 0.05, 'sine', 0.1);
      if (type === 'merge' && A.tone) A.tone(320 + (lv || 1) * 55, 0.11, 'triangle', 0.14);
      if (type === 'super' && A.chord) A.chord([523.25, 659.25, 783.99, 1046.5], 0.3, 'sine', 0.16);
      if (type === 'over' && A.tone) A.tone(140, 0.28, 'sawtooth', 0.14);
    } catch (_) {}
  }

  function pickDropIdx() {
    return Math.floor(Math.random() * 5); // LV 1..5
  }

  function clampAim(x, tierIdx) {
    const r = TIERS[tierIdx].r;
    return Math.max(WALL_L + r + 2, Math.min(WALL_R - r - 2, x));
  }

  function spawnParticles(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const v = (speed || 120) * (0.45 + Math.random() * 0.75);
      particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 0.42 + Math.random() * 0.2, maxLife: 0.62,
        r: 2 + Math.random() * 2.5, color
      });
    }
  }

  function addFloat(x, y, text, color) {
    floats.push({ x, y, text, color: color || '#ffffff', life: 0.85, maxLife: 0.85 });
  }

  function dropOrb() {
    if (gameOver || dropCooldown > 0) return;
    const t = TIERS[curTierIdx];
    const x = clampAim(aimX, curTierIdx);
    orbs.push({
      id: nextId++,
      tierIdx: curTierIdx,
      x, y: DROP_Y,
      vx: (Math.random() - 0.5) * 8,
      vy: 40,
      r: t.r,
      age: 0,
      merged: false
    });
    curTierIdx = nextTierIdx;
    nextTierIdx = pickDropIdx();
    aimX = clampAim(aimX, curTierIdx);
    dropCooldown = 0.42;
    sfx('drop');
    syncHud();
  }

  function resetGame() {
    orbs = [];
    particles = [];
    floats = [];
    score = 0;
    combo = 0;
    comboTimer = 0;
    maxLv = 1;
    dangerTimer = 0;
    dropCooldown = 0;
    gameOver = false;
    curTierIdx = pickDropIdx();
    nextTierIdx = pickDropIdx();
    aimX = W / 2;
    const ov = container && container.querySelector('.om-overlay');
    if (ov) ov.hidden = true;
    syncHud();
  }

  function syncHud() {
    if (!container) return;
    const sc = container.querySelector('[data-om="score"]');
    const bs = container.querySelector('[data-om="best"]');
    const ml = container.querySelector('[data-om="maxlv"]');
    if (sc) sc.textContent = score.toLocaleString('ko-KR');
    if (bs) bs.textContent = Math.max(best, score).toLocaleString('ko-KR');
    if (ml) ml.textContent = `LV.${maxLv}`;
  }

  function endGame() {
    if (gameOver) return;
    gameOver = true;
    saveBest();
    sfx('over');
    syncHud();
    const ov = container && container.querySelector('.om-overlay');
    if (ov) {
      ov.querySelector('h3').textContent = 'OVERFLOW!';
      ov.querySelector('p').innerHTML = `최종 점수 <b>${score.toLocaleString('ko-KR')}</b> · 최고 코어 <b>LV.${maxLv}</b><br>데드라인을 3초 넘겨 코어가 가득 찼어요.`;
      ov.hidden = false;
    }
  }

  function stepPhysics(dt) {
    const sub = 4;
    const sdt = dt / sub;
    const GRAVITY = 960;

    for (let s = 0; s < sub; s++) {
      // Integrate
      for (let i = 0; i < orbs.length; i++) {
        const o = orbs[i];
        o.age += sdt;
        o.vy += GRAVITY * sdt;
        o.vx *= Math.pow(0.92, sdt * 60 / sub);
        o.x += o.vx * sdt;
        o.y += o.vy * sdt;

        // Walls & Floor
        if (o.x - o.r < WALL_L) { o.x = WALL_L + o.r; o.vx = Math.abs(o.vx) * 0.35; }
        if (o.x + o.r > WALL_R) { o.x = WALL_R - o.r; o.vx = -Math.abs(o.vx) * 0.35; }
        if (o.y + o.r > FLOOR_Y) {
          o.y = FLOOR_Y - o.r;
          if (Math.abs(o.vy) > 45) o.vy = -o.vy * 0.25;
          else o.vy = 0;
          o.vx *= 0.94;
        }
      }

      // Pairwise collision + merge check
      const merges = [];
      for (let i = 0; i < orbs.length; i++) {
        const a = orbs[i];
        if (a.merged) continue;
        for (let j = i + 1; j < orbs.length; j++) {
          const b = orbs[j];
          if (b.merged) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minD = a.r + b.r;
          const d2 = dx * dx + dy * dy;
          if (d2 >= minD * minD) continue;

          if (a.tierIdx === b.tierIdx) {
            a.merged = true;
            b.merged = true;
            merges.push([a, b]);
            continue;
          }

          const d = Math.sqrt(d2) || 0.001;
          const nx = dx / d, ny = dy / d;
          const overlap = minD - d;
          const ma = a.r * a.r, mb = b.r * b.r;
          const tot = ma + mb;
          a.x -= nx * overlap * (mb / tot);
          a.y -= ny * overlap * (mb / tot);
          b.x += nx * overlap * (ma / tot);
          b.y += ny * overlap * (ma / tot);

          const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const restitution = 0.22;
            const imp = -(1 + restitution) * velAlongNormal / (1 / ma + 1 / mb);
            a.vx -= (imp / ma) * nx;
            a.vy -= (imp / ma) * ny;
            b.vx += (imp / mb) * nx;
            b.vy += (imp / mb) * ny;
          }
        }
      }

      if (merges.length) {
        orbs = orbs.filter((o) => !o.merged);
        for (const [a, b] of merges) {
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          combo += 1;
          comboTimer = 1.4;
          const nextIdx = a.tierIdx + 1;
          if (nextIdx >= TIERS.length) {
            // Supernova LV 10 + LV 10!
            const pts = Math.round(2000 * (1 + Math.min(combo - 1, 6) * 0.25));
            score += pts;
            spawnParticles(mx, my, '#00e5ff', 28, 220);
            addFloat(mx, my - 10, `SUPERNOVA +${pts}`, '#ffd166');
            sfx('super');
            for (const o of orbs) {
              const dx = o.x - mx, dy = o.y - my;
              const d = Math.hypot(dx, dy) || 1;
              if (d < 180) {
                o.vx += (dx / d) * 240;
                o.vy += (dy / d) * 240 - 80;
              }
            }
          } else {
            const nt = TIERS[nextIdx];
            const pts = Math.round((nextIdx + 1) * 12 * (1 + Math.min(combo - 1, 8) * 0.3));
            score += pts;
            if (nt.lv > maxLv) maxLv = nt.lv;
            const ny = Math.min(FLOOR_Y - nt.r, my);
            const nx = Math.max(WALL_L + nt.r, Math.min(WALL_R - nt.r, mx));
            orbs.push({
              id: nextId++,
              tierIdx: nextIdx,
              x: nx, y: ny,
              vx: (a.vx + b.vx) * 0.25,
              vy: Math.min(-45, (a.vy + b.vy) * 0.25),
              r: nt.r,
              age: 0.35,
              merged: false
            });
            spawnParticles(nx, ny, nt.c1, 14 + nextIdx * 2, 130);
            addFloat(nx, ny - nt.r * 0.6, combo > 1 ? `${combo}x +${pts}` : `+${pts}`, nt.c1);
            sfx('merge', nt.lv);
          }
          saveBest();
          syncHud();
        }
      }
    }
  }

  function update(dt) {
    if (gameOver) return;
    if (dropCooldown > 0) dropCooldown = Math.max(0, dropCooldown - dt);
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }

    if (keys.left) aimX = clampAim(aimX - 260 * dt, curTierIdx);
    if (keys.right) aimX = clampAim(aimX + 260 * dt, curTierIdx);

    stepPhysics(dt);

    // Overflow check
    let overLine = false;
    for (const o of orbs) {
      if (o.age > 0.85 && o.y - o.r < DEAD_Y) {
        overLine = true;
        break;
      }
    }
    if (overLine) {
      dangerTimer += dt;
      if (dangerTimer >= 2.8) endGame();
    } else {
      dangerTimer = Math.max(0, dangerTimer - dt * 2.2);
    }

    // Particles & floating text
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.y -= 34 * dt;
      if (f.life <= 0) floats.splice(i, 1);
    }
  }

  function drawOrb(x, y, r, tier, alpha) {
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.15, x, y, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.28, tier.c1);
    grad.addColorStop(1, tier.c2);

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.shadowColor = tier.c1;
    ctx.shadowBlur = tier.lv >= 8 ? 16 : 9;
    ctx.fill();

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = tier.lv === 10 ? '#07101d' : 'rgba(6, 10, 22, 0.86)';
    ctx.font = `800 ${Math.max(10, Math.round(r * 0.62))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tier.roman, x, y + 0.5);
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    // Arena container
    ctx.fillStyle = 'rgba(8, 12, 28, 0.85)';
    ctx.fillRect(WALL_L, DEAD_Y - 12, WALL_R - WALL_L, FLOOR_Y - (DEAD_Y - 12));

    ctx.strokeStyle = 'rgba(0, 229, 255, 0.36)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(WALL_L, DEAD_Y - 12);
    ctx.lineTo(WALL_L, FLOOR_Y);
    ctx.lineTo(WALL_R, FLOOR_Y);
    ctx.lineTo(WALL_R, DEAD_Y - 12);
    ctx.stroke();

    // Danger deadline
    const dangerBlink = dangerTimer > 0 && Math.floor(dangerTimer * 6) % 2 === 0;
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = dangerTimer > 0 ? (dangerBlink ? '#ff4d6d' : 'rgba(255,77,109,0.45)') : 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = dangerTimer > 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(WALL_L + 4, DEAD_Y);
    ctx.lineTo(WALL_R - 4, DEAD_Y);
    ctx.stroke();
    ctx.restore();

    // NEXT preview box (top right)
    const nt = TIERS[nextTierIdx];
    ctx.fillStyle = 'rgba(13, 19, 42, 0.88)';
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(WALL_R - 74, 12, 70, 48, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8da2c0';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('NEXT', WALL_R - 66, 25);
    drawOrb(WALL_R - 26, 36, Math.min(14, nt.r * 0.55), nt, 0.95);

    // Top hint
    ctx.fillStyle = '#8da2c0';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('드래그로 조준 · 떼면 낙하 · 같은 코어 합체!', WALL_L + 2, 28);
    if (dangerTimer > 0.3) {
      ctx.fillStyle = '#ff6b8b';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(`⚠ OVERFLOW ${(2.8 - dangerTimer).toFixed(1)}s`, WALL_L + 2, 46);
    } else if (combo > 1) {
      ctx.fillStyle = '#ffd166';
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.fillText(`⚡ ${combo}x CHAIN COMBO`, WALL_L + 2, 46);
    }

    // Aim guide & current orb
    if (!gameOver) {
      const ct = TIERS[curTierIdx];
      const ax = clampAim(aimX, curTierIdx);
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ax, DROP_Y + ct.r + 4);
      ctx.lineTo(ax, FLOOR_Y - 4);
      ctx.stroke();
      ctx.restore();
      drawOrb(ax, DROP_Y, ct.r, ct, dropCooldown > 0 ? 0.42 : 1);
    }

    // Active orbs
    for (const o of orbs) {
      drawOrb(o.x, o.y, o.r, TIERS[o.tierIdx]);
    }

    // Particles
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating score texts
    for (const f of floats) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.fillStyle = f.color;
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  function loop(now) {
    const dt = Math.min(0.033, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    update(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }

  function toCanvasX(clientX) {
    const rect = canvas.getBoundingClientRect();
    return ((clientX - rect.left) / rect.width) * W;
  }

  function onPointerDown(e) {
    if (gameOver) return;
    pointerActive = true;
    aimX = clampAim(toCanvasX(e.clientX), curTierIdx);
  }
  function onPointerMove(e) {
    if (!pointerActive && e.pointerType === 'touch') return;
    aimX = clampAim(toCanvasX(e.clientX), curTierIdx);
  }
  function onPointerUp(e) {
    if (!pointerActive) return;
    pointerActive = false;
    aimX = clampAim(toCanvasX(e.clientX), curTierIdx);
    dropOrb();
  }
  function onKeyDown(e) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
    if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault();
      dropOrb();
    }
  }
  function onKeyUp(e) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
  }

  function mount(stage, api) {
    container = stage;
    ctxApi = api || {};
    loadBest();

    const wrap = document.createElement('div');
    wrap.className = 'om-screen';
    wrap.innerHTML = `
      <div class="om-hud">
        <div class="om-hud-l">
          <button class="om-btn" type="button" data-om="back">←</button>
          <button class="om-btn" type="button" id="om-mute">🔊</button>
          <button class="om-btn" type="button" data-om="restart">↺</button>
        </div>
        <div class="om-stats">
          <div class="om-stat"><small>SCORE</small><b data-om="score">0</b></div>
          <div class="om-stat gold"><small>BEST</small><b data-om="best">0</b></div>
          <div class="om-stat"><small>CORE</small><b data-om="maxlv">LV.1</b></div>
        </div>
      </div>
      <div class="om-stage-wrap">
        <canvas id="om-canvas" width="${W}" height="${H}"></canvas>
      </div>
      <div class="om-overlay" hidden>
        <h3>OVERFLOW!</h3>
        <p></p>
        <button class="om-cta" type="button" data-om="retry">다시 도전</button>
      </div>`;
    stage.appendChild(wrap);

    canvas = wrap.querySelector('#om-canvas');
    ctx = canvas.getContext('2d');

    wrap.querySelector('[data-om="back"]').addEventListener('click', () => {
      if (ctxApi.onExit) ctxApi.onExit();
    });
    wrap.querySelector('#om-mute').addEventListener('click', () => {
      if (window.FluxAudio) { window.FluxAudio.toggle(); window.FluxAudio.ui(); }
      if (window.FluxUI) window.FluxUI.paintMute();
    });
    wrap.querySelector('[data-om="restart"]').addEventListener('click', resetGame);
    wrap.querySelector('[data-om="retry"]').addEventListener('click', resetGame);

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    if (window.FluxUI) window.FluxUI.paintMute();
    resetGame();
    lastT = performance.now();
    rafId = requestAnimationFrame(loop);

    return {
      destroy() {
        cancelAnimationFrame(rafId);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      },
      getState() {
        return {
          score, best, maxLv, combo, orbCount: orbs.length, gameOver,
          dropAt(x) { aimX = clampAim(x, curTierIdx); dropOrb(); }
        };
      }
    };
  }

  if (window.FluxArcade && window.FluxArcade.register) {
    window.FluxArcade.register({
      id: 'orb-merge',
      order: 10,
      no: '10',
      title: 'ORB MERGE',
      kr: '오브 머지',
      sub: '네온 코어 물리 합체 퍼즐',
      badge: 'NEW',
      icon: '🔮',
      bestKey: BEST_KEY,
      comboLabel: 'MAX CHAIN',
      bestExtra: [{ key: 'maxLv', label: 'MAX LV' }],
      tags: ['물리 합체', '원핸드', '피하기 없음'],
      desc: '작은 네온 스파크를 떨어뜨려 같은 코어끼리 부딪혀 진화시키는 물리 합체 퍼즐. 10단계 FLUX 코어 두 개가 만나면 슈퍼노바 폭발이 터집니다.',
      mount
    });
  }
})();
