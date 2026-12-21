/* FLUX ARCADE — launcher shell: game cards, PWA install flow, service worker, mute toggle. */
(function () {
  'use strict';
  const FA = window.FluxArcade;
  const $ = (s) => document.querySelector(s);

  /* ---------- toast ---------- */
  let toastTimer = null;
  function toast(msg, ms) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2600);
  }

  /* ---------- mute ---------- */
  const muteBtn = $('#btn-mute');
  function paintMute() {
    const m = window.FluxAudio ? window.FluxAudio.muted : false;
    if (muteBtn) {
      muteBtn.textContent = m ? '🔇' : '🔊';
      muteBtn.classList.toggle('off', m);
      muteBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
    }
    const gm = document.getElementById('ce-mute');
    if (gm) gm.textContent = m ? '🔇' : '🔊';
    const gs = document.getElementById('gs-mute');
    if (gs) { gs.textContent = m ? '🔇' : '🔊'; gs.classList.toggle('off', m); }
    const ms = document.getElementById('ms-mute');
    if (ms) { ms.textContent = m ? '🔇' : '🔊'; ms.classList.toggle('off', m); }
    const cs = document.getElementById('cr-mute');
    if (cs) { cs.textContent = m ? '🔇' : '🔊'; cs.classList.toggle('off', m); }
    const pb = document.getElementById('pb-mute');
    if (pb) { pb.textContent = m ? '🔇' : '🔊'; pb.classList.toggle('off', m); }
    const ra = document.getElementById('ra-mute');
    if (ra) { ra.textContent = m ? '🔇' : '🔊'; ra.classList.toggle('off', m); }
    const op = document.getElementById('op-mute');
    if (op) { op.textContent = m ? '🔇' : '🔊'; op.classList.toggle('off', m); }
    const lo = document.getElementById('lo-mute');
    if (lo) { lo.textContent = m ? '🔇' : '🔊'; lo.classList.toggle('off', m); }
    const nb = document.getElementById('nb-mute');
    if (nb) { nb.textContent = m ? '🔇' : '🔊'; nb.classList.toggle('off', m); }
    const om = document.getElementById('om-mute');
    if (om) { om.textContent = m ? '🔇' : '🔊'; om.classList.toggle('off', m); }
    const hc = document.getElementById('hc-mute');
    if (hc) { hc.textContent = m ? '🔇' : '🔊'; hc.classList.toggle('off', m); }
    const bm = document.getElementById('bm-mute');
    if (bm) { bm.textContent = m ? '🔇' : '🔊'; bm.classList.toggle('off', m); }
  }
  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      if (window.FluxAudio) { window.FluxAudio.toggle(); window.FluxAudio.ui(); }
      paintMute();
      toast(window.FluxAudio && window.FluxAudio.muted ? '🔇 소리를 껐어요' : '🔊 소리를 켰어요', 1400);
    });
  }
  paintMute();

  /* ---------- PWA install ---------- */
  let deferredPrompt = null;
  const installBtn = $('#btn-install');
  const isStandalone = () =>
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) installBtn.classList.add('ready');
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (installBtn) installBtn.classList.remove('ready');
    if (window.FluxAudio) window.FluxAudio.install();
    toast('✅ FLUX ARCADE 설치 완료! 홈 화면에서 바로 열 수 있어요', 3200);
  });

  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (window.FluxAudio) window.FluxAudio.ui();
      if (deferredPrompt) {
        try {
          deferredPrompt.prompt();
          const choice = await deferredPrompt.userChoice;
          if (choice && choice.outcome === 'accepted') {
            toast('📲 설치 창에서 "설치"를 누르면 홈 화면에 추가돼요', 2200);
          } else {
            toast('설치는 언제든 상단 📲 앱 설치 버튼으로 다시 할 수 있어요', 2400);
          }
        } catch (e) {
          toast('설치 창을 열지 못했어요. 크롬 메뉴 ⋮ → "홈 화면에 추가"를 눌러 주세요', 3000);
        }
        deferredPrompt = null;
        installBtn.classList.remove('ready');
        return;
      }
      if (isStandalone()) {
        toast('✅ 이미 앱으로 설치되어 열리고 있어요', 2200);
      } else if (location.protocol === 'file:') {
        toast('앱 설치와 오프라인 실행은 http(s) 주소에서 동작해요', 2800);
      } else {
        toast('크롬(Android) 메뉴 ⋮ → "홈 화면에 추가" 또는 "앱 설치"를 누르면 앱처럼 설치돼요', 3400);
      }
    });
  }

  /* ---------- service worker ---------- */
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  /* ---------- launcher cards ---------- */
  function readBest(game) {
    try {
      if (typeof game.getBest === 'function') return game.getBest();
      const raw = localStorage.getItem(game.bestKey || '');
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function fmt(n) {
    if (typeof n === 'string' && n !== '' && isNaN(Number(n))) return n;
    return Number(n || 0).toLocaleString('ko-KR');
  }

  function cardFor(game) {
    const best = readBest(game);
    const bestScore = best && typeof best === 'object' ? best.score : best;
    const bestCombo = best && typeof best === 'object' ? best.combo : 0;
    const bestExtras = (game.bestExtra || []).map((x) =>
      `<span>${x.label} <b data-best-extra="${x.key}">${fmt(best && typeof best === 'object' ? best[x.key] : 0)}</b></span>`).join('');
    const tags = (game.tags || []).map((t, i) =>
      `<span class="gc-tag${i === 0 ? ' hot' : ''}">${t}</span>`).join('');
    const comboLabel = game.comboLabel || 'MAX COMBO';

    const card = document.createElement('article');
    card.className = 'game-card';
    card.dataset.game = game.id;
    card.innerHTML = `
      <div class="gc-head">
        <div class="gc-emblem" aria-hidden="true">
          <span class="ring"></span><span class="ring r2"></span>
          <span class="bolt">${game.icon || '⚡'}</span>
        </div>
        <div class="gc-titles">
          <div style="display:flex;gap:6px;align-items:center;margin-bottom:5px;flex-wrap:wrap">
            <span class="gc-num">TITLE ${game.no || '01'}</span>
            <span class="gc-badge">${game.badge || 'NEW'}</span>
          </div>
          <h2 class="gc-title">${game.title}</h2>
          <div class="gc-kr">${game.kr || ''}</div>
          <div class="gc-sub">${game.sub || ''}</div>
        </div>
      </div>
      <div class="gc-body">
        <div class="gc-tags">${tags}</div>
        <p class="gc-desc">${game.desc || ''}</p>
        <div class="gc-best">
          <span>BEST SCORE <b data-best-score>${fmt(bestScore)}</b></span>
          <span>${comboLabel} <b data-best-combo>${fmt(bestCombo)}</b></span>
          ${bestExtras}
        </div>
        <button class="btn-play" type="button" data-play="${game.id}">▶ PLAY ${game.title}</button>
      </div>`;
    card.querySelector('[data-play]').addEventListener('click', () => {
      if (window.FluxAudio) { window.FluxAudio.unlock(); window.FluxAudio.install(); }
      launchGame(game.id);
    });
    return card;
  }

  function renderLauncher() {
    const list = $('#game-list');
    if (!list) return;
    list.innerHTML = '';
    const games = (FA.games || []).slice().sort((a, b) => (a.order || Number(a.no) || 0) - (b.order || Number(b.no) || 0));
    if (!games.length) {
      list.innerHTML = '<p class="gc-desc" style="text-align:center">등록된 게임 모듈이 없어요.</p>';
      return;
    }
    games.forEach((g) => list.appendChild(cardFor(g)));
  }

  function readKey(k) {
    try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : {}; } catch (e) { return {}; }
  }

  function renderProfile() {
    const ce = readKey('flux.best.chrono-echo');
    const gs = readKey('flux.best.gravity-sling');
    const mb = readKey('flux.best.mirror-blade');
    const cr = readKey('flux.best.chain-reactor');
    const pb = readKey('flux.best.pulse-beat');
    const ra = readKey('flux.best.route-architect');
    const op = readKey('flux.best.orbit-pinball');
    const lo = readKey('flux.best.laser-optics');
    const nb = readKey('flux.best.neon-breaker');
    const om = readKey('flux.best.orb-merge');
    const hc = readKey('flux.best.hex-chain');
    const bm = readKey('flux.best.beat-matrix');
    const scores = [ce.score || 0, gs.score || 0, mb.score || 0, cr.score || 0, pb.score || 0, ra.score || 0, op.score || 0, lo.score || 0, nb.score || 0, om.score || 0, hc.score || 0, bm.score || 0];
    const total = scores.reduce((a, b) => a + Number(b || 0), 0);
    const trophies = [
      { ico: '🎮', name: '첫 발걸음', desc: '아무 게임이나 기록 세우기', ok: total > 0 },
      { ico: '⏱️', name: '시간 지배자', desc: 'CHRONO ECHO 1,000점+', ok: (ce.score || 0) >= 1000 },
      { ico: '⚡', name: '에코 레전드', desc: 'CHRONO ECHO 10,000점+', ok: (ce.score || 0) >= 10000 },
      { ico: '🌀', name: '중력 역전사', desc: 'GRAVITY SLING 1,000점+', ok: (gs.score || 0) >= 1000 },
      { ico: '⚔️', name: '거울 검객', desc: 'MIRROR BLADE 1,500점+', ok: (mb.score || 0) >= 1500 },
      { ico: '💥', name: '연쇄 마스터', desc: 'CHAIN REACTOR STAGE 5+', ok: (cr.bestStage || 0) >= 5 },
      { ico: '🌟', name: '폭파 그랜드마스터', desc: 'CHAIN REACTOR ALL CLEAR', ok: (cr.bestStage || 0) >= 15 },
      { ico: '🎵', name: '네온 리드머', desc: 'PULSE BEAT 15콤보+', ok: (pb.maxCombo || pb.combo || 0) >= 15 },
      { ico: '👑', name: '퍼펙트 비트', desc: 'PULSE BEAT S랭크 달성', ok: String(pb.bestRank || pb.rank || '').toUpperCase() === 'S' || String(pb.bestRank || pb.rank || '').toUpperCase() === 'SS' },
      { ico: '🏰', name: '미로 설계자', desc: 'ROUTE ARCHITECT WAVE 5+', ok: (ra.maxWave || 0) >= 5 },
      { ico: '🛡️', name: '넥서스 수호자', desc: 'ROUTE ARCHITECT WAVE 10+', ok: (ra.maxWave || 0) >= 10 },
      { ico: '🔮', name: '네온 핀볼러', desc: 'ORBIT PINBALL 1,500점+', ok: (op.score || 0) >= 1500 },
      { ico: '🔦', name: '빛의 마술사', desc: 'LASER OPTICS 500점+', ok: (lo.score || 0) >= 500 },
      { ico: '🧱', name: '브릭 크러셔', desc: 'NEON BREAKER 1,000점+', ok: (nb.score || 0) >= 1000 },
      { ico: '🌀', name: '코어 융합가', desc: 'ORB MERGE 800점+', ok: (om.score || 0) >= 800 },
      { ico: '⬡', name: '헥스 커넥터', desc: 'HEX CHAIN 1,000점+', ok: (hc.score || 0) >= 1000 },
      { ico: '🎹', name: '매트릭스 마스터', desc: 'BEAT MATRIX 1,500점+', ok: (bm.score || 0) >= 1500 },
      { ico: '🏆', name: '올-라운드 에이스', desc: '12개 게임 모두 기록 보유', ok: scores.every((s) => Number(s) > 0) },
    ];
    const unlocked = trophies.filter((t) => t.ok).length;
    const rank = unlocked >= 14 ? 'FLUX MASTER' : unlocked >= 9 ? 'NEON ACE' : unlocked >= 4 ? 'CHALLENGER' : 'ROOKIE';
    const bEl = $('#ap-rank-badge'); if (bEl) bEl.textContent = rank;
    const tEl = $('#ap-total-score'); if (tEl) tEl.textContent = fmt(total);
    const nEl = $('#ap-trophy-num'); if (nEl) nEl.textContent = String(unlocked);
    const ttEl = $('#ap-trophy-total'); if (ttEl) ttEl.textContent = String(trophies.length);
    const box = $('#ap-trophies');
    if (box) {
      box.innerHTML = trophies.map((t) => `
        <div class="ap-t${t.ok ? ' on' : ''}">
          <span class="ap-t-ico">${t.ico}</span>
          <div><div class="ap-t-name">${t.ok ? '✓ ' : ''}${t.name}</div><div class="ap-t-desc">${t.desc}</div></div>
        </div>`).join('');
    }
  }

  function renderRecent() {
    const bar = $('#recent-bar');
    const btn = $('#btn-recent-play');
    if (!bar || !btn) return;
    let lastId = '';
    try { lastId = localStorage.getItem('flux.lastPlayed') || ''; } catch (e) {}
    const game = (FA.games || []).find((g) => g.id === lastId);
    if (!game) { bar.hidden = true; return; }
    btn.textContent = `${game.icon || '⚡'} ${game.title} ▶ 이어서 한 판`;
    btn.onclick = () => {
      if (window.FluxAudio) { window.FluxAudio.unlock(); window.FluxAudio.install(); }
      launchGame(game.id);
    };
    bar.hidden = false;
  }

  function launchGame(id) {
    try { localStorage.setItem('flux.lastPlayed', id); } catch (e) {}
    FA.launch(id);
  }

  FA.onReturn = function (gameId) {
    paintMute();
    renderProfile();
    renderRecent();
    const list = $('#game-list');
    if (!list) return;
    const game = FA.games.find((g) => g.id === gameId);
    if (!game) return;
    const best = readBest(game);
    const card = list.querySelector(`[data-game="${gameId}"]`);
    if (card && best) {
      const s = card.querySelector('[data-best-score]');
      const c = card.querySelector('[data-best-combo]');
      if (s) s.textContent = fmt(typeof best === 'object' ? best.score : best);
      if (c) c.textContent = fmt(typeof best === 'object' ? best.combo : 0);
      (game.bestExtra || []).forEach((x) => {
        const n = card.querySelector(`[data-best-extra="${x.key}"]`);
        if (n) n.textContent = fmt(typeof best === 'object' ? best[x.key] : 0);
      });
    }
  };

  // The game module can refresh the launcher score chips any time.
  window.FluxUI = { toast, paintMute, fmt };

  const GENRES = {
    'chrono-echo': 'action',
    'gravity-sling': 'action',
    'mirror-blade': 'action',
    'orbit-pinball': 'action',
    'neon-breaker': 'action',
    'chain-reactor': 'puzzle',
    'route-architect': 'puzzle',
    'laser-optics': 'puzzle',
    'orb-merge': 'puzzle',
    'hex-chain': 'puzzle',
    'pulse-beat': 'rhythm',
    'beat-matrix': 'rhythm',
  };
  let activeFilter = 'all';

  function applyFilter(filter) {
    activeFilter = filter || 'all';
    document.querySelectorAll('.filter-chip').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.filter === activeFilter);
    });
    document.querySelectorAll('#game-list .game-card').forEach((card) => {
      const g = GENRES[card.dataset.game] || 'action';
      card.hidden = activeFilter !== 'all' && g !== activeFilter;
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderLauncher();
    renderProfile();
    renderRecent();
    const tBtn = $('#btn-trophy-toggle');
    const drawer = $('#ap-drawer');
    if (tBtn && drawer) {
      tBtn.addEventListener('click', () => {
        if (window.FluxAudio) window.FluxAudio.ui();
        const open = drawer.hidden;
        drawer.hidden = !open;
        tBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }
    document.querySelectorAll('.filter-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (window.FluxAudio) window.FluxAudio.ui();
        applyFilter(btn.dataset.filter);
      });
    });
    const rndBtn = $('#btn-random');
    if (rndBtn) {
      rndBtn.addEventListener('click', () => {
        const visible = (FA.games || []).filter((g) => activeFilter === 'all' || (GENRES[g.id] || 'action') === activeFilter);
        if (!visible.length) return;
        const pick = visible[Math.floor(Math.random() * visible.length)];
        if (window.FluxAudio) { window.FluxAudio.unlock(); window.FluxAudio.install(); }
        toast(`🎲 오늘의 선택: ${pick.title}!`, 1800);
        launchGame(pick.id);
      });
    }
    // PWA shortcut (?play=chrono-echo) launches straight into the game.
    try {
      const params = new URLSearchParams(location.search);
      const play = params.get('play');
      if (play && FA.games.some((g) => g.id === play)) {
        setTimeout(() => launchGame(play), 30);
      }
    } catch (e) {}
  });
})();
