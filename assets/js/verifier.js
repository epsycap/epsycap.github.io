/* ePsyCap — vérification d'un certificat : signature ECDSA P-256 contrôlée dans le navigateur. */
(function () {
  'use strict';
  var d = document, zone = d.querySelector('[data-verdict]'), form = d.querySelector('[data-verifier]'), champ = d.getElementById('jeton');
  if (!zone || !form) return;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function octets(b64u) {
    var s = b64u.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
    var bin = atob(s), o = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i);
    return o;
  }
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function dateFr(iso) { var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return p ? (+p[3] === 1 ? '1er' : +p[3]) + ' ' + MOIS[+p[2] - 1] + ' ' + p[1] : iso; }
  var ICONE_OK = '<svg class="picto" viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 7.5 2.8v5.4c0 4.6-3.2 8.3-7.5 9.8-4.3-1.5-7.5-5.2-7.5-9.800V5.800z"/><path d="m8.7 12 2.4 2.4 4.3-4.6"/></svg>';
  var ICONE_NON = '<svg class="picto" viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4 2.8 19.5h18.4zM12 10v4.500M12 17v.1"/></svg>';

  function refuser(raison) {
    zone.innerHTML = '<div class="verdict non"><h2>' + ICONE_NON + 'Certificat non valide</h2><p>' + raison + '</p><p>Si vous avez scanné un QR code, réessayez. Si vous avez recopié le code à la main, vérifiez qu’il est complet. En cas de doute, écrivez-nous depuis la page <a href="contact.html">Contact</a>.</p></div>';
  }
  function accepter(c) {
    var info = (window.EPC_TITRES || {})[c.f], titre = info ? info.titre : c.f, doc = info ? info.doc : 'Certificat';
    zone.innerHTML = '<div class="verdict ok"><h2>' + ICONE_OK + 'Certificat authentique</h2>' +
      '<p>La signature numérique est valide : ce document a bien été délivré par ePsyCap Mental et Mention et n’a pas été modifié.</p>' +
      '<dl class="fiche">' +
      '<div><dt>Nom</dt><dd>' + esc(c.n) + '</dd></div>' +
      '<div><dt>Formation</dt><dd>' + esc(titre) + '</dd></div>' +
      '<div><dt>Document</dt><dd>' + esc(doc) + '</dd></div>' +
      '<div><dt>Date</dt><dd>' + esc(dateFr(c.d)) + '</dd></div>' +
      '<div><dt>Mention</dt><dd>' + esc(c.m) + '</dd></div>' +
      '<div><dt>Numéro</dt><dd>' + esc(c.id) + '</dd></div>' +
      '</dl><p class="petit" style="margin:14px 0 0">Comparez ces informations avec celles du document présenté. Ce certificat atteste la réussite d’une évaluation de formation ; ce n’est pas un diplôme d’État.</p></div>';
  }
  function verifier(jeton) {
    jeton = String(jeton || '').replace(/\s+/g, '');
    var m = /[#?&]c=([^&#]+)/.exec(jeton); if (m) { try { jeton = decodeURIComponent(m[1]); } catch (e) { jeton = m[1]; } }
    if (!jeton) { zone.innerHTML = ''; return; }
    var parts = jeton.split('.');
    if (parts.length !== 2) return refuser('Ce code n’a pas le format d’un certificat ePsyCap.');
    if (!window.crypto || !crypto.subtle || !window.EPC_CLE_PUBLIQUE) return refuser('Ce navigateur ne permet pas de contrôler la signature. Essayez avec Chrome, Firefox, Edge ou Safari récents, sur une page en https.');
    var donnees, sig;
    try { donnees = octets(parts[0]); sig = octets(parts[1]); } catch (e) { return refuser('Ce code est illisible ou incomplet.'); }
    zone.innerHTML = '<p>Vérification en cours…</p>';
    crypto.subtle.importKey('jwk', window.EPC_CLE_PUBLIQUE, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
      .then(function (cle) { return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, cle, sig, donnees); })
      .then(function (ok) {
        if (!ok) return refuser('La signature numérique ne correspond pas : ce document n’a pas été délivré par ePsyCap, ou il a été modifié.');
        var c;
        try { c = JSON.parse(new TextDecoder().decode(donnees)); } catch (e) { return refuser('Le contenu de ce code est illisible.'); }
        if (!c || c.v !== 1 || !c.id || !c.n || !c.f || !c.d) return refuser('Ce code ne contient pas les informations attendues.');
        accepter(c);
      })
      .catch(function () { refuser('Ce code est illisible ou incomplet.'); });
  }
  form.addEventListener('submit', function (ev) { ev.preventDefault(); verifier(champ.value); zone.scrollIntoView({ block: 'nearest' }); });
  function depuisAdresse() {
    var j = '', h = /[#&]c=([^&]+)/.exec(location.hash || ''), q = /[?&]c=([^&#]+)/.exec(location.search || '');
    if (h) j = h[1]; else if (q) j = q[1];
    if (j) { try { j = decodeURIComponent(j); } catch (e) {} champ.value = j; verifier(j); }
  }
  window.addEventListener('hashchange', depuisAdresse);
  depuisAdresse();
})();
