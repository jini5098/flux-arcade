/* TITLE 11: HEX CHAIN — Neon Hex Link & Chain-Blast Puzzle */
(() => {
  'use strict';

  const W = 400, H = 560;
  const COLS = 6, ROWS = 6;
  const HEX_R = 30;
  const COL_STEP = HEX_R * 1.62;
  const ROW_STEP = HEX_R * 1.76;
  const BOARD_X = (W - (COLS - 1) * COL_STEP) / 2;
  const BOARD_Y = (H - (ROWS - 1) * ROW_STEP - ROW_STEP * 0.5) / 2 + 6;
  const BEST_KEY = 'flux.best.hex-chain';
  const START_TURNS = 20;

  const COLORS = [
    { id: 0, name: 'CYAN',    c1: '#5df5ff', c2: '#0284c7', glow: 'rgba(0, 229, 255, 0.65)' },
    { id: 1, name: 'MAGENTA', c1: '#ff79f6', c2: '#be185d', glow: 'rgba(255, 61, 240, 0.65)' },
    { id: 2, name: 'GOLD',    c1: '#ffe66d', c2: '#d97706', glow: 'rgba(255, 209, 102, 0.65)' },
    { id: 3, name: 'LIME',    c1: '#7dff9b', c2: '#15803d', glow: 'rgba(92, 255, 127, 0.65)' },
  ];
  const SCALE = [261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25, 587.33, 659.25];

  let container = null, ctxApi = null;
  let canvas = null, ctx = null;
  let rafId = 0, lastT = 0;
  let synthCtx = null;

  let grid = []; // [col][row] -> { color, kind: 'normal'|'pulse'|'nova', y, vy, scale, id }
  let chain = []; // [{ c, r }]
  let dragging = false;
  let pointerPos = { x: 0, y: 0 };
  let particles = [];
  let floats = [];
  let blasts = [];
  let nextTileId = 1;

  let score = 0, best = 0, maxChain = 0, bestChain = 0, turns = START_TURNS;
  let gameOver = false;
  let shuffleTimer = 0;

  function beep(freq, dur, type, vol) {
    if (window.FluxAudio && window.FluxAudio.muted) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!synthCtx) synthCtx = new AC();
      if (synthCtx.state === 'suspended') synthCtx.resume().catch(() => {});
      const t0 = synthCtx.currentTime;
      const osc = synthCtx.createOscillator();
      const g = synthCtx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.14, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (dur || 0.12));
      osc.connect(g);
      g.connect(synthCtx.destination);
      osc.start(t0);
      osc.stop(t0 + (dur || 0.12) + 0.02);
    } catch (_) {}
  }

  function loadBest() {
    try {
      const d = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
      best = Number(d.score || 0);
      bestChain = Number(d.combo || 0);
    } catch (_) {
      best = 0; bestChain = 0;
    }
  }

  function saveBest() {
    let changed = false;
    if (score > best) { best = score; changed = true; }
    if (maxChain > bestChain) { bestChain = maxChain; changed = true; }
    if (!changed) return;
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify({
        score: best,
        combo: bestChain,
        at: Date.now(),
      }));
    } catch (_) {}
  }

  function cellCenter(c, r) {
    const x = BOARD_X + c * COL_STEP;
    const y = BOARD_Y + r * ROW_STEP + (c % 2 === 1 ? ROW_STEP * 0.5 : 0);
    return { x, y };
  }

  function areNeighbors(a, b) {
    if (a.c === b.c && a.r === b.r) return false;
    const dc = b.c - a.c;
    const dr = b.r - a.r;
    if (Math.abs(dc) > 1) return false;
    if (dc === 0) return Math.abs(dr) === 1;
    // Odd-q vertical layout neighbor offsets
    if (a.c % 2 === 0) {
      return dr === 0 || dr === -1;
    } else {
      return dr === 0 || dr === 1;
    }
  }

  function getNeighbors(c, r) {
    const out = [];
    for (let nc = Math.max(0, c - 1); nc <= Math.min(COLS - 1, c + 1); nc++) {
      for (let nr = Math.max(0, r - 1); nr <= Math.min(ROWS - 1, r + 1); nr++) {
        if (areNeighbors({ c, r }, { c: nc, r: nr })) out.push({ c: nc, r: nr });
      }
    }
    return out;
  }

  function makeTile(c, r, dropOffset) {
    const pos = cellCenter(c, r);
    return {
      id: nextTileId++,
      color: Math.floor(Math.random() * COLORS.length),
      kind: 'normal',
      y: pos.y - (dropOffset || 0),
      vy: 0,
      scale: 1,
    };
  }

  function hasAnyMove() {
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const cur = grid[c][r];
        if (!cur) continue;
        const nbs = getNeighbors(c, r);
        for (const nb of nbs) {
          const t = grid[nb.c][nb.r];
          if (t && t.color === cur.color) return true;
        }
      }
    }
    return false;
  }

  function ensurePlayable() {
    if (hasAnyMove()) return;
    for (let tries = 0; tries < 20; tries++) {
      for (let c = 0; c < COLS; c++) {
        for (let r = 0; r < ROWS; r++) {
          grid[c][r].color = Math.floor(Math.random() * COLORS.length);
          grid[c][r].scale = 0.7;
        }
      }
      if (hasAnyMove()) break;
    }
    shuffleTimer = 1.4;
    floats.push({ x: W / 2, y: H / 2 - 12, text: '🔄 AUTO SHUFFLE!', color: '#7df2ff', life: 1.2 });
  }

  function spawnBurst(x, y, color, count) {
    for (let i = 0; i < (count || 12); i++) {
      const ang = (Math.PI * 2 * i) / (count || 12) + Math.random() * 0.4;
      const spd = 70 + Math.random() * 140;
      particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.2 + Math.random() * 3.2,
        color,
        life: 0.42 + Math.random() * 0.25,
        maxLife: 0.67,
      });
    }
  }

  function updateHud() {
    if (!container) return;
    const sEl = container.querySelector('[data-hc="score"]');
    const tEl = container.querySelector('[data-hc="turns"]');
    const bEl = container.querySelector('[data-hc="best"]');
    const cEl = container.querySelector('[data-hc="chain"]');
    const turnBox = container.querySelector('.hc-turn-box');
    if (sEl) sEl.textContent = score.toLocaleString('ko-KR');
    if (tEl) tEl.textContent = String(turns);
    if (bEl) bEl.textContent = best.toLocaleString('ko-KR');
    if (turnBox) turnBox.classList.toggle('warn', turns <= 5);
    if (cEl) {
      if (chain.length >= 2) {
        const bonus = chain.length >= 7 ? ' · 💥노바 생성!' : chain.length >= 5 ? ' · ⚡플라즈마 생성!' : '';
        cEl.textContent = `${chain.length}연결 (+${calcChainScore(chain.length)}점${bonus})`;
      } else if (chain.length === 1) {
        cEl.textContent = '이웃한 같은 색 타일로 드래그하세요';
      } else {
        cEl.textContent = '5개 이상 연결 시 특수 코어 생성';
      }
    }
  }

  function calcChainScore(len) {
    if (len < 2) return 0;
    return len * len * 15;
  }

  function showGameOver() {
    gameOver = true;
    saveBest();
    if (window.FluxAudio) window.FluxAudio.ui();
    const ov = container.querySelector('.hc-overlay');
    if (ov) {
      ov.querySelector('h3').textContent = score >= best && score > 0 ? '🏆 NEW RECORD!' : '⚡ GAME CLEAR!';
      ov.querySelector('p').innerHTML =
        `최종 점수 <b>${score.toLocaleString('ko-KR')}</b>점<br>` +
        `최대 연결 <b>${maxChain}</b>체인 · 최고 기록 <b>${best.toLocaleString('ko-KR')}</b>점`;
      ov.hidden = false;
    }
  }

  function resetGame() {
    loadBest();
    score = 0;
    maxChain = 0;
    turns = START_TURNS;
    gameOver = false;
    chain = [];
    dragging = false;
    particles = [];
    floats = [];
    blasts = [];
    shuffleTimer = 0;

    grid = [];
    for (let c = 0; c < COLS; c++) {
      grid[c] = [];
      for (let r = 0; r < ROWS; r++) {
        grid[c][r] = makeTile(c, r, 140 + r * 24 + c * 10);
      }
    }
    ensurePlayable();

    const ov = container && container.querySelector('.hc-overlay');
    if (ov) ov.hidden = true;
    updateHud();
  }

  function commitChain() {
    if (chain.length < 2 || gameOver) {
      chain = [];
      updateHud();
      return;
    }

    const len = chain.length;
    if (len > maxChain) maxChain = len;

    const toClear = new Map();
    const key = (c, r) => `${c},${r}`;
    for (const p of chain) toClear.set(key(p.c, p.r), { c: p.c, r: p.r });

    const lastPos = chain[chain.length - 1];
    const spawnSpecial = len >= 7 ? 'nova' : len >= 5 ? 'pulse' : null;
    const baseColor = grid[chain[0].c][chain[0].r].color;

    // Trigger special tiles inside chain
    let extraTurns = 0;
    const queue = [...chain];
    const triggered = new Set();
    while (queue.length > 0) {
      const cur = queue.shift();
      const k = key(cur.c, cur.r);
      if (triggered.has(k)) continue;
      const tile = grid[cur.c][cur.r];
      if (!tile || tile.kind === 'normal') continue;
      triggered.add(k);

      const center = cellCenter(cur.c, cur.r);
      if (tile.kind === 'pulse') {
        extraTurns += 1;
        blasts.push({ x: center.x, y: center.y, r: 10, maxR: 150, color: '#00e5ff', life: 0.35 });
        for (const nb of getNeighbors(cur.c, cur.r)) {
          toClear.set(key(nb.c, nb.r), nb);
          if (grid[nb.c][nb.r] && grid[nb.c][nb.r].kind !== 'normal') queue.push(nb);
        }
        // Also clear same row
        for (let cc = 0; cc < COLS; cc++) {
          toClear.set(key(cc, cur.r), { c: cc, r: cur.r });
          if (grid[cc][cur.r] && grid[cc][cur.r].kind !== 'normal') queue.push({ c: cc, r: cur.r });
        }
      } else if (tile.kind === 'nova') {
        extraTurns += 2;
        blasts.push({ x: center.x, y: center.y, r: 12, maxR: 260, color: '#ff3df0', life: 0.45 });
        for (let cc = 0; cc < COLS; cc++) {
          for (let rr = 0; rr < ROWS; rr++) {
            if (grid[cc][rr] && grid[cc][rr].color === tile.color) {
              toClear.set(key(cc, rr), { c: cc, r: rr });
              if (grid[cc][rr].kind !== 'normal') queue.push({ c: cc, r: rr });
            }
          }
        }
      }
    }

    // Clear and score
    let clearedCount = 0;
    for (const pos of toClear.values()) {
      const t = grid[pos.c][pos.r];
      if (!t) continue;
      const cp = cellCenter(pos.c, pos.r);
      spawnBurst(cp.x, cp.y, COLORS[t.color].c1, 9);
      grid[pos.c][pos.r] = null;
      clearedCount++;
    }

    const gained = calcChainScore(len) + Math.max(0, clearedCount - len) * 25;
    score += gained;
    turns = Math.max(0, turns - 1 + extraTurns);

    // Place special core on last node if earned
    if (spawnSpecial) {
      const lp = cellCenter(lastPos.c, lastPos.r);
      grid[lastPos.c][lastPos.r] = {
        id: nextTileId++,
        color: baseColor,
        kind: spawnSpecial,
        y: lp.y,
        vy: 0,
        scale: 1.35,
      };
    }

    // Gravity collapse per column
    for (let c = 0; c < COLS; c++) {
      let writeR = ROWS - 1;
      for (let r = ROWS - 1; r >= 0; r--) {
        if (grid[c][r] !== null) {
          if (writeR !== r) {
            grid[c][writeR] = grid[c][r];
            grid[c][r] = null;
          }
          writeR--;
        }
      }
      let dropStep = 1;
      for (let r = writeR; r >= 0; r--) {
        grid[c][r] = makeTile(c, r, dropStep * 62 + 40);
        dropStep++;
      }
    }

    const endPos = cellCenter(lastPos.c, lastPos.r);
    const extraTxt = extraTurns > 0 ? ` (+${extraTurns}턴!)` : '';
    floats.push({
      x: endPos.x,
      y: endPos.y - 10,
      text: `+${gained}${extraTxt}`,
      color: spawnSpecial ? '#ffd166' : COLORS[baseColor].c1,
      life: 0.95,
    });

    beep(spawnSpecial ? 784 : 523.25, 0.16, 'sawtooth', 0.16);
    if (spawnSpecial) beep(1046.5, 0.22, 'triangle', 0.14);

    chain = [];
    saveBest();
    ensurePlayable();
    updateHud();

    if (turns <= 0) {
      setTimeout(() => {
        if (container && turns <= 0 && !gameOver) showGameOver();
      }, 280);
    }
  }

  function pickCell(px, py) {
    let bestCell = null;
    let bestDist = HEX_R * 0.96;
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const cp = cellCenter(c, r);
        const d = Math.hypot(px - cp.x, py - cp.y);
        if (d < bestDist) {
          bestDist = d;
          bestCell = { c, r };
        }
      }
    }
    return bestCell;
  }

  function toCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  }

  function onPointerDown(e) {
    if (gameOver) return;
    const p = toCanvasCoords(e);
    pointerPos = p;
    const cell = pickCell(p.x, p.y);
    if (!cell) return;
    dragging = true;
    chain = [cell];
    beep(SCALE[0], 0.08, 'sine', 0.12);
    updateHud();
  }

  function onPointerMove(e) {
    if (!dragging || gameOver) return;
    const p = toCanvasCoords(e);
    pointerPos = p;
    const cell = pickCell(p.x, p.y);
    if (!cell) return;

    const head = chain[chain.length - 1];
    if (cell.c === head.c && cell.r === head.r) return;

    // Backtrack if moving onto previous cell
    if (chain.length >= 2) {
      const prev = chain[chain.length - 2];
      if (cell.c === prev.c && cell.r === prev.r) {
        chain.pop();
        beep(SCALE[Math.min(SCALE.length - 1, chain.length - 1)], 0.06, 'sine', 0.09);
        updateHud();
        return;
      }
    }

    // Check already in chain
    if (chain.some((x) => x.c === cell.c && x.r === cell.r)) return;
    if (!areNeighbors(head, cell)) return;

    const startTile = grid[chain[0].c][chain[0].r];
    const nextTile = grid[cell.c][cell.r];
    if (!startTile || !nextTile || startTile.color !== nextTile.color) return;

    chain.push(cell);
    beep(SCALE[Math.min(SCALE.length - 1, chain.length - 1)], 0.08, 'triangle', 0.13);
    updateHud();
  }

  function onPointerUp() {
    if (!dragging) return;
    dragging = false;
    commitChain();
  }

  function step(dt) {
    if (shuffleTimer > 0) shuffleTimer = Math.max(0, shuffleTimer - dt);

    // Tile drop spring
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const t = grid[c][r];
        if (!t) continue;
        const target = cellCenter(c, r).y;
        if (t.y < target) {
          t.vy += 1800 * dt;
          t.y = Math.min(target, t.y + t.vy * dt);
          if (t.y >= target) t.vy = 0;
        }
        if (t.scale !== 1) {
          t.scale += (1 - t.scale) * Math.min(1, dt * 12);
          if (Math.abs(1 - t.scale) < 0.01) t.scale = 1;
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.93;
      p.vy *= 0.93;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = blasts.length - 1; i >= 0; i--) {
      const b = blasts[i];
      b.life -= dt;
      b.r += (b.maxR - b.r) * Math.min(1, dt * 10);
      if (b.life <= 0) blasts.splice(i, 1);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.y -= 34 * dt;
      if (f.life <= 0) floats.splice(i, 1);
    }
  }

  function drawHex(cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    // Subtle hex slots
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const cp = cellCenter(c, r);
        drawHex(cp.x, cp.y, HEX_R * 0.9);
        ctx.fillStyle = 'rgba(13, 19, 44, 0.72)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 229, 255, 0.1)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Tiles
    const selectedSet = new Set(chain.map((p) => `${p.c},${p.r}`));
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const t = grid[c][r];
        if (!t) continue;
        const cp = cellCenter(c, r);
        const col = COLORS[t.color];
        const isSel = selectedSet.has(`${c},${r}`);
        const rad = HEX_R * 0.82 * t.scale * (isSel ? 1.07 : 1);

        ctx.save();
        drawHex(cp.x, t.y, rad);
        const grad = ctx.createRadialGradient(cp.x - rad * 0.25, t.y - rad * 0.25, rad * 0.1, cp.x, t.y, rad);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.28, col.c1);
        grad.addColorStop(1, col.c2);
        ctx.fillStyle = grad;
        ctx.shadowColor = col.c1;
        ctx.shadowBlur = isSel ? 18 : (t.kind !== 'normal' ? 14 : 6);
        ctx.fill();

        ctx.lineWidth = isSel ? 2.6 : 1.3;
        ctx.strokeStyle = isSel ? '#ffffff' : 'rgba(255, 255, 255, 0.42)';
        ctx.stroke();

        if (t.kind !== 'normal') {
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#07101d';
          ctx.font = '800 17px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(t.kind === 'nova' ? '★' : '⚡', cp.x, t.y + 1);
        }
        ctx.restore();
      }
    }

    // Chain link line
    if (chain.length > 0) {
      const col = COLORS[grid[chain[0].c][chain[0].r].color];
      ctx.save();
      ctx.beginPath();
      chain.forEach((p, idx) => {
        const cp = cellCenter(p.c, p.r);
        if (idx === 0) ctx.moveTo(cp.x, cp.y);
        else ctx.lineTo(cp.x, cp.y);
      });
      if (dragging) ctx.lineTo(pointerPos.x, pointerPos.y);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = col.c1;
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.restore();
    }

    // Blasts
    for (const b of blasts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, b.life / 0.45);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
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

    // Floating texts
    for (const f of floats) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life * 1.4);
      ctx.fillStyle = f.color;
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 6;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    step(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }

  function mount(stage, api) {
    container = stage;
    ctxApi = api || {};

    const wrap = document.createElement('div');
    wrap.className = 'hc-screen';
    wrap.innerHTML = `
      <div class="hc-hud">
        <div class="hc-hud-l">
          <button class="hc-btn" type="button" data-hc="back">← 목록</button>
          <button class="hc-btn" type="button" id="hc-mute" aria-label="음소거">🔊</button>
          <button class="hc-btn" type="button" data-hc="restart">↻</button>
        </div>
        <div class="hc-stats">
          <div class="hc-stat hc-turn-box"><small>TURNS</small><b data-hc="turns">${START_TURNS}</b></div>
          <div class="hc-stat"><small>SCORE</small><b data-hc="score">0</b></div>
          <div class="hc-stat gold"><small>BEST</small><b data-hc="best">0</b></div>
        </div>
      </div>
      <div class="hc-subbar">
        <span>⬡ 같은 색 2개 이상 드래그 연결</span>
        <span class="hc-chain-pill" data-hc="chain">5개 이상 연결 시 특수 코어 생성</span>
      </div>
      <div class="hc-stage-wrap">
        <canvas id="hc-canvas" width="${W}" height="${H}"></canvas>
      </div>
      <div class="hc-overlay" hidden>
        <h3>GAME CLEAR!</h3>
        <p></p>
        <button class="hc-cta" type="button" data-hc="retry">다시 도전</button>
      </div>`;
    stage.appendChild(wrap);

    canvas = wrap.querySelector('#hc-canvas');
    ctx = canvas.getContext('2d');

    wrap.querySelector('[data-hc="back"]').addEventListener('click', () => {
      if (ctxApi.onExit) ctxApi.onExit();
    });
    wrap.querySelector('#hc-mute').addEventListener('click', () => {
      if (window.FluxAudio) { window.FluxAudio.toggle(); window.FluxAudio.ui(); }
      if (window.FluxUI) window.FluxUI.paintMute();
    });
    wrap.querySelector('[data-hc="restart"]').addEventListener('click', resetGame);
    wrap.querySelector('[data-hc="retry"]').addEventListener('click', resetGame);

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    if (window.FluxUI) window.FluxUI.paintMute();
    resetGame();
    lastT = performance.now();
    rafId = requestAnimationFrame(loop);

    return {
      destroy() {
        cancelAnimationFrame(rafId);
        canvas.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
      },
      getState() {
        // Expose a helper to auto-play one valid chain for verification
        let pair = null;
        outer: for (let c = 0; c < COLS; c++) {
          for (let r = 0; r < ROWS; r++) {
            const t = grid[c][r];
            for (const nb of getNeighbors(c, r)) {
              if (grid[nb.c][nb.r] && grid[nb.c][nb.r].color === t.color) {
                pair = [{ c, r }, nb];
                break outer;
              }
            }
          }
        }
        return {
          score, best, turns, maxChain, gameOver,
          hasPair: !!pair,
          linkPair() {
            if (!pair) return false;
            chain = pair;
            commitChain();
            return true;
          }
        };
      }
    };
  }

  if (window.FluxArcade && window.FluxArcade.register) {
    window.FluxArcade.register({
      id: 'hex-chain',
      order: 11,
      no: '11',
      title: 'HEX CHAIN',
      kr: '헥스 체인',
      sub: '네온 헥스 연쇄 폭파 퍼즐',
      badge: 'NEW',
      icon: '⬡',
      bestKey: BEST_KEY,
      comboLabel: 'MAX CHAIN',
      tags: ['연쇄 퍼즐', '특수 코어', '피하기 없음'],
      desc: '이웃한 같은 색 네온 육각 타일을 드래그로 연결해 한꺼번에 폭파시키는 전략 퍼즐. 5개 이상 연결하면 ⚡플라즈마·★노바 코어가 생성되어 추가 턴과 연쇄 폭발을 일으킵니다.',
      mount
    });
  }
})();
