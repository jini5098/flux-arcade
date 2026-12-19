/* FLUX ARCADE — Web Audio API synth SFX (no external audio files). */
(function () {
  'use strict';
  const STORE_KEY = 'flux.muted';
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let muted = false;
  try { muted = localStorage.getItem(STORE_KEY) === '1'; } catch (e) {}
  const lastPlayed = {};

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      // 1s of white noise for percussive hits
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
    return ctx;
  }

  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') { c.resume().catch(function () {}); }
  }

  function throttle(name, gap) {
    const now = performance.now();
    if (lastPlayed[name] && now - lastPlayed[name] < gap) return true;
    lastPlayed[name] = now;
    return false;
  }

  function tone(o) {
    const c = ensure();
    if (!c || muted || c.state !== 'running') return;
    try {
      const t0 = c.currentTime + (o.delay || 0);
      const dur = o.dur || 0.12;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq || 440, t0);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
      const v = o.vol == null ? 0.2 : o.vol;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(v, t0 + Math.min(0.012, dur * 0.3));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch (e) {}
  }

  function noise(o) {
    const c = ensure();
    if (!c || muted || c.state !== 'running' || !noiseBuf) return;
    try {
      const t0 = c.currentTime + (o.delay || 0);
      const dur = o.dur || 0.1;
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = o.filter || 'bandpass';
      f.frequency.setValueAtTime(o.freq || 1200, t0);
      if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t0 + dur);
      f.Q.value = o.q == null ? 0.9 : o.q;
      const g = c.createGain();
      const v = o.vol == null ? 0.15 : o.vol;
      g.gain.setValueAtTime(v, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    } catch (e) {}
  }

  const Sfx = {
    unlock: unlock,
    get muted() { return muted; },
    setMuted: function (m) {
      muted = !!m;
      try { localStorage.setItem(STORE_KEY, muted ? '1' : '0'); } catch (e) {}
      if (master && ctx) {
        try { master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.02); } catch (e) {}
      }
      if (!muted) unlock();
    },
    toggle: function () { Sfx.setMuted(!muted); return muted; },

    ui: function () { tone({ freq: 880, to: 1320, type: 'triangle', dur: 0.07, vol: 0.12 }); },
    shoot: function () {
      if (throttle('shoot', 70)) return;
      tone({ freq: 1180, to: 520, type: 'square', dur: 0.055, vol: 0.045 });
      noise({ freq: 3200, dur: 0.03, vol: 0.025 });
    },
    echoShoot: function () {
      if (throttle('echoShoot', 90)) return;
      tone({ freq: 720, to: 380, type: 'triangle', dur: 0.075, vol: 0.04 });
    },
    hit: function () {
      if (throttle('hit', 60)) return;
      noise({ freq: 2400, dur: 0.035, vol: 0.05, filter: 'highpass' });
    },
    kill: function () {
      if (throttle('kill', 45)) return;
      noise({ freq: 1500, to: 240, dur: 0.18, vol: 0.12 });
      tone({ freq: 260, to: 70, type: 'sawtooth', dur: 0.16, vol: 0.07 });
    },
    bossHit: function () {
      if (throttle('bossHit', 80)) return;
      tone({ freq: 140, to: 60, type: 'square', dur: 0.08, vol: 0.06 });
    },
    hurt: function () {
      tone({ freq: 240, to: 70, type: 'sawtooth', dur: 0.28, vol: 0.16 });
      noise({ freq: 700, to: 120, dur: 0.25, vol: 0.14, filter: 'lowpass' });
    },
    pulse: function () {
      tone({ freq: 520, to: 70, type: 'sine', dur: 0.45, vol: 0.22 });
      noise({ freq: 500, to: 4200, dur: 0.35, vol: 0.14, filter: 'bandpass', q: 0.7 });
    },
    overdrive: function () {
      const notes = [220, 330, 440, 554, 660, 880];
      notes.forEach(function (n, i) {
        tone({ freq: n, to: n * 1.5, type: 'sawtooth', dur: 0.11, vol: 0.08, delay: i * 0.055 });
      });
      noise({ freq: 400, to: 5000, dur: 0.5, vol: 0.09, filter: 'bandpass' });
    },
    resonance: function () {
      if (throttle('resonance', 160)) return;
      tone({ freq: 1560, to: 2340, type: 'sine', dur: 0.12, vol: 0.06 });
      tone({ freq: 2340, to: 3120, type: 'triangle', dur: 0.1, vol: 0.035, delay: 0.03 });
    },
    loopRewind: function () {
      // tape rewind sweep
      tone({ freq: 1400, to: 140, type: 'sawtooth', dur: 0.42, vol: 0.11 });
      tone({ freq: 700, to: 90, type: 'square', dur: 0.42, vol: 0.055 });
      noise({ freq: 5200, to: 300, dur: 0.44, vol: 0.1, filter: 'bandpass', q: 1.2 });
      // sync chime
      tone({ freq: 660, to: 990, type: 'sine', dur: 0.2, vol: 0.11, delay: 0.4 });
      tone({ freq: 990, to: 1320, type: 'triangle', dur: 0.22, vol: 0.08, delay: 0.5 });
    },
    bossWarn: function () {
      [0, 0.28, 0.56].forEach(function (d) {
        tone({ freq: 110, to: 82, type: 'sawtooth', dur: 0.24, vol: 0.15, delay: d });
        tone({ freq: 220, to: 164, type: 'square', dur: 0.2, vol: 0.06, delay: d });
      });
    },
    gameover: function () {
      [440, 349, 262, 196].forEach(function (n, i) {
        tone({ freq: n, to: n * 0.72, type: 'triangle', dur: 0.36, vol: 0.16, delay: i * 0.16 });
      });
      noise({ freq: 300, to: 60, dur: 0.8, vol: 0.1, filter: 'lowpass', delay: 0.1 });
    },
    clear: function () {
      [523, 659, 784, 1047, 1319, 1568].forEach(function (n, i) {
        tone({ freq: n, to: n * 1.01, type: 'triangle', dur: 0.3, vol: 0.15, delay: i * 0.1 });
        tone({ freq: n * 2, type: 'sine', dur: 0.2, vol: 0.05, delay: i * 0.1 });
      });
    },
    install: function () {
      [660, 880, 1175].forEach(function (n, i) {
        tone({ freq: n, type: 'sine', dur: 0.16, vol: 0.1, delay: i * 0.07 });
      });
    },

    /* ---- GRAVITY SLING (TITLE 02) SFX ---- */
    gravityCore: function () {
      // 중력 코어 전개 — 낮게 휘어지는 윙윙 + 위로 번지는 반짝임
      tone({ freq: 200, to: 52, type: 'sawtooth', dur: 0.55, vol: 0.16 });
      tone({ freq: 400, to: 104, type: 'sine', dur: 0.5, vol: 0.07, delay: 0.04 });
      noise({ freq: 900, to: 140, dur: 0.55, vol: 0.1, filter: 'lowpass', q: 0.8 });
      tone({ freq: 660, to: 1320, type: 'triangle', dur: 0.22, vol: 0.06, delay: 0.16 });
    },
    gravityHum: function () {
      // 코어가 살아있는 동안 반복되는 저음 윙윙 (스로틀)
      if (throttle('gravityHum', 520)) return;
      tone({ freq: 72, to: 58, type: 'sine', dur: 0.5, vol: 0.085 });
      tone({ freq: 144, to: 116, type: 'triangle', dur: 0.46, vol: 0.028 });
    },
    convert: function () {
      // 적 탄막 → 아군 탄환 역전음 (짧게 치솟는 핑)
      if (throttle('convert', 60)) return;
      tone({ freq: 540, to: 1080, type: 'triangle', dur: 0.085, vol: 0.075 });
      tone({ freq: 1520, to: 1980, type: 'sine', dur: 0.06, vol: 0.035, delay: 0.035 });
    },
    supernova: function () {
      // 초신성 폭발 — 깊은 저음 폭발 + 노이즈 스위프 + 금빛 화음
      tone({ freq: 130, to: 28, type: 'sine', dur: 1.15, vol: 0.36 });
      tone({ freq: 260, to: 52, type: 'sawtooth', dur: 0.8, vol: 0.12 });
      noise({ freq: 5200, to: 90, dur: 1.25, vol: 0.3, filter: 'lowpass', q: 0.7 });
      [523, 784, 1047, 1568].forEach(function (n, i) {
        tone({ freq: n, to: n * 1.5, type: 'triangle', dur: 0.28, vol: 0.08, delay: 0.05 + i * 0.06 });
      });
    },
    novaReady: function () {
      [880, 1175, 1568].forEach(function (n, i) {
        tone({ freq: n, type: 'sine', dur: 0.18, vol: 0.09, delay: i * 0.07 });
      });
    },
    waveUp: function () {
      tone({ freq: 392, to: 523, type: 'triangle', dur: 0.16, vol: 0.1 });
      tone({ freq: 523, to: 659, type: 'triangle', dur: 0.2, vol: 0.09, delay: 0.12 });
    },

    /* ---- MIRROR BLADE (TITLE 03) SFX ---- */
    bladeDash: function () {
      // 스와이프 대시 — 빠르게 가르는 바람 소리
      if (throttle('bladeDash', 70)) return;
      noise({ freq: 5200, to: 900, dur: 0.16, vol: 0.14, filter: 'bandpass', q: 1.4 });
      tone({ freq: 1320, to: 420, type: 'triangle', dur: 0.12, vol: 0.05 });
    },
    bladeSlash: function () {
      // 칼 베기 — 짧고 날카로운 참격
      if (throttle('bladeSlash', 45)) return;
      noise({ freq: 2800, to: 500, dur: 0.13, vol: 0.13, filter: 'highpass' });
      tone({ freq: 980, to: 220, type: 'sawtooth', dur: 0.11, vol: 0.065 });
    },
    parry: function () {
      // 탄막 패리 팅! — 금속성 반사음
      if (throttle('parry', 45)) return;
      tone({ freq: 1568, to: 2093, type: 'triangle', dur: 0.16, vol: 0.12 });
      tone({ freq: 3136, to: 4186, type: 'sine', dur: 0.22, vol: 0.085, delay: 0.01 });
      tone({ freq: 784, type: 'square', dur: 0.05, vol: 0.05 });
      noise({ freq: 6200, dur: 0.06, vol: 0.07, filter: 'highpass' });
    },
    mirrorBreak: function () {
      // 방패에 막힘 — 둔탁한 경쇠
      if (throttle('mirrorBreak', 90)) return;
      tone({ freq: 420, to: 300, type: 'square', dur: 0.09, vol: 0.07 });
      noise({ freq: 1800, dur: 0.06, vol: 0.05 });
    },
    sealBreak: function () {
      // 거울 결계 절단 콰앙 — 저음 폭발 + 반짝이는 화음 + 유리 파열
      tone({ freq: 110, to: 38, type: 'sine', dur: 0.9, vol: 0.3 });
      tone({ freq: 440, to: 1760, type: 'triangle', dur: 0.4, vol: 0.1 });
      [1047, 1319, 1568, 2093].forEach(function (n, i) {
        tone({ freq: n, to: n * 1.25, type: 'triangle', dur: 0.24, vol: 0.07, delay: 0.04 + i * 0.05 });
      });
      noise({ freq: 600, to: 6000, dur: 0.6, vol: 0.16, filter: 'bandpass', q: 0.8 });
      noise({ freq: 4200, to: 120, dur: 0.8, vol: 0.18, filter: 'lowpass' });
    },
    shadowCross: function () {
      // 섀도우 크로스 — 십자 참격
      tone({ freq: 180, to: 60, type: 'sawtooth', dur: 0.35, vol: 0.16 });
      noise({ freq: 800, to: 7000, dur: 0.32, vol: 0.16, filter: 'bandpass', q: 1.1 });
      noise({ freq: 5000, to: 300, dur: 0.3, vol: 0.12, filter: 'highpass' });
      tone({ freq: 990, to: 1980, type: 'triangle', dur: 0.22, vol: 0.08, delay: 0.05 });
    },
    mirrorTempest: function () {
      // 미러 템페스트 — 연속 회전 난무
      [0, 0.09, 0.18, 0.27].forEach(function (d) {
        tone({ freq: 660 + d * 2200, to: 1320 + d * 2400, type: 'triangle', dur: 0.14, vol: 0.08, delay: d });
        noise({ freq: 3600, to: 800, dur: 0.16, vol: 0.08, filter: 'bandpass', q: 1.2, delay: d });
      });
      tone({ freq: 196, to: 523, type: 'sine', dur: 0.5, vol: 0.12 });
    },
    tempestHit: function () {
      if (throttle('tempestHit', 60)) return;
      noise({ freq: 4200, to: 900, dur: 0.1, vol: 0.09, filter: 'bandpass', q: 1.3 });
      tone({ freq: 1480, to: 740, type: 'triangle', dur: 0.08, vol: 0.05 });
    }
  };

  window.FluxAudio = Sfx;
  // Unlock audio on the first user gesture anywhere.
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, unlock, { passive: true });
  });
})();
