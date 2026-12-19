/* FLUX ARCADE — tiny global namespace + game module registry.
 * Each title under games/<id>/ registers itself here, so new games can simply be
 * dropped into games/ and listed in the launcher. */
(function () {
  'use strict';
  const FA = window.FluxArcade = window.FluxArcade || {};
  FA.games = FA.games || [];
  FA.active = null;

  FA.register = function (def) {
    if (!def || !def.id) throw new Error('FluxArcade.register: game needs an id');
    const i = FA.games.findIndex((g) => g.id === def.id);
    if (i >= 0) FA.games[i] = def; else FA.games.push(def);
  };

  FA.launch = function (id) {
    const game = FA.games.find((g) => g.id === id);
    if (!game) return false;
    if (FA.active && FA.active.destroy) {
      try { FA.active.destroy(); } catch (e) {}
    }
    FA.active = null;
    const stage = document.getElementById('stage');
    const launcher = document.getElementById('launcher');
    const topbar = document.getElementById('topbar');
    if (launcher) launcher.hidden = true;
    if (topbar) topbar.hidden = true;
    stage.innerHTML = '';
    stage.hidden = false;
    document.body.classList.add('in-game');
    const session = game.mount(stage, {
      onExit: function () {
        try { if (FA.active && FA.active.destroy) FA.active.destroy(); } catch (e) {}
        FA.active = null;
        stage.innerHTML = '';
        stage.hidden = true;
        document.body.classList.remove('in-game');
        if (launcher) launcher.hidden = false;
        if (topbar) topbar.hidden = false;
        if (typeof FA.onReturn === 'function') FA.onReturn(game.id);
      }
    });
    FA.active = Object.assign({ id: game.id, game: game }, session || {});
    return true;
  };

  FA.getState = function () {
    if (FA.active && typeof FA.active.getState === 'function') return FA.active.getState();
    return null;
  };
})();
