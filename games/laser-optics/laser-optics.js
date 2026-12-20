/* TITLE 08: LASER OPTICS — Mirror & Prism Beam Reflection Puzzle */
(() => {
  'use strict';

  const COLS = 7, ROWS = 8;
  const BEST_KEY = 'flux.best.laser-optics';
  // Cell types:
  // '.' empty, '#' wall, 'S' emitter(dir), 'E' exit, 'C' crystal target
  // '/' or '\' rotatable mirror (rot=0 -> '/', rot=1 -> '\'), 'F' fixed '/' mirror, 'B' fixed '\' mirror
  // 'P' prism splitter (splits beam perpendicular + straight)
  // Directions: 0=R, 1=D, 2=L, 3=U
  const DX = [1, 0, -1, 0];
  const DY = [0, 1, 0, -1];

  const STAGES = [
    {
      name: '01 · 첫 번째 반사',
      hint: '거울 칸을 탭해서 빛을 포탈(EXIT)로 꺾어 보세요!',
      emitter: { x: 0, y: 3, dir: 0 },
      exit: { x: 4, y: 6 },
      walls: [[2, 1], [5, 3]],
      crystals: [[4, 4]],
      mirrors: [{ x: 4, y: 3, rot: 0, fixed: false }], // needs '\' (rot=1)
      prisms: []
    },
    {
      name: '02 · 지그재그 스윙',
      hint: '거울 2개를 맞춰 크리스탈을 모두 통과하세요!',
      emitter: { x: 0, y: 1, dir: 0 },
      exit: { x: 6, y: 6 },
      walls: [[3, 1], [3, 4], [1, 5]],
      crystals: [[2, 3], [5, 6]],
      mirrors: [
        { x: 2, y: 1, rot: 0, fixed: false }, // '/' -> needs '\'(1) to go D
        { x: 2, y: 6, rot: 1, fixed: false }  // '\' -> needs '\'(1) to go R! Wait: D(1) hitting '\'(1) -> R(0)
      ],
      prisms: []
    },
    {
      name: '03 · 코너 샷',
      hint: '위로 올라갔다가 오른쪽으로 꺾어 보세요',
      emitter: { x: 1, y: 7, dir: 3 },
      exit: { x: 6, y: 2 },
      walls: [[1, 1], [4, 4], [5, 5]],
      crystals: [[1, 4], [4, 2]],
      mirrors: [
        { x: 1, y: 2, rot: 1, fixed: false }, // needs '/'(0): U(3) -> R(0)
        { x: 5, y: 2, rot: 0, fixed: true, pass: true }
      ].slice(0, 1),
      prisms: []
    },
    {
      name: '04 · 크리스탈 3연타',
      hint: '3개의 크리스탈을 한 줄기로 관통!',
      emitter: { x: 0, y: 2, dir: 0 },
      exit: { x: 1, y: 6 },
      walls: [[3, 4], [4, 0], [6, 5]],
      crystals: [[3, 2], [5, 4], [3, 6]],
      mirrors: [
        { x: 5, y: 2, rot: 0, fixed: false }, // R(0) -> D(1) needs '\'(1)
        { x: 5, y: 6, rot: 1, fixed: false }  // D(1) -> L(2) needs '/'(0)
      ],
      prisms: []
    },
    {
      name: '05 · 첫 번째 프리즘',
      hint: '보라색 프리즘은 빛을 두 갈래로 나눠요!',
      emitter: { x: 0, y: 4, dir: 0 },
      exit: { x: 6, y: 4 },
      walls: [[2, 2], [5, 2]],
      crystals: [[3, 1], [5, 4]],
      mirrors: [],
      prisms: [{ x: 3, y: 4 }] // R(0) splits into R(0)->exit & U(3)->crystal(3,1)
    },
    {
      name: '06 · 트윈 빔 공명',
      hint: '갈라진 두 빛 중 하나로 위쪽 크리스탈을 맞히세요',
      emitter: { x: 3, y: 7, dir: 3 },
      exit: { x: 6, y: 4 },
      walls: [[1, 2], [5, 2]],
      crystals: [[0, 4], [3, 1]],
      mirrors: [
        { x: 3, y: 4, rot: 0, fixed: false } // optional? Let's use prism at (3,4)
      ].slice(0, 0),
      prisms: [{ x: 3, y: 4 }] // U(3) splits into U(3) + L(2)+R(0)! Let's define prism: straight + perpendiculars
    },
    {
      name: '07 · 사각 거울 루프',
      hint: '4개의 거울로 장애물을 피해 돌아가세요',
      emitter: { x: 0, y: 6, dir: 0 },
      exit: { x: 6, y: 6 },
      walls: [[3, 6], [3, 5], [3, 4], [3, 3]],
      crystals: [[1, 2], [5, 2], [5, 5]],
      mirrors: [
        { x: 1, y: 6, rot: 0, fixed: false }, // R(0)->U(3): '/'(0)
        { x: 1, y: 1, rot: 1, fixed: false }, // U(3)->R(0): '/'(0)
        { x: 5, y: 1, rot: 0, fixed: false }, // R(0)->D(1): '\'(1)
        { x: 5, y: 6, rot: 1, fixed: false }  // D(1)->R(0): '\'(1)
      ],
      prisms: []
    },
    {
      name: '08 · 프리즘 & 미러',
      hint: '프리즘으로 갈라진 빛을 거울로 포탈에 모으세요',
      emitter: { x: 0, y: 3, dir: 0 },
      exit: { x: 6, y: 1 },
      walls: [[5, 3], [4, 2]],
      crystals: [[3, 6], [5, 1]],
      mirrors: [
        { x: 3, y: 1, rot: 1, fixed: false } // U(3)->R(0): '/'(0)
      ],
      prisms: [{ x: 3, y: 3 }]
    },
    {
      name: '09 · 에너지 터널',
      hint: '좁은 틈 사이로 빛을 통과시켜 보세요',
      emitter: { x: 6, y: 0, dir: 2 },
      exit: { x: 0, y: 7 },
      walls: [[3, 1], [3, 2], [3, 3], [1, 5], [2, 5]],
      crystals: [[2, 0], [4, 4], [0, 6]],
      mirrors: [
        { x: 1, y: 0, rot: 1, fixed: false }, // L(2)->D(1): '/'(0)
        { x: 1, y: 4, rot: 0, fixed: false }, // D(1)->R(0): '\'(1)
        { x: 5, y: 4, rot: 0, fixed: false }, // R(0)->D(1): '\'(1)
        { x: 5, y: 7, rot: 1, fixed: false }, // D(1)->L(2): '/'(0)
        { x: 0, y: 4, rot: 0, fixed: false }  // decoy/alt
      ].slice(0, 4),
      prisms: []
    },
    {
      name: '10 · 네온 마스터',
      hint: '모든 크리스탈을 밝히고 EXIT를 여세요!',
      emitter: { x: 0, y: 1, dir: 0 },
      exit: { x: 6, y: 7 },
      walls: [[3, 0], [3, 2], [2, 5], [4, 5]],
      crystals: [[3, 1], [1, 4], [5, 4], [6, 5]],
      mirrors: [
        { x: 5, y: 1, rot: 0, fixed: false }, // R->D: '\'(1)
        { x: 5, y: 7, rot: 1, fixed: false }, // D->R: '\'(1)
        { x: 1, y: 1, rot: 1, fixed: false }  // optional
      ].slice(0, 2),
      prisms: [{ x: 5, y: 4 }] // Wait: if crystal is at (5,4), prism at (3,4)? Let's put prism at (3,4) -> no, beam goes R from (0,1) -> crystal(3,1) -> prism(5,1)? Better:
    }
  ];

  // Fix stage 10 cleanly so it is 100% solvable:
  STAGES[9] = {
    name: '10 · 네온 마스터',
    hint: '프리즘과 거울 3개로 모든 크리스탈을 깨우세요!',
    emitter: { x: 0, y: 1, dir: 0 },
    exit: { x: 6, y: 7 },
    walls: [[3, 0], [3, 2], [2, 5], [4, 5]],
    crystals: [[3, 1], [1, 4], [5, 6], [6, 4]],
    mirrors: [
      { x: 5, y: 1, rot: 0, fixed: false }, // R(0)->D(1): '\'(1)
      { x: 5, y: 7, rot: 1, fixed: false }  // D(1)->R(0): '\'(1)
    ],
    prisms: [{ x: 5, y: 4 }] // D(1) splits into D(1)->crystal(5,6)->mirror(5,7)->exit(6,7), L(2)->crystal(1,4), R(0)->crystal(6,4)
  };

  let container = null;
  let canvas = null, ctx = null;
  let stageIdx = 0;
  let moves = 0;
  let totalScore = 0;
  let bestScore = 0;
  let gridState = null; // deep copy of current stage mirrors
  let beamResult = null;
  let stageCleared = false;
  let rafId = 0;
  let animT = 0;

  function loadBest() {
    try {
      const d = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
      bestScore = Number(d.score || 0);
    } catch (_) { bestScore = 0; }
  }

  function saveBest(s) {
    if (s <= bestScore) return;
    bestScore = s;
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify({ score: bestScore, updatedAt: Date.now() }));
    } catch (_) {}
    if (window.FluxArcade && window.FluxArcade.refreshLauncherBest) {
      window.FluxArcade.refreshLauncherBest();
    }
  }

  function sfx(type) {
    const A = window.FluxAudio;
    if (!A || (A.isMuted && A.isMuted())) return;
    try {
      if (type === 'tap' && A.tone) A.tone(540, 0.05, 'triangle', 0.12);
      if (type === 'clear' && A.chord) A.chord([523.25, 659.25, 783.99, 1046.5], 0.28, 'sine', 0.16);
      if (type === 'reset' && A.tone) A.tone(320, 0.06, 'sine', 0.1);
    } catch (_) {}
  }

  function reflectDir(dir, rot) {
    // rot=0: '/' -> R(0)->U(3), U(3)->R(0), D(1)->L(2), L(2)->D(1)
    if (rot === 0) return [3, 2, 1, 0][dir];
    // rot=1: '\' -> R(0)->D(1), D(1)->R(0), L(2)->U(3), U(3)->L(2)
    return [1, 0, 3, 2][dir];
  }

  function traceBeams() {
    const st = STAGES[stageIdx];
    const wallSet = new Set(st.walls.map(([x, y]) => `${x},${y}`));
    const crystalMap = new Map(st.crystals.map(([x, y], i) => [`${x},${y}`, i]));
    const mirrorMap = new Map(gridState.mirrors.map((m, i) => [`${m.x},${m.y}`, m]));
    const prismSet = new Set(st.prisms.map(p => `${p.x},${p.y}`));

    const segments = [];
    const hitCrystals = new Set();
    let hitExit = false;
    const visited = new Set();
    const queue = [{ x: st.emitter.x, y: st.emitter.y, dir: st.emitter.dir }];

    while (queue.length > 0 && segments.length < 180) {
      const ray = queue.shift();
      let cx = ray.x, cy = ray.y, cd = ray.dir;
      const sx = cx, sy = cy;

      for (let step = 0; step < 30; step++) {
        const key = `${cx},${cy},${cd}`;
        if (visited.has(key)) break;
        visited.add(key);

        const nx = cx + DX[cd];
        const ny = cy + DY[cd];
        if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) {
          segments.push({ x1: sx, y1: sy, x2: cx + DX[cd] * 0.45, y2: cy + DY[cd] * 0.45 });
          break;
        }
        const nkey = `${nx},${ny}`;
        if (wallSet.has(nkey)) {
          segments.push({ x1: sx, y1: sy, x2: cx + DX[cd] * 0.45, y2: cy + DY[cd] * 0.45 });
          break;
        }

        if (crystalMap.has(nkey)) hitCrystals.add(crystalMap.get(nkey));

        if (nx === st.exit.x && ny === st.exit.y) {
          hitExit = true;
          segments.push({ x1: sx, y1: sy, x2: nx, y2: ny });
          break;
        }

        if (mirrorMap.has(nkey)) {
          segments.push({ x1: sx, y1: sy, x2: nx, y2: ny });
          const m = mirrorMap.get(nkey);
          const nd = reflectDir(cd, m.rot);
          queue.push({ x: nx, y: ny, dir: nd });
          break;
        }

        if (prismSet.has(nkey)) {
          segments.push({ x1: sx, y1: sy, x2: nx, y2: ny });
          // Splits straight + both perpendiculars
          queue.push({ x: nx, y: ny, dir: cd });
          queue.push({ x: nx, y: ny, dir: (cd + 1) % 4 });
          queue.push({ x: nx, y: ny, dir: (cd + 3) % 4 });
          break;
        }

        cx = nx;
        cy = ny;
      }
    }

    const allCrystals = hitCrystals.size === st.crystals.length;
    return { segments, hitCrystals, hitExit, allCrystals, cleared: hitExit && allCrystals };
  }

  function loadStage(idx) {
    stageIdx = idx % STAGES.length;
    const st = STAGES[stageIdx];
    gridState = {
      mirrors: st.mirrors.map(m => ({ ...m }))
    };
    moves = 0;
    stageCleared = false;
    beamResult = traceBeams();
    updateHud();
    hideBanner();
  }

  function updateHud() {
    if (!container) return;
    const st = STAGES[stageIdx];
    container.querySelector('#lo-stage-num').textContent = `${stageIdx + 1}/${STAGES.length}`;
    container.querySelector('#lo-score').textContent = String(totalScore);
    container.querySelector('#lo-best').textContent = String(bestScore);
    container.querySelector('#lo-stage-name').textContent = st.name;
    container.querySelector('#lo-hint').textContent =
      `💎 ${beamResult.hitCrystals.size}/${st.crystals.length} · ${beamResult.hitExit ? 'EXIT 연결!' : 'EXIT 대기'}`;
    container.querySelector('#lo-prev').disabled = stageIdx === 0;
    container.querySelector('#lo-next').disabled = stageIdx >= STAGES.length - 1;
  }

  function showBanner(title, desc, btnText) {
    const b = container.querySelector('#lo-banner');
    b.querySelector('h3').textContent = title;
    b.querySelector('p').textContent = desc;
    b.querySelector('#lo-banner-btn').textContent = btnText;
    b.classList.remove('lo-hidden');
  }

  function hideBanner() {
    const b = container && container.querySelector('#lo-banner');
    if (b) b.classList.add('lo-hidden');
  }

  function onCanvasTap(ev) {
    if (stageCleared) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((ev.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((ev.clientY - rect.top) / rect.height) * canvas.height;
    const cellW = canvas.width / COLS;
    const cellH = canvas.height / ROWS;
    const gx = Math.floor(px / cellW);
    const gy = Math.floor(py / cellH);

    const m = gridState.mirrors.find(item => item.x === gx && item.y === gy && !item.fixed);
    if (!m) return;
    m.rot = m.rot === 0 ? 1 : 0;
    moves++;
    sfx('tap');
    beamResult = traceBeams();
    updateHud();

    if (beamResult.cleared && !stageCleared) {
      stageCleared = true;
      const gained = Math.max(150, 500 - moves * 30) + stageIdx * 50;
      totalScore += gained;
      saveBest(totalScore);
      updateHud();
      sfx('clear');
      if (stageIdx === STAGES.length - 1) {
        showBanner('✨ ALL CLEAR!', `10스테이지 완주! 총점 ${totalScore}점`, '처음부터 다시');
      } else {
        showBanner('⚡ STAGE CLEAR!', `+${gained}점 (${moves}회 회전)`, '다음 스테이지 ▶');
      }
    }
  }

  function draw(now) {
    animT = now * 0.001;
    const w = canvas.width, h = canvas.height;
    const cw = w / COLS, ch = h / ROWS;
    const st = STAGES[stageIdx];

    ctx.clearRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.10)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) {
      ctx.beginPath(); ctx.moveTo(x * cw, 0); ctx.lineTo(x * cw, h); ctx.stroke();
    }
    for (let y = 0; y <= ROWS; y++) {
      ctx.beginPath(); ctx.moveTo(0, y * ch); ctx.lineTo(w, y * ch); ctx.stroke();
    }

    // Walls
    for (const [wx, wy] of st.walls) {
      ctx.fillStyle = 'rgba(30, 40, 74, 0.9)';
      ctx.strokeStyle = 'rgba(130, 155, 200, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(wx * cw + 6, wy * ch + 6, cw - 12, ch - 12, 8);
      ctx.fill();
      ctx.stroke();
    }

    // Laser beams
    if (beamResult) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowBlur = 16;
      ctx.shadowColor = beamResult.cleared ? '#4ade80' : '#00f0ff';
      ctx.strokeStyle = beamResult.cleared ? 'rgba(74, 222, 128, 0.45)' : 'rgba(0, 240, 255, 0.38)';
      ctx.lineWidth = 10;
      for (const seg of beamResult.segments) {
        ctx.beginPath();
        ctx.moveTo((seg.x1 + 0.5) * cw, (seg.y1 + 0.5) * ch);
        ctx.lineTo((seg.x2 + 0.5) * cw, (seg.y2 + 0.5) * ch);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      for (const seg of beamResult.segments) {
        ctx.beginPath();
        ctx.moveTo((seg.x1 + 0.5) * cw, (seg.y1 + 0.5) * ch);
        ctx.lineTo((seg.x2 + 0.5) * cw, (seg.y2 + 0.5) * ch);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Emitter
    {
      const ex = (st.emitter.x + 0.5) * cw, ey = (st.emitter.y + 0.5) * ch;
      ctx.fillStyle = '#00f0ff';
      ctx.beginPath(); ctx.arc(ex, ey, Math.min(cw, ch) * 0.28, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#070814';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('SRC', ex, ey);
    }

    // Exit
    {
      const ex = (st.exit.x + 0.5) * cw, ey = (st.exit.y + 0.5) * ch;
      const pulse = 1 + Math.sin(animT * 5) * 0.08;
      const ready = beamResult && beamResult.cleared;
      ctx.strokeStyle = ready ? '#4ade80' : '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(ex, ey, Math.min(cw, ch) * 0.31 * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = ready ? 'rgba(74, 222, 128, 0.25)' : 'rgba(255, 209, 102, 0.16)';
      ctx.fill();
      ctx.fillStyle = ready ? '#4ade80' : '#ffd166';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('EXIT', ex, ey);
    }

    // Crystals
    st.crystals.forEach(([cx, cy], idx) => {
      const px = (cx + 0.5) * cw, py = (cy + 0.5) * ch;
      const lit = beamResult && beamResult.hitCrystals.has(idx);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.PI / 4 + (lit ? animT * 1.4 : 0));
      const r = Math.min(cw, ch) * 0.22;
      ctx.fillStyle = lit ? '#ff4ecd' : 'rgba(255, 78, 205, 0.18)';
      ctx.strokeStyle = '#ff4ecd';
      ctx.lineWidth = 2.5;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    });

    // Prisms
    for (const p of st.prisms) {
      const px = (p.x + 0.5) * cw, py = (p.y + 0.5) * ch;
      const r = Math.min(cw, ch) * 0.28;
      ctx.fillStyle = 'rgba(168, 85, 247, 0.32)';
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(px, py - r);
      ctx.lineTo(px + r, py + r * 0.8);
      ctx.lineTo(px - r, py + r * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Mirrors
    for (const m of gridState.mirrors) {
      const mx = (m.x + 0.5) * cw, my = (m.y + 0.5) * ch;
      ctx.fillStyle = 'rgba(0, 240, 255, 0.08)';
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(m.x * cw + 5, m.y * ch + 5, cw - 10, ch - 10, 10);
      ctx.fill();
      ctx.stroke();

      const d = Math.min(cw, ch) * 0.32;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (m.rot === 0) { // '/'
        ctx.moveTo(mx - d, my + d); ctx.lineTo(mx + d, my - d);
      } else { // '\'
        ctx.moveTo(mx - d, my - d); ctx.lineTo(mx + d, my + d);
      }
      ctx.stroke();
    }

    rafId = requestAnimationFrame(draw);
  }

  function resizeCanvas() {
    if (!canvas || !container) return;
    const wrap = container.querySelector('.lo-board-wrap');
    const maxW = Math.max(260, wrap.clientWidth - 8);
    const maxH = Math.max(280, wrap.clientHeight - 8);
    const cell = Math.floor(Math.min(maxW / COLS, maxH / ROWS));
    canvas.width = cell * COLS;
    canvas.height = cell * ROWS;
  }

  let ctxApi = null;
  function mount(host, api) {
    container = host;
    ctxApi = api || null;
    loadBest();
    totalScore = 0;

    host.innerHTML = `
      <div class="lo-screen">
        <div class="lo-hud">
          <div class="lo-hud-l">
            <button id="lo-back" class="lo-btn" type="button">← 허브</button>
            <button id="lo-mute" class="lo-btn" type="button">🔊</button>
          </div>
          <div class="lo-stats">
            <div class="lo-stat"><small>STAGE</small><b id="lo-stage-num">1/10</b></div>
            <div class="lo-stat"><small>SCORE</small><b id="lo-score">0</b></div>
            <div class="lo-stat gold"><small>BEST</small><b id="lo-best">0</b></div>
          </div>
        </div>
        <div class="lo-stage-bar">
          <b id="lo-stage-name">01 · 첫 번째 반사</b>
          <span id="lo-hint" class="lo-hint">💎 0/1</span>
        </div>
        <div class="lo-board-wrap">
          <canvas id="lo-canvas"></canvas>
        </div>
        <div class="lo-controls">
          <button id="lo-prev" class="lo-ctrl-btn" type="button">◀ 이전</button>
          <button id="lo-reset" class="lo-ctrl-btn" type="button">↺ 초기화</button>
          <button id="lo-next" class="lo-ctrl-btn primary" type="button">다음 ▶</button>
        </div>
        <div id="lo-banner" class="lo-banner lo-hidden">
          <h3>⚡ STAGE CLEAR!</h3>
          <p></p>
          <button id="lo-banner-btn" class="lo-ctrl-btn primary" type="button">다음 스테이지 ▶</button>
        </div>
      </div>
    `;

    canvas = host.querySelector('#lo-canvas');
    ctx = canvas.getContext('2d');

    host.querySelector('#lo-back').addEventListener('click', () => {
      if (ctxApi && typeof ctxApi.onExit === 'function') ctxApi.onExit();
      else if (window.FluxArcade && window.FluxArcade.goHome) window.FluxArcade.goHome();
    });
    const muteBtn = host.querySelector('#lo-mute');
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

    canvas.addEventListener('pointerdown', onCanvasTap);
    host.querySelector('#lo-reset').addEventListener('click', () => { sfx('reset'); loadStage(stageIdx); });
    host.querySelector('#lo-prev').addEventListener('click', () => { if (stageIdx > 0) loadStage(stageIdx - 1); });
    host.querySelector('#lo-next').addEventListener('click', () => { if (stageIdx < STAGES.length - 1) loadStage(stageIdx + 1); });
    host.querySelector('#lo-banner-btn').addEventListener('click', () => {
      if (stageIdx === STAGES.length - 1) { totalScore = 0; loadStage(0); }
      else loadStage(stageIdx + 1);
    });

    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();
    loadStage(0);
    rafId = requestAnimationFrame(draw);
    return {
      destroy: unmount,
      getState: () => ({ stage: stageIdx + 1, totalScore, bestScore, cleared: stageCleared, moves })
    };
  }

  function unmount() {
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resizeCanvas);
    container = null; canvas = null; ctx = null; ctxApi = null;
  }

  window.FluxArcade.register({
    id: 'laser-optics',
    no: '08',
    number: '08',
    title: 'LASER OPTICS',
    kr: '레이저 옵틱스',
    sub: '거울 회전 & 프리즘 빛 반사 퍼즐',
    subtitle: '거울 회전 & 프리즘 빛 반사 퍼즐',
    category: 'puzzle',
    icon: '🔦',
    badge: 'NEW · PUZZLE',
    tags: ['빛 반사', '10스테이지', '두뇌 퍼즐'],
    desc: '피하기 0%! 거울을 탭해 회전하고 프리즘으로 빛을 갈라 모든 네온 크리스탈과 EXIT 포탈을 연결하세요.',
    description: '피하기 0%! 거울을 탭해 회전하고 프리즘으로 빛을 갈라 모든 네온 크리스탈과 EXIT 포탈을 연결하세요.',
    accent: '#00f0ff',
    bestKey: BEST_KEY,
    mount
  });
})();
