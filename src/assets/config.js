/* Menukaart en bestelflow (5 dec 2026). Prijzen excl. btw, per vacature. */
(function () {
  var PK = {
    gezien:     { naam: 'Gezien',     prijs: 249,  per: 'p/m', extra: null },
    monteurs:   { naam: 'Monteurs',   prijs: 1899, per: '60 dagen', extra: { voorselectie: 399, handtekening: 1050 } },
    doorlopend: { naam: 'Doorlopend', prijs: 799,  per: 'p/m', extra: { voorselectie: 199, handtekening: 495 } }
  };
  /* Oude links (?pakket=basis enz.) blijven werken */
  var OUD = { basis: ['monteurs', 'geen'], versneld: ['monteurs', 'voorselectie'], moeilijk: ['monteurs', 'handtekening'] };
  var BEELD = 3000, BEELD_PM = 250;
  var EXTRA_NAAM = { voorselectie: 'Wij selecteren voor, via WhatsApp', handtekening: 'Tot de handtekening, voorselectie inbegrepen' };
  function eur(v) { return '€' + v.toLocaleString('nl-NL'); }
  window.ydPakketten = PK;

  window.ydPrijs = function (k) {
    var n = Math.max(1, Math.min(20, parseInt(k.aantal, 10) || 1));
    var key = PK[k.pakket] ? k.pakket : 'monteurs', pk = PK[key];
    var ex = pk.extra && pk.extra[k.extra] ? k.extra : 'geen';
    var lines = [], once = 0, month = 0;
    var vac = n + (n > 1 ? ' vacatures' : ' vacature');
    if (key === 'monteurs') { once += n * pk.prijs; lines.push([vac + ', Monteurs à ' + eur(pk.prijs), eur(n * pk.prijs) + ' voor 60 dagen']); }
    else { month += n * pk.prijs; lines.push([vac + ', ' + pk.naam + ' à ' + eur(pk.prijs), eur(n * pk.prijs) + ' p/m']); }
    lines.push(['Bereik', 'inbegrepen']);
    lines.push(['Werkgeverspagina, tekst en advertenties', 'inbegrepen']);
    if (key === 'gezien') lines.push(['Zichtbaarheid, geen kandidaten beloofd', '']);
    if (key === 'monteurs') lines.push(['De afspraak: 3 monteurs in 30 dagen, anders de helft terug', 'inbegrepen']);
    if (ex !== 'geen') {
      var p = pk.extra[ex];
      if (key === 'monteurs') { once += n * p; lines.push([EXTRA_NAAM[ex], '+' + eur(n * p)]); }
      else { month += n * p; lines.push([EXTRA_NAAM[ex], '+' + eur(n * p) + ' p/m']); }
    } else if (key !== 'gezien') lines.push(['Jij bekijkt de reacties en belt zelf', '']);
    if (k.beeld === 'wij') {
      if (key === 'doorlopend') { month += BEELD_PM; lines.push(['Wervende video en foto\'s op locatie, ook voor eigen gebruik', '+' + eur(BEELD_PM) + ' p/m']); }
      else { once += BEELD; lines.push(['Wervende video en foto\'s op locatie, ook voor eigen gebruik', eur(BEELD)]); }
    } else lines.push(['Eigen beeld: jouw foto\'s en video\'s', 'inbegrepen']);
    lines.push(['Aannemen zoveel je wilt', 'geen kosten per aanname']);
    if (k.ontvangst === 'eigen-systeem') lines.push(['Koppeling met je eigen systeem', 'niet inbegrepen']);
    else lines.push([k.ontvangst === 'mailbox' ? 'Sollicitanten in je mailbox' : 'Portaal met eigen inlog', 'inbegrepen']);
    return { n: n, key: key, pk: pk, extra: ex, lines: lines, once: once, month: month, eur: eur };
  };

  window.ydRender = function (r, linesEl, totalsEl) {
    linesEl.innerHTML = r.lines.map(function (l) { return '<li><span>' + l[0] + '</span><span>' + l[1] + '</span></li>'; }).join('');
    var t = '';
    if (r.month) t += '<p><span>Per maand</span><strong>' + r.eur(r.month) + '</strong></p>';
    if (r.once) t += '<p><span>' + (r.key === 'monteurs' ? 'Totaal' : 'Eenmalig') + '</span><strong>' + r.eur(r.once) + '</strong></p>';
    var note = r.key === 'gezien' ? 'Eerste 2 maanden vast, daarna maandelijks opzegbaar.'
      : r.key === 'monteurs' ? 'Geen 3 monteurs in 30 dagen? Dan krijg je de helft van Monteurs terug. Na 60 dagen stopt de vacature vanzelf.'
      : 'Jaarcontract: 12 maanden, ' + r.eur(r.month * 12) + ' per jaar.';
    totalsEl.innerHTML = t + '<p class="wg-summary__note">' + note + '</p>';
  };

  function read(form) {
    var get = function (n) { var el = form.querySelector('[name="' + n + '"]:checked'); return el ? el.value : ''; };
    return { pakket: get('pakket'), extra: get('extra'), aantal: form.querySelector('[name="aantal"]').value, beeld: get('beeld'), ontvangst: get('ontvangst') };
  }
  function sync(form) {
    var k = read(form), pk = PK[k.pakket] || PK.monteurs;
    var wrap = form.querySelector('#extra-wrap');
    if (wrap) {
      wrap.hidden = !pk.extra;
      if (!pk.extra && k.extra !== 'geen') { form.querySelector('[name="extra"][value="geen"]').checked = true; k.extra = 'geen'; }
      form.querySelectorAll('[data-x]').forEach(function (el) {
        if (!pk.extra) return;
        el.textContent = '+' + eur(pk.extra[el.dataset.x]) + (k.pakket === 'doorlopend' ? ' p/m' : '');
      });
    }
    var bp = form.querySelector('[data-beeld]');
    if (bp) bp.textContent = k.pakket === 'doorlopend' ? '+' + eur(BEELD_PM) + ' p/m' : eur(BEELD);
    form.querySelectorAll('.wg-option').forEach(function (o) { o.classList.toggle('is-on', o.querySelector('input').checked); });
    return k;
  }
  function wireQty(root, cb) {
    root.querySelectorAll('[data-step]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = root.querySelector('[name="aantal"]');
        i.value = Math.max(1, Math.min(20, (parseInt(i.value, 10) || 1) + parseInt(b.dataset.step, 10)));
        cb();
      });
    });
  }

  /* Bestelflow */
  var form = document.getElementById('bestelling');
  if (form) {
    var qs = new URLSearchParams(location.search);
    var qp = qs.get('pakket');
    if (OUD[qp]) { qs.set('pakket', OUD[qp][0]); if (!qs.get('extra')) qs.set('extra', OUD[qp][1]); }
    ['pakket', 'extra', 'beeld', 'ontvangst'].forEach(function (n) {
      var v = qs.get(n); if (!v) return;
      var el = form.querySelector('[name="' + n + '"][value="' + v + '"]'); if (el) el.checked = true;
    });
    if (qs.get('aantal')) form.querySelector('[name="aantal"]').value = qs.get('aantal');
    /* Vanuit de vacaturestudio in het portaal: functie, plaats, salaris en waarom alvast invullen. */
    ['functie', 'plaats', 'salaris', 'uren', 'waarom'].forEach(function (n) {
      var v = qs.get(n), el = form.querySelector('[name="' + n + '"]'); if (v && el && !el.value) el.value = v.slice(0, 500);
    });
    var upd = function () {
      var k = sync(form), r = window.ydPrijs(k);
      window.ydRender(r, document.getElementById('lines'), document.getElementById('totals'));
      var sum = 'Pakket: ' + r.pk.naam + ' | Extra: ' + (r.extra === 'geen' ? 'geen' : EXTRA_NAAM[r.extra]) + ' | ' + r.lines.map(function (l) { return l[0] + (l[1] ? ': ' + l[1] : ''); }).join(' | ');
      if (r.month) sum += ' | Per maand: ' + r.eur(r.month);
      if (r.once) sum += ' | ' + (r.key === 'monteurs' ? 'Totaal' : 'Eenmalig') + ': ' + r.eur(r.once);
      form.querySelector('[name="samenvatting"]').value = sum;
      var up = form.querySelector('#upload-wrap'); if (up) up.hidden = k.beeld !== 'eigen';
      var sys = form.querySelector('#systeem-wrap'); if (sys) sys.hidden = k.ontvangst !== 'eigen-systeem';
    };
    form.addEventListener('change', upd); form.addEventListener('input', upd); wireQty(form, upd); upd();

    form.addEventListener('submit', function () {
      var k = read(form), fd = new FormData(form);
      var o = { pakket: k.pakket, extra: k.extra, aantal: k.aantal, beeld: k.beeld,
        bedrijf: fd.get('bedrijf'), kvk: fd.get('kvk'), naam: fd.get('naam'), email: fd.get('email'), functie: fd.get('functie') };
      try { sessionStorage.setItem('ydOrder', JSON.stringify(o)); } catch (e) {}
    });
  }
})();
