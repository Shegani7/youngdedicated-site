/* Keurmerk en werkgeversscore op de vacaturepagina (7 dec 2026).
   Gemeten door YoungDedicated op echte sollicitaties, in werktijd. Verdiend, nooit te koop.
   Toont pas iets vanaf 5 gemeten sollicitanten en alleen als er iets goeds te melden is. */
(function () {
  var el = document.querySelector('[data-yd-keurmerk]'); if (!el || !window.fetch) return;
  var URL = 'https://spcnezlzxaqnjexuzeck.supabase.co/rest/v1/rpc/werkgever_keurmerk', KEY = 'sb_publishable_1-tmttt2Tgvn59t8i6ZSJw_0tPoK8iF';
  fetch(URL, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_key: el.getAttribute('data-yd-keurmerk') }) })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (k) {
      if (!k || !k.gemeten) return;
      var items = [];
      if (k.topwerkgever) items.push(['Topwerkgever', 'Snel, eerlijk en mensen blijven']);
      if (k.belt_binnen_uur) items.push(['Belt binnen een uur', k.pct_binnen_uur + '% van de sollicitanten']);
      else if (k.pct_binnen_uur >= 50) items.push(['Belt snel', k.pct_binnen_uur + '% binnen een uur gebeld']);
      if (k.pct_antwoord >= 90) items.push(['Iedereen krijgt antwoord', k.pct_antwoord + '% hoort binnen 2 dagen iets']);
      if (!items.length) return;
      var css = 'display:inline-flex;flex-direction:column;gap:2px;margin:0 8px 8px 0;padding:8px 12px;border-radius:10px;background:#111;color:#fff;font:600 13px/1.3 Montserrat,Helvetica,Arial,sans-serif;border-left:4px solid #d1b75c';
      el.innerHTML = items.map(function (i) { return '<span style="' + css + '"><b style="color:#d1b75c;font-weight:800">&#10003; ' + i[0] + '</b><span style="color:#d9d7d0;font-size:12px">' + i[1] + '</span></span>'; }).join('') +
        '<p style="margin:4px 0 0;font-size:11px;opacity:.75">Gemeten door YoungDedicated over ' + k.n + ' sollicitanten. Niet te koop, alleen te verdienen.</p>';
      el.hidden = false;
    }).catch(function () {});
})();
