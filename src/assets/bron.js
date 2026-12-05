/* Bron van bezoekers en sollicitaties (5 dec 2026).
   Onthoudt per browsersessie waar iemand vandaan kwam (utm, gclid, fbclid, verwijzer) en zet dat
   in de verborgen velden van elk sollicitatieformulier. Bij verzenden: conversie naar Meta en Google
   (alleen als die door cookietoestemming geladen zijn) met een event_id, zodat de server-kant
   (Conversions API) dezelfde sollicitatie niet dubbel telt. */
(function () {
  var KEY = 'yd_bron', ss;
  try { ss = window.sessionStorage; } catch (e) { ss = null; }
  var q = new URLSearchParams(location.search);
  var get = function () { try { return JSON.parse((ss && ss.getItem(KEY)) || '{}'); } catch (e) { return {}; } };
  var b = get();
  var nieuw = ['utm_source', 'utm_medium', 'utm_campaign', 'gclid', 'fbclid'].some(function (k) { return q.get(k); });
  if (nieuw || !b.landingspagina) {
    var ref = document.referrer && document.referrer.indexOf(location.host) === -1 ? document.referrer : '';
    b = {
      utm_source: q.get('utm_source') || '', utm_medium: q.get('utm_medium') || '', utm_campaign: q.get('utm_campaign') || '',
      gclid: q.get('gclid') || q.get('gbraid') || q.get('wbraid') || '', fbclid: q.get('fbclid') || '',
      verwijzer: ref.slice(0, 300), landingspagina: (location.pathname + location.search).slice(0, 300)
    };
    try { ss && ss.setItem(KEY, JSON.stringify(b)); } catch (e) {}
  }
  var uid = function () { return 'yd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); };
  document.querySelectorAll('form').forEach(function (f) {
    var fn = f.querySelector('input[name="form-name"]');
    if (!fn || fn.value.indexOf('sollicitatie-') !== 0) return;
    Object.keys(b).forEach(function (k) { var i = f.querySelector('input[data-bron="' + k + '"]'); if (i) i.value = b[k]; });
    var eid = f.querySelector('input[data-bron="event_id"]');
    if (eid && !eid.value) eid.value = uid();
    f.addEventListener('submit', function () {
      var vac = fn.value.replace('sollicitatie-', ''), id = eid ? eid.value : uid();
      try { if (window.fbq) window.fbq('track', 'SubmitApplication', { content_name: vac }, { eventID: id }); } catch (e) {}
      try { window.dataLayer = window.dataLayer || []; window.dataLayer.push({ event: 'sollicitatie', vacature: vac, bron: b.utm_source || (b.gclid ? 'google_ads' : b.fbclid ? 'meta' : 'direct'), event_id: id }); } catch (e) {}
      try { if (window.gtag) window.gtag('event', 'sollicitatie', { vacature: vac, transaction_id: id }); } catch (e) {}
    });
  });
})();
