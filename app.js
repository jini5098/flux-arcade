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
      FA.launch(game.id);
    });
    return card;
  }

  function renderLauncher() {
    const list = $('#game-list');
    if (!list) return;
    list.innerHTML = '';
    const games = (FA.games || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    if (!games.length) {
      list.innerHTML = '<p class="gc-desc" style="text-align:center">등록된 게임 모듈이 없어요.</p>';
      return;
    }
    games.forEach((g) => list.appendChild(cardFor(g)));
  }

  FA.onReturn = function (gameId) {
    paintMute();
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
    'chain-reactor': 'puzzle',
    'route-architect': 'puzzle',
    'pulse-beat': 'rhythm',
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
        FA.launch(pick.id);
      });
    }
    // PWA shortcut (?play=chrono-echo) launches straight into the game.
    try {
      const params = new URLSearchParams(location.search);
      const play = params.get('play');
      if (play && FA.games.some((g) => g.id === play)) {
        setTimeout(() => FA.launch(play), 30);
      }
    } catch (e) {}
  });
})();
