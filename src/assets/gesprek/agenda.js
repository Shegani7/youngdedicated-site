/* Agenda-hulp voor portaal en kandidaatpagina: .ics-bestand en Google Agenda-link. */
(function () {
  function z(n) { return (n < 10 ? '0' : '') + n; }
  function utc(d) { return d.getUTCFullYear() + z(d.getUTCMonth() + 1) + z(d.getUTCDate()) + 'T' + z(d.getUTCHours()) + z(d.getUTCMinutes()) + '00Z'; }
  function txt(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1'); }
  function ics(o) {
    var s = new Date(o.start), e = new Date(s.getTime() + (o.duur || 45) * 6e4);
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//YoungDedicated//Gesprek//NL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
      'UID:' + (o.uid || utc(s)) + '@youngdedicated.nl', 'DTSTAMP:' + utc(new Date()), 'DTSTART:' + utc(s), 'DTEND:' + utc(e),
      'SUMMARY:' + txt(o.titel), 'DESCRIPTION:' + txt(o.tekst), o.locatie ? 'LOCATION:' + txt(o.locatie) : '',
      'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:' + txt(o.titel), 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
  }
  function download(o) {
    var b = new Blob([ics(o)], { type: 'text/calendar;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = (o.bestand || 'gesprek') + '.ics'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function google(o) {
    var s = new Date(o.start), e = new Date(s.getTime() + (o.duur || 45) * 6e4);
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(o.titel) + '&dates=' + utc(s) + '/' + utc(e) +
      '&details=' + encodeURIComponent(o.tekst || '') + (o.locatie ? '&location=' + encodeURIComponent(o.locatie) : '');
  }
  function when(iso, kort) {
    var d = new Date(iso);
    var s = d.toLocaleDateString('nl-NL', kort ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' }) + ' om ' + d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  var SOORT = { op_locatie: 'Op locatie', bellen: 'Telefonisch', video: 'Videobellen' };
  window.YD_AGENDA = { ics: ics, download: download, google: google, when: when, SOORT: SOORT, HOOK: 'https://shegani.app.n8n.cloud/webhook/yd-gesprek' };
})();
