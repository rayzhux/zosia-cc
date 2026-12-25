/**
 * burst.js — going from one page to the next by popping this one.
 *
 * Uses the browser's own cross-page view transitions. The page you leave is a film with
 * a hole opening where you touched it, and the next page is already behind it. Browsers
 * without the feature just follow the link. A plain script, loaded in <head>, because it
 * has to be ready before the first paint.
 */
(function () {
  var css = document.createElement('style'), AT = 'var(--burst-x,50vw) var(--burst-y,50vh)';
  function mask(stops) { var g = 'mask-image:radial-gradient(circle at ' + AT + ',' + stops + ')'; return '-webkit-' + g + ';' + g; }
  css.textContent =
    '@view-transition{navigation:auto}' +
    '@property --hole{syntax:"<length>";inherits:true;initial-value:0px}' +
    '@keyframes zosia-burst{to{--hole:150vmax}}' +
    // the page behind shows inside the hole, the old one outside it, and between them a rim of film
    '::view-transition-group(root){animation:none;background:conic-gradient(from 20deg at ' + AT + ',#ff8fce,#ffdf85,#86efcb,#86c0ff,#c194ff,#ff8fce)}' +
    '::view-transition-old(root),::view-transition-new(root){animation:zosia-burst .75s cubic-bezier(.32,.06,.42,1) both;mix-blend-mode:normal}' +
    '::view-transition-new(root){z-index:1;' + mask('#000 var(--hole),transparent calc(var(--hole) + 1.5px)') + '}' +
    '::view-transition-old(root){z-index:2;' + mask('transparent calc(var(--hole) + 5px),#000 calc(var(--hole) + 6.5px)') + '}' +
    '@media (prefers-reduced-motion:reduce){::view-transition-old(root){display:none}::view-transition-new(root){animation:none!important;-webkit-mask-image:none!important;mask-image:none!important}}' +
    '@media print{::view-transition{display:none}}';
  document.head.appendChild(css);

  addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var x = e.clientX, y = e.clientY;
    if (!e.detail) { var b = a.getBoundingClientRect(); x = b.left + b.width / 2; y = b.top + b.height / 2; }
    try { sessionStorage.setItem('zosia.burst', x + ' ' + y); } catch (_) { /* private window: it opens from the middle */ }
  }, true);

  addEventListener('pagereveal', function (e) {
    if (!e.viewTransition) return;
    var at = '';
    try { at = sessionStorage.getItem('zosia.burst') || ''; sessionStorage.removeItem('zosia.burst'); } catch (_) { /* as above */ }
    var p = at.split(' '), root = document.documentElement;
    if (p.length === 2) { root.style.setProperty('--burst-x', p[0] + 'px'); root.style.setProperty('--burst-y', p[1] + 'px'); }
    e.viewTransition.finished.finally(function () { root.style.removeProperty('--burst-x'); root.style.removeProperty('--burst-y'); });
  });
})();
