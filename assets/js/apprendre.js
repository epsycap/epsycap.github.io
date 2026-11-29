/* ePsyCap — espace apprenant : modules, code d'accès (AES-GCM + PBKDF2), quiz, évaluation finale, demande de certificat. */
(function () {
  'use strict';
  var F = window.EPC_FORMATION, d = document;
  var racineApp = d.querySelector('[data-app]'), vue = d.querySelector('[data-vue]'), plan = d.querySelector('[data-plan]');
  if (!F || !racineApp || !vue) return;
  var detailsPlan = d.querySelector('.app-plan'), progTexte = d.querySelector('[data-prog-texte]'), progBarre = d.querySelector('[data-prog-barre]');
  var CLE = 'epc:' + F.id, N = F.modules.length;
  var secret = null, code = '', minuteur = null, cible = null;

  /* ----- utilitaires ----- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function lire(k) { try { return window.localStorage.getItem(CLE + ':' + k); } catch (e) { return null; } }
  function ecrire(k, v) { try { window.localStorage.setItem(CLE + ':' + k, v); } catch (e) { /* stockage indisponible : on continue sans */ } }
  function effacer(k) { try { window.localStorage.removeItem(CLE + ':' + k); } catch (e) {} }
  function octets(b64) { var bin = atob(b64), o = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; }
  function normaliser(c) { return String(c).toUpperCase().replace(/\s+/g, ''); }
  function duree(min) { if (min < 60) return min + ' min'; var h = Math.floor(min / 60), m = min % 60; return m ? h + ' h ' + (m < 10 ? '0' : '') + m : h + ' h'; }
  function wa(texte) { return 'https://wa.me/' + F.whatsapp + '?text=' + encodeURIComponent(texte); }
  function svg(corps, t) { return '<svg class="picto" viewBox="0 0 24 24" width="' + (t || 20) + '" height="' + (t || 20) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + corps + '</svg>'; }
  var I = {
    coche: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    cadenas: '<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    whatsapp: '<path d="m4 20 1.3-4.2A8 8 0 1 1 8.2 18.8z"/><path d="M9.3 8.8c-.2 2.8 2.9 5.9 5.7 5.7l.8-1.5-1.7-1-.8.7c-.8-.4-1.5-1.1-1.9-1.9l.7-.8-1-1.7z"/>',
    crayon: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19zM14.5 6.5l3 3"/>',
    chrono: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.5M10 3h4M12 3v3.5M18.3 7.2l1.3-1.3"/>'
  };

  var etat = { quiz: {}, examen: null };
  try { var brut = lire('etat'); if (brut) { var e0 = JSON.parse(brut); if (e0 && typeof e0 === 'object') { etat.quiz = e0.quiz || {}; etat.examen = e0.examen || null; } } } catch (e) {}
  function sauver() { ecrire('etat', JSON.stringify(etat)); }

  /* ----- déchiffrement ----- */
  function dechiffrer(c) {
    if (!window.crypto || !crypto.subtle) return Promise.reject(new Error('crypto'));
    var ch = F.chiffre, enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(normaliser(c)), 'PBKDF2', false, ['deriveKey'])
      .then(function (base) { return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: octets(ch.sel), iterations: ch.it }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']); })
      .then(function (cle) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: octets(ch.iv) }, cle, octets(ch.donnees)); })
      .then(function (clair) { return JSON.parse(new TextDecoder().decode(clair)); });
  }
  function contenu(m) { return m.gratuit ? m.contenu : (secret ? secret.modules[m.id] : null); }
  function quizFait(m) { return !!etat.quiz[m.id]; }
  function tousQuizFaits() { return F.modules.every(quizFait); }
  function reussi() { return !!(etat.examen && etat.examen.reussi); }

  /* ----- plan et progression ----- */
  function majPlan(courant) {
    var h = '<li><button type="button" class="app-lien" data-aller="accueil"' + (courant === 'accueil' ? ' aria-current="true"' : '') + '><span class="etat" aria-hidden="true">i</span><span>Présentation</span></button></li>';
    F.modules.forEach(function (m, i) {
      var fait = quizFait(m), verrou = !contenu(m);
      h += '<li><button type="button" class="app-lien' + (fait ? ' fait' : '') + (verrou ? ' verrou' : '') + '" data-aller="m' + i + '"' + (courant === 'm' + i ? ' aria-current="true"' : '') + '>' +
        '<span class="etat" aria-hidden="true">' + (fait ? svg(I.coche, 16) : verrou ? svg(I.cadenas, 14) : (i + 1)) + '</span>' +
        '<span>' + esc(m.titre) + '<span class="sr">' + (fait ? ' (terminé)' : verrou ? ' (code d’accès requis)' : '') + '</span></span>' +
        '<small>' + (m.gratuit && !fait ? 'Gratuit' : duree(m.duree_min)) + '</small></button></li>';
    });
    h += '<li><button type="button" class="app-lien' + (reussi() ? ' fait' : '') + '" data-aller="examen"' + (courant === 'examen' ? ' aria-current="true"' : '') + '><span class="etat" aria-hidden="true">' + (reussi() ? svg(I.coche, 16) : svg(I.chrono, 14)) + '</span><span>Évaluation finale</span><small>' + F.examen.duree_min + ' min</small></button></li>';
    plan.innerHTML = h;
    var faits = F.modules.filter(quizFait).length + (reussi() ? 1 : 0), pc = Math.round(faits / (N + 1) * 100);
    progTexte.textContent = pc + ' % terminé';
    progBarre.style.width = pc + '%';
    var mini = d.querySelector('[data-prog-mini]'); if (mini) mini.textContent = pc + ' %';
  }
  plan.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-aller]'); if (!b) return;
    aller(b.getAttribute('data-aller'));
    if (window.matchMedia && !window.matchMedia('(min-width: 980px)').matches) detailsPlan.removeAttribute('open');
  });

  function montrer(html, courant) {
    if (minuteur) { clearInterval(minuteur); minuteur = null; }
    vue.innerHTML = html; majPlan(courant);
    ecrire('vue', courant);
    try { vue.focus({ preventScroll: true }); } catch (e) {}
    var y = racineApp.getBoundingClientRect().top + window.pageYOffset - 70;
    if (window.pageYOffset > y) window.scrollTo(0, Math.max(0, y));
  }
  function aller(v) {
    if (v === 'accueil') return vueAccueil();
    if (v === 'examen') return vueExamen();
    var i = parseInt(String(v).slice(1), 10);
    if (i >= 0 && i < N) return vueModule(i);
    vueAccueil();
  }
  vue.addEventListener('click', function (ev) { var b = ev.target.closest('[data-aller]'); if (b) { ev.preventDefault(); aller(b.getAttribute('data-aller')); } });

  /* ----- code d'accès ----- */
  function porte(titre) {
    return '<div class="porte"><h2 style="font-size:1.2rem">' + svg(I.cadenas, 22) + ' ' + (titre || 'Débloquer les modules suivants') + '</h2>' +
      '<p>Saisissez le code d’accès personnel reçu sur WhatsApp après votre paiement.</p>' +
      '<form data-code><label class="champ"><span>Code d’accès</span><input name="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXX-XXXX-XXXX" required></label>' +
      '<button class="btn" type="submit">Débloquer la formation</button></form>' +
      '<div data-code-msg aria-live="polite"></div>' +
      '<p class="petit secondaire" style="margin:14px 0 0">Pas encore de code ? <a href="paiement.html#' + F.id + '">Inscrivez-vous pour <span class="si-lancement">' + F.prixLancement + '</span><span class="apres-lancement">' + F.prix + '</span></a>, par Orange Money ou Moov Money.</p></div>';
  }
  vue.addEventListener('submit', function (ev) {
    var f = ev.target;
    if (f.matches('[data-code]')) { ev.preventDefault(); essayerCode(f); }
    else if (f.matches('[data-quiz]')) { ev.preventDefault(); corrigerQuiz(f); }
    else if (f.matches('[data-examen]')) { ev.preventDefault(); terminerExamen(f, false); }
    else if (f.matches('[data-nom]')) { ev.preventDefault(); }
  });
  function essayerCode(f) {
    var msg = vue.querySelector('[data-code-msg]'), saisi = normaliser(f.code.value), btn = f.querySelector('button');
    if (!saisi) return;
    btn.disabled = true; msg.innerHTML = '<p class="message">Vérification du code…</p>';
    dechiffrer(saisi).then(function (s) {
      secret = s; code = saisi; ecrire('code', saisi);
      var c = cible; cible = null;
      if (c !== null) aller(c); else vueAccueil('<p class="message succes"><strong>Code accepté.</strong> Tous les modules et l’évaluation finale sont débloqués sur cet appareil.</p>');
    }).catch(function (err) {
      btn.disabled = false;
      var sansCrypto = err && err.message === 'crypto';
      msg.innerHTML = '<div class="message erreur">' + (sansCrypto
        ? '<p><strong>Ce navigateur ne permet pas de déverrouiller la formation.</strong> Ouvrez le site dans Chrome, Firefox, Edge ou Safari récents.</p>'
        : '<p><strong>Ce code n’est pas valable pour cette formation.</strong> Vérifiez que vous avez saisi tous les caractères, tirets compris, et que vous êtes bien sur la formation que vous avez payée.</p>') +
        '<p><a href="' + wa('Bonjour Dr BAKOUAN, mon code d’accès ne fonctionne pas pour la formation « ' + F.titre + ' ».') + '" target="_blank" rel="noopener">Demander de l’aide sur WhatsApp</a> (' + esc(F.telephone) + ')</p></div>';
    });
  }

  /* ----- vues ----- */
  function vueAccueil(message) {
    var faits = F.modules.filter(quizFait).length, suivant = -1;
    for (var i = 0; i < N; i++) if (!quizFait(F.modules[i])) { suivant = i; break; }
    var bouton = suivant === -1
      ? '<button class="btn" type="button" data-aller="examen">' + (reussi() ? 'Voir mon résultat' : 'Passer l’évaluation finale') + '</button>'
      : '<button class="btn" type="button" data-aller="m' + suivant + '">' + (faits ? 'Continuer : module ' + (suivant + 1) : 'Commencer le module 1') + '</button>';
    var h = '<nav aria-label="Fil d’Ariane"><ol class="ariane"><li><a href="index.html">Accueil</a></li><li><a href="formation-' + F.id + '.html">Présentation de la formation</a></li><li aria-current="page">Espace apprenant</li></ol></nav>' +
      '<div class="app-tete"><h1>' + esc(F.titre) + '</h1><p class="secondaire" style="margin:0">' + N + ' modules, puis une évaluation finale de ' + F.examen.nb_questions + ' questions. ' + esc(F.certificat) + ' vérifiable en ligne.</p></div>' +
      (message || '') +
      '<p>' + (secret ? 'Votre formation est débloquée sur cet appareil. ' : 'Le module 1 est gratuit et s’ouvre sans code. ') + 'Votre progression est mémorisée sur cet appareil : ' + faits + ' module' + (faits > 1 ? 's' : '') + ' terminé' + (faits > 1 ? 's' : '') + ' sur ' + N + '.</p>' +
      '<div class="actions" style="margin:0 0 28px">' + bouton + '</div>' +
      (secret ? '' : porte()) +
      '<h2 style="font-size:1.2rem">Comment travailler</h2><ol><li>Lisez le module, puis faites l’exercice pratique sur papier ou dans un carnet.</li><li>Validez le quiz : chaque réponse est corrigée et expliquée.</li><li>Quand tous les quiz sont validés, passez l’évaluation finale (' + F.examen.seuil + ' % pour réussir).</li><li>Demandez votre ' + (/attestation/i.test(F.certificat) ? 'attestation' : 'certificat') + ' sur WhatsApp.</li></ol>';
    montrer(h, 'accueil');
  }

  function vueModule(i) {
    var m = F.modules[i], c = contenu(m);
    var tete = '<div class="app-tete"><p class="petit secondaire" style="margin:0">Module ' + (i + 1) + ' sur ' + N + (m.gratuit ? ' <span class="badge gratuit">Gratuit</span>' : '') + '</p><h1>' + esc(m.titre) + '</h1><p class="secondaire" style="margin:0">' + duree(m.duree_min) + ' environ. ' + esc(m.resume) + '</p></div>';
    if (!c) { cible = 'm' + i; return montrer(tete + porte('Ce module est réservé aux inscrits') + '<div class="app-pied"><button class="btn b2" type="button" data-aller="m0">Revenir au module 1 gratuit</button></div>', 'm' + i); }
    var h = tete;
    c.sections.forEach(function (s) { h += '<section class="app-section prose"><h2>' + esc(s.titre) + '</h2>' + s.html + '</section>'; });
    h += '<section class="exercice prose"><h2>' + svg(I.crayon, 22) + '<span>Exercice pratique : ' + esc(c.exercice.titre) + '</span></h2>' + c.exercice.html + '</section>';
    h += '<section class="points-cles"><h2>À retenir</h2><ul class="liste-coches">' + c.points_cles.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></section>';
    h += '<section><h2 style="font-size:1.3rem">Quiz du module</h2>' + (etat.quiz[m.id] ? '<p class="message succes">Quiz déjà validé : ' + etat.quiz[m.id].score + ' sur ' + etat.quiz[m.id].total + '. Vous pouvez le refaire pour réviser.</p>' : '<p class="secondaire">' + c.quiz.length + ' questions. Répondez à toutes, puis validez pour voir la correction.</p>') +
      '<form data-quiz data-module="' + i + '">' + questions(c.quiz, 'q') + '<div data-quiz-msg aria-live="polite"></div><button class="btn" type="submit">Valider mes réponses</button></form></section>';
    h += '<div class="app-pied">' + (i > 0 ? '<button class="btn b2" type="button" data-aller="m' + (i - 1) + '">Module précédent</button>' : '<span></span>') +
      (i < N - 1 ? '<button class="btn b2" type="button" data-aller="m' + (i + 1) + '">Module suivant</button>' : '<button class="btn b2" type="button" data-aller="examen">Évaluation finale</button>') + '</div>';
    montrer(h, 'm' + i);
  }

  function questions(liste, prefixe) {
    return liste.map(function (q, k) {
      return '<fieldset class="question" data-q="' + k + '"><legend>' + (k + 1) + '. ' + esc(q.q) + '</legend><div>' +
        q.choix.map(function (ch, j) { return '<label class="choix"><input type="radio" name="' + prefixe + k + '" value="' + j + '"><span>' + esc(ch) + '</span></label>'; }).join('') +
        '</div><div data-explication></div></fieldset>';
    }).join('');
  }
  function reponses(f, n, prefixe) { var r = []; for (var k = 0; k < n; k++) { var x = f.querySelector('input[name="' + prefixe + k + '"]:checked'); r.push(x ? parseInt(x.value, 10) : -1); } return r; }

  function corrigerQuiz(f) {
    var i = parseInt(f.getAttribute('data-module'), 10), m = F.modules[i], quiz = contenu(m).quiz, msg = f.querySelector('[data-quiz-msg]');
    var r = reponses(f, quiz.length, 'q'), manque = r.filter(function (x) { return x < 0; }).length;
    if (manque) { msg.innerHTML = '<p class="message erreur">Il reste ' + manque + ' question' + (manque > 1 ? 's' : '') + ' sans réponse. Répondez à toutes les questions pour voir la correction.</p>'; return; }
    var score = 0;
    quiz.forEach(function (q, k) {
      var fs = f.querySelector('[data-q="' + k + '"]'), labels = fs.querySelectorAll('.choix'), ok = r[k] === q.bonne;
      if (ok) score++;
      for (var j = 0; j < labels.length; j++) { labels[j].classList.remove('juste', 'faux'); labels[j].querySelector('input').disabled = true; }
      labels[q.bonne].classList.add('juste'); if (!ok) labels[r[k]].classList.add('faux');
      fs.querySelector('[data-explication]').innerHTML = '<p class="explication"><b class="' + (ok ? 'ok' : 'non') + '">' + (ok ? 'Bonne réponse.' : 'Réponse inexacte. La bonne réponse : ' + esc(q.choix[q.bonne]) + '.') + '</b> ' + esc(q.explication) + '</p>';
    });
    etat.quiz[m.id] = { score: score, total: quiz.length }; sauver(); majPlan('m' + i);
    var suite = i < N - 1
      ? (contenu(F.modules[i + 1]) ? '<button class="btn" type="button" data-aller="m' + (i + 1) + '">Passer au module ' + (i + 2) + '</button>' : '<button class="btn" type="button" data-aller="m' + (i + 1) + '">Débloquer le module ' + (i + 2) + '</button>')
      : '<button class="btn" type="button" data-aller="examen">Passer à l’évaluation finale</button>';
    msg.innerHTML = '<div class="message succes"><p><strong>Quiz validé : ' + score + ' bonne' + (score > 1 ? 's' : '') + ' réponse' + (score > 1 ? 's' : '') + ' sur ' + quiz.length + '.</strong> Relisez les explications ci-dessus, puis continuez.</p><div class="actions" style="margin-top:8px">' + suite + '<button class="btn b2" type="button" data-refaire="' + i + '">Refaire le quiz</button></div></div>';
    f.querySelector('button[type=submit]').hidden = true;
  }
  vue.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-refaire]'); if (b) { vueModule(parseInt(b.getAttribute('data-refaire'), 10)); var q = vue.querySelector('[data-quiz]'); if (q) q.scrollIntoView(); return; }
    if (ev.target.closest('[data-commencer]')) { lancerExamen(); return; }
    var w = ev.target.closest('[data-wa]');
    if (w && !w.getAttribute('href')) { ev.preventDefault(); var mm = vue.querySelector('[data-nom-msg]'); if (mm) mm.innerHTML = '<p class="message erreur">Écrivez d’abord votre nom complet, tel qu’il doit apparaître sur le certificat.</p>'; var n = vue.querySelector('[data-nom] input'); if (n) n.focus(); }
  });

  /* ----- évaluation finale ----- */
  var tirage = null, echeance = 0, confirmeIncomplet = false;
  function vueExamen() {
    var tete = '<div class="app-tete"><p class="petit secondaire" style="margin:0">Dernière étape</p><h1>Évaluation finale</h1><p class="secondaire" style="margin:0">' + F.examen.nb_questions + ' questions tirées au hasard, ' + F.examen.duree_min + ' minutes, ' + F.examen.seuil + ' % de bonnes réponses pour réussir.</p></div>';
    if (!secret) { cible = 'examen'; return montrer(tete + porte('L’évaluation finale est réservée aux inscrits'), 'examen'); }
    if (reussi()) return montrer(tete + blocResultat(null), 'examen'), brancherNom();
    if (!tousQuizFaits()) {
      var manque = F.modules.map(function (m, i) { return quizFait(m) ? '' : '<li><button class="app-lien" type="button" data-aller="m' + i + '"><span class="etat" aria-hidden="true">' + (i + 1) + '</span><span>' + esc(m.titre) + '</span><small>Quiz à valider</small></button></li>'; }).join('');
      return montrer(tete + '<p class="message">L’évaluation s’ouvre quand le quiz de chaque module est validé. Il vous reste :</p><ol style="list-style:none;padding:0">' + manque + '</ol>', 'examen');
    }
    var avant = etat.examen ? '<p class="message">Dernière tentative : ' + etat.examen.score + ' %. Révisez les modules concernés, puis réessayez.</p>' : '';
    montrer(tete + avant + '<ul><li>Installez-vous au calme, avec une connexion stable.</li><li>Le chronomètre démarre dès que vous cliquez sur le bouton. À la fin du temps, vos réponses sont envoyées automatiquement.</li><li>Si vous quittez la page pendant l’évaluation, la tentative est abandonnée.</li><li>En cas d’échec, vous voyez la correction de vos erreurs et vous pouvez recommencer.</li></ul><div class="actions"><button class="btn" type="button" data-commencer>Commencer l’évaluation</button></div>', 'examen');
  }
  function melanger(t) {
    var a = t.slice(), al = new Uint32Array(a.length);
    try { crypto.getRandomValues(al); } catch (e) { for (var k = 0; k < al.length; k++) al[k] = Math.floor(Math.random() * 4294967296); }
    for (var i = a.length - 1; i > 0; i--) { var j = al[i] % (i + 1), x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
  }
  function lancerExamen() {
    tirage = melanger(secret.banque).slice(0, F.examen.nb_questions); confirmeIncomplet = false;
    echeance = Date.now() + F.examen.duree_min * 60000;
    montrer('<div class="chrono" role="timer" aria-label="Temps restant"><span>' + svg(I.chrono, 20) + ' Temps restant</span><b data-temps></b></div><h1 class="sr">Évaluation finale en cours</h1><form data-examen>' + questions(tirage, 'e') + '<div data-examen-msg aria-live="polite"></div><button class="btn" type="submit">Terminer et voir mon résultat</button></form>', 'examen');
    var aff = vue.querySelector('[data-temps]'), barre = vue.querySelector('.chrono');
    function tic() {
      var r = Math.max(0, Math.round((echeance - Date.now()) / 1000)), mn = Math.floor(r / 60), s = r % 60;
      aff.textContent = (mn < 10 ? '0' : '') + mn + ':' + (s < 10 ? '0' : '') + s;
      barre.classList.toggle('presse', r <= 120);
      if (r <= 0) { var f = vue.querySelector('[data-examen]'); if (f) terminerExamen(f, true); }
    }
    tic(); minuteur = setInterval(tic, 1000);
  }
  function b32(buf, n) { var A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = ''; for (var i = 0; i < n; i++) s += A[buf[i] % 32]; return s; }
  function terminerExamen(f, force) {
    var r = reponses(f, tirage.length, 'e'), manque = r.filter(function (x) { return x < 0; }).length, msg = f.querySelector('[data-examen-msg]');
    if (manque && !force && !confirmeIncomplet) {
      confirmeIncomplet = true;
      msg.innerHTML = '<p class="message erreur">Il reste ' + manque + ' question' + (manque > 1 ? 's' : '') + ' sans réponse. Complétez vos réponses, ou cliquez de nouveau sur le bouton pour terminer quand même.</p>'; return;
    }
    if (minuteur) { clearInterval(minuteur); minuteur = null; }
    var bonnes = 0, erreurs = [];
    tirage.forEach(function (q, k) { if (r[k] === q.bonne) bonnes++; else erreurs.push({ q: q.q, donnee: r[k] < 0 ? 'Sans réponse' : q.choix[r[k]], bonne: q.choix[q.bonne], explication: q.explication }); });
    var score = Math.round(bonnes / tirage.length * 100), ok = bonnes / tirage.length * 100 >= F.examen.seuil;
    var date = new Date(), iso = date.getFullYear() + '-' + ('0' + (date.getMonth() + 1)).slice(-2) + '-' + ('0' + date.getDate()).slice(-2);
    var al = new Uint8Array(6); try { crypto.getRandomValues(al); } catch (e) { for (var k = 0; k < 6; k++) al[k] = Math.floor(Math.random() * 256); }
    var alea = b32(al, 6);
    function finir(tentative) {
      etat.examen = { score: score, bonnes: bonnes, total: tirage.length, date: iso, tentative: tentative, reussi: ok, nom: (etat.examen && etat.examen.nom) || '' };
      sauver();
      montrer('<div class="app-tete"><p class="petit secondaire" style="margin:0">Dernière étape</p><h1>Évaluation finale</h1></div>' + blocResultat(erreurs), 'examen');
      brancherNom();
    }
    // Identifiant de tentative : partie aléatoire + empreinte liée au code, au score et à la date (contrôlable par le formateur)
    try {
      crypto.subtle.digest('SHA-256', new TextEncoder().encode([code, F.id, score, iso, alea].join('|'))).then(function (h) { finir(alea + '-' + b32(new Uint8Array(h), 4)); }, function () { finir(alea + '-0000'); });
    } catch (e) { finir(alea + '-0000'); }
  }
  function corrections(erreurs) {
    if (!erreurs || !erreurs.length) return '';
    return '<h2 style="font-size:1.2rem">Correction de vos erreurs (' + erreurs.length + ')</h2>' + erreurs.map(function (e) {
      return '<div class="question"><p style="font-weight:500;margin-bottom:8px">' + esc(e.q) + '</p><p class="choix faux" style="cursor:default">Votre réponse : ' + esc(e.donnee) + '</p><p class="choix juste" style="cursor:default">Bonne réponse : ' + esc(e.bonne) + '</p><p class="explication">' + esc(e.explication) + '</p></div>';
    }).join('');
  }
  function messageCertificat(nom) {
    var x = etat.examen;
    return 'Bonjour Dr BAKOUAN, j’ai réussi l’évaluation finale et je demande mon ' + (/attestation/i.test(F.certificat) ? 'attestation' : 'certificat') + '.\n' +
      'Nom pour le certificat : ' + nom + '\nFormation : ' + F.titre + '\nScore : ' + x.score + ' %\nDate : ' + x.date + '\nIdentifiant de tentative : ' + x.tentative;
  }
  function blocResultat(erreurs) {
    var x = etat.examen, doc = /attestation/i.test(F.certificat) ? 'attestation' : 'certificat';
    if (x.reussi) {
      return '<div class="resultat reussi"><p class="score">' + x.score + ' %</p><h2 style="margin-top:8px">Félicitations, vous avez réussi l’évaluation</h2><p>' + x.bonnes + ' bonnes réponses sur ' + x.total + ', le ' + x.date.split('-').reverse().join('/') + '. Identifiant de tentative : <strong>' + esc(x.tentative) + '</strong>.</p></div>' +
        '<h2 style="font-size:1.2rem">Demander mon ' + doc + '</h2><p>Écrivez votre nom complet, exactement comme il doit apparaître sur le document. Le bouton ouvre WhatsApp avec un message prêt à envoyer.</p>' +
        '<form data-nom><label class="champ"><span>Nom et prénom(s) pour le ' + doc + '</span><input type="text" name="nom" autocomplete="name" maxlength="80" value="' + esc(x.nom || '') + '"></label></form>' +
        '<div data-nom-msg aria-live="polite"></div>' +
        '<div class="actions" style="margin-top:0"><a class="btn" data-wa target="_blank" rel="noopener" role="button">' + svg(I.whatsapp, 20) + 'Demander mon ' + doc + ' sur WhatsApp</a></div>' +
        '<p class="petit secondaire" style="margin-top:14px">Si le bouton ne s’ouvre pas, envoyez ces informations au ' + esc(F.telephone) + ' : votre nom, la formation, votre score (' + x.score + ' %), la date (' + x.date + ') et l’identifiant ' + esc(x.tentative) + '. Vous recevez le document en général sous 24 à 48 heures.</p>' +
        corrections(erreurs);
    }
    return '<div class="resultat echec"><p class="score">' + x.score + ' %</p><h2 style="margin-top:8px">Évaluation non réussie cette fois</h2><p>' + x.bonnes + ' bonnes réponses sur ' + x.total + '. Il faut ' + F.examen.seuil + ' % pour réussir. Relisez la correction ci-dessous et les modules concernés, puis réessayez : les questions seront tirées de nouveau au hasard.</p><div class="actions" style="margin-top:8px"><button class="btn" type="button" data-commencer>Nouvelle tentative</button><button class="btn b2" type="button" data-aller="accueil">Revoir les modules</button></div></div>' + corrections(erreurs);
  }
  function brancherNom() {
    var f = vue.querySelector('[data-nom]'), a = vue.querySelector('[data-wa]'); if (!f || !a) return;
    function maj() {
      var nom = f.nom.value.replace(/\s+/g, ' ').trim();
      if (nom.length >= 3) { a.setAttribute('href', wa(messageCertificat(nom))); a.removeAttribute('aria-disabled'); var mm = vue.querySelector('[data-nom-msg]'); if (mm) mm.innerHTML = ''; }
      else { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); }
      if (etat.examen) { etat.examen.nom = nom; sauver(); }
    }
    f.nom.addEventListener('input', maj); maj();
  }

  /* ----- démarrage ----- */
  if (window.matchMedia && !window.matchMedia('(min-width: 980px)').matches) detailsPlan.removeAttribute('open');
  function demarrer() {
    var v = lire('vue');
    if (v && v !== 'accueil' && v !== 'examen') aller(v); else if (v === 'examen' && secret) vueExamen(); else vueAccueil();
  }
  var memo = lire('code');
  if (memo) dechiffrer(memo).then(function (s) { secret = s; code = normaliser(memo); demarrer(); }, function () { effacer('code'); demarrer(); });
  else demarrer();
})();
