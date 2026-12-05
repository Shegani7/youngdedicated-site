/* Kandidaat kiest een gespreksmoment met één tik. Geen account nodig.
   Link: /gesprek/?k=<token>. Openen bevestigt niets: alleen een tik op de knop (mailscanners volgen links). */
(function () {
  'use strict';
  var SB_URL = 'https://spcnezlzxaqnjexuzeck.supabase.co';
  var SB_KEY = 'sb_publishable_1-tmttt2Tgvn59t8i6ZSJw_0tPoK8iF';
  var A = window.YD_AGENDA;
  var LOGO = '<img class="v__logo" src="/assets/email/youngdedicated-logo.png" alt="YoungDedicated" width="127" height="26">';
  var v = document.getElementById('v');
  var q = new URLSearchParams(location.search);
  var token = (q.get('k') || '').trim();
  var test = /^test$/i.test(token);
  var sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false } }) : null;
  var S = { info: null, pick: null, mode: null };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function show(h) { v.innerHTML = h; window.scrollTo(0, 0); }
  function closed(msg, sub) { show(LOGO + '<div class="done"><h1>' + msg + '</h1><p class="sub">' + (sub || 'Vragen? Mail team@youngdedicated.nl.') + '</p></div>'); }
  function hook(kind) { if (test) return; try { fetch(A.HOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token, kind: kind }), keepalive: true }); } catch (e) {} }
  function future(s) { return (s || []).filter(function (x) { return new Date(x) > new Date(); }); }
  function wie() { return S.info.werkgever ? esc(S.info.werkgever) + ' van ' + esc(S.info.organisatie) : esc(S.info.organisatie); }
  function waar() { var i = S.info; return i.soort === 'op_locatie' ? (i.locatie || 'Op locatie') : i.soort === 'bellen' ? 'Je wordt gebeld' + (i.locatie ? ' (' + i.locatie + ')' : '') : (i.locatie || 'Videobellen, link volgt'); }
  function cal() {
    var i = S.info;
    return { start: i.starts_at, duur: i.duur_min, titel: 'Gesprek ' + i.organisatie + ' (' + (i.vacature || 'sollicitatie') + ')', locatie: i.soort === 'op_locatie' || i.soort === 'video' ? i.locatie : '',
      tekst: 'Kennismaking voor ' + (i.vacature || 'de vacature') + ' bij ' + i.organisatie + '. ' + A.SOORT[i.soort] + '.\nVerzetten of afzeggen: ' + location.origin + '/gesprek/?k=' + token, uid: token, bestand: 'gesprek-' + (i.organisatie || '').toLowerCase().replace(/[^a-z0-9]+/g, '-') };
  }
  function facts(withWhen) {
    var i = S.info;
    return '<dl class="facts">' + (withWhen ? '<div><dt>Wanneer</dt><dd>' + esc(A.when(i.starts_at)) + '</dd></div>' : '') +
      '<div><dt>Hoe</dt><dd>' + esc(A.SOORT[i.soort] || '') + '</dd></div><div><dt>Waar</dt><dd>' + esc(waar()) + '</dd></div>' +
      '<div><dt>Duur</dt><dd>' + i.duur_min + ' minuten</dd></div><div><dt>Met</dt><dd>' + wie() + '</dd></div></dl>';
  }

  function viewKies() {
    var i = S.info, f = i.first_name ? ' ' + esc(i.first_name) : '', sl = future(i.slots);
    if (!sl.length) return viewAnder(true);
    show(LOGO + '<h1>Hoi' + f + '. <em>' + esc(i.organisatie) + '</em> wil je spreken.</h1>' +
      '<p class="sub">Over je sollicitatie als ' + esc(i.vacature || 'medewerker') + '. Kies wat jou past.</p>' +
      (i.bericht ? '<div class="note">' + esc(i.bericht) + '</div>' : '') +
      '<div class="slots">' + sl.map(function (s) { return '<button class="slot" data-slot="' + s + '" aria-pressed="' + (S.pick === s) + '"><span><b>' + esc(A.when(s)) + '</b><span>' + i.duur_min + ' minuten</span></span><i></i></button>'; }).join('') + '</div>' +
      facts(false) +
      '<button class="btn btn--green" data-go="bevestig"' + (S.pick ? '' : ' disabled') + '>' + (S.pick ? 'Bevestig ' + esc(A.when(S.pick, true)) : 'Kies een moment') + '</button>' +
      '<button class="link" data-go="ander">Geen van deze momenten past</button>');
  }
  function viewAnder(geen) {
    show(LOGO + '<h1>' + (geen ? 'Die momenten zijn voorbij.' : 'Ander moment?') + '</h1>' +
      '<p class="sub">Laat weten wanneer het jou wel past. ' + esc(S.info.organisatie) + ' stuurt je nieuwe momenten.</p>' +
      '<textarea id="txt" placeholder="Bijvoorbeeld: doordeweeks na 16:00, of dinsdag de hele dag"></textarea>' +
      '<button class="btn" data-go="stuur-ander">Verstuur</button>' + (geen ? '' : '<button class="link" data-go="terug">Terug</button>'));
  }
  function viewAfzeggen() {
    show(LOGO + '<h1>Lukt het niet?</h1><p class="sub">Geen probleem. Kies wat je wilt.</p>' +
      '<textarea id="txt" placeholder="Laat kort weten waarom of wanneer het wel kan (mag je overslaan)"></textarea>' +
      '<button class="btn" data-go="stuur-ander">Ander moment vragen</button><button class="btn btn--ghost" data-go="stuur-af">Afzeggen, ik heb geen interesse meer</button>' +
      '<button class="link" data-go="terug">Terug</button>');
  }
  function viewStaat(nieuw) {
    show(LOGO + (nieuw ? '<div class="ok-mark" aria-hidden="true">✓</div>' : '') + '<h1>' + (nieuw ? 'Staat erin.' : 'Je gesprek') + '</h1>' +
      '<p class="sub">' + (nieuw ? 'Je krijgt ook een bevestiging per mail. De dag ervoor sturen we een herinnering.' : 'Tot dan.') + '</p>' +
      facts(true) + '<div class="cal"><button class="btn" data-go="ics">Zet in agenda</button><a class="btn btn--ghost" href="' + esc(A.google(cal())) + '" target="_blank" rel="noopener">Google Agenda</a></div>' +
      '<button class="link" data-go="afzeggen">Lukt het toch niet?</button>');
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-slot],[data-go]'); if (!t) return;
    if (t.dataset.slot) { S.pick = t.dataset.slot; return viewKies(); }
    var g = t.dataset.go;
    if (g === 'ander') return viewAnder(false);
    if (g === 'afzeggen') return viewAfzeggen();
    if (g === 'terug') return S.info.status === 'bevestigd' ? viewStaat(false) : viewKies();
    if (g === 'ics') return A.download(cal());
    if (g === 'bevestig' && S.pick) {
      t.disabled = true; t.textContent = 'Even bevestigen...';
      var p = test ? Promise.resolve({ data: 'bevestigd' }) : sb.rpc('gesprek_kies', { t: token, p_slot: S.pick });
      return p.then(function (r) {
        if (r.error) { closed('Dat moment is niet meer beschikbaar.', 'Vraag een ander moment aan via dezelfde link.'); return; }
        S.info.status = 'bevestigd'; S.info.starts_at = S.pick; hook('bevestiging'); viewStaat(true);
      }, function () { closed('Er ging iets mis.', 'Probeer het zo opnieuw.'); });
    }
    if (g === 'stuur-ander' || g === 'stuur-af') {
      var soort = g === 'stuur-af' ? 'afgezegd' : 'ander_moment', txt = (document.getElementById('txt') || {}).value || '';
      t.disabled = true;
      var p2 = test ? Promise.resolve({ data: soort }) : sb.rpc('gesprek_reactie', { t: token, p_soort: soort, p_tekst: txt });
      return p2.then(function (r) {
        if (r.error) return closed('Er ging iets mis.', 'Probeer het zo opnieuw.');
        hook('reactie');
        closed(soort === 'afgezegd' ? 'Afgezegd. Bedankt voor je eerlijkheid.' : 'Doorgegeven.', soort === 'afgezegd' ? 'Succes met je zoektocht.' : esc(S.info.organisatie) + ' stuurt je nieuwe momenten.');
      });
    }
  });

  function start(d) {
    S.info = d;
    if (d.status === 'bevestigd') return new Date(d.starts_at) < new Date() ? closed('Dit gesprek is geweest.', 'Je hoort van ' + esc(d.organisatie) + ' hoe het verder gaat.') : viewStaat(false);
    if (d.status === 'aangeboden') { var s = q.get('s'); if (s != null && future(d.slots)[+s]) S.pick = future(d.slots)[+s]; return viewKies(); }
    if (d.status === 'ander_moment') return closed('Je vroeg om een ander moment.', esc(d.organisatie) + ' stuurt je nieuwe momenten.');
    if (d.status === 'afgezegd') return closed('Je hebt dit gesprek afgezegd.');
    if (d.status === 'vervangen') return closed('Je hebt nieuwe momenten gekregen.', 'Kijk in je mail voor de nieuwste uitnodiging.');
    return closed('Dit gesprek gaat niet door.', 'Je hoort van ' + esc(d.organisatie) + ' hoe het verder gaat.');
  }

  if (test) {
    var t1 = new Date(); t1.setDate(t1.getDate() + 2); t1.setHours(10, 0, 0, 0); var t2 = new Date(t1); t2.setHours(14);
    return start({ first_name: 'Test', vacature: 'Servicemonteur', organisatie: 'Voorbeeld Installatie', slots: [t1.toISOString(), t2.toISOString()], duur_min: 45, soort: 'op_locatie', locatie: 'Industrieweg 1, Utrecht', bericht: 'Neem gerust je rijbewijs mee.', status: 'aangeboden', werkgever: 'Sanne' });
  }
  if (!/^[0-9a-f-]{36}$/i.test(token) || !sb) return closed('Deze link klopt niet.');
  sb.rpc('gesprek_info', { t: token }).then(function (r) {
    var d = r.data && r.data[0];
    if (r.error || !d) return closed('Deze link klopt niet of is verlopen.');
    start(d);
  }, function () { closed('Er ging iets mis.', 'Probeer het later opnieuw.'); });
})();
