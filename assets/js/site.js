/* ePsyCap — comportements communs : menu mobile, recherche instantanée, filtres du catalogue. */
(function () {
  'use strict';
  var d = document, racine = d.documentElement.getAttribute('data-racine') || '';
  function $(s, c) { return (c || d).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' '); }

  /* ----- Menu et recherche de l'en-tête (mobile) ----- */
  var btnMenu = $('.btn-menu'), nav = $('#nav'), btnRech = $('.btn-rech'), zoneRech = $('#rech-entete');
  function basculer(btn, zone, ouvrir) {
    if (!btn || !zone) return;
    var o = ouvrir === undefined ? !zone.classList.contains('ouvert') : ouvrir;
    zone.classList.toggle('ouvert', o); btn.setAttribute('aria-expanded', o ? 'true' : 'false');
  }
  if (btnMenu) btnMenu.addEventListener('click', function () { basculer(btnRech, zoneRech, false); basculer(btnMenu, nav); });
  if (btnRech) btnRech.addEventListener('click', function () {
    basculer(btnMenu, nav, false); basculer(btnRech, zoneRech);
    if (zoneRech && zoneRech.classList.contains('ouvert')) { var i = $('input', zoneRech); if (i) i.focus(); }
  });
  if (btnRech && !zoneRech) btnRech.hidden = true;

  /* ----- Recherche instantanée ----- */
  var TYPES = { formation: 'Formation', bientot: 'Bientôt', article: 'Article', page: 'Page' };
  function chercher(q) {
    var index = window.EPC_INDEX || [], mots = norm(q).split(/\s+/).filter(function (m) { return m.length > 1; });
    if (!mots.length) return null;
    var ordre = { formation: 0, bientot: 1, article: 2, page: 3 };
    return index.map(function (e) {
      var titre = norm(e.t), score = 0;
      for (var i = 0; i < mots.length; i++) {
        var m = mots[i];
        if (titre.indexOf(m) >= 0) score += 10; else if (e.m.indexOf(m) >= 0) score += 3; else return null;
      }
      return { e: e, s: score - ordre[e.k] };
    }).filter(Boolean).sort(function (a, b) { return b.s - a.s; }).slice(0, 8).map(function (x) { return x.e; });
  }
  $$('[data-recherche]').forEach(function (form) {
    var champ = $('input', form), res = $('.rech-res', form);
    function afficher() {
      var r = chercher(champ.value);
      if (r === null) { res.hidden = true; res.innerHTML = ''; return; }
      if (!r.length) {
        res.innerHTML = '<p class="rech-vide">Aucun résultat pour « ' + esc(champ.value) + ' ». Voyez <a href="' + racine + 'formations.html">toutes les formations</a> ou <a href="' + racine + 'blog.html">le blog</a>.</p>';
      } else {
        res.innerHTML = '<ul>' + r.map(function (e) {
          return '<li><a href="' + racine + e.u + '"><span class="type t-' + e.k + '">' + TYPES[e.k] + '</span><span class="t">' + esc(e.t) + '</span><span class="d">' + esc(e.d) + '</span></a></li>';
        }).join('') + '</ul>';
      }
      res.hidden = false;
    }
    champ.addEventListener('input', afficher);
    champ.addEventListener('focus', function () { if (champ.value) afficher(); });
    form.addEventListener('submit', function (ev) { ev.preventDefault(); afficher(); var a = $('a', res); if (a) a.focus(); });
    form.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { res.hidden = true; champ.focus(); } });
    d.addEventListener('click', function (ev) { if (!form.contains(ev.target)) res.hidden = true; });
    form._afficher = afficher;
  });
  $$('[data-suggestion]').forEach(function (b) {
    b.addEventListener('click', function () {
      var form = $('.rech-grande'); if (!form) return;
      var champ = $('input', form); champ.value = b.getAttribute('data-suggestion'); form._afficher(); champ.focus();
    });
  });

  /* ----- Filtres du catalogue ----- */
  var filtres = $('[data-filtres]');
  if (filtres) {
    var cartes = $$('[data-filtre-liste] [data-carte]'), etat = { pilier: '', theme: '', texte: '' };
    var compte = $('[data-filtre-compte]'), vide = $('[data-filtre-vide]');
    function appliquer() {
      var n = 0, mots = norm(etat.texte).split(/\s+/).filter(Boolean);
      cartes.forEach(function (c) {
        var ok = (!etat.pilier || c.getAttribute('data-pilier') === etat.pilier) &&
          (!etat.theme || (' ' + c.getAttribute('data-themes') + ' ').indexOf(' ' + etat.theme + ' ') >= 0);
        if (ok && mots.length) { var t = norm(c.getAttribute('data-texte')); ok = mots.every(function (m) { return t.indexOf(m) >= 0; }); }
        c.hidden = !ok; if (ok) n++;
      });
      $$('[data-filtre-pilier]', filtres).forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-filtre-pilier') === etat.pilier ? 'true' : 'false'); });
      $$('[data-filtre-theme]', filtres).forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-filtre-theme') === etat.theme ? 'true' : 'false'); });
      compte.textContent = n + ' ' + (n > 1 ? (filtres.getAttribute('data-nom-p') || 'formations affichées') : (filtres.getAttribute('data-nom-s') || 'formation affichée'));
      vide.hidden = n > 0;
    }
    $$('[data-filtre-pilier]', filtres).forEach(function (b) { b.addEventListener('click', function () { etat.pilier = b.getAttribute('data-filtre-pilier'); appliquer(); }); });
    $$('[data-filtre-theme]', filtres).forEach(function (b) { b.addEventListener('click', function () { etat.theme = b.getAttribute('data-filtre-theme'); appliquer(); }); });
    $('[data-filtre-texte]', filtres).addEventListener('input', function (ev) { etat.texte = ev.target.value; appliquer(); });
    filtres.addEventListener('submit', function (ev) { ev.preventDefault(); });
    function depuisAncre() {
      var h = (location.hash || '').slice(1);
      if (h.indexOf('pilier-') === 0) { var bp = document.getElementById(h); if (bp) { etat.pilier = bp.getAttribute('data-filtre-pilier') || ''; etat.theme = ''; } }
      else if (h.indexOf('theme-') === 0) { etat.theme = h.slice(6); etat.pilier = ''; }
      appliquer();
    }
    window.addEventListener('hashchange', depuisAncre);
    depuisAncre();
  }
})();
