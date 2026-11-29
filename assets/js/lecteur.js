/* ePsyCap — lecteur de la Bibliothèque : déchiffre le document dans le navigateur et l'affiche page par page, sans téléchargement. */
(function () {
  'use strict';
  var D = window.EPC_DOC; if (!D) return;
  var R = document.documentElement.getAttribute('data-racine') || '';
  var $ = function (id) { return document.getElementById(id); };
  var boite = $('lecteur'), msg = $('lecteur-msg'), formCode = $('lecteur-code'), toile = $('l-toile');
  var CLE = 'epc-bib-code', CLE_PAGE = 'epc-bib-page-' + D.id;
  function lire(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function ecrire(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function oublier(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function normaliser(c) { return String(c).toUpperCase().replace(/\s+/g, ''); }
  function dire(t) { msg.textContent = t; msg.hidden = !t; }

  var chiffre = null, pdf = null, page = 1, zoom = 1, enCours = false, attente = null;

  function telecharger() {
    if (chiffre) return Promise.resolve(chiffre);
    return fetch(R + D.fichier).then(function (r) { if (!r.ok) throw new Error('reseau'); return r.text(); }).then(function (t) { var bin = atob(t.trim()), n = bin.length, o = new Uint8Array(n); for (var i = 0; i < n; i++) o[i] = bin.charCodeAt(i); chiffre = o; return chiffre; });
  }
  function dechiffrer(code) {
    return telecharger().then(function (o) {
      var sel = o.subarray(0, 16), iv = o.subarray(16, 28), donnees = o.subarray(28);
      return crypto.subtle.importKey('raw', new TextEncoder().encode(normaliser(code)), 'PBKDF2', false, ['deriveKey'])
        .then(function (base) { return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sel, iterations: D.it }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']); })
        .then(function (cle) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, cle, donnees); });
    });
  }
  function ouvrir(octets) {
    dire('Préparation des pages…');
    return import(new URL(R + 'assets/pdfjs/pdf.min.mjs', location.href).href).then(function (lib) {
      lib.GlobalWorkerOptions.workerSrc = new URL(R + 'assets/pdfjs/pdf.worker.min.mjs', location.href).href;
      return lib.getDocument({ data: new Uint8Array(octets), isEvalSupported: false, disableAutoFetch: true }).promise;
    }).then(function (doc) {
      pdf = doc; chiffre = null;
      var memo = parseInt(lire(CLE_PAGE), 10); page = memo >= 1 && memo <= pdf.numPages ? memo : 1;
      $('l-total').textContent = '/ ' + pdf.numPages; $('l-num').max = pdf.numPages;
      if (formCode) formCode.hidden = true;
      ['lecteur-barre', 'lecteur-page', 'lecteur-bas'].forEach(function (i) { $(i).hidden = false; });
      boite.setAttribute('data-etat', 'ouvert'); dire('');
      return afficher();
    });
  }
  function afficher() {
    if (!pdf) return;
    if (enCours) { attente = true; return; }
    enCours = true;
    return pdf.getPage(page).then(function (p) {
      var largeur = Math.max(280, $('lecteur-page').clientWidth - 2);
      var base = p.getViewport({ scale: 1 });
      var css = Math.min(largeur, 900) * zoom, ratio = Math.min(window.devicePixelRatio || 1, 2);
      var vue = p.getViewport({ scale: css / base.width * ratio });
      toile.width = Math.round(vue.width); toile.height = Math.round(vue.height);
      toile.style.width = Math.round(css) + 'px'; toile.style.height = Math.round(css * base.height / base.width) + 'px';
      return p.render({ canvasContext: toile.getContext('2d'), viewport: vue }).promise;
    }).then(function () {
      $('l-num').value = page; ecrire(CLE_PAGE, String(page));
      $('l-prec').disabled = $('l-prec2').disabled = page <= 1;
      $('l-suiv').disabled = $('l-suiv2').disabled = page >= pdf.numPages;
      toile.setAttribute('aria-label', 'Page ' + page + ' sur ' + pdf.numPages + ' du document « ' + D.titre + ' »');
    }).catch(function () { dire('Cette page n’a pas pu être affichée. Rechargez la page du site.'); })
      .then(function () { enCours = false; if (attente) { attente = null; afficher(); } });
  }
  function aller(n, haut) {
    if (!pdf) return; n = Math.max(1, Math.min(pdf.numPages, n | 0)); if (n === page) return; page = n;
    var a = afficher(); if (haut && boite.scrollIntoView) boite.scrollIntoView({ block: 'start' }); return a;
  }
  function echec(e) {
    if (e && e.message === 'reseau') dire('Le document n’a pas pu être chargé. Vérifiez votre connexion, puis rechargez la page.');
    else dire('Le document n’a pas pu être ouvert sur cet appareil. Essayez avec un navigateur récent (Chrome, Firefox, Safari).');
  }
  function essayerCode(code, silencieux) {
    dire('Ouverture du document…');
    return dechiffrer(code).then(function (o) { ecrire(CLE, normaliser(code)); return ouvrir(o).catch(echec); }, function (e) {
      if (e && e.message === 'reseau') return echec(e);
      oublier(CLE); dire(''); formCode.hidden = false;
      if (!silencieux) { $('code-erreur').hidden = false; $('code-bib').focus(); }
    });
  }

  $('l-prec').addEventListener('click', function () { aller(page - 1); });
  $('l-suiv').addEventListener('click', function () { aller(page + 1); });
  $('l-prec2').addEventListener('click', function () { aller(page - 1, true); });
  $('l-suiv2').addEventListener('click', function () { aller(page + 1, true); });
  $('l-num').addEventListener('change', function () { aller(parseInt(this.value, 10) || page); this.value = page; });
  $('l-plus').addEventListener('click', function () { zoom = Math.min(3, zoom + 0.25); afficher(); });
  $('l-moins').addEventListener('click', function () { zoom = Math.max(0.5, zoom - 0.25); afficher(); });
  document.addEventListener('keydown', function (e) {
    if (!pdf || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { aller(page + 1); e.preventDefault(); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { aller(page - 1); e.preventDefault(); }
  });
  toile.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  toile.addEventListener('dragstart', function (e) { e.preventDefault(); });
  var minuterie; window.addEventListener('resize', function () { clearTimeout(minuterie); minuterie = setTimeout(afficher, 200); });

  if (!window.crypto || !crypto.subtle) { dire('La lecture en ligne a besoin d’une connexion sécurisée (https) et d’un navigateur récent.'); return; }
  if (D.acces === 'libre') dechiffrer(D.libre).then(function (o) { return ouvrir(o); }).catch(echec);
  else {
    formCode.addEventListener('submit', function (e) { e.preventDefault(); $('code-erreur').hidden = true; essayerCode($('code-bib').value); });
    var memo = lire(CLE);
    if (memo) essayerCode(memo, true); else { dire(''); formCode.hidden = false; }
  }
})();
