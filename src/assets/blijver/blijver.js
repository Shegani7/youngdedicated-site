/* Blijverscheck: de nieuwe collega zegt in 30 seconden hoe het gaat. Geen account nodig.
   Link: /blijver/?k=<token> (k=test = voorbeeld). Werkgever ziet alleen het signaal, nooit de antwoorden. */
(function () {
  'use strict';
  var SB_URL = 'https://spcnezlzxaqnjexuzeck.supabase.co';
  var SB_KEY = 'sb_publishable_1-tmttt2Tgvn59t8i6ZSJw_0tPoK8iF';
  var LOGO = '<img class="v__logo" src="/assets/email/youngdedicated-logo.png" alt="YoungDedicated" width="127" height="26">';
  var MOMENT = { '1w': 'je eerste week', '1m': 'je eerste maand', '3m': 'drie maanden', '6m': 'een half jaar' };
  var v = document.getElementById('v');
  var token = (new URLSearchParams(location.search).get('k') || '').trim();
  var test = /^test$/i.test(token);
  var sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false } }) : null;
  var S = { info: null, a: {} };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function show(h) { v.innerHTML = h; }
  function closed(msg, sub) { show(LOGO + '<div class="done"><h1>' + msg + '</h1><p class="sub">' + (sub || 'Vragen? Mail team@youngdedicated.nl.') + '</p></div>'); window.scrollTo(0, 0); }
  function vragen() {
    var org = esc(S.info.organisatie || 'je werkgever'), Q = [
      ['cijfer', 'Hoe bevalt het werk bij ' + org + '?', [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']]],
      ['reistijd', 'Is de reistijd te doen?', [['prima', 'Prima'], ['te_lang', 'Te lang']]],
      ['afspraken', 'Klopt wat er is afgesproken? Salaris, uren, bus.', [['ja', 'Ja'], ['nee', 'Niet helemaal']]],
      ['begeleiding', 'Krijg je genoeg uitleg en hulp?', [['ja', 'Ja'], ['nee', 'Te weinig']]],
      ['spullen', 'Heb je de spullen die je nodig hebt?', [['ja', 'Ja'], ['nee', 'Nog niet']]]
    ];
    if (S.info.moment !== '1w') Q.push(['werk', 'Is het werk wat je verwachtte?', [['ja', 'Ja'], ['anders', 'Anders dan gedacht']]]);
    Q.push(['blijven', 'Zie je jezelf hier over een jaar nog werken?', [['ja', 'Ja'], ['twijfel', 'Ik twijfel']]]);
    return Q;
  }
  function view() {
    var i = S.info, Q = vragen(), klaar = Q.every(function (q) { return S.a[q[0]]; });
    show(LOGO + '<h1>Hoi' + (i.voornaam ? ' ' + esc(i.voornaam) : '') + '. Hoe gaat het na ' + (MOMENT[i.moment] || 'je start') + '?</h1>' +
      '<p class="sub">Zeven tikken, dertig seconden. Zo zorgen we dat het blijft kloppen.</p>' +
      '<p class="privacy"><b>Je werkgever ziet je antwoorden niet.</b> Alleen of het goed gaat of dat er aandacht nodig is. Wat je hieronder typt, leest alleen YoungDedicated.</p>' +
      Q.map(function (q) {
        return '<div class="bq"><p class="bq__t">' + q[1] + '</p><div class="bq__o' + (q[2].length === 5 ? ' bq__o--5' : '') + '" role="group" aria-label="' + esc(q[1]) + '">' +
          q[2].map(function (o) { return '<button data-q="' + q[0] + '" data-v="' + o[0] + '" aria-pressed="' + (S.a[q[0]] === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
          (q[0] === 'cijfer' ? '<div class="bq__s"><span>Slecht</span><span>Top</span></div>' : '') + '</div>';
      }).join('') +
      '<div class="bq"><p class="bq__t">Wil je nog iets kwijt? <span class="hint">(mag je overslaan)</span></p><textarea id="txt" maxlength="1000" placeholder="Alleen YoungDedicated leest dit">' + esc(S.a.tekst || '') + '</textarea></div>' +
      '<button class="btn btn--green" data-go="stuur"' + (klaar ? '' : ' disabled') + '>' + (klaar ? 'Verstuur' : 'Beantwoord alle vragen') + '</button>');
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-q],[data-go]'); if (!t) return;
    var tx = document.getElementById('txt'); if (tx) S.a.tekst = tx.value;
    if (t.dataset.q) { var y = window.scrollY; S.a[t.dataset.q] = t.dataset.v; view(); window.scrollTo(0, y); return; }
    if (t.dataset.go === 'stuur') {
      t.disabled = true; t.textContent = 'Versturen...';
      var p = test ? Promise.resolve({ data: 'goed' }) : sb.rpc('blijver_antwoord', { t: token, a: S.a });
      p.then(function (r) {
        if (r.error) { t.disabled = false; t.textContent = 'Verstuur'; return alert0(r.error.message); }
        closed('Dank je wel.', +S.a.cijfer <= 2 || S.a.blijven === 'twijfel' ? 'We nemen contact met je op. Je werkgever hoort alleen dat er aandacht nodig is, niet wat je zei.' : 'Fijn dat je het laat weten. Over een tijdje vragen we het nog een keer.');
      }, function () { closed('Er ging iets mis.', 'Probeer het zo opnieuw.'); });
    }
  });
  function alert0(m) { var el = document.querySelector('.bq__err'); if (!el) { el = document.createElement('p'); el.className = 'err bq__err'; v.appendChild(el); } el.textContent = m || 'Dat lukte niet.'; }
  function start(d) { S.info = d; if (d.beantwoord) return closed('Je hebt deze al ingevuld.', 'Dank je wel. Over een tijdje vragen we het nog een keer.'); view(); }
  if (test) return start({ voornaam: 'Test', organisatie: 'Voorbeeld Installatie', vacature: 'Servicemonteur', moment: '1m', beantwoord: false });
  if (!/^[0-9a-f-]{36}$/i.test(token) || !sb) return closed('Deze link klopt niet.');
  sb.rpc('blijver_info', { t: token }).then(function (r) {
    if (r.error || !r.data) return closed('Deze link klopt niet of is verlopen.');
    start(r.data);
  }, function () { closed('Er ging iets mis.', 'Probeer het later opnieuw.'); });
})();
