/* ============================================================================
 * FLUX ARCADE · TITLE 05 — PULSE BEAT (펄스 비트)
 * 네온 신스웨이브 4레인 리듬 액션 — 피하기 0%.
 * Web Audio API 실시간 합성 BGM(킥·스네어·하이햇·베이스라인·네온 신스 멜로디)과
 * 박자에 정확히 동기화된 노트가 4개 레인을 타고 히트 라인으로 떨어진다.
 *  - 3곡: NEON DAWN(BPM 112 · EASY) / CYBER RUSH(BPM 128 · NORMAL) / HYPERDRIVE(BPM 144 · HARD)
 *  - 조작: 모바일 하단 4레인 멀티터치 패드 · PC D F J K (또는 ← ↓ ↑ →)
 *  - 판정: PERFECT ±45ms 300 · GREAT ±90ms 180 · GOOD ±135ms 80 · MISS
 *  - 10콤보마다 배수 UP(최대 ×5) · 30콤보 FEVER 네온 이펙트
 *  - 완주 시 STAGE CLEAR (랭크 S/A/B/C · 정확도 · 판정 카운트 · MAX COMBO · NEW BEST)
 * 기록: localStorage 'flux.best.pulse-beat' { score, maxCombo, bestRank }.
 * ========================================================================== */
