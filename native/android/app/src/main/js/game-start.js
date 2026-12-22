/* The real game, part 2: runs after the last script block of index.html. The page counts as loaded, and the interface is drawn over the 3D view as soon as the game has made its engine. */
(() => {
  'use strict';
  const H = NVHost, secs = t => ((performance.now() - t) / 1000).toFixed(1) + ' s';
  H.mark('all scripts loaded');
  // How long levels take to load and what they leave in memory, for the log
  const level = NV.Level, start = level.start;
  level.start = function (op, ctx) {
    const t = performance.now(), name = 'level ' + [op && op.m, op && op.layout, ctx && (ctx.scene || ctx.chapter)].filter(Boolean).join(' · ');
    H.mark(name + ': loading'); NVView.report(); NVView.where = name;
    const watch = setInterval(() => { const L = level.active ? level.debug() : null; if (L && L.scene && NV.G.active === L.scene) { clearInterval(watch); H.mark(name + ': ready after ' + secs(t)); } else if (performance.now() - t > 300000) clearInterval(watch); }, 100);
    const result = start.apply(this, arguments);
    if (result && result.then) result.then(() => { NVView.report(); NVView.where = 'menus'; H.mark(name + ': left after ' + secs(t)); }, () => { });
    return result;
  };
  NVUI.loaded();
  const t0 = Date.now(), wait = setInterval(() => {
    const engine = globalThis.NV && NV.G && NV.G.engine;
    if (engine) { clearInterval(wait); NVUIHost.attach(engine); NVView.attach(engine); H.mark('engine ready'); }
    else if (Date.now() - t0 > 60000) { clearInterval(wait); console.error('The game has not made its engine within a minute'); }
  }, 16);
})();
