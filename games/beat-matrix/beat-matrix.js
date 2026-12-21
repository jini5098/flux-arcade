/* TITLE 12: BEAT MATRIX — 4x4 Neon Launchpad Rhythm Action */
(() => {
  'use strict';

  const W = 400, H = 540;
  const COLS = 4, ROWS = 4;
  const PAD_SIZE = 74;
  const PAD_GAP = 12;
  const GRID_W = COLS * PAD_SIZE + (COLS - 1) * PAD_GAP;
  const GRID_H = ROWS * PAD_SIZE + (ROWS - 1) * PAD_GAP;
  const GRID_X = (W - GRID_W) / 2;
  const GRID_Y = 114;
  const DURATION = 60;
  const BEST_KEY = 'flux.best.beat-matrix';

  const KEY_LABELS = ['1','2','3','4','Q','W','E','R','A','S','D','F','Z','X','C','V'];
  const KEY_MAP = {};
  KEY_LABELS.forEach((k, i) => { KEY_MAP[k.toLowerCase()] = i; });

  const PAD_NOTES = [
    261.63, 293.66, 329.63, 392.00,
    440.00, 523.25, 587.33, 659.25,
    349.23, 392.00, 440.00, 523.25,
    196.00, 220.00, 261.63, 329.63,
  ];

  let container = null, ctxApi = null;
  let canvas = null, ctx = null;
  let rafId = 0, lastT = 0;
  let audioCtx = null;

  let mode = 'normal'; // 'normal' (115 BPM) | 'hyper' (136 BPM)
  let running = false;
  let elapsed = 0;
  let nextBeatAt = 0;
  let beatCount = 0;
  let stepIndex = 0;
  let nextStepAt = 0;

  let notes = []; // { id, pad, spawnAt, hitAt, kind: 'cyan'|'gold'|'pink', done: false }
  let padFlash = new Array(16).fill(0);
  let padColor = new Array(16).fill('#00e5ff');
  let particles = [];
  let floats = [];

  let score = 0, best = 0, combo = 0, maxCombo = 0, bestCombo = 0, bestRank = '';
  let fever = 0, feverLeft = 0;
  let cntPerfect = 0, cntGood = 0, cntMiss = 0;
  let nextId = 1;
  let bgPulse = 0;

  function ensureAudio() {
    if (window.FluxAudio && window.FluxAudio.muted) return null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    } catch (_) { return null; }
  }

  function playKick() {
    const ac = ensureAudio(); if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g); g.connect(ac.destination);
    osc.start(t); osc.stop(t + 0.15);
  }

  function playHat(accent) {
    const ac = ensureAudio(); if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(accent ? 5200 : 3800, t);
    g.gain.setValueAtTime(accent ? 0.045 : 0.025, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    osc.connect(g); g.connect(ac.destination);
    osc.start(t); osc.stop(t + 0.05);
  }

  function playBass(freq) {
    const ac = ensureAudio(); if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g); g.connect(ac.destination);
    osc.start(t); osc.stop(t + 0.17);
  }

  function playHitTone(pad, quality) {
    const ac = ensureAudio(); if (!ac) return;
    const t = ac.currentTime;
    const base = PAD_NOTES[pad % 16];
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = quality === 'perfect' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(base, t);
    if (quality === 'perfect') osc.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.09);
    g.gain.setValueAtTime(quality === 'perfect' ? 0.16 : 0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g); g.connect(ac.destination);
    osc.start(t); osc.stop(t + 0.15);
  }

  function loadBest() {
    try {
      const d = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
      best = Number(d.score || 0);
      bestCombo = Number(d.combo || 0);
      bestRank = String(d.bestRank || '');
    } catch (_) {
      best = 0; bestCombo = 0; bestRank = '';
    }
  }

  function calcRank() {
    const total = cntPerfect + cntGood + cntMiss;
    if (total === 0) return 'C';
    const acc = (cntPerfect + cntGood * 0.6) / total;
    if (acc >= 0.9 && cntMiss <= 2) return 'S';
    if (acc >= 0.78) return 'A';
    if (acc >= 0.6) return 'B';
    return 'C';
  }

  function saveBest(rank) {
    const rankOrder = { S: 4, A: 3, B: 2, C: 1, '': 0 };
    const topRank = (rankOrder[rank] || 0) >= (rankOrder[bestRank] || 0) ? rank : bestRank;
    if (score > best) best = score;
    if (maxCombo > bestCombo) bestCombo = maxCombo;
    bestRank = topRank;
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify({
        score: best,
        combo: bestCombo,
        bestRank: bestRank,
        updatedAt: Date.now()
      }));
    } catch (_) {}
  }

  function padRect(idx) {
    const c = idx % COLS;
    const r = Math.floor(idx / COLS);
    return {
      x: GRID_X + c * (PAD_SIZE + PAD_GAP),
      y: GRID_Y + r * (PAD_SIZE + PAD_GAP),
      w: PAD_SIZE,
      h: PAD_SIZE,
      cx: GRID_X + c * (PAD_SIZE + PAD_GAP) + PAD_SIZE / 2,
      cy: GRID_Y + r * (PAD_SIZE + PAD_GAP) + PAD_SIZE / 2,
    };
  }

  function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const sp = 60 + Math.random() * 140;
      particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.36 + Math.random() * 0.18,
        maxLife: 0.54,
        color,
        r: 2.5 + Math.random() * 2.5
      });
    }
  }

  function addFloat(x, y, text, color) {
    floats.push({ x, y, text, color, life: 0.62, maxLife: 0.62 });
  }

  function bpm() {
    return mode === 'hyper' ? 136 : 115;
  }

  function leadTime() {
    return mode === 'hyper' ? 0.78 : 0.9;
  }

  function spawnBeatNotes(hitAt) {
    const used = new Set(notes.filter(n => !n.done && Math.abs(n.hitAt - hitAt) < 0.25).map(n => n.pad));
    const avail = [];
    for (let i = 0; i < 16; i++) if (!used.has(i)) avail.push(i);
    if (!avail.length) return;

    const p1 = avail[Math.floor(Math.random() * avail.length)];
    const isFever = feverLeft > 0;
    const kind1 = isFever ? 'pink' : (Math.random() < 0.22 ? 'gold' : 'cyan');
    notes.push({ id: nextId++, pad: p1, spawnAt: elapsed, hitAt, kind: kind1, done: false });

    // Double note on higher combos or hyper mode
    const doubleChance = mode === 'hyper' ? 0.34 : 0.2;
    if ((combo >= 6 || isFever) && avail.length > 1 && Math.random() < doubleChance) {
      const rest = avail.filter(x => x !== p1);
      const p2 = rest[Math.floor(Math.random() * rest.length)];
      notes.push({ id: nextId++, pad: p2, spawnAt: elapsed, hitAt, kind: 'gold', done: false });
    }
  }

  function startGame() {
    ensureAudio();
    running = true;
    elapsed = 0;
    beatCount = 0;
    stepIndex = 0;
    const beatSec = 60 / bpm();
    nextBeatAt = 0.2;
    nextStepAt = 0.2;
    notes = [];
    particles = [];
    floats = [];
    padFlash.fill(0);
    score = 0;
    combo = 0;
    maxCombo = 0;
    fever = 0;
    feverLeft = 0;
    cntPerfect = 0;
    cntGood = 0;
    cntMiss = 0;
    bgPulse = 0;
    const ov = container.querySelector('#bm-overlay');
    if (ov) ov.hidden = true;
    updateHud();
  }

  function finishGame() {
    running = false;
    const rank = calcRank();
    saveBest(rank);
    if (window.FluxAudio) window.FluxAudio.clear();
    updateHud();
    const ov = container.querySelector('#bm-overlay');
    if (ov) {
      ov.hidden = false;
      ov.innerHTML = `
        <div class="bm-card">
          <div class="bm-rank">RANK ${rank}</div>
          <h2>STAGE COMPLETE</h2>
          <p>PERFECT ${cntPerfect} · GOOD ${cntGood} · MISS ${cntMiss}</p>
          <div class="bm-grid-stats">
            <div class="bm-box"><small>SCORE</small><b>${score.toLocaleString()}</b></div>
            <div class="bm-box"><small>BEST</small><b>${best.toLocaleString()}</b></div>
            <div class="bm-box"><small>MAX COMBO</small><b>${maxCombo}</b></div>
            <div class="bm-box"><small>MODE</small><b>${mode.toUpperCase()}</b></div>
          </div>
          <div class="bm-actions">
            <button type="button" class="bm-secondary" id="bm-back-ov">← 목록</button>
            <button type="button" class="bm-primary" id="bm-retry-ov">다시 한 판</button>
          </div>
        </div>
      `;
      ov.querySelector('#bm-retry-ov').addEventListener('click', startGame);
      ov.querySelector('#bm-back-ov').addEventListener('click', () => ctxApi && ctxApi.onExit && ctxApi.onExit());
    }
  }

  function triggerPad(padIdx) {
    if (!running || padIdx < 0 || padIdx >= 16) return;
    const rect = padRect(padIdx);
    // Find earliest active note on this pad
    let target = null;
    let bestDiff = 99;
    for (const n of notes) {
      if (n.done || n.pad !== padIdx) continue;
      const d = Math.abs(elapsed - n.hitAt);
      if (d < bestDiff) { bestDiff = d; target = n; }
    }

    if (target && bestDiff <= 0.25) {
      target.done = true;
      const isPerf = bestDiff <= 0.115;
      const basePts = target.kind === 'gold' ? 200 : 140;
      const feverMult = feverLeft > 0 ? 2 : 1;
      const comboMult = 1 + Math.min(2, Math.floor(combo / 10) * 0.25);
      const pts = Math.round((isPerf ? basePts : basePts * 0.6) * feverMult * comboMult);
      score += pts;
      combo += 1;
      if (combo > maxCombo) maxCombo = combo;
      if (isPerf) cntPerfect += 1; else cntGood += 1;

      if (feverLeft <= 0) {
        fever = Math.min(100, fever + (isPerf ? 11 : 6));
        if (fever >= 100) {
          feverLeft = 6.5;
          fever = 100;
          addFloat(W / 2, 86, '🔥 FEVER ×2!', '#ff79f6');
        }
      }

      const col = isPerf ? (target.kind === 'gold' ? '#ffd166' : '#00e5ff') : '#7dff9b';
      padColor[padIdx] = col;
      padFlash[padIdx] = 1;
      playHitTone(padIdx, isPerf ? 'perfect' : 'good');
      spawnParticles(rect.cx, rect.cy, col, isPerf ? 14 : 8);
      addFloat(rect.cx, rect.cy - 10, (isPerf ? 'PERFECT ' : 'GOOD ') + '+' + pts, col);
    } else {
      // Soft tap feedback without breaking combo
      padColor[padIdx] = 'rgba(140, 170, 220, 0.9)';
      padFlash[padIdx] = 0.45;
      playHitTone(padIdx, 'good');
    }
    updateHud();
  }

  function updateHud() {
    if (!container) return;
    const sEl = container.querySelector('#bm-score');
    const cEl = container.querySelector('#bm-combo');
    const tEl = container.querySelector('#bm-time');
    const bEl = container.querySelector('#bm-best');
    const fEl = container.querySelector('#bm-fever');
    const fTxt = container.querySelector('#bm-fever-txt');
    if (sEl) sEl.textContent = score.toLocaleString();
    if (cEl) cEl.textContent = String(combo);
    if (tEl) tEl.textContent = Math.max(0, Math.ceil(DURATION - elapsed)) + 's';
    if (bEl) bEl.textContent = Math.max(best, score).toLocaleString();
    if (fEl) fEl.style.width = (feverLeft > 0 ? Math.round((feverLeft / 6.5) * 100) : fever) + '%';
    if (fTxt) fTxt.textContent = feverLeft > 0 ? `🔥 FEVER ×2 (${feverLeft.toFixed(1)}s)` : `FEVER ${Math.round(fever)}%`;
  }

  function step(dt) {
    if (!running) return;
    elapsed += dt;
    bgPulse = Math.max(0, bgPulse - dt * 3.2);
    if (feverLeft > 0) {
      feverLeft -= dt;
      if (feverLeft <= 0) { feverLeft = 0; fever = 0; }
    }

    const beatSec = 60 / bpm();
    const eighthSec = beatSec / 2;

    // Drum & bass loop on 8th notes
    while (elapsed >= nextStepAt && elapsed < DURATION) {
      if (stepIndex % 2 === 0) {
        playKick();
        bgPulse = 1;
      }
      playHat(stepIndex % 2 === 1);
      const bassSeq = [130.81, 130.81, 155.56, 174.61, 196.0, 174.61, 155.56, 146.83];
      if (stepIndex % 2 === 0) playBass(bassSeq[(stepIndex / 2) % bassSeq.length]);
      stepIndex += 1;
      nextStepAt += eighthSec;
    }

    // Spawn upcoming notes ahead by leadTime
    const lead = leadTime();
    while (nextBeatAt <= elapsed + lead && nextBeatAt <= DURATION - 0.6) {
      spawnBeatNotes(nextBeatAt);
      beatCount += 1;
      const halfStep = (mode === 'hyper' || feverLeft > 0) && beatCount % 4 === 2;
      nextBeatAt += halfStep ? beatSec * 0.5 : beatSec;
    }

    // Check missed notes
    for (const n of notes) {
      if (!n.done && elapsed - n.hitAt > 0.25) {
        n.done = true;
        cntMiss += 1;
        combo = 0;
        fever = Math.max(0, fever - 12);
        const r = padRect(n.pad);
        padColor[n.pad] = '#ff4d6d';
        padFlash[n.pad] = 0.7;
        addFloat(r.cx, r.cy, 'MISS', '#ff5d8f');
      }
    }
    notes = notes.filter(n => !n.done || (elapsed - n.hitAt < 0.3));

    for (let i = 0; i < 16; i++) padFlash[i] = Math.max(0, padFlash[i] - dt * 3.8);
    particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
    particles = particles.filter(p => p.life > 0);
    floats.forEach(f => { f.y -= 34 * dt; f.life -= dt; });
    floats = floats.filter(f => f.life > 0);

    if (elapsed >= DURATION) {
      finishGame();
      return;
    }
    updateHud();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    // Subtle reactive header glow
    const grad = ctx.createRadialGradient(W / 2, 54, 10, W / 2, 54, 220);
    grad.addColorStop(0, feverLeft > 0 ? `rgba(255, 61, 240, ${0.18 + bgPulse * 0.14})` : `rgba(0, 229, 255, ${0.09 + bgPulse * 0.1})`);
    grad.addColorStop(1, 'rgba(7, 8, 22, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Top status inside canvas
    ctx.textAlign = 'center';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillStyle = feverLeft > 0 ? '#ff79f6' : '#8da2c0';
    ctx.fillText(feverLeft > 0 ? '⚡ FEVER RUSH · DOUBLE SCORE ⚡' : `${bpm()} BPM · TAP ON THE RING`, W / 2, 42);

    // Progress bar
    const prog = Math.min(1, elapsed / DURATION);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(GRID_X, 62, GRID_W, 6);
    const barGrad = ctx.createLinearGradient(GRID_X, 0, GRID_X + GRID_W, 0);
    barGrad.addColorStop(0, '#00e5ff');
    barGrad.addColorStop(1, '#ff3df0');
    ctx.fillStyle = barGrad;
    ctx.fillRect(GRID_X, 62, GRID_W * prog, 6);

    // 4x4 Pads
    for (let i = 0; i < 16; i++) {
      const r = padRect(i);
      const fl = padFlash[i];
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(r.x, r.y, r.w, r.h, 14);
      ctx.fillStyle = fl > 0 ? `rgba(255, 255, 255, ${0.08 + fl * 0.16})` : 'rgba(18, 24, 48, 0.85)';
      ctx.fill();
      ctx.lineWidth = fl > 0 ? 2.5 : 1.5;
      ctx.strokeStyle = fl > 0 ? padColor[i] : 'rgba(120, 150, 210, 0.25)';
      ctx.stroke();

      // Key hint label
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(155, 175, 215, 0.42)';
      ctx.textAlign = 'left';
      ctx.fillText(KEY_LABELS[i], r.x + 8, r.y + 16);
      ctx.restore();
    }

    // Active notes (shrinking approach rings + center pulse)
    for (const n of notes) {
      if (n.done) continue;
      const r = padRect(n.pad);
      const totalLead = n.hitAt - n.spawnAt;
      const rem = (n.hitAt - elapsed) / totalLead; // 1 -> 0 -> negative
      const col = n.kind === 'gold' ? '#ffd166' : n.kind === 'pink' ? '#ff5de8' : '#00e5ff';

      // Inner glow fill as it nears hitAt
      const fillAlpha = Math.max(0.12, Math.min(0.65, 1 - Math.abs(rem)));
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8, 11);
      ctx.fillStyle = col;
      ctx.globalAlpha = fillAlpha * 0.42;
      ctx.fill();

      // Target static border
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = col;
      ctx.stroke();

      // Shrinking outer approach ring
      const scale = Math.max(0.65, 1 + rem * 0.55);
      const sw = r.w * scale;
      const sh = r.h * scale;
      ctx.globalAlpha = Math.max(0.2, Math.min(1, 1.15 - Math.abs(rem)));
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(r.cx - sw / 2, r.cy - sh / 2, sw, sh, 14 * scale);
      ctx.strokeStyle = col;
      ctx.stroke();

      if (n.kind === 'gold') {
        ctx.globalAlpha = 0.95;
        ctx.font = '900 16px system-ui, sans-serif';
        ctx.fillStyle = '#ffd166';
        ctx.textAlign = 'center';
        ctx.fillText('★', r.cx, r.cy + 6);
      }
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

    // Floating judgments
    for (const f of floats) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.font = '900 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    // Footer tip
    ctx.textAlign = 'center';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(160, 182, 220, 0.72)';
    ctx.fillText('링이 패드 테두리에 닿을 때 터치 또는 키보드(1-4 / Q-R / A-F / Z-V)', W / 2, H - 24);
  }

  function loop(ts) {
    if (!lastT) lastT = ts;
    const dt = Math.min(0.05, (ts - lastT) / 1000);
    lastT = ts;
    step(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }

  function mount(el, api) {
    container = el;
    ctxApi = api;
    loadBest();

    container.innerHTML = `
      <div class="bm-screen">
        <div class="bm-hud">
          <div class="bm-hud-l">
            <button type="button" class="bm-btn" id="bm-back">← 목록</button>
            <button type="button" class="bm-btn" id="bm-mute">🔊</button>
          </div>
          <div class="bm-stats">
            <div class="bm-stat"><small>TIME</small><b id="bm-time">${DURATION}s</b></div>
            <div class="bm-stat pink"><small>COMBO</small><b id="bm-combo">0</b></div>
            <div class="bm-stat gold"><small>SCORE</small><b id="bm-score">0</b></div>
            <div class="bm-stat"><small>BEST</small><b id="bm-best">${best.toLocaleString()}</b></div>
          </div>
        </div>
        <div class="bm-subbar">
          <button type="button" class="bm-mode-pill" id="bm-mode">NORMAL 115 BPM</button>
          <span id="bm-fever-txt">FEVER 0%</span>
          <div class="bm-fever-wrap"><div class="bm-fever-fill" id="bm-fever"></div></div>
        </div>
        <div class="bm-stage-wrap">
          <canvas id="bm-canvas" width="${W}" height="${H}"></canvas>
        </div>
        <div class="bm-overlay" id="bm-overlay">
          <div class="bm-card">
            <h2>🎹 BEAT MATRIX</h2>
            <p>4×4 네온 런치패드 리듬 액션!<br>수축하는 링이 패드에 닿는 순간 탭해 피버를 터뜨리세요.</p>
            <div class="bm-actions">
              <button type="button" class="bm-primary" id="bm-start">PLAY 60s</button>
            </div>
          </div>
        </div>
      </div>
    `;

    canvas = container.querySelector('#bm-canvas');
    ctx = canvas.getContext('2d');

    container.querySelector('#bm-back').addEventListener('click', () => {
      if (window.FluxAudio) window.FluxAudio.ui();
      ctxApi && ctxApi.onExit && ctxApi.onExit();
    });
    const muteBtn = container.querySelector('#bm-mute');
    muteBtn.addEventListener('click', () => {
      if (window.FluxAudio) { window.FluxAudio.toggle(); window.FluxAudio.ui(); }
      if (window.FluxUI) window.FluxUI.paintMute();
    });
    if (window.FluxUI) window.FluxUI.paintMute();

    const modeBtn = container.querySelector('#bm-mode');
    modeBtn.addEventListener('click', () => {
      mode = mode === 'normal' ? 'hyper' : 'normal';
      modeBtn.textContent = mode === 'hyper' ? 'HYPER 136 BPM' : 'NORMAL 115 BPM';
      modeBtn.classList.toggle('hyper', mode === 'hyper');
      if (running) startGame();
    });

    container.querySelector('#bm-start').addEventListener('click', startGame);

    function onPointerDown(e) {
      if (!running) return;
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * (W / rect.width);
      const y = (e.clientY - rect.top) * (H / rect.height);
      for (let i = 0; i < 16; i++) {
        const p = padRect(i);
        if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) {
          triggerPad(i);
          break;
        }
      }
    }

    function onKeyDown(e) {
      if (e.repeat) return;
      const idx = KEY_MAP[String(e.key || '').toLowerCase()];
      if (idx !== undefined) triggerPad(idx);
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);

    lastT = 0;
    rafId = requestAnimationFrame(loop);

    return {
      destroy() {
        running = false;
        cancelAnimationFrame(rafId);
        canvas.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('keydown', onKeyDown);
      },
      getState() {
        return {
          running, score, best, combo, maxCombo, cntPerfect, cntGood, cntMiss,
          start: startGame,
          hitActive() {
            const n = notes.find(x => !x.done);
            if (!n) return false;
            n.hitAt = elapsed;
            triggerPad(n.pad);
            return true;
          }
        };
      }
    };
  }

  if (window.FluxArcade && window.FluxArcade.register) {
    window.FluxArcade.register({
      id: 'beat-matrix',
      order: 12,
      no: '12',
      title: 'BEAT MATRIX',
      kr: '비트 매트릭스',
      sub: '4×4 네온 런치패드 리듬 액션',
      badge: 'NEW',
      icon: '🎹',
      bestKey: BEST_KEY,
      comboLabel: 'MAX COMBO',
      tags: ['리듬 액션', '4×4 패드', '피하기 없음'],
      desc: 'Web Audio 신스 비트에 맞춰 4×4 네온 패드로 수축하는 타겟 링을 정확한 타이밍에 탭하는 런치패드 리듬 게임. 콤보로 피버 게이지를 채워 2배 점수를 노려 보세요.',
      mount
    });
  }
})();