(function () {
  'use strict';
  const FA = window.FluxArcade;
  if (!FA) return;

  const TAU = Math.PI * 2;
  const BEST_KEY = 'flux.best.pulse-beat';
  const PERFECT_MS = 45;
  const GREAT_MS = 90;
  const GOOD_MS = 135;
  const PERFECT_W = PERFECT_MS / 1000;
  const GREAT_W = GREAT_MS / 1000;
  const GOOD_W = GOOD_MS / 1000;
  const PTS = { perfect: 300, great: 180, good: 80 };
  const FEVER_COMBO = 30;
  const MAX_MULT = 5;
  const LEAD = 1.6;          // 곡 시작 전 카운트다운(초)
  const FALL_TIME = 1.35;    // 노트가 위에서 히트 라인까지 떨어지는 시간(초)
  const LOOKAHEAD = 0.22;    // Web Audio 스케줄 선행 시간(초)
  const LANE_COLORS = ['#00e5ff', '#ff2bd6', '#9dff4d', '#ffb020'];
  const LANE_GLOW = ['#9ff6ff', '#ff9ae8', '#d8ffa1', '#ffe0a0'];
  const KEYMAP = { d: 0, f: 1, j: 2, k: 3, arrowleft: 0, arrowdown: 1, arrowup: 2, arrowright: 3 };
  const RANK_VALUE = { C: 1, B: 2, A: 3, S: 4 };

  /* ---------------- helpers ---------------- */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('ko-KR');
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function loadBest() {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      if (!raw) return { score: 0, maxCombo: 0, bestRank: '' };
      const v = JSON.parse(raw);
      if (typeof v === 'number') return { score: v, maxCombo: 0, bestRank: '' };
      const rk = typeof v.bestRank === 'string' && RANK_VALUE[v.bestRank] ? v.bestRank : '';
      return {
        score: Number(v.score) || 0,
        maxCombo: Number(v.maxCombo) || 0,
        bestRank: rk
      };
    } catch (e) { return { score: 0, maxCombo: 0, bestRank: '' }; }
  }
  function saveBest(b) {
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify({
        score: Math.max(0, Math.round(b.score || 0)),
        maxCombo: Math.max(0, Math.round(b.maxCombo || 0)),
        bestRank: RANK_VALUE[b.bestRank] ? b.bestRank : ''
      }));
    } catch (e) {}
  }
  function betterRank(a, b) {
    if (!RANK_VALUE[a]) return RANK_VALUE[b] ? b : '';
    if (!RANK_VALUE[b]) return a;
    return RANK_VALUE[b] > RANK_VALUE[a] ? b : a;
  }
  function rankFor(acc) {
    if (acc >= 95) return 'S';
    if (acc >= 88) return 'A';
    if (acc >= 78) return 'B';
    return 'C';
  }

  /* ---------------- songs (3곡 · BPM · 신스 구성) ---------------- */
  /* bass / lead 배열은 16분음표 16칸 기준. null = 쉼표. */
  const SONGS = [
    {
      id: 'neon-dawn', title: 'NEON DAWN', bpm: 112, diff: 'EASY', diffKo: '입문 리듬', descKo: '잔잔한 새벽 네온',
      bars: 32, seed: 1101, root: 57, prog: [0, -4, 3, -2], scale: [0, 2, 3, 5, 7, 8, 10],
      kick: [0, 4, 8, 12], snare: [4, 12], hat: [2, 6, 10, 14], hatOpen: [14], hatVol: 0.07,
      bass: [0, null, 0, null, 12, null, 0, null, 7, null, 0, null, 12, null, 7, null], bassVol: 0.24,
      lead: [0, null, null, 4, null, null, 2, null, 4, null, null, 6, null, null, 4, null], leadVol: 0.16
    },
    {
      id: 'cyber-rush', title: 'CYBER RUSH', bpm: 128, diff: 'NORMAL', diffKo: '8비트 + 더블 노트', descKo: '질주하는 사이버 네온',
      bars: 40, seed: 2207, root: 55, prog: [0, 3, -2, -4], scale: [0, 2, 3, 5, 7, 8, 10],
      kick: [0, 4, 8, 12], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], hatOpen: [6, 14], hatVol: 0.06,
      bass: [0, null, 0, 12, null, 0, 7, null, 0, null, 0, 12, null, 0, 7, 12], bassVol: 0.22,
      lead: [0, null, 2, null, 4, null, 2, null, 6, null, 4, null, 2, null, 4, 7], leadVol: 0.14
    },
    {
      id: 'hyperdrive', title: 'HYPERDRIVE', bpm: 144, diff: 'HARD', diffKo: '고속 16비트 · 피버', descKo: '과주행 하이퍼 네온',
      bars: 44, seed: 3313, root: 52, prog: [-2, -4, 0, 3], scale: [0, 2, 3, 5, 7, 8, 10],
      kick: [0, 4, 8, 12], snare: [4, 12], hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], hatOpen: [10, 15], hatVol: 0.05,
      bass: [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 7, 0, 12, 7], bassVol: 0.22,
      lead: [0, 2, 4, 2, 0, 2, 4, 6, 4, 2, 4, 2, 7, 4, 2, 0], leadVol: 0.13
    }
  ];
  function songById(id) { return SONGS.find(function (s) { return s.id === id; }) || null; }

  /* ---------------- chart generator ---------------- */
  function easyPattern(rnd, bar) {
    const p = new Array(16).fill(0);
    if (bar % 8 === 7 && rnd() < 0.55) {
      [0, 4, 8, 12].forEach(function (s) { p[s] = 1; });
      return p;
    }
    const kind = rnd();
    if (kind < 0.36) {
      for (let s = 0; s < 16; s += 2) p[s] = 1;
      if (rnd() < 0.6) p[2 * (1 + Math.floor(rnd() * 3))] = 0;
    } else if (kind < 0.72) {
      [0, 4, 8, 12].forEach(function (s) { p[s] = 1; });
      if (rnd() < 0.8) p[14] = 1;
      if (rnd() < 0.5) p[6] = 1;
    } else {
      for (let s = 0; s < 16; s += 2) p[s] = 1;
      if (rnd() < 0.5) p[0] = 0;
    }
    return p;
  }
  function normalPattern(rnd, bar) {
    const p = new Array(16).fill(0);
    const kind = rnd();
    if (kind < 0.30) {
      for (let s = 0; s < 16; s += 2) p[s] = 1;
      if (rnd() < 0.5) p[3] = 1;
      if (rnd() < 0.5) p[11] = 1;
    } else if (kind < 0.55) {
      [0, 2, 4, 5, 8, 10, 12, 13].forEach(function (s) { p[s] = 1; });
    } else if (kind < 0.76) {
      [0, 3, 4, 6, 8, 10, 11, 12, 14].forEach(function (s) { p[s] = 1; });
    } else {
      for (let s = 0; s < 16; s += 2) p[s] = 1;
      p[4] = 0; p[12] = 0; p[5] = 1; p[13] = 1;
    }
    if (bar % 4 === 3 || rnd() < 0.22) {
      const cand = [0, 4, 8, 12].filter(function (s) { return p[s] === 1; });
      if (cand.length) p[cand[Math.floor(rnd() * cand.length)]] = 2;
      if (rnd() < 0.4) {
        const c2 = [2, 6, 10, 14].filter(function (s) { return p[s] === 1; });
        if (c2.length) p[c2[Math.floor(rnd() * c2.length)]] = 2;
      }
    }
    return p;
  }
  function hardPattern(rnd, bar) {
    const p = new Array(16).fill(0);
    const kind = rnd();
    if (kind < 0.25) {
      for (let s = 0; s < 16; s++) p[s] = 1;
      p[1] = 0; p[9] = 0;
    } else if (kind < 0.50) {
      for (let s = 0; s < 16; s += 2) p[s] = 1;
      [3, 7, 11, 15].forEach(function (s) { p[s] = 1; });
    } else if (kind < 0.76) {
      [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14].forEach(function (s) { p[s] = 1; });
    } else {
      [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15].forEach(function (s) { p[s] = 1; });
    }
    if (bar % 2 === 1 || rnd() < 0.5) {
      const beats = [0, 4, 8, 12].filter(function (s) { return p[s] === 1; });
      if (beats.length) p[beats[Math.floor(rnd() * beats.length)]] = 2;
      if (rnd() < 0.5) {
        const off = [2, 6, 10, 14].filter(function (s) { return p[s] === 1; });
        if (off.length) p[off[Math.floor(rnd() * off.length)]] = 2;
      }
    }
    return p;
  }

  function buildChart(sd) {
    const rnd = mulberry32(sd.seed);
    const beat = 60 / sd.bpm;
    const sixteenth = beat / 4;
    const notes = [];
    const PAIRS = [[0, 1], [1, 2], [2, 3], [0, 2], [1, 3], [0, 3]];
    let lastLane = 1;
    let lastPair = -1;
    function nextLane() {
      const cands = [0, 1, 2, 3].filter(function (l) { return l !== lastLane; });
      const adj = cands.filter(function (l) { return Math.abs(l - lastLane) === 1; });
      const pool = (rnd() < 0.72 && adj.length) ? adj : cands;
      const l = pool[Math.floor(rnd() * pool.length)];
      lastLane = l;
      return l;
    }
    function nextPair() {
      let i = Math.floor(rnd() * PAIRS.length);
      if (i === lastPair) i = (i + 1 + Math.floor(rnd() * (PAIRS.length - 1))) % PAIRS.length;
      lastPair = i;
      lastLane = PAIRS[i][Math.floor(rnd() * 2)];
      return PAIRS[i];
    }
    const bars = sd.bars;
    for (let bar = 0; bar < bars; bar++) {
      let pat;
      if (bar < 2) {
        pat = new Array(16).fill(0);
      } else if (bar === bars - 1) {
        pat = new Array(16).fill(0);
        pat[0] = 2; pat[8] = 2;
      } else if (sd.diff === 'EASY') {
        pat = easyPattern(rnd, bar);
      } else if (sd.diff === 'NORMAL') {
        pat = normalPattern(rnd, bar);
      } else {
        pat = hardPattern(rnd, bar);
      }
      for (let s = 0; s < 16; s++) {
        const v = pat[s];
        if (!v) continue;
        const t = (bar * 16 + s) * sixteenth;
        if (v === 1) {
          notes.push({ t: t, lane: nextLane(), hit: false, missed: false });
        } else {
          const pr = nextPair();
          notes.push({ t: t, lane: pr[0], hit: false, missed: false });
          notes.push({ t: t, lane: pr[1], hit: false, missed: false });
        }
      }
    }
    notes.sort(function (a, b) { return a.t - b.t || a.lane - b.lane; });
    return { notes: notes, sixteenth: sixteenth };
  }

  /* ---------------- Web Audio synth engine ---------------- */
  function createEngine() {
    let ctx = null;
    let master = null;
    let comp = null;
    let noiseBuf = null;
    let active = false;
    let nextStep = 0;
    let muteSeen = false;

    function isMuted() { return !!(window.FluxAudio && window.FluxAudio.muted); }

    function ensure() {
      if (ctx) return ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.0001;
        comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 5;
        comp.attack.value = 0.004;
        comp.release.value = 0.18;
        master.connect(comp);
        comp.connect(ctx.destination);
        const len = Math.floor(ctx.sampleRate * 0.5);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { ctx = null; }
      return ctx;
    }
    function unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') { try { c.resume().catch(function () {}); } catch (e) {} }
    }
    function state() { return ctx ? ctx.state : 'none'; }
    function syncGain() {
      if (!ctx) return;
      try {
        const g = (active && !isMuted()) ? 0.8 : 0.0001;
        master.gain.setTargetAtTime(g, ctx.currentTime, 0.03);
      } catch (e) {}
    }
    function setActive(on) { ensure(); active = !!on; syncGain(); }

    function tone(o) {
      const c = ctx;
      if (!c) return;
      try {
        const t0 = o.when;
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = o.type || 'sine';
        osc.frequency.setValueAtTime(Math.max(20, o.f0), t0);
        if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + (o.sweep || o.dur));
        if (o.detune) osc.detune.setValueAtTime(o.detune, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol), t0 + (o.attack || 0.006));
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.03, o.dur));
        osc.connect(g);
        if (o.filter) {
          const f = c.createBiquadFilter();
          f.type = o.filter;
          f.frequency.setValueAtTime(Math.max(40, o.cut || 1200), t0);
          if (o.cut1) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.cut1), t0 + o.dur);
          g.connect(f);
          f.connect(master);
        } else {
          g.connect(master);
        }
        osc.start(t0);
        osc.stop(t0 + Math.max(0.03, o.dur) + 0.04);
      } catch (e) {}
    }
    function noiseHit(o) {
      const c = ctx;
      if (!c || !noiseBuf) return;
      try {
        const src = c.createBufferSource();
        src.buffer = noiseBuf;
        const f = c.createBiquadFilter();
        f.type = o.filter || 'highpass';
        f.frequency.setValueAtTime(o.cut || 6000, o.when);
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, o.when);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol), o.when + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, o.when + o.dur);
        src.connect(f); f.connect(g); g.connect(master);
        src.start(o.when); src.stop(o.when + o.dur + 0.03);
      } catch (e) {}
    }
    function kick(when) {
      tone({ when: when, type: 'sine', f0: 150, f1: 42, sweep: 0.11, dur: 0.28, vol: 0.85, attack: 0.002 });
    }
    function snare(when) {
      noiseHit({ when: when, filter: 'bandpass', cut: 1900, dur: 0.16, vol: 0.42 });
      tone({ when: when, type: 'triangle', f0: 210, f1: 120, sweep: 0.08, dur: 0.13, vol: 0.24 });
    }
    function hat(when, vol, open) {
      noiseHit({ when: when, filter: 'highpass', cut: 7600, dur: open ? 0.17 : 0.045, vol: vol });
    }
    function bassNote(when, midi, dur, vol) {
      const f = mtof(midi);
      tone({ when: when, type: 'sawtooth', f0: f, dur: dur, vol: vol || 0.24, attack: 0.008, filter: 'lowpass', cut: 520, cut1: 180 });
      tone({ when: when, type: 'square', f0: f / 2, dur: dur, vol: (vol || 0.24) * 0.35, filter: 'lowpass', cut: 240 });
    }
    function leadNote(when, midi, dur, vol) {
      const f = mtof(midi);
      tone({ when: when, type: 'sawtooth', f0: f, detune: 7, dur: dur, vol: vol, attack: 0.012, filter: 'lowpass', cut: 3200, cut1: 1500 });
      tone({ when: when, type: 'square', f0: f, detune: -720, dur: dur, vol: vol * 0.32, attack: 0.012, filter: 'lowpass', cut: 2400 });
    }
    function padChord(when, midis, dur) {
      for (let i = 0; i < midis.length; i++) {
        tone({ when: when, type: 'triangle', f0: mtof(midis[i] + 12), detune: (i - 1) * 5, dur: dur, vol: 0.05, attack: 0.2 });
      }
    }
    function scheduleStep(song, step, when, sixteenth) {
      const s = step % 16;
      const bar = Math.floor(step / 16);
      const chord = song.prog[bar % song.prog.length];
      if (song.kick.indexOf(s) >= 0) kick(when);
      if (song.snare.indexOf(s) >= 0) snare(when);
      if (song.hat.indexOf(s) >= 0) hat(when, song.hatVol * (s % 4 === 2 ? 1 : 0.55), song.hatOpen.indexOf(s) >= 0);
      const b = song.bass[s];
      if (b !== null && b !== undefined) bassNote(when, song.root - 12 + chord + b, sixteenth * 1.7, song.bassVol);
      const l = song.lead[s];
      if (l !== null && l !== undefined) {
        const deg = ((l % 7) + 7) % 7;
        const midi = song.root + 12 + chord + song.scale[deg] + 12 * Math.floor(l / 7);
        leadNote(when, midi, sixteenth * 1.8, song.leadVol);
      }
      if (s === 0) {
        const triad = [song.root + chord, song.root + chord + song.scale[2], song.root + chord + song.scale[4]];
        padChord(when, triad, sixteenth * 14);
      }
    }
    function tick(song, songTime, sixteenth) {
      const m = isMuted();
      if (m !== muteSeen) { muteSeen = m; syncGain(); }
      if (!ctx || !active) return;
      const horizon = songTime + LOOKAHEAD;
      const total = song.bars * 16;
      while (nextStep < total && nextStep * sixteenth <= horizon) {
        const tStep = nextStep * sixteenth;
        if (!m && ctx.state === 'running' && tStep >= songTime - 0.04) {
          scheduleStep(song, nextStep, ctx.currentTime + Math.max(0, tStep - songTime), sixteenth);
        }
        nextStep++;
      }
    }
    function beginSong(song) {
      unlock();
      nextStep = 0;
      muteSeen = isMuted();
      setActive(true);
    }
    function stopSong() { setActive(false); }
    function seek(t, sixteenth) {
      nextStep = Math.max(0, Math.ceil((t - 0.03) / sixteenth));
    }
    function blip(kind) {
      const c = ensure();
      if (!c || c.state !== 'running' || isMuted()) return;
      const when = c.currentTime + 0.001;
      if (kind === 'perfect') tone({ when: when, type: 'triangle', f0: 1320, f1: 1760, sweep: 0.05, dur: 0.09, vol: 0.16 });
      else if (kind === 'great') tone({ when: when, type: 'triangle', f0: 990, dur: 0.08, vol: 0.13 });
      else if (kind === 'good') tone({ when: when, type: 'sine', f0: 660, dur: 0.08, vol: 0.1 });
      else if (kind === 'miss') tone({ when: when, type: 'sawtooth', f0: 180, f1: 90, sweep: 0.1, dur: 0.14, vol: 0.09, filter: 'lowpass', cut: 800 });
      else if (kind === 'fever') {
        [880, 1108, 1320, 1760].forEach(function (f, i) {
          tone({ when: when + i * 0.05, type: 'triangle', f0: f, dur: 0.22, vol: 0.15 });
        });
      }
    }
    function dispose() {
      active = false;
      if (ctx) { try { ctx.close(); } catch (e) {} }
      ctx = null; master = null; comp = null; noiseBuf = null;
    }
    return {
      unlock: unlock, state: state, tick: tick, beginSong: beginSong, stopSong: stopSong,
      seek: seek, blip: blip, dispose: dispose, refreshGain: syncGain
    };
  }

  /* ---------------- DOM template ---------------- */
  function template() {
    return `
<div class="pb-root" id="pb-root" data-screen="menu">
  <canvas id="pb-canvas" aria-label="PULSE BEAT 게임 화면"></canvas>
  <div class="pb-ui">
    <div class="pb-top">
      <button class="pb-btn pb-back" id="pb-back" type="button" aria-label="아케이드로 돌아가기">◀ <span>ARCADE</span></button>
      <div class="pb-songlabel" id="pb-songlabel">PULSE BEAT</div>
      <button class="pb-btn pb-mute" id="pb-mute" type="button" aria-label="음소거 전환">🔊</button>
    </div>
    <div class="pb-progress" id="pb-progress" hidden><i id="pb-progress-fill"></i></div>
    <div class="pb-hud" id="pb-hud" hidden>
      <div class="pb-scorebox"><span class="pb-k">SCORE</span><b id="pb-score">0</b></div>
      <div class="pb-combobox"><span class="pb-k">COMBO</span><b id="pb-combo">0</b></div>
      <div class="pb-multbox"><span class="pb-k">MULT</span><b id="pb-mult">×1</b></div>
    </div>
    <div class="pb-chips" id="pb-chips" hidden>
      <span class="pb-chip acc">ACC <b id="pb-acc">100.0%</b></span>
      <span class="pb-chip fever" id="pb-fever">FEVER 0/30</span>
    </div>
    <div class="pb-judge" id="pb-judge" aria-live="polite"></div>
    <div class="pb-count" id="pb-count"></div>
    <div class="pb-pads" id="pb-pads" hidden>
      <button class="pb-pad" data-lane="0" type="button" aria-label="레인 1 (D)"><span class="pb-pad-key">D</span></button>
      <button class="pb-pad" data-lane="1" type="button" aria-label="레인 2 (F)"><span class="pb-pad-key">F</span></button>
      <button class="pb-pad" data-lane="2" type="button" aria-label="레인 3 (J)"><span class="pb-pad-key">J</span></button>
      <button class="pb-pad" data-lane="3" type="button" aria-label="레인 4 (K)"><span class="pb-pad-key">K</span></button>
    </div>
    <div class="pb-overlay" id="pb-overlay">
      <div class="pb-card" id="pb-card" role="dialog" aria-modal="true" aria-label="PULSE BEAT"></div>
    </div>
  </div>
</div>`;
  }

  /* ============================ MOUNT ============================ */
  function mount(stage, opts) {
    opts = opts || {};
    stage.innerHTML = template();

    const $ = (id) => document.getElementById(id);
    const root = $('pb-root');
    const canvas = $('pb-canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    const el = {
      back: $('pb-back'), mute: $('pb-mute'), songlabel: $('pb-songlabel'),
      progress: $('pb-progress'), progressFill: $('pb-progress-fill'),
      hud: $('pb-hud'), score: $('pb-score'), combo: $('pb-combo'), mult: $('pb-mult'),
      chips: $('pb-chips'), acc: $('pb-acc'), fever: $('pb-fever'),
      judge: $('pb-judge'), count: $('pb-count'),
      pads: $('pb-pads'), overlay: $('pb-overlay'), card: $('pb-card')
    };
    const padBtns = Array.prototype.slice.call(el.pads.querySelectorAll('.pb-pad'));
    const engine = createEngine();
    const DEBUG = /[?&]debug=1/.test(location.search);
    const view = { W: 390, H: 844, dpr: 1 };
    const field = { top: 110, hit: 640, padCx: [50, 150, 250, 350], padW: 90, left: 10, right: 380 };

    let mode = 'menu';
    let overlay = 'menu';
    let song = null;
    let notes = [];
    let sixteenth = 0.1;
    let songTime = 0;
    let endTime = 0;
    let counts = { perfect: 0, great: 0, good: 0, miss: 0 };
    let score = 0, combo = 0, maxCombo = 0, mult = 1, fever = false;
    let missCursor = 0, autoCursor = 0, autoPlay = false;
    let lastResult = null;
    let lastJudge = null;
    let raf = 0, lastTs = 0, destroyed = false;
    let judgeTimer = 0;
    let laneFlash = [0, 0, 0, 0];
    let particles = [], rings = [], floaters = [];
    let flash = 0, shake = 0, beatPulse = 0, lastBeatIdx = -1;
    let tGlobal = 0;
    const hudCache = Object.create(null);
    const stars = [];
    for (let i = 0; i < 64; i++) {
      stars.push({ x: Math.random(), y: Math.random() * 0.62, r: 0.6 + Math.random() * 1.4, tw: 1 + Math.random() * 3, ph: Math.random() * TAU });
    }

    /* ---------------- sizing ---------------- */
    function computeView() {
      const r = root.getBoundingClientRect();
      const W = Math.max(240, Math.round(r.width || window.innerWidth));
      const H = Math.max(320, Math.round(r.height || window.innerHeight));
      view.W = W; view.H = H;
      view.dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * view.dpr);
      canvas.height = Math.round(H * view.dpr);
      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      const pr = el.pads.getBoundingClientRect();
      if (pr.width > 0) {
        const cx = [], pw = [];
        let top = H;
        padBtns.forEach(function (b, i) {
          const br = b.getBoundingClientRect();
          cx[i] = br.left + br.width / 2;
          pw[i] = br.width;
          if (br.top < top) top = br.top;
        });
        field.padCx = cx; field.padW = pw; field.hit = top - 12;
      } else {
        const w = Math.min(W, 560) - 24;
        const left = (W - w) / 2;
        field.padCx = [0, 1, 2, 3].map(function (i) { return left + w * (i + 0.5) / 4; });
        field.padW = [w / 4, w / 4, w / 4, w / 4];
        field.hit = H - 150;
      }
      field.left = field.padCx[0] - field.padW[0] / 2;
      field.right = field.padCx[3] + field.padW[3] / 2;
      const cb = el.chips.getBoundingClientRect();
      const topEdge = cb.height > 0 ? cb.bottom : 104;
      field.top = Math.max(70, topEdge + 18);
      if (field.hit < field.top + 120) field.top = Math.max(40, field.hit - 200);
    }

    /* ---------------- state helpers ---------------- */
    function accuracyNow() {
      const judged = counts.perfect + counts.great + counts.good + counts.miss;
      if (!judged) return 100;
      return ((counts.perfect * 300 + counts.great * 180 + counts.good * 80) / (judged * 300)) * 100;
    }
    function judgedCount() { return counts.perfect + counts.great + counts.good + counts.miss; }

    function setText(node, key, val) {
      if (hudCache[key] !== val) { hudCache[key] = val; node.textContent = val; }
    }
    function updateHud() {
      setText(el.score, 'score', fmt(score));
      setText(el.combo, 'combo', String(combo));
      setText(el.mult, 'mult', '×' + mult);
      setText(el.acc, 'acc', accuracyNow().toFixed(1) + '%');
      const fk = fever ? ('on:' + combo) : ('off:' + Math.min(combo, FEVER_COMBO));
      if (hudCache.fever !== fk) {
        hudCache.fever = fk;
        el.fever.textContent = fever ? '🔥 FEVER' : ('FEVER ' + Math.min(combo, FEVER_COMBO) + '/' + FEVER_COMBO);
        el.fever.classList.toggle('active', fever);
      }
      const pct = clamp(songTime / endTime, 0, 1);
      const pw = (pct * 100).toFixed(1) + '%';
      if (hudCache.prog !== pw) { hudCache.prog = pw; el.progressFill.style.width = pw; }
    }
    function updateCount() {
      let ct = '';
      if (mode === 'playing') {
        if (songTime < 0) ct = 'READY';
        else if (songTime < 0.6) ct = 'GO!';
      }
      if (hudCache.count !== ct) {
        hudCache.count = ct;
        el.count.textContent = ct;
        el.count.classList.toggle('go', ct === 'GO!');
      }
    }
    function showJudge(kind) {
      const label = kind.toUpperCase();
      lastJudge = label;
      el.judge.textContent = label;
      el.judge.className = 'pb-judge';
      void el.judge.offsetWidth;
      el.judge.className = 'pb-judge show ' + kind;
      clearTimeout(judgeTimer);
      judgeTimer = setTimeout(function () { el.judge.className = 'pb-judge ' + kind; }, 430);
    }

    /* ---------------- fx ---------------- */
    function spawnHitFx(lane, kind) {
      const cx = field.padCx[lane];
      const col = LANE_COLORS[lane];
      const n = kind === 'perfect' ? 12 : kind === 'great' ? 8 : 5;
      for (let i = 0; i < n; i++) {
        const a = -Math.PI * (0.15 + Math.random() * 0.7);
        const sp = 90 + Math.random() * (kind === 'perfect' ? 260 : 150);
        particles.push({
          x: cx + (Math.random() - 0.5) * field.padW[lane] * 0.5,
          y: field.hit,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 0.45 + Math.random() * 0.3,
          max: 0.75,
          size: 2 + Math.random() * 3,
          color: kind === 'perfect' ? (i % 2 ? '#ffffff' : col) : col
        });
      }
      rings.push({ x: cx, y: field.hit, r: field.padW[lane] * 0.2, maxR: field.padW[lane] * (kind === 'perfect' ? 1.15 : 0.85), life: 0.4, max: 0.4, color: kind === 'perfect' ? '#ffffff' : col, w: kind === 'perfect' ? 3.5 : 2 });
      if (kind === 'perfect') { flash = Math.max(flash, 0.22); floaters.push({ x: cx, y: field.hit - 34, text: '+PERFECT', life: 0.55, max: 0.55, color: '#fff7b0' }); }
      else if (kind === 'great') floaters.push({ x: cx, y: field.hit - 34, text: 'GREAT', life: 0.5, max: 0.5, color: '#9dff4d' });
      else if (kind === 'good') floaters.push({ x: cx, y: field.hit - 34, text: 'GOOD', life: 0.45, max: 0.45, color: '#8ad8ff' });
    }
    function spawnMissFx(lane) {
      rings.push({ x: field.padCx[lane], y: field.hit, r: field.padW[lane] * 0.4, maxR: field.padW[lane] * 0.5, life: 0.3, max: 0.3, color: '#ff4060', w: 2 });
    }
    function updateFx(dt) {
      tGlobal += dt;
      laneFlash = laneFlash.map(function (v) { return Math.max(0, v - dt * 4.2); });
      flash = Math.max(0, flash - dt * 2.6);
      shake = Math.max(0, shake - dt * 30);
      beatPulse = Math.max(0, beatPulse - dt * 4.4);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy = p.vy * 0.94 + 260 * dt;
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.life -= dt;
        if (r.life <= 0) rings.splice(i, 1);
      }
      for (let i = floaters.length - 1; i >= 0; i--) {
        const f = floaters[i];
        f.life -= dt; f.y -= dt * 42;
        if (f.life <= 0) floaters.splice(i, 1);
      }
    }

    /* ---------------- game flow ---------------- */
    function menuHtml() {
      const best = loadBest();
      const bestLine = best.score > 0
        ? `BEST ${fmt(best.score)} · MAX COMBO ${fmt(best.maxCombo)} · RANK ${best.bestRank || '—'}`
        : '아직 기록이 없어요 — 첫 무대를 노려봐!';
      const songs = SONGS.map(function (s) {
        return `
          <button class="pb-song diff-${s.diff.toLowerCase()}" type="button" data-song="${s.id}">
            <span class="pb-song-diff">${s.diff}</span>
            <span class="pb-song-main"><b>${s.title}</b><em>BPM ${s.bpm} · ${s.diffKo}</em></span>
            <span class="pb-song-go" aria-hidden="true">▶</span>
          </button>`;
      }).join('');
      return `
        <div class="pb-menu">
          <div class="pb-menu-kicker">TITLE 05 · NEON SYNTHWAVE RHYTHM ACTION</div>
          <h2 class="pb-menu-title">PULSE BEAT</h2>
          <p class="pb-menu-sub">노트가 히트 라인에 닿는 순간 4개의 레인을 탭! 피하기 0% 리듬 액션.</p>
          <div class="pb-bestline" id="pb-bestline">${bestLine}</div>
          <div class="pb-songs">${songs}</div>
          <div class="pb-howto">
            <span>📱 모바일 · 하단 4레인 멀티터치 패드</span>
            <span>⌨ PC · <b>D F J K</b> 또는 방향키 <b>← ↓ ↑ →</b></span>
            <span>🔥 30콤보 FEVER · 10콤보마다 배수 UP (최대 ×${MAX_MULT})</span>
            <span>🎯 PERFECT ±45ms · GREAT ±90ms · GOOD ±135ms</span>
          </div>
          <button class="pb-btn-sub pb-menu-exit" type="button" data-act="exit">◀ 아케이드로</button>
        </div>`;
    }

    function resultHtml(r) {
      const prevBest = loadBest();
      const badge = r.newBest
        ? '<div class="pb-newbest show" id="pb-newbest">★ NEW BEST ★</div>'
        : `<div class="pb-newbest" id="pb-newbest">BEST ${fmt(prevBest.score)}</div>`;
      return `
        <div class="pb-result">
          <div class="pb-res-kicker">STAGE CLEAR</div>
          <div class="pb-res-song">${r.title} · BPM ${r.bpm} · ${r.diff}</div>
          <div class="pb-res-top">
            <div class="pb-rank-badge rank-${r.rank.toLowerCase()}" id="pb-rank" aria-label="RANK ${r.rank}">${r.rank}</div>
            <div class="pb-res-scorebox">
              <span class="pb-k">SCORE</span>
              <b id="pb-r-score">${fmt(r.score)}</b>
              <div class="pb-res-acc">정확도 <b id="pb-r-acc">${r.accuracy.toFixed(1)}%</b></div>
            </div>
          </div>
          ${badge}
          <div class="pb-res-grid">
            <span class="perfect">PERFECT <b id="pb-r-perfect">${r.counts.perfect}</b></span>
            <span class="great">GREAT <b id="pb-r-great">${r.counts.great}</b></span>
            <span class="good">GOOD <b id="pb-r-good">${r.counts.good}</b></span>
            <span class="miss">MISS <b id="pb-r-miss">${r.counts.miss}</b></span>
          </div>
          <div class="pb-res-combo">MAX COMBO <b id="pb-r-combo">${fmt(r.maxCombo)}</b><span class="pb-res-total"> · 노트 ${r.total}개</span></div>
          <div class="pb-res-btns">
            <button class="pb-btn-main" type="button" data-act="retry">🔁 다시 도전</button>
            <button class="pb-btn-sub" type="button" data-act="songs">🎵 곡 선택</button>
            <button class="pb-btn-sub" type="button" data-act="exit">◀ 아케이드로</button>
          </div>
        </div>`;
    }

    function bindCard() {
      el.card.querySelectorAll('[data-song]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (window.FluxAudio) { window.FluxAudio.unlock(); window.FluxAudio.ui(); }
          const sd = songById(b.getAttribute('data-song'));
          if (sd) startSong(sd);
        });
      });
      el.card.querySelectorAll('[data-act]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (window.FluxAudio && window.FluxAudio.ui) window.FluxAudio.ui();
          const act = b.getAttribute('data-act');
          if (act === 'retry' && song) startSong(song);
          else if (act === 'songs') showMenu();
          else if (act === 'exit' && opts.onExit) opts.onExit();
        });
      });
    }

    function showMenu() {
      mode = 'menu'; overlay = 'menu';
      root.dataset.screen = 'menu';
      engine.stopSong();
      el.hud.hidden = true; el.progress.hidden = true; el.chips.hidden = true; el.pads.hidden = true;
      el.judge.textContent = ''; el.judge.className = 'pb-judge';
      el.count.textContent = ''; hudCache.count = '';
      el.songlabel.textContent = 'PULSE BEAT';
      el.overlay.hidden = false;
      el.card.innerHTML = menuHtml();
      bindCard();
      computeView();
    }

    function startSong(sd) {
      const chart = buildChart(sd);
      song = sd;
      notes = chart.notes;
      sixteenth = chart.sixteenth;
      endTime = sd.bars * 4 * (60 / sd.bpm) + 1.1;
      counts = { perfect: 0, great: 0, good: 0, miss: 0 };
      score = 0; combo = 0; maxCombo = 0; mult = 1; fever = false;
      missCursor = 0; autoCursor = 0; autoPlay = false;
      songTime = -LEAD; lastResult = null; lastJudge = null;
      particles = []; rings = []; floaters = [];
      laneFlash = [0, 0, 0, 0];
      flash = 0; shake = 0; beatPulse = 0; lastBeatIdx = -1;
      for (const k in hudCache) delete hudCache[k];
      mode = 'playing'; overlay = null;
      root.dataset.screen = 'playing';
      el.overlay.hidden = true;
      el.card.innerHTML = '';
      el.hud.hidden = false; el.progress.hidden = false; el.chips.hidden = false; el.pads.hidden = false;
      el.songlabel.textContent = sd.title + ' · BPM ' + sd.bpm + ' · ' + sd.diff;
      el.judge.textContent = ''; el.judge.className = 'pb-judge';
      padBtns.forEach(function (b) { b.classList.remove('pressed'); });
      computeView();
      engine.beginSong(sd);
      syncMuteBtn();
      updateCount();
      updateHud();
    }

    function pressLane(lane) {
      if (mode !== 'playing') return null;
      lane = clamp(lane | 0, 0, 3);
      laneFlash[lane] = 1;
      let best = null, bestAbs = 1e9;
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (n.hit || n.missed || n.lane !== lane) continue;
        const d = n.t - songTime;
        if (d > GOOD_W || d < -GOOD_W) continue;
        if (Math.abs(d) < bestAbs) { bestAbs = Math.abs(d); best = n; }
      }
      if (!best) return null;
      best.hit = true;
      const absMs = Math.abs(best.t - songTime) * 1000;
      let kind;
      if (absMs <= PERFECT_MS) kind = 'perfect';
      else if (absMs <= GREAT_MS) kind = 'great';
      else kind = 'good';
      counts[kind]++;
      combo++;
      if (combo > maxCombo) maxCombo = combo;
      mult = Math.min(MAX_MULT, 1 + Math.floor(combo / 10));
      score += PTS[kind] * mult;
      const wasFever = fever;
      fever = combo >= FEVER_COMBO;
      if (fever && !wasFever) {
        engine.blip('fever');
        flash = Math.max(flash, 0.55);
        shake = 10;
      }
      showJudge(kind);
      engine.blip(kind);
      spawnHitFx(lane, kind);
      updateHud();
      return kind;
    }

    function missNote(lane) {
      counts.miss++;
      combo = 0; mult = 1; fever = false;
      showJudge('miss');
      engine.blip('miss');
      spawnMissFx(lane);
      updateHud();
    }

    function autoPlayStep() {
      while (autoCursor < notes.length && notes[autoCursor].hit) autoCursor++;
      while (autoCursor < notes.length && notes[autoCursor].t <= songTime + 0.006) {
        const n = notes[autoCursor];
        if (!n.hit && !n.missed) pressLane(n.lane);
        autoCursor++;
        while (autoCursor < notes.length && notes[autoCursor].hit) autoCursor++;
      }
    }

    function finishSong() {
      if (mode !== 'playing') return;
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (!n.hit && !n.missed) { n.missed = true; counts.miss++; }
      }
      mode = 'result'; overlay = 'result';
      engine.stopSong();
      const total = notes.length;
      const acc = accuracyNow();
      const accuracy = Math.round(acc * 10) / 10;
      const rank = rankFor(acc);
      const prev = loadBest();
      const newBest = score > prev.score;
      const bestRank = betterRank(prev.bestRank, rank);
      saveBest({ score: Math.max(prev.score, score), maxCombo: Math.max(prev.maxCombo, maxCombo), bestRank: bestRank });
      lastResult = {
        song: song.id, title: song.title, bpm: song.bpm, diff: song.diff,
        score: score, maxCombo: maxCombo, accuracy: accuracy, rank: rank,
        total: total, counts: { perfect: counts.perfect, great: counts.great, good: counts.good, miss: counts.miss },
        newBest: newBest, bestRank: bestRank
      };
      root.dataset.screen = 'result';
      el.pads.hidden = true;
      updateHud();
      el.card.innerHTML = resultHtml(lastResult);
      bindCard();
      el.overlay.hidden = false;
      el.judge.textContent = ''; el.judge.className = 'pb-judge';
      el.count.textContent = ''; hudCache.count = '';
      if (window.FluxAudio && !window.FluxAudio.muted) {
        try {
          if (window.FluxAudio.chainFanfare) window.FluxAudio.chainFanfare();
          else if (window.FluxAudio.clear) window.FluxAudio.clear();
        } catch (e) {}
      }
    }

    function seekTo(sec) {
      if (mode !== 'playing') return false;
      songTime = clamp(Number(sec) || 0, -LEAD, endTime);
      engine.seek(songTime, sixteenth);
      while (missCursor < notes.length && notes[missCursor].t + GOOD_W < songTime) {
        const n = notes[missCursor];
        if (!n.hit && !n.missed) { n.missed = true; counts.miss++; combo = 0; mult = 1; fever = false; }
        missCursor++;
      }
      while (autoCursor < notes.length && (notes[autoCursor].hit || notes[autoCursor].t < songTime - GOOD_W)) autoCursor++;
      updateHud();
      return songTime;
    }

    /* ---------------- main loop ---------------- */
    function step(dt) {
      if (mode === 'playing' && song) {
        songTime += dt;
        const bpmPhase = songTime * (song.bpm / 60);
        const bi = Math.floor(bpmPhase);
        if (bi !== lastBeatIdx) { lastBeatIdx = bi; beatPulse = 1; }
        if (autoPlay) autoPlayStep();
        while (missCursor < notes.length && notes[missCursor].t + GOOD_W < songTime) {
          const n = notes[missCursor];
          if (!n.hit && !n.missed) { n.missed = true; missNote(n.lane); }
          missCursor++;
        }
        engine.tick(song, songTime, sixteenth);
        if (songTime >= endTime) finishSong();
        else { updateCount(); updateHud(); }
      }
      updateFx(dt);
    }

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

    function drawBackdrop(c, W, H) {
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0a0018');
      g.addColorStop(0.42, fever ? '#2a0648' : '#1a0736');
      g.addColorStop(0.70, fever ? '#4a0b5a' : '#2c0b48');
      g.addColorStop(1, '#08001a');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);

      // twinkling stars
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const a = 0.35 + 0.45 * Math.abs(Math.sin(tGlobal * 0.9 + s.ph));
        c.globalAlpha = a;
        c.fillStyle = i % 3 === 0 ? '#ff9ae8' : '#c9f6ff';
        c.beginPath();
        c.arc(s.x * W, s.y * H, s.r, 0, TAU);
        c.fill();
      }
      c.globalAlpha = 1;

      // synthwave sun
      const sx = W / 2, sy = H * 0.33, sr = Math.min(W, H) * 0.21;
      const sg = c.createLinearGradient(0, sy - sr, 0, sy + sr);
      sg.addColorStop(0, '#ffe45c');
      sg.addColorStop(0.45, '#ff6ae0');
      sg.addColorStop(1, '#8a2bff');
      c.save();
      c.beginPath(); c.arc(sx, sy, sr, 0, TAU); c.clip();
      c.fillStyle = sg; c.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
      c.fillStyle = 'rgba(8,0,24,0.86)';
      for (let i = 0; i < 6; i++) {
        const yy = sy + sr * 0.10 + i * sr * 0.155;
        c.fillRect(sx - sr, yy, sr * 2, sr * 0.05 + i * sr * 0.014);
      }
      c.restore();
      c.save();
      c.globalAlpha = 0.45 + beatPulse * 0.45;
      c.shadowColor = '#ff2bd6'; c.shadowBlur = 26;
      c.strokeStyle = 'rgba(255,120,235,0.6)'; c.lineWidth = 2;
      c.beginPath(); c.arc(sx, sy, sr, 0, TAU); c.stroke();
      c.restore();

      // perspective floor grid
      const hy = H * 0.68;
      c.save();
      c.strokeStyle = 'rgba(255, 43, 214, ' + (0.22 + beatPulse * 0.22).toFixed(3) + ')';
      c.lineWidth = 1;
      for (let i = 0; i <= 12; i++) {
        const xb = (i / 12) * W * 1.8 - W * 0.4;
        c.beginPath();
        c.moveTo(sx + (xb - sx) * 0.2, hy);
        c.lineTo(xb, H);
        c.stroke();
      }
      const scroll = ((tGlobal * 0.55) % 1);
      for (let i = 0; i < 8; i++) {
        const t = (i + scroll) / 8;
        const y = hy + Math.pow(t, 2.2) * (H - hy);
        c.globalAlpha = 0.18 + t * 0.5;
        c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
      }
      c.restore();
    }

    function noteY(t) {
      const span = field.hit - field.top;
      return field.hit - ((t - songTime) / FALL_TIME) * span;
    }

    function drawField(c) {
      const W = view.W;
      const top = field.top - 26;
      const bottom = field.hit + 46;
      const left = field.left - 8;
      const right = field.right + 8;
      // lane panel
      const pg = c.createLinearGradient(0, top, 0, bottom);
      pg.addColorStop(0, 'rgba(8, 6, 28, 0.0)');
      pg.addColorStop(0.25, 'rgba(8, 6, 28, 0.62)');
      pg.addColorStop(1, 'rgba(12, 6, 34, 0.82)');
      c.fillStyle = pg;
      rr(c, left, top, right - left, bottom - top, 18);
      c.fill();

      // lane tint columns
      for (let i = 0; i < 4; i++) {
        const x = field.padCx[i] - field.padW[i] / 2;
        const w = field.padW[i];
        const grad = c.createLinearGradient(0, top, 0, field.hit);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.7, LANE_COLORS[i] + '14');
        grad.addColorStop(1, LANE_COLORS[i] + (fever ? '44' : '2a'));
        c.fillStyle = grad;
        c.fillRect(x, top, w, field.hit - top + 14);
        c.strokeStyle = LANE_COLORS[i] + (fever ? '66' : '3a');
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(x + 0.5, top + 6);
        c.lineTo(x + 0.5, field.hit + 16);
        c.stroke();
        c.beginPath();
        c.moveTo(x + w - 0.5, top + 6);
        c.lineTo(x + w - 0.5, field.hit + 16);
        c.stroke();
      }

      // hit line glow
      const hl = c.createLinearGradient(field.left, 0, field.right, 0);
      hl.addColorStop(0, 'rgba(0,229,255,0.1)');
      hl.addColorStop(0.5, fever ? 'rgba(255,43,214,0.95)' : 'rgba(0,229,255,0.9)');
      hl.addColorStop(1, 'rgba(157,255,77,0.1)');
      c.save();
      c.shadowColor = fever ? '#ff2bd6' : '#00e5ff';
      c.shadowBlur = 16 + beatPulse * 14;
      c.strokeStyle = hl;
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(field.left - 4, field.hit + 0.5);
      c.lineTo(field.right + 4, field.hit + 0.5);
      c.stroke();
      c.restore();

      // receptors
      for (let i = 0; i < 4; i++) {
        const x = field.padCx[i] - field.padW[i] * 0.38;
        const w = field.padW[i] * 0.76;
        const h = Math.min(30, field.padW[i] * 0.34);
        const y = field.hit - h / 2;
        const fl = laneFlash[i];
        c.save();
        c.shadowColor = LANE_COLORS[i];
        c.shadowBlur = 8 + fl * 22;
        rr(c, x, y, w, h, 9);
        c.fillStyle = fl > 0.02 ? LANE_GLOW[i] : 'rgba(10, 8, 32, 0.72)';
        c.globalAlpha = 0.9;
        c.fill();
        c.globalAlpha = 0.55 + fl * 0.45;
        c.strokeStyle = LANE_COLORS[i];
        c.lineWidth = 2 + fl * 1.5;
        c.stroke();
        c.restore();
      }

      // fever neon beams
      if (fever) {
        c.save();
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 4; i++) {
          const x = field.padCx[i];
          const a = 0.08 + 0.07 * Math.sin(tGlobal * 9 + i * 1.7) + beatPulse * 0.12;
          const grad = c.createLinearGradient(0, field.top, 0, field.hit);
          grad.addColorStop(0, 'rgba(255,43,214,0)');
          grad.addColorStop(1, 'rgba(255,43,214,' + Math.max(0, a).toFixed(3) + ')');
          c.fillStyle = grad;
          c.fillRect(x - field.padW[i] * 0.42, field.top, field.padW[i] * 0.84, field.hit - field.top);
        }
        c.restore();
      }
    }

    function drawNotes(c) {
      const W = view.W;
      c.save();
      c.beginPath();
      c.rect(0, field.top - 12, W, field.hit - field.top + 44);
      c.clip();
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (n.hit || n.missed) continue;
        const dt = n.t - songTime;
        if (dt > FALL_TIME + 0.03) break;
        if (dt < -GOOD_W - 0.05) continue;
        const y = noteY(n.t);
        const w = field.padW[n.lane] * 0.76;
        const h = Math.max(18, Math.min(30, field.padW[n.lane] * 0.34));
        const x = field.padCx[n.lane] - w / 2;
        const near = clamp(1 - Math.abs(dt) / 0.22, 0, 1);
        c.save();
        c.shadowColor = LANE_COLORS[n.lane];
        c.shadowBlur = 12 + near * 18 + beatPulse * 4;
        rr(c, x, y - h / 2, w, h, 9);
        const ng = c.createLinearGradient(0, y - h / 2, 0, y + h / 2);
        ng.addColorStop(0, '#ffffff');
        ng.addColorStop(0.45, LANE_GLOW[n.lane]);
        ng.addColorStop(1, LANE_COLORS[n.lane]);
        c.fillStyle = ng;
        c.fill();
        c.shadowBlur = 0;
        c.strokeStyle = 'rgba(255,255,255,' + (0.45 + near * 0.5).toFixed(3) + ')';
        c.lineWidth = 1.5;
        c.stroke();
        // centre shine
        rr(c, x + w * 0.18, y - h * 0.28, w * 0.64, h * 0.16, 3);
        c.fillStyle = 'rgba(255,255,255,0.65)';
        c.fill();
        c.restore();
      }
      c.restore();
    }

    function drawFx(c) {
      c.save();
      for (let i = 0; i < rings.length; i++) {
        const r = rings[i];
        const k = 1 - r.life / r.max;
        const rad = r.r + (r.maxR - r.r) * k;
        c.globalAlpha = Math.max(0, r.life / r.max);
        c.strokeStyle = r.color;
        c.lineWidth = r.w * (1 - k * 0.5);
        c.shadowColor = r.color;
        c.shadowBlur = 12;
        c.beginPath(); c.arc(r.x, r.y, rad, 0, TAU); c.stroke();
      }
      c.shadowBlur = 0;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        c.globalAlpha = Math.max(0, p.life / p.max);
        c.fillStyle = p.color;
        c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      c.globalAlpha = 1;
      c.font = '900 13px "Pretendard", "Noto Sans KR", system-ui, sans-serif';
      c.textAlign = 'center';
      for (let i = 0; i < floaters.length; i++) {
        const f = floaters[i];
        c.globalAlpha = Math.max(0, f.life / f.max);
        c.fillStyle = f.color;
        c.shadowColor = f.color;
        c.shadowBlur = 10;
        c.fillText(f.text, f.x, f.y);
      }
      c.restore();
    }

    function draw() {
      const W = view.W, H = view.H;
      const c = ctx;
      c.save();
      if (shake > 0.4) c.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      drawBackdrop(c, W, H);
      if (mode === 'playing' || mode === 'result') {
        drawField(c);
        if (mode === 'playing') drawNotes(c);
      }
      drawFx(c);
      c.restore();
      if (flash > 0.01) {
        c.fillStyle = 'rgba(255,255,255,' + (flash * 0.24).toFixed(3) + ')';
        c.fillRect(0, 0, W, H);
      }
    }

    /* ---------------- input ---------------- */
    padBtns.forEach(function (btn, lane) {
      btn.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        engine.unlock();
        btn.classList.add('pressed');
        try { if (btn.setPointerCapture && ev.pointerId != null) btn.setPointerCapture(ev.pointerId); } catch (e) {}
        pressLane(lane);
      });
      const rel = function () { btn.classList.remove('pressed'); };
      btn.addEventListener('pointerup', rel);
      btn.addEventListener('pointercancel', rel);
      btn.addEventListener('pointerleave', rel);
      btn.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
      btn.addEventListener('click', function (ev) { ev.preventDefault(); });
    });

    function onKeyDown(ev) {
      const k = (ev.key || '').toLowerCase();
      if (k === 'escape') { ev.preventDefault(); if (opts.onExit) opts.onExit(); return; }
      if (ev.repeat) return;
      if (k === 'm') { toggleMute(); return; }
      const lane = KEYMAP[k];
      if (lane !== undefined) {
        ev.preventDefault();
        engine.unlock();
        padBtns[lane].classList.add('pressed');
        setTimeout(function () { padBtns[lane].classList.remove('pressed'); }, 90);
        pressLane(lane);
      }
    }
    function onBlur() { padBtns.forEach(function (b) { b.classList.remove('pressed'); }); }

    function syncMuteBtn() {
      const m = !!(window.FluxAudio && window.FluxAudio.muted);
      el.mute.textContent = m ? '🔇' : '🔊';
      el.mute.classList.toggle('off', m);
      engine.refreshGain();
    }
    function toggleMute() {
      if (window.FluxAudio) window.FluxAudio.toggle();
      syncMuteBtn();
    }
    el.mute.addEventListener('click', toggleMute);
    el.back.addEventListener('click', function () {
      if (window.FluxAudio && window.FluxAudio.ui) window.FluxAudio.ui();
      if (opts.onExit) opts.onExit();
    });
    root.addEventListener('pointerdown', function () { engine.unlock(); }, { passive: true });

    /* ---------------- public state ---------------- */
    function getStateInternal() {
      let nextNote = null;
      const upcoming = [];
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (!n.hit && !n.missed) {
          if (!nextNote) nextNote = { time: +n.t.toFixed(3), lane: n.lane, dt: +(n.t - songTime).toFixed(3) };
          if (upcoming.length < 8) upcoming.push({ time: +n.t.toFixed(3), lane: n.lane });
          if (upcoming.length >= 8) break;
        }
      }
      return {
        mode: mode, overlay: overlay, screen: root.dataset.screen,
        song: song ? song.id : null, title: song ? song.title : null,
        bpm: song ? song.bpm : null, diff: song ? song.diff : null,
        songTime: +songTime.toFixed(3), endTime: +endTime.toFixed(2),
        progress: endTime ? +clamp(songTime / endTime, 0, 1).toFixed(3) : 0,
        score: score, combo: combo, maxCombo: maxCombo, mult: mult, fever: fever,
        accuracy: +accuracyNow().toFixed(1),
        counts: { perfect: counts.perfect, great: counts.great, good: counts.good, miss: counts.miss },
        judged: judgedCount(), totalNotes: notes.length,
        nextNote: nextNote, upcoming: upcoming,
        lastJudge: lastJudge, autoPlay: autoPlay, audio: engine.state(),
        rank: lastResult ? lastResult.rank : null, newBest: lastResult ? lastResult.newBest : false,
        result: lastResult ? JSON.parse(JSON.stringify(lastResult)) : null,
        best: loadBest()
      };
    }

    /* ---------------- debug hooks (only with ?debug=1) ---------------- */
    function debugFinish(perfect) {
      if (mode !== 'playing') return false;
      if (perfect !== false) {
        for (let i = 0; i < notes.length; i++) {
          const n = notes[i];
          if (!n.hit && !n.missed) {
            n.hit = true;
            counts.perfect++;
            combo++;
            if (combo > maxCombo) maxCombo = combo;
            mult = Math.min(MAX_MULT, 1 + Math.floor(combo / 10));
            score += PTS.perfect * mult;
          }
        }
        fever = combo >= FEVER_COMBO;
      }
      finishSong();
      return true;
    }
    function installDebug() {
      if (!DEBUG) return;
      window.FluxDebug = {
        menu: function () { showMenu(); return mode; },
        start: function (id) {
          const sd = typeof id === 'number' ? SONGS[clamp(id, 0, SONGS.length - 1)] : (songById(id) || SONGS[0]);
          startSong(sd);
          return sd.id;
        },
        press: function (lane) { return pressLane(lane); },
        autoHit: function (on) { autoPlay = on === undefined ? true : !!on; return autoPlay; },
        seek: function (sec) { return seekTo(sec); },
        finish: function (perfect) { return debugFinish(perfect); },
        songs: function () { return SONGS.map(function (s) { return { id: s.id, title: s.title, bpm: s.bpm, diff: s.diff }; }); },
        state: function () { return getStateInternal(); }
      };
    }
    function uninstallDebug() {
      if (DEBUG) { try { delete window.FluxDebug; } catch (e) { window.FluxDebug = undefined; } }
    }

    /* ---------------- boot ---------------- */
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    let ro = null;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(function () { computeView(); });
      ro.observe(root);
    } else {
      window.addEventListener('resize', computeView);
    }
    syncMuteBtn();
    showMenu();
    installDebug();
    raf = requestAnimationFrame(frame);

    return {
      getState: getStateInternal,
      destroy: function () {
        destroyed = true;
        cancelAnimationFrame(raf);
        clearTimeout(judgeTimer);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('blur', onBlur);
        if (ro) { try { ro.disconnect(); } catch (e) {} }
        else window.removeEventListener('resize', computeView);
        engine.dispose();
        uninstallDebug();
      }
    };
  }

  /* ============================ REGISTER ============================ */
  FA.register({
    id: 'pulse-beat',
    order: 5,
    no: '05',
    badge: 'NEW',
    icon: '🎵',
    title: 'PULSE BEAT',
    kr: '펄스 비트',
    sub: '네온 신스웨이브 4레인 리듬 액션',
    comboLabel: 'MAX COMBO',
    tags: ['Web Audio 신스 BGM', '4레인 리듬', '3곡 수록', '30콤보 FEVER'],
    desc: '피하기 0% — 외부 음원 없이 Web Audio API로 실시간 합성한 네온 신스웨이브 BGM에 맞춰 4레인 노트를 탭! NEON DAWN(BPM 112 · EASY) · CYBER RUSH(BPM 128 · NORMAL · 8비트+더블 노트) · HYPERDRIVE(BPM 144 · HARD · 고속 16비트). PERFECT ±45ms·GREAT ±90ms·GOOD ±135ms 판정, 10콤보마다 배수 UP, 30콤보 FEVER, 완주 시 S/A/B/C 랭크 STAGE CLEAR! 모바일 하단 4레인 멀티터치 · PC D F J K(방향키).',
    bestExtra: [{ key: 'bestRank', label: 'BEST RANK' }],
    getBest: function () {
      const b = loadBest();
      return { score: b.score, combo: b.maxCombo, maxCombo: b.maxCombo, bestRank: b.bestRank || '—' };
    },
    mount: mount
  });
})();
