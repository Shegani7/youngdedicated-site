/* YoungDedicated portaal: kandidaten, opvolging en resultaten in één scherm. */
(function () {
  'use strict';
  var SB_URL = 'https://spcnezlzxaqnjexuzeck.supabase.co';
  function initials(n) { var d = String(n || '').trim().split(/\s+/).filter(Boolean); return d.length ? (d[0].charAt(0) + (d.length > 1 ? d[d.length - 1].charAt(0) : '')).toUpperCase() : '?'; }
  var SB_KEY = 'sb_publishable_1-tmttt2Tgvn59t8i6ZSJw_0tPoK8iF';
  var LOGO = '/assets/email/youngdedicated-logo.png';
  var STAGES = [
    { key: 'nieuw', label: 'Nieuw' }, { key: 'gebeld', label: 'Gebeld' }, { key: 'gesprek', label: 'Gesprek' },
    { key: 'aangenomen', label: 'Aangenomen' }, { key: 'afgewezen', label: 'Afgewezen' }
  ];
  var STAGE_LABEL = {}; STAGES.forEach(function (s) { STAGE_LABEL[s.key] = s.label; });
  var PACKS = [25000, 50000, 100000];

  var demo = /[?&]demo\b/.test(location.search) || sessionStorage.getItem('yd-demo') === '1';
  var sb = !demo && window.supabase ? window.supabase.createClient(SB_URL, SB_KEY) : null;
  var S = { seenAt: Date.now() - 864e5, tour: null, profile: null, orgs: [], orgId: null, vacancies: [], apps: [], stats: [], budget: [], vacFilter: 'all', mStage: 'nieuw', open: null, events: [], as: 'klant', wiz: null, poolFit: 'all', claim: null, tKind: 'all', tOpen: null, tTab: 'profiel', tSlot: 0, picked: {}, chats: {}, noPack: false };
  var PRICE = { vacature: 175000, jaar: 120000, budgetVac: 75000, budgetJaar: 60000, selectie: 49500, beeld: 300000 };
  var app = document.getElementById('app');

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function eur(c, dec) { var v = (c || 0) / 100; return '€' + v.toLocaleString('nl-NL', { minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 }); }
  function num(v) { return (v || 0).toLocaleString('nl-NL'); }
  function hoursSince(iso) { return (Date.now() - new Date(iso)) / 36e5; }
  function ago(iso) {
    var h = hoursSince(iso);
    if (h < 1) return 'net binnen';
    if (h < 24) return Math.floor(h) + ' uur geleden';
    var d = Math.floor(h / 24); return d === 1 ? 'gisteren' : d + ' dagen geleden';
  }
  function fdate(iso) { return new Date(iso).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }) + ', ' + new Date(iso).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); }
  function name(a) { return ((a.candidate.first_name || '') + ' ' + (a.candidate.last_name || '')).trim() || 'Onbekend'; }
  function ini(a) { return ((a.candidate.first_name || '?')[0] + (a.candidate.last_name || '').replace(/^(van|de|der|den)\s+/g, '').charAt(0)).toUpperCase(); }
  function vac(id) { return S.vacancies.find(function (v) { return v.id === id; }) || {}; }
  function match(a) {
    var must = vac(a.vacancy_id).must || [];
    var items = must.map(function (m) { var ans = (a.answers || {})[m.q]; return { label: m.label, ok: ans != null && new RegExp(m.ok, 'i').test(ans) }; });
    return { n: items.filter(function (i) { return i.ok; }).length, of: items.length, items: items };
  }
  function matchBadge(a) { var m = match(a); if (!m.of) return ''; return '<span class="match' + (m.n === m.of ? ' match--full' : m.n === 0 ? ' match--none' : '') + '" title="Harde eisen">' + m.n + '/' + m.of + '</span>'; }
  /* Belsnelheid: tijd tussen sollicitatie en eerste contact. Geimporteerde sollicitaties tellen niet mee. */
  function speedStats(list) {
    var hrs = (list || S.apps).filter(function (a) { return a.first_contact_at && !(a.answers || {}).recruitee_id; })
      .map(function (a) { return Math.max(0, (new Date(a.first_contact_at) - new Date(a.created_at)) / 36e5); }).sort(function (x, y) { return x - y; });
    if (!hrs.length) return null;
    var mid = Math.floor(hrs.length / 2), med = hrs.length % 2 ? hrs[mid] : (hrs[mid - 1] + hrs[mid]) / 2;
    return { n: hrs.length, median: med, inHour: Math.round(hrs.filter(function (h) { return h <= 1; }).length / hrs.length * 100) };
  }
  function dur(h) { return h < 1 ? Math.max(1, Math.round(h * 60)) + ' min' : h < 48 ? (Math.round(h * 10) / 10).toString().replace('.', ',') + ' uur' : Math.round(h / 24) + ' dagen'; }
  /* Retentie: na 3 en 6 maanden vragen of de aangenomen monteur er nog werkt. */
  var RET = [3, 6];
  function retDue(a) {
    if (a.stage !== 'aangenomen' || !a.stage_changed_at) return null;
    var months = (Date.now() - new Date(a.stage_changed_at)) / (864e5 * 30.44);
    var done = (S.retention || []).filter(function (e) { return e.application_id === a.id; }).map(function (e) { var m = /Na (\d) maanden/.exec(e.body || ''); return m ? +m[1] : 0; });
    for (var i = RET.length - 1; i >= 0; i--) if (months >= RET[i]) return done.indexOf(RET[i]) > -1 || (i < RET.length - 1 && done.indexOf(RET[i + 1]) > -1) ? null : RET[i];
    return null;
  }
  function retCard(a, m) {
    return '<div class="card ret"><p class="card__label">' + m + ' maanden in dienst</p><p><b>Werkt ' + esc(a.candidate.first_name || name(a)) + ' nog bij jullie?</b></p>' +
      '<div class="row"><button class="btn btn--green btn--sm" data-action="ret" data-id="' + a.id + '" data-m="' + m + '" data-v="ja">Ja, werkt er nog</button><button class="btn btn--ghost btn--sm" data-action="ret" data-id="' + a.id + '" data-m="' + m + '" data-v="nee">Nee, is weg</button></div>' +
      '<p class="hint">Zo weten we welke kandidaten blijven en zoekt de campagne meer van hen.</p></div>';
  }
  function speedCard() {
    var sp = speedStats();
    if (!sp) return '<div class="card section speed"><div><p class="card__label">Jouw belsnelheid</p><p><b>Nog niet gemeten.</b> Bel of app je volgende sollicitant via de groene knop. Wij noteren automatisch hoe snel je reageert.</p><p class="hint">Monteurs kiezen de werkgever die het snelst belt.</p></div></div>';
    var good = sp.median <= 1, ok = sp.median <= 24;
    return '<div class="card section speed' + (good ? ' speed--good' : ok ? '' : ' speed--late') + '"><div><p class="card__label">Jouw belsnelheid</p><p class="big">' + dur(sp.median) + ' <small>tot eerste contact</small></p>' +
      '<p class="hint">' + sp.inHour + '% binnen een uur gebeld, over ' + sp.n + (sp.n === 1 ? ' sollicitant' : ' sollicitanten') + '. ' + (good ? 'Topsnelheid. Zo kies je de beste monteur voordat een ander belt.' : ok ? 'Doel is binnen een uur. Monteurs kiezen de werkgever die het snelst belt.' : 'Te traag. Na een dag heeft de monteur vaak al een ander gesprek.') + '</p></div></div>';
  }
  /* Werkgeversscore: wat je doet na de sollicitatie, gemeten in werktijd (ma-vr 8-18). Keurmerken verdien je, ze zijn niet te koop. */
  function pctOf(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function scoreCard() {
    var s = S.score;
    if (!s) return speedCard();
    var badge = function (on, title, how) { return '<div class="keur' + (on ? ' keur--on' : '') + '"><span class="keur__ic">' + (on ? '&#10003;' : '&#9675;') + '</span><span><b>' + title + '</b><small>' + how + '</small></span></div>'; };
    var bu = pctOf(s.binnen_uur, s.n), r = s.regio;
    var keur = '<div class="keurs">' +
      badge(s.keurmerk, 'Belt binnen een uur', s.keurmerk ? 'Verdiend. Monteurs zien dit op je vacature.' : 'Bel 80% binnen een werkuur, over minstens 5 sollicitanten. Nu ' + bu + '% over ' + s.n + '.') +
      badge(s.topwerkgever, 'Topwerkgever', s.topwerkgever ? 'Verdiend. De hoogste erkenning op YoungDedicated.' : 'Score 80 of hoger, iedereen krijgt antwoord en wie je aanneemt, blijft.') + '</div>';
    if (s.score == null) return '<div class="card section speed"><div><p class="card__label">Jouw werkgeversscore</p><p><b>Nog niet genoeg gemeten.</b> Vanaf 3 sollicitanten zie je hier je score. Bel of app via de groene knop, dan meten we het automatisch.</p>' + keur + '<p class="hint">Monteurs kiezen de werkgever die het snelst belt. Keurmerken verdien je met gedrag, ze zijn niet te koop.</p></div></div>';
    var cls = s.score >= 80 ? ' speed--good' : s.score < 50 ? ' speed--late' : '';
    var row = function (l, v, ref) { return '<tr><td>' + l + '</td><td class="r"><b>' + v + '</b>' + (ref ? '<br><small class="muted">' + ref + '</small>' : '') + '</td></tr>'; };
    return '<div class="card section speed' + cls + '"><div style="width:100%"><p class="card__label">Jouw werkgeversscore</p>' +
      '<p class="big">' + s.score + ' <small>van 100' + (r && r.score != null ? ', gemiddeld ' + r.score : '') + '</small></p>' +
      '<table class="tbl scoretbl"><tbody>' +
      row('Binnen een uur gebeld', bu + '%', r ? 'Andere werkgevers: ' + r.pct_binnen_uur + '%' : '') +
      row('Tijd tot eerste contact', s.mediaan_uren != null ? dur(+s.mediaan_uren) : 'Nog niet gemeten', r && r.mediaan_uren != null ? 'Andere werkgevers: ' + dur(+r.mediaan_uren) : '') +
      row('Iedereen antwoord gehad', s.antwoord_n ? pctOf(s.antwoord, s.antwoord_n) + '%' : 'Nog niet gemeten', s.auto_afgewezen ? s.auto_afgewezen + ' keer afgewezen door YoungDedicated' : '') +
      row('Uitgenodigd voor gesprek', s.uitgenodigd + ' van ' + s.n) +
      row('Blijft na 3 en 6 maanden', s.ret_n ? s.ret_ja + ' van ' + s.ret_n : 'Nog niet bekend') +
      '</tbody></table>' + keur +
      '<p class="hint">Gemeten over ' + s.n + (s.n === 1 ? ' sollicitant' : ' sollicitanten') + ' in de laatste ' + Math.round((s.dagen || 180) / 30) + ' maanden, in werktijd (ma tot vr, 8 tot 18 uur). Bel via de groene knop, dan telt het mee.</p></div></div>';
  }
  var VID_QS = { mij: ['Hoe heet je en wat voor werk doe je?', 'Wat maakt een werkgever goed voor jou?'], klus: ['Wat zien we hier?', 'Wat heb je gedaan?', 'Waar ben je trots op?'] };
  function bindVideo() {
    var el = document.getElementById('vidplayer'); if (!el || !S.vid || el.dataset.bound) return; el.dataset.bound = '1';
    var list = S.vid.clips, i = 0, lab = document.getElementById('vidq');
    function load(n) { i = n; el.src = list[i].url; var qs = VID_QS[list[i].mode || S.vid.mode] || []; if (lab) lab.textContent = list.length > 1 ? (qs[(list[i].n || i + 1) - 1] || '') + '  ·  ' + (i + 1) + '/' + list.length : ''; }
    el.addEventListener('ended', function () { if (i < list.length - 1) { load(i + 1); el.play(); } else load(0); });
    load(0);
  }
  function intlPhone(p) { p = String(p || '').replace(/\D/g, ''); return p.charAt(0) === '0' ? '31' + p.slice(1) : p; }
  function toast(msg) { document.querySelectorAll('.toast').forEach(function (x) { x.remove(); }); var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2600); }
  var I = {
    clip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>',
    wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.8-1.1-4.6-4-4.8-4.2-.1-.2-1.1-1.5-1.1-2.9 0-1.4.7-2 1-2.3.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.6 2 1.1 1 2 1.3 2.3 1.4.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/></svg>',
    people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-6"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/></svg>',
    brief: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>'
  };

  /* ---------- data layer ---------- */
  var api = demo ? {
    session: function () { return Promise.resolve(window.YD_DEMO.profile); },
    orgs: function () { return Promise.resolve(window.YD_DEMO.orgs); },
    load: function (org) {
      var D = window.YD_DEMO; function f(x) { return x.organization_id === org; }
      return Promise.resolve({ vacancies: D.vacancies.filter(f), apps: D.apps.filter(f), stats: D.stats.filter(f), budget: D.budget.filter(f), retention: (D.events || []).filter(function (e) { return /maanden nog in dienst/.test(e.body || ''); }) });
    },
    firstContact: function (a) { if (!a.first_contact_at) a.first_contact_at = new Date().toISOString(); return Promise.resolve(); },
    video: function () { return Promise.resolve(null); },
    videoLink: function () { return Promise.resolve(location.origin + '/video/?k=test'); },
    events: function (a) { return Promise.resolve(window.YD_DEMO.events.filter(function (e) { return e.application_id === a.id; })); },
    setStage: function (a, stage) {
      var D = window.YD_DEMO;
      D.events.push({ application_id: a.id, type: 'fase', from_stage: a.stage, to_stage: stage, created_at: new Date().toISOString(), actor_name: S.profile.full_name });
      a.stage = stage; a.stage_changed_at = new Date().toISOString();
      if (!a.first_contact_at) a.first_contact_at = a.stage_changed_at;
      if (stage === 'aangenomen') a.qualified = true;
      return Promise.resolve();
    },
    setFields: function (a, f) { Object.assign(a, f); return Promise.resolve(); },
    addEvent: function (a, type, body) { window.YD_DEMO.events.push({ application_id: a.id, type: type, body: body, created_at: new Date().toISOString(), actor_name: S.profile.full_name }); return Promise.resolve(); },
    buy: function (vacId, cents) { var t = { id: 'b' + Date.now(), organization_id: S.orgId, vacancy_id: vacId, amount_cents: cents, type: 'bijgekocht', status: 'open', created_at: new Date().toISOString() }; window.YD_DEMO.budget.push(t); S.budget.push(t); return Promise.resolve(); },
    cv: function () { toast('Demo: hier opent het cv.'); return Promise.resolve(null); },
    talent: function () { return Promise.resolve({ list: window.YD_DEMO.talent || [], picks: { t3: 'zelf' } }); },
    contact: function (t) { return Promise.resolve({ phone: t.phone, email: t.email }); },
    pick: function (id, on) { return Promise.resolve(); },
    messages: function (id) { return Promise.resolve(S.chats[id] || []); },
    send: function (id, text) { var m = { from: 'wg', text: text, at: new Date().toISOString() }; (S.chats[id] = S.chats[id] || []).push(m); return Promise.resolve(m); },
    interview: function (id, when) { return Promise.resolve(); },
    gesprekken: function () { return Promise.resolve(S.gesprekken || []); },
    gesprekAanbieden: function (a, p) { var g = { id: 'g' + Date.now(), token: 'test', application_id: a.id, slots: p.slots, duur_min: p.duur, soort: p.soort, locatie: p.locatie, bericht: p.bericht, status: 'aangeboden', created_at: new Date().toISOString() }; (S.gesprekken = S.gesprekken || []).forEach(function (x) { if (x.application_id === a.id && x.status !== 'geannuleerd') x.status = 'vervangen'; }); S.gesprekken.push(g); if (a.stage === 'nieuw' || a.stage === 'gebeld') a.stage = 'gesprek'; return Promise.resolve(g); },
    gesprekAnnuleren: function (g) { g.status = 'geannuleerd'; return Promise.resolve(); },
    berichten: function (a) { return Promise.resolve((S.demoMsgs = S.demoMsgs || {})[a.id] || []); },
    berichtVersturen: function (a, k, o, b, bl) { var l = (S.demoMsgs = S.demoMsgs || {})[a.id] = S.demoMsgs[a.id] || []; var fs = (S.demoFiles || {})[a.id] || []; l.push({ id: 'm' + Date.now(), kanaal: k, richting: 'uit', van_rol: 'werkgever', via: 'portaal', afzender_naam: S.profile.full_name, onderwerp: o, body: b, status: 'verstuurd', bijlagen: (bl || []).map(function (id) { var f = fs.find(function (x) { return x.id === id; }); return { naam: f ? f.naam : 'bijlage' }; }), created_at: new Date().toISOString() }); return Promise.resolve(); },
    bestanden: function (a) { return Promise.resolve(((S.demoFiles || {})[a.id] || []).slice().reverse()); },
    bestandUpload: function (a, file) { var l = (S.demoFiles = S.demoFiles || {})[a.id] = S.demoFiles[a.id] || []; l.push({ id: 'f' + Date.now() + Math.random().toString(16).slice(2, 6), naam: file.name, mime: file.type, grootte: file.size, bron: 'werkgever', afzender_naam: S.profile.full_name, created_at: new Date().toISOString(), url: URL.createObjectURL(file) }); return Promise.resolve(); },
    bestandUrl: function (f) { return Promise.resolve(f.url || null); },
    bestandWeg: function (a, f) { var l = (S.demoFiles || {})[a.id] || []; var i = l.indexOf(l.find(function (x) { return x.id === f.id; })); if (i > -1) l.splice(i, 1); return Promise.resolve(); },
    pakketStop: function (v, undo) { var st = undo ? null : stopDate(v); v.opgezegd_per = st && st.toISOString(); return Promise.resolve(v.opgezegd_per); },
    pakketSet: function (v, p) { v.pakket_next = p; return Promise.resolve(); },
    team: function (org) { return Promise.resolve([{ voornaam: 'Sanne', achternaam: 'de Vries', email: 'sanne@voorbeeld.nl' }, { voornaam: 'Mark', achternaam: 'Jansen', email: 'mark@voorbeeld.nl' }]); },
    kanaal: function () { return Promise.resolve(window.YD_DEMO.kanaal); },
    score: function () {
      var sp = speedStats(), n = S.apps.filter(function (a) { return !(a.answers || {}).recruitee_id; }).length;
      if (!sp) return Promise.resolve({ n: n, score: null });
      var bu = Math.round(sp.inHour / 100 * sp.n);
      return Promise.resolve({ n: sp.n, binnen_uur: bu, binnen_dag: sp.n, gebeld: sp.n, mediaan_uren: sp.median, uitgenodigd: S.apps.filter(function (a) { return a.stage === 'gesprek' || a.stage === 'aangenomen'; }).length,
        ret_ja: 2, ret_n: 2, antwoord_n: sp.n, antwoord: sp.n, score: Math.round(60 * bu / sp.n + 40), keurmerk: sp.n >= 5 && bu / sp.n >= 0.8, topwerkgever: false, regio: { werkgevers: 14, pct_binnen_uur: 38, mediaan_uren: 6.5, score: 51 } });
    },
    studioStart: function (inv) { S.demoStudio = { t: Date.now(), inv: inv }; return Promise.resolve('demo'); },
    acties: function (org) { var D = window.YD_DEMO; D.acties = D.acties || []; return Promise.resolve(D.acties.filter(function (a) { return a.organization_id === org; })); },
    blijvers: function (org) {
      var a = S.apps.find(function (x) { return x.stage === 'aangenomen' && x.stage_changed_at; }), D = { '1w': 7, '1m': 30, '3m': 91, '6m': 182 };
      if (!a) return Promise.resolve([]);
      if (Date.now() - new Date(a.stage_changed_at) < 40 * 864e5) a.stage_changed_at = new Date(Date.now() - 40 * 864e5).toISOString();
      return Promise.resolve(((window.YD_DEMO.blijvers || {})[org] || []).map(function (b) {
        var due = new Date(a.stage_changed_at).getTime() + D[b.moment] * 864e5, gedaan = due < Date.now();
        return { application_id: a.id, moment: b.moment, due_at: new Date(due).toISOString(), verstuurd_at: gedaan ? new Date(due).toISOString() : null, beantwoord_at: gedaan ? new Date(due + 864e5).toISOString() : null, signaal: gedaan ? b.signaal : null, thema: gedaan ? b.thema : [] };
      }));
    },
    actieAanvragen: function (vacId, soort, bedrag, params) {
      var D = window.YD_DEMO; D.acties = D.acties || [];
      var v = vac(vacId), open = openBedrag(vacId);
      if (D.acties.some(function (a) { return a.vacancy_id === vacId && a.soort === soort && a.status === 'aangevraagd'; })) return Promise.reject(new Error('deze actie staat al klaar, we pakken hem op'));
      if (v.budget_plafond_cents != null && bedrag && vacSpend(vacId) + open + bedrag > v.budget_plafond_cents) return Promise.reject(new Error('dit gaat boven je plafond; verhoog het plafond of kies een kleiner bedrag'));
      var a = { id: 'wa' + Date.now(), organization_id: S.orgId, vacancy_id: vacId, soort: soort, bedrag_cents: bedrag, params: params, status: 'aangevraagd', aangevraagd_naam: S.profile.full_name, created_at: new Date().toISOString() };
      D.acties.unshift(a); return Promise.resolve(a);
    },
    actieBijwerken: function () { return Promise.resolve(); },
    plafond: function () { return Promise.resolve(); },
    studioGet: function () { var d = S.demoStudio; return Promise.resolve(Date.now() - d.t > 2500 ? { status: 'klaar', uitkomst: window.YD_DEMO.studio(d.inv) } : { status: 'bezig' }); },
    signOut: function () { sessionStorage.removeItem('yd-demo'); location.href = '/portaal/'; }
  } : {
    session: function () {
      return sb.auth.getSession().then(function (r) {
        var u = r.data.session && r.data.session.user; if (!u) return null;
        return sb.from('profiles').select('*').eq('id', u.id).single().then(function (p) { return p.data; });
      });
    },
    team: function (org) { return sb.rpc('my_team', { p_org: org }).then(function (r) { return r.data || []; }); },
    orgs: function () { return sb.from('organizations').select('id,name').order('name').then(function (r) { return r.data || []; }); },
    load: function (org) {
      return Promise.all([
        sb.from('vacancies').select('*').eq('organization_id', org).order('created_at'),
        sb.from('applications').select('*, candidate:candidates(first_name,last_name,email,phone,city,cv_path)').eq('organization_id', org).order('created_at', { ascending: false }),
        sb.from('campaign_stats_daily').select('*').eq('organization_id', org).order('date'),
        sb.from('budget_transactions').select('*').eq('organization_id', org),
        sb.from('application_events').select('application_id,body,created_at').eq('organization_id', org).eq('type', 'systeem').like('body', 'Na % maanden nog in dienst%'),
        sb.from('video_invites').select('application_id').eq('organization_id', org).not('uploaded_at', 'is', null)
      ]).then(function (r) { S.videos = {}; (r[5].data || []).forEach(function (x) { S.videos[x.application_id] = true; }); (r[0].data || []).forEach(function (v) { v.opgezegd_per = v.pakket_stop; if (v.pakket_start) v.start_date = v.pakket_start; }); return { vacancies: r[0].data || [], apps: r[1].data || [], stats: r[2].data || [], budget: r[3].data || [], retention: r[4].data || [] }; });
    },
    video: function (a) {
      return sb.from('video_invites').select('token,video_path,mode,video_seconds').eq('application_id', a.id).not('uploaded_at', 'is', null).maybeSingle().then(function (r) {
        var x = r.data; if (!x || !x.video_path) return null;
        var single = /\.[a-z0-9]{3,4}$/i.test(x.video_path);
        var paths = single ? Promise.resolve([x.video_path]) : sb.storage.from('videos').list(x.video_path, { sortBy: { column: 'name', order: 'asc' } }).then(function (l) { return (l.data || []).map(function (f) { return x.video_path + '/' + f.name; }); });
        return paths.then(function (ps) {
          if (!ps.length) return null;
          return sb.storage.from('videos').createSignedUrls(ps, 3600).then(function (u) {
            sb.rpc('video_viewed', { t: x.token }).then(function () {}, function () {});
            var clips = (u.data || []).filter(function (c) { return c.signedUrl; }).map(function (c) { var m = /(?:(klus|mij)-)?q(\d+)\.[a-z0-9]+$/i.exec(c.path || ''); return { url: c.signedUrl, n: m ? +m[2] : 0, mode: m && m[1] }; });
            return clips.length ? { clips: clips, mode: x.mode, secs: x.video_seconds } : null;
          });
        });
      });
    },
    videoLink: function (a) { return sb.rpc('create_video_invites', { p_app_ids: [a.id] }).then(function (r) { if (r.error || !r.data || !r.data[0]) throw r.error || new Error('geen link'); return location.origin + '/video/?k=' + r.data[0].token; }); },
    firstContact: function (a) {
      if (a.first_contact_at) return Promise.resolve();
      return sb.rpc('mark_first_contact', { aid: a.id }).then(function (r) { if (r.error) throw r.error; a.first_contact_at = r.data || new Date().toISOString(); });
    },
    events: function (a) { return sb.from('application_events').select('*').eq('application_id', a.id).order('created_at').then(function (r) { return r.data || []; }); },
    setStage: function (a, stage) {
      var f = { stage: stage }; if (!a.first_contact_at) f.first_contact_at = new Date().toISOString();
      return sb.from('applications').update(f).eq('id', a.id).select().single().then(function (r) { if (r.error) throw r.error; Object.assign(a, r.data); });
    },
    setFields: function (a, f) { return sb.from('applications').update(f).eq('id', a.id).then(function (r) { if (r.error) throw r.error; Object.assign(a, f); }); },
    addEvent: function (a, type, body) {
      return sb.auth.getUser().then(function (u) {
        return sb.from('application_events').insert({ organization_id: a.organization_id, application_id: a.id, type: type, body: body, actor_id: u.data.user.id, actor_name: S.profile.full_name });
      }).then(function (r) { if (r.error) throw r.error; });
    },
    buy: function (vacId, cents) {
      return sb.auth.getUser().then(function (u) {
        return sb.from('budget_transactions').insert({ organization_id: S.orgId, vacancy_id: vacId, amount_cents: cents, type: 'bijgekocht', status: 'open', created_by: u.data.user.id }).select().single();
      }).then(function (r) { if (r.error) throw r.error; S.budget.push(r.data); });
    },
    talent: function () {
      return Promise.all([sb.rpc('talent_list'), sb.from('badges').select('*'), sb.from('talent_picks').select('talent_id,status,initiated_by').eq('organization_id', S.orgId)]).then(function (r) {
        var B = {}; (r[1].data || []).forEach(function (b) { B[b.key] = b; });
        var picks = {}; (r[2].data || []).forEach(function (x) { picks[x.talent_id] = x.initiated_by === 'monteur' && x.status === 'ja' ? 'zelf' : (x.status || 'uitgenodigd'); });
        var list = (r[0].data || []).map(function (t) {
          return { id: t.id, first_name: t.first_name, last_initial: t.last_initial || '', city: t.city || '', km: null, role: t.role, kind: t.kind, years: t.years_experience || 0,
            available: t.available || 'In overleg', quote: t.quote || '', video_sec: t.video_seconds || 30, created_at: t.created_at,
            badges: (t.badges || []).filter(function (k) { return B[k]; }).map(function (k) { return { key: k, name: B[k].name, text: B[k].description }; }) };
        });
        return { list: list, picks: picks };
      });
    },
    contact: function (t) { return sb.rpc('talent_contact', { tid: t.id }).then(function (r) { return (r.data && r.data[0]) || null; }); },
    pick: function (id, on) {
      return sb.auth.getUser().then(function (u) {
        return on ? sb.from('talent_picks').insert({ organization_id: S.orgId, talent_id: id, picked_by: u.data.user.id }) : sb.from('talent_picks').delete().eq('organization_id', S.orgId).eq('talent_id', id);
      }).then(function (r) { if (r.error) throw r.error; });
    },
    messages: function (id) {
      return sb.from('talent_messages').select('*').eq('organization_id', S.orgId).eq('talent_id', id).order('created_at').then(function (r) {
        return (r.data || []).map(function (m) { return { from: m.from_side === 'werkgever' ? 'wg' : 'm', text: m.body, at: m.created_at }; });
      });
    },
    send: function (id, text) {
      return sb.auth.getUser().then(function (u) { return sb.from('talent_messages').insert({ organization_id: S.orgId, talent_id: id, from_side: 'werkgever', body: text, sender_id: u.data.user.id }); })
        .then(function (r) { if (r.error) throw r.error; var m = { from: 'wg', text: text, at: new Date().toISOString() }; (S.chats[id] = S.chats[id] || []).push(m); return m; });
    },
    interview: function (id, when) {
      return sb.auth.getUser().then(function (u) { return sb.from('talent_interviews').insert({ organization_id: S.orgId, talent_id: id, starts_at: when.toISOString(), created_by: u.data.user.id }); })
        .then(function (r) { if (r.error) throw r.error; });
    },
    gesprekken: function (org) { return sb.from('interviews').select('id,token,application_id,slots,duur_min,soort,locatie,bericht,starts_at,status,kandidaat_bericht,created_by_name,updated_at,created_at').eq('organization_id', org).neq('status', 'vervangen').order('created_at').then(function (r) { return r.data || []; }); },
    gesprekAanbieden: function (a, p) {
      return sb.rpc('gesprek_aanbieden', { p_app: a.id, p_slots: p.slots, p_duur: p.duur, p_soort: p.soort, p_locatie: p.locatie || null, p_bericht: p.bericht || null }).then(function (r) {
        if (r.error || !r.data || !r.data[0]) throw r.error || new Error('mislukt');
        hookGesprek(r.data[0].token, 'uitnodiging');
        if (a.stage === 'nieuw' || a.stage === 'gebeld') a.stage = 'gesprek';
        return api.gesprekken(S.orgId).then(function (l) { S.gesprekken = l; return r.data[0]; });
      });
    },
    berichten: function (a) { return sb.from('candidate_messages').select('id,kanaal,richting,van_rol,via,afzender_naam,onderwerp,body,status,fout,bijlagen,created_at').eq('application_id', a.id).order('created_at').then(function (r) { return r.data || []; }); },
    berichtVersturen: function (a, k, o, b, bl) {
      var args = { p_app: a.id, p_kanaal: k, p_onderwerp: o || null, p_body: b }; if (bl && bl.length) args.p_bijlagen = bl;
      return sb.rpc('bericht_versturen', args).then(function (r) {
        if (r.error || !r.data) throw r.error || new Error('mislukt');
        try { fetch('https://shegani.app.n8n.cloud/webhook/yd-bericht', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.data }), keepalive: true }); } catch (e) {}
        if (!a.first_contact_at) a.first_contact_at = new Date().toISOString();
      });
    },
    gesprekAnnuleren: function (g, txt) { return sb.rpc('gesprek_annuleren', { p_id: g.id, p_tekst: txt || null }).then(function (r) { if (r.error) throw r.error; g.status = 'geannuleerd'; hookGesprek(g.token, 'annulering'); }); },
    pakketStop: function (v, undo) { return sb.rpc('pakket_opzeggen', { vid: v.id, undo: !!undo }).then(function (r) { if (r.error) throw r.error; v.pakket_stop = r.data; v.opgezegd_per = r.data; return r.data; }); },
    pakketSet: function (v, p) { return sb.rpc('pakket_wijzigen', { vid: v.id, p: p }).then(function (r) { if (r.error) throw r.error; v.pakket_next = p; }); },
    cv: function (path) { return sb.storage.from('cvs').createSignedUrl(path, 120).then(function (r) { return r.data && r.data.signedUrl; }); },
    bestanden: function (a) { return sb.from('candidate_files').select('id,path,naam,mime,grootte,bron,afzender_naam,created_at').eq('application_id', a.id).order('created_at', { ascending: false }).then(function (r) { return r.data || []; }); },
    bestandUpload: function (a, file) {
      var safe = file.name.normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-80) || 'bestand';
      var path = a.organization_id + '/' + a.id + '/' + Date.now() + '-' + safe;
      return sb.storage.from('bestanden').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false }).then(function (r) {
        if (r.error) throw r.error;
        return sb.from('candidate_files').insert({ organization_id: a.organization_id, application_id: a.id, path: path, naam: file.name.slice(0, 200), mime: file.type || null, grootte: file.size, bron: 'werkgever', afzender_naam: S.profile.full_name || null });
      }).then(function (r) { if (r.error) { sb.storage.from('bestanden').remove([path]); throw r.error; } });
    },
    bestandUrl: function (f) { return sb.storage.from('bestanden').createSignedUrl(f.path, 120, { download: false }).then(function (r) { return r.data && r.data.signedUrl; }); },
    bestandWeg: function (a, f) { return sb.from('candidate_files').delete().eq('id', f.id).then(function (r) { if (r.error) throw r.error; return sb.storage.from('bestanden').remove([f.path]); }); },
    kanaal: function () { return sb.rpc('kanaaladvies_data').then(function (r) { if (r.error) throw r.error; return r.data; }); },
    score: function (org) { return sb.rpc('werkgever_score', { p_org: org }).then(function (r) { if (r.error) throw r.error; return r.data; }); },
    studioStart: function (inv) {
      return sb.rpc('vacature_studio_start', { p_org: S.orgId, p_invoer: inv }).then(function (r) {
        if (r.error || !r.data) throw r.error || new Error('mislukt');
        try { fetch('https://shegani.app.n8n.cloud/webhook/yd-vacature', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.data }), keepalive: true }); } catch (e) {}
        return r.data;
      });
    },
    acties: function (org) { return sb.from('wervingsacties').select('*').eq('organization_id', org).order('created_at', { ascending: false }).limit(200).then(function (r) { if (r.error) throw r.error; return r.data || []; }); },
    blijvers: function (org) { return sb.rpc('blijvers_overzicht', { p_org: org }).then(function (r) { if (r.error) throw r.error; return r.data || []; }); },
    actieAanvragen: function (vacId, soort, bedrag, params) {
      return sb.rpc('wervingsactie_aanvragen', { p_vac: vacId, p_soort: soort, p_bedrag: bedrag, p_params: params }).then(function (r) {
        if (r.error || !r.data) throw r.error || new Error('Dat lukte niet.');
        try { fetch('https://shegani.app.n8n.cloud/webhook/yd-actie', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.data }), keepalive: true }); } catch (e) {}
        return sb.from('wervingsacties').select('*').eq('id', r.data).single().then(function (x) { if (x.error) throw x.error; return x.data; });
      });
    },
    actieBijwerken: function (id, st, uit) { return sb.rpc('wervingsactie_bijwerken', { p_id: id, p_status: st, p_uitkomst: uit || null }).then(function (r) { if (r.error) throw r.error; }); },
    plafond: function (vacId, cents) { return sb.rpc('budget_plafond_zetten', { p_vac: vacId, p_cents: cents }).then(function (r) { if (r.error) throw r.error; }); },
    studioGet: function (id) { return sb.from('vacature_studio').select('status,uitkomst,fout').eq('id', id).maybeSingle().then(function (r) { if (r.error) throw r.error; return r.data; }); },
    signOut: function () { sb.auth.signOut().then(function () { location.href = '/portaal/'; }); }
  };

  /* Oude systeem: €75 p/m per vacature voor vacaturesites. Nu inbegrepen in elk pakket. Alleen tonen bij klanten uit het oude systeem. */
  var SITES_OUD = 7500;
  function sitesOud(vacId) {
    var vs = S.vacancies.filter(function (v) { return !vacId || vacId === 'all' || v.id === vacId; });
    var oud = vs.filter(function (v) { return S.apps.some(function (a) { return a.vacancy_id === v.id && (a.answers || {}).recruitee_id; }); });
    return { n: oud.length, cents: oud.length * SITES_OUD };
  }
  function sitesRow(vacId) {
    var so = sitesOud(vacId);
    return so.n ? '<div class="money-row"><span>Koppeling met vacaturesites<br><small class="hint">Oude systeem: ' + eur(SITES_OUD) + ' p/m per vacature' + (so.n > 1 ? ', ' + so.n + ' vacatures' : '') + '</small></span><b><s class="hint">' + eur(so.cents) + ' p/m</s> inbegrepen</b></div>' : '';
  }
  /* ---------- metrics ---------- */
  function scope(list) { return S.vacFilter === 'all' ? list : list.filter(function (x) { return x.vacancy_id === S.vacFilter; }); }
  function metrics(vacId) {
    function f(x) { return !vacId || vacId === 'all' || x.vacancy_id === vacId; }
    var st = S.stats.filter(f), ap = S.apps.filter(f), bu = S.budget.filter(f);
    var m = { spend: 0, imp: 0, reach: 0, clicks: 0, budget: 0, pending: 0 };
    st.forEach(function (s) { m.spend += s.spend_cents; m.imp += s.impressions; m.reach += s.reach; m.clicks += s.clicks; });
    bu.forEach(function (b) { if (b.status === 'actief' || b.status === 'betaald') m.budget += b.amount_cents; else if (b.status === 'open') m.pending += b.amount_cents; });
    m.apps = ap.length;
    m.qual = ap.filter(function (a) { return a.qualified || ['geschikt', 'gesprek', 'aanbod', 'aangenomen'].indexOf(a.stage) > -1; }).length;
    m.hired = ap.filter(function (a) { return a.stage === 'aangenomen'; }).length;
    m.cpa = m.apps ? Math.round(m.spend / m.apps) : 0;
    m.cpq = m.qual ? Math.round(m.spend / m.qual) : 0;
    m.cph = m.hired ? Math.round(m.spend / m.hired) : 0;
    m.days = st.length;
    return m;
  }

  /* ---------- shell ---------- */
  function routeParts() { return (location.hash.replace('#/', '') || '').split('/'); }
  function route() { return routeParts()[0] || (S.as === 'recruiter' ? 'pool' : 'vandaag'); }
  var NAV_KLANT = [['vandaag', 'Vandaag', I.home], ['monteurs', 'Monteurs', I.spark], ['kandidaten', 'Kandidaten', I.people], ['resultaten', 'Resultaten', I.chart], ['vacatures', 'Vacatures', I.brief]];
  function navItems() {
    if (S.as === 'recruiter') return [['pool', 'Kandidatenpool', I.people], ['plaatsingen', 'Mijn plaatsingen', I.brief]];
    if (S.as === 'yd') return [['cockpit', 'Cockpit', I.chart]].concat(NAV_KLANT.slice(0, 4));
    return NAV_KLANT;
  }
  function shell(inner) {
    var r = route(), NAV = navItems();
    var roleSel = demo ? '<select class="org-select role-select" data-action="role" aria-label="Bekijk als">' + [['klant', 'Bekijk als klant'], ['yd', 'Bekijk als YoungDedicated'], ['recruiter', 'Bekijk als recruiter']].map(function (o) { return '<option value="' + o[0] + '"' + (S.as === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' : '';
    var orgSel = S.as === 'recruiter' ? '<span class="hint">Demo Techniek Recruitment</span>' : demo && S.as === 'klant' ? '<select class="org-select" data-action="org" aria-label="Kies demoklant">' + S.orgs.filter(function (o) { return o.id !== 'org-yd'; }).map(function (o) { var v0 = window.YD_DEMO.vacancies.find(function (v) { return v.organization_id === o.id; }) || {}; return '<option value="' + o.id + '"' + (o.id === S.orgId ? ' selected' : '') + '>' + esc((v0.branch ? v0.branch + ' · ' : '') + o.name) + '</option>'; }).join('') + '</select>' : (S.profile.role === 'yd_admin' && S.as !== 'klant' || !demo && S.profile.role === 'yd_admin') && S.orgs.length > 1
      ? '<select class="org-select" data-action="org" aria-label="Kies klant">' + S.orgs.map(function (o) { return '<option value="' + o.id + '"' + (o.id === S.orgId ? ' selected' : '') + '>' + esc(o.name) + '</option>'; }).join('') + '</select>'
      : '<span class="hint">' + esc((S.orgs.find(function (o) { return o.id === S.orgId; }) || {}).name || '') + '</span>';
    return '<header class="top"><div class="top__in"><a href="#/vandaag"><img class="top__logo" src="' + LOGO + '" alt="YoungDedicated"></a>' +
      '<nav class="nav">' + NAV.map(function (n) { return '<a href="#/' + n[0] + '"' + (r === n[0] ? ' aria-current="page"' : '') + '>' + n[1] + '</a>'; }).join('') + '</nav>' +
      '<div class="top__right">' + (demo ? '<button class="demo-flag" data-action="tour" title="Rondleiding">Demo</button>' : '') + roleSel + orgSel + bellBtn() +
      '<button class="avatar" data-action="me" title="' + esc(S.profile.full_name || 'Mijn account') + '" aria-label="Mijn account" aria-haspopup="dialog">' + esc(initials(S.profile.full_name)) + '</button></div></div>' + (route() !== 'cockpit' ? kpiBar() : '') + '</header>' +
      '<main>' + inner + '</main>' + (demo && S.as !== 'recruiter' && route() !== 'rapport' ? '<div class="demo-live no-print"><button class="btn btn--sm" data-action="sim">+ Nieuwe sollicitant</button><button class="btn btn--ghost btn--sm" data-action="tour">Rondleiding</button></div>' : '') +
      '<nav class="tabs" style="grid-template-columns:repeat(' + NAV.length + ',1fr)">' + NAV.map(function (n) { return '<a href="#/' + n[0] + '"' + (r === n[0] ? ' aria-current="page"' : '') + '>' + n[2] + n[1] + '</a>'; }).join('') + '</nav>';
  }
  function vacChips(withAll) {
    if (S.vacancies.length < 2 && !withAll) return '';
    var list = (withAll ? [{ id: 'all', title: 'Alle vacatures' }] : []).concat(S.vacancies);
    return '<div class="chips" role="group" aria-label="Vacature">' + list.map(function (v) {
      return '<button class="chip" data-action="vac" data-id="' + v.id + '" aria-pressed="' + (S.vacFilter === v.id) + '">' + esc(v.title) + '</button>';
    }).join('') + '</div>';
  }
  function timer(a) {
    var h = hoursSince(a.created_at), cls = h > 24 ? 'timer--late' : h > 12 ? 'timer--warn' : '';
    return '<span class="timer ' + cls + '">' + (h > 24 ? 'Wacht ' + Math.floor(h / 24) + 'd' : 'Nog ' + Math.max(1, Math.ceil(24 - h)) + ' uur') + '</span>';
  }
  function personRow(a, withTimer) {
    var v = vac(a.vacancy_id);
    return '<div class="person" role="button" tabindex="0" data-action="open" data-id="' + a.id + '">' +
      '<span class="person__ini">' + esc(ini(a)) + '</span>' +
      '<span class="person__main"><p class="person__name">' + esc(name(a)) + '</p><p class="person__meta">' + esc(v.title || '') + ' · ' + esc(a.candidate.city || '') + ' · ' + ago(a.created_at) + '</p></span>' +
      matchBadge(a) + (S.videos && S.videos[a.id] ? '<span class="vid-badge" title="Heeft een video">▶ Video</span>' : '') + (withTimer ? timer(a) : '') +
      '<span class="person__act">' + (a.candidate.phone ? '<a class="icon-btn icon-btn--green" href="tel:' + esc(a.candidate.phone) + '" data-action="called" data-id="' + a.id + '" aria-label="Bel ' + esc(name(a)) + '">' + I.phone + '</a>' : '') + '</span></div>';
  }

  /* ---------- views ---------- */
  function viewToday() {
    var hour = new Date().getHours(), greet = hour < 12 ? 'Goedemorgen' : hour < 18 ? 'Goedemiddag' : 'Goedenavond';
    var fresh = S.apps.filter(function (a) { return a.stage === 'nieuw'; }).sort(function (a, b) { return (match(b).n - match(a).n) || (new Date(a.created_at) - new Date(b.created_at)); });
    var late = fresh.filter(function (a) { return hoursSince(a.created_at) > 24; });
    var talks = S.apps.filter(function (a) { return a.stage === 'gesprek'; });
    var selYD = S.vacancies.some(function (v) { return v.selection_by_yd; });
    var cr = credit();
    var m = metrics('all');
    var target = S.vacancies.reduce(function (t, v) { return t + (v.target_qualified || 0); }, 0) || 1;
    var v30 = S.vacancies.find(function (v) { return !v.pakket && v.plan === 'vacature' && v.start_date; });
    var vA = S.vacancies.find(function (v) { return v.pakket && v.pakket !== 'gezien' && v.status === 'live'; });
    var day = v30 ? Math.min(60, Math.max(1, Math.ceil((Date.now() - new Date(v30.start_date)) / 864e5))) : null;
    var pct = m.budget ? Math.min(100, Math.round(m.spend / m.budget * 100)) : 0;
    var first = (S.profile.full_name || '').split(' ')[0];
    var h = '<h1>' + greet + (first ? ', ' + esc(first) : '') + '.</h1>' +
      '<p class="sub">' + (fresh.length ? '<span class="mark">' + fresh.length + (fresh.length === 1 ? ' persoon wacht' : ' mensen wachten') + ' op je belletje.</span>' : 'Iedereen is opgevolgd. Zo hoort het.') + '</p>' +
      '<div class="grid grid-3">' +
        '<div class="card card--dark"><p class="card__label">Bel vandaag</p><p class="big">' + fresh.length + ' <small>nieuw</small></p>' +
          (selYD ? '<p class="muted">Selectie uitbesteed. YoungDedicated belt iedereen binnen 24 uur en zet geschikte mensen klaar voor jou.</p>' : '<p class="muted">Bel binnen 24 uur. Dan is de sollicitant nog warm.</p>') +
          (late.length && !selYD ? '<p style="margin-top:14px"><a class="btn btn--gold btn--sm" href="mailto:team@youngdedicated.nl?subject=' + encodeURIComponent('Voorselectie erbij') + '">Geen tijd? Wij selecteren voor</a></p>' : '') + '</div>' +
        '<div class="card"><p class="card__label">Campagne</p><p class="big">' + eur(m.cpa) + ' <small>per sollicitant</small></p>' +
          '<div class="bar-legend"><span>Bereik inbegrepen</span><span>' + m.apps + ' sollicitanten</span></div></div>' +
        (vA ? afspraakMini(vA) : '<div class="card"><p class="card__label">Doel</p><p class="big">' + m.qual + ' <small>van ' + target + ' geschikt</small></p>' +
          '<div class="bar bar--green"><span style="width:' + Math.min(100, Math.round(m.qual / target * 100)) + '%"></span></div>' +
          '<div class="bar-legend"><span>' + (m.qual >= target ? 'Doel gehaald' : 'Nog ' + (target - m.qual) + ' te gaan') + '</span><span>' + (day ? (day <= 30 ? 'Check op dag 30, nu dag ' + day : 'Dag ' + day + ' van 60') : 'Doorlopend') + '</span></div></div>') +
      '</div>';
    if (cr.credit) h += '<div class="card section cashback"><div><p class="card__label">Cashback</p><b>' + eur(cr.credit) + ' tegoed</b><p class="hint">Een kandidaat die niet bij jou paste, is via ons netwerk elders aangenomen. Je tegoed gaat automatisch van je volgende vacature af.</p></div></div>';
    h += '<div class="section"><h2>' + (selYD ? 'Deze mensen bellen wij' : 'Bel deze mensen') + '</h2>' + (fresh.length ? '<div class="list">' + fresh.map(function (a) { return personRow(a, true); }).join('') + '</div>' : '<div class="card empty"><strong>Lekker bezig.</strong>Nieuwe sollicitanten verschijnen hier direct.</div>') + '</div>';
    h += scoreCard();
    loadMotor(); h += blijversAlert();
    var dueRet = S.apps.map(function (a) { return { a: a, m: retDue(a) }; }).filter(function (x) { return x.m; });
    if (dueRet.length) h += '<div class="section"><h2>Even checken</h2><div class="grid grid-2">' + dueRet.map(function (x) { return retCard(x.a, x.m); }).join('') + '</div></div>';
    var gs = (S.gesprekken || []).filter(function (g) { return (g.status === 'bevestigd' && new Date(g.starts_at) > new Date(Date.now() - 2 * 36e5)) || g.status === 'ander_moment' || g.status === 'afgezegd' && hoursSince(g.updated_at) < 72 || g.status === 'aangeboden'; })
      .map(function (g) { return { g: g, a: S.apps.find(function (x) { return x.id === g.application_id; }) }; }).filter(function (x) { return x.a; })
      .sort(function (x, y) { var r = { ander_moment: 0, afgezegd: 1, bevestigd: 2, aangeboden: 3 }; return (r[x.g.status] - r[y.g.status]) || (new Date(x.g.starts_at || x.g.created_at) - new Date(y.g.starts_at || y.g.created_at)); });
    if (gs.length) h += '<div class="section"><h2>Gesprekken</h2><div class="list">' + gs.map(function (x) {
      var g = x.g, lbl = g.status === 'bevestigd' ? window.YD_AGENDA.when(g.starts_at, true) : g.status === 'aangeboden' ? 'Wacht op keuze' : g.status === 'afgezegd' ? 'Afgezegd' : 'Wil ander moment';
      return '<div class="person" role="button" tabindex="0" data-action="open" data-id="' + x.a.id + '"><span class="person__ini">' + esc(ini(x.a)) + '</span><span class="person__main"><p class="person__name">' + esc(name(x.a)) + '</p><p class="person__meta">' + esc(vac(x.a.vacancy_id).title || '') + (g.status === 'bevestigd' ? ' · ' + esc(window.YD_AGENDA.SOORT[g.soort]) : '') + '</p></span><span class="gtag gtag--' + g.status + '">' + esc(lbl) + '</span></div>';
    }).join('') + '</div></div>';
    if (talks.length) h += '<div class="section"><h2>Neem een besluit</h2><p class="hint" style="margin:-6px 0 12px">Gesprek gehad. Aannemen of niet?</p><p><button class="btn btn--gold" data-action="decide-start">Beslis nu, één voor één</button></p><div class="list">' + talks.map(function (a) { return personRow(a, false); }).join('') + '</div></div>';
    return h;
  }

  function viewCandidates() {
    var list = scope(S.apps);
    var sm = !!S.selMode, sel = S.sel || {}, nSel = Object.keys(sel).length;
    var h = '<h1>Kandidaten</h1><p class="sub">' + (sm ? 'Tik op kandidaten om ze te kiezen. Tik op een kolomkop om de hele stap te kiezen.' : 'Sleep een kaart naar de volgende stap, of tik erop.') + '</p>' + vacChips(true);
    h += '<p class="row"><button class="btn btn--ghost btn--sm" data-action="sel-mode">' + (sm ? 'Klaar met kiezen' : 'Meerdere kiezen') + '</button></p>';
    h += '<div class="board' + (sm ? ' board--sel' : '') + '">' + STAGES.map(function (s) {
      var c = list.filter(function (a) { return a.stage === s.key; });
      return '<div class="col" data-stage="' + s.key + '"><h3' + (sm && c.length ? ' role="button" tabindex="0" data-action="sel-col" data-stage="' + s.key + '"' : '') + '>' + s.label + ' <span>' + c.length + '</span></h3>' + c.map(function (a) {
        return '<button class="kcard' + (sel[a.id] ? ' kcard--sel' : '') + '"' + (sm ? ' aria-pressed="' + !!sel[a.id] + '"' : ' draggable="true"') + ' data-action="' + (sm ? 'sel' : 'open') + '" data-id="' + a.id + '"><b>' + esc(name(a)) + '</b> ' + matchBadge(a) + '<small>' + esc(vac(a.vacancy_id).title || '') + ' · ' + ago(a.created_at) + '</small>' +
          (a.qualified ? '<br><span class="badge">Geschikt</span>' : '') + (s.key === 'nieuw' && hoursSince(a.created_at) > 24 ? '<br><span class="badge badge--gold">Wacht &gt; 24 uur</span>' : '') + '</button>';
      }).join('') + '</div>';
    }).join('') + '</div>';
    var ms = list.filter(function (a) { return a.stage === S.mStage; });
    h += '<div class="mobile-stages"><div class="chips">' + STAGES.map(function (s) {
      return '<button class="chip" data-action="mstage" data-id="' + s.key + '" aria-pressed="' + (S.mStage === s.key) + '">' + s.label + '<span class="n">' + list.filter(function (a) { return a.stage === s.key; }).length + '</span></button>';
    }).join('') + '</div>' + (sm && ms.length ? '<p><button class="btn btn--ghost btn--sm" data-action="sel-col" data-stage="' + S.mStage + '">Kies alle ' + ms.length + '</button></p>' : '') + (ms.length ? '<div class="list">' + ms.map(function (a) { var r = personRow(a, S.mStage === 'nieuw' && !sm); return sm ? r.replace('class="person"', 'class="person' + (sel[a.id] ? ' person--sel' : '') + '" aria-pressed="' + !!sel[a.id] + '"').replace('data-action="open"', 'data-action="sel"') : r; }).join('') + '</div>' : '<div class="card empty">Niemand in deze stap.</div>') + '</div>';
    if (nSel) h += '<div class="bulkbar" role="region" aria-label="Gekozen kandidaten"><b>' + nSel + ' gekozen</b><button class="btn btn--red btn--sm" data-action="bulk-af">Afwijzen</button><button class="btn btn--ghost btn--sm" data-action="sel-clear">Wissen</button></div>';
    return h;
  }

  /* Kosten per kanaal (5 dec 2026): elk ingezet medium met wat het kostte en wat het opleverde. Bron: campaign_stats_daily.channel + applications.source. */
  var KANAAL = { meta: ['Instagram en Facebook', /facebook|instagram/i], indeed: ['Indeed', /indeed/i], google: ['Google Ads', /google ads/i], linkedin: ['LinkedIn', /linkedin/i], tiktok: ['TikTok', /tiktok/i] };
  function costCard(vacId) {
    var st = S.stats.filter(function (s) { return s.vacancy_id === vacId; }), ap = S.apps.filter(function (a) { return a.vacancy_id === vacId; });
    var by = {}; st.forEach(function (s) { var k = s.channel || 'meta'; var d = by[k] || (by[k] = { spend: 0, clicks: 0 }); d.spend += s.spend_cents || 0; d.clicks += s.clicks || 0; });
    var keys = Object.keys(by).filter(function (k) { return by[k].spend > 0; });
    if (!keys.length) return '';
    var tot = 0;
    var rows = keys.map(function (k) {
      var lab = KANAAL[k] || [k.charAt(0).toUpperCase() + k.slice(1), new RegExp(k, 'i')];
      var n = ap.filter(function (a) { return lab[1].test(a.source || ''); }).length;
      tot += by[k].spend;
      return '<tr><td><b>' + esc(lab[0]) + '</b></td><td class="r">' + eur(by[k].spend) + '</td><td class="r">' + num(by[k].clicks) + '</td><td class="r">' + n + '</td><td class="r">' + (n ? eur(Math.round(by[k].spend / n)) : '–') + '</td></tr>';
    }).join('');
    return '<div class="card section"><p class="card__label">Wat elk medium kostte</p><p class="hint" style="margin:-4px 0 12px">Per medium precies wat er is uitgegeven en wat het opleverde. We starten elk medium met een testtranche en schalen alleen op als er goede sollicitanten uit komen.</p><table class="tbl"><thead><tr><th>Medium</th><th class="r">Kosten</th><th class="r">Klikken</th><th class="r">Sollicitanten</th><th class="r">Per sollicitant</th></tr></thead><tbody>' + rows +
      (keys.length > 1 ? '<tr><td><b>Totaal</b></td><td class="r"><b>' + eur(tot) + '</b></td><td></td><td></td><td></td></tr>' : '') + '</tbody></table></div>';
  }
  /* ---------- vacaturestudio: vacature in 2 minuten + kanaaladvies vooraf ---------- */
  var KA = {
    meta: { naam: 'Facebook en Instagram', betaald: true, schat: [1500, 3500] },
    indeed: { naam: 'Indeed gesponsord', betaald: true, schat: [2000, 5000] },
    google: { naam: 'Google Zoeken', betaald: true, schat: [3000, 7000] },
    sites: { naam: 'Vacaturesites (gekoppeld)', betaald: false },
    gfj: { naam: 'Google for Jobs', betaald: false },
    pool: { naam: 'Monteurspool YoungDedicated', betaald: false }
  };
  var BUDGETS = [15000, 30000, 60000];
  function eurR(c) { return eur(Math.round(c / 500) * 500); }
  /* Rekent onze meetdata om naar een voorspelling per kanaal voor één testtranche van 14 dagen. */
  function kanaalModel(data, budget) {
    var by = {}; ((data && data.kanalen) || []).forEach(function (k) { if (k.kanaal) by[k.kanaal] = k; });
    var totS = 0, totA = 0; Object.keys(by).forEach(function (k) { totS += by[k].sollicitanten || 0; totA += by[k].aangenomen || 0; });
    var baseRate = totS >= 50 && totA ? totA / totS : 0.01;
    var rows = Object.keys(KA).map(function (key) {
      var c = KA[key], d = by[key] || {}, n = d.sollicitanten || 0, r = { key: key, naam: c.naam, betaald: c.betaald, n: n, inzet: 0, blijf: d.retentie_bekend ? [d.blijvers || 0, d.retentie_bekend] : null };
      r.rateGemeten = n >= 50; r.rate = r.rateGemeten ? (d.aangenomen || 0) / n : baseRate;
      if (c.betaald) {
        if (d.leads >= 50 && d.spend_cents) { var g = d.spend_cents / d.leads; r.cps = [Math.max(500, Math.min(d.cpl_min || g, g * 0.7)), g * 1.5]; r.kostenGemeten = true; }
        else { r.cps = c.schat.slice(); r.kostenGemeten = false; }
        r.mid = (r.cps[0] + r.cps[1]) / 2;
        r.cpa = r.rate > 0 ? r.mid / r.rate : null;
        r.zeker = r.kostenGemeten && n >= 200 ? 'Hoog' : n >= 50 ? 'Midden' : 'Laag';
        r.waarom = (r.kostenGemeten ? 'kosten gemeten' : 'kosten geschat, nog niet gemeten') + (n ? ', ' + num(n) + ' sollicitanten gemeten' : '');
      } else {
        var per14 = d.vacaturedagen ? n / d.vacaturedagen * 14 : 0;
        r.soll = per14 > 0 ? [Math.floor(per14 * 0.5), Math.max(1, Math.ceil(per14 * 1.5))] : [0, key === 'pool' ? 2 : 1];
        r.zeker = n >= 200 ? 'Hoog' : n >= 50 ? 'Midden' : 'Laag';
        r.waarom = n ? num(n) + ' sollicitanten gemeten' : key === 'pool' ? 'pool groeit nog' : 'nog weinig gemeten';
      }
      return r;
    });
    var paid = rows.filter(function (r) { return r.betaald; }).sort(function (a, b) { return (a.cpa || 1e12) - (b.cpa || 1e12); });
    var parts = budget < 20000 ? [2, 1] : [3, 2, 1], som = parts.reduce(function (t, x) { return t + x; }, 0), verdeeld = 0;
    paid.forEach(function (r, i) { if (i < parts.length) { r.inzet = Math.round(budget * parts[i] / som / 500) * 500; verdeeld += r.inzet; } });
    paid[0].inzet += budget - verdeeld;
    var tot = [0, 0], hires = 0;
    rows.forEach(function (r) {
      if (r.betaald) r.soll = r.inzet ? [Math.floor(r.inzet / r.cps[1]), Math.max(1, Math.ceil(r.inzet / r.cps[0]))] : null;
      if (r.soll) { tot[0] += r.soll[0]; tot[1] += r.soll[1]; hires += (r.soll[0] + r.soll[1]) / 2 * r.rate; }
    });
    return { rows: rows, paid: paid.filter(function (r) { return r.inzet; }), budget: budget, tot: tot, totN: totS, cpa: hires ? budget / hires : null };
  }
  function kanaalCard(opts) {
    opts = opts || {};
    if (S.kanaal === undefined) loadKanaal();
    if (!S.kanaal) return '<div class="card section"><p class="card__label">Kanaaladvies</p><p class="hint">' + (S.kanaal === false ? 'Het kanaaladvies laadt nu niet. Probeer het straks opnieuw.' : 'Kanaaladvies laden...') + '</p></div>';
    var B = S.kBudget || BUDGETS[0], m = kanaalModel(S.kanaal, B);
    var advies = m.paid.map(function (r) { return eur(r.inzet) + ' op ' + r.naam; });
    advies = advies.length > 1 ? advies.slice(0, -1).join(', ') + ' en ' + advies[advies.length - 1] : advies[0];
    var rows = m.rows.map(function (r) {
      var tag = r.betaald ? (r.inzet ? '<span class="ka-tag ka-tag--go">Testen</span>' : '<span class="ka-tag">Niet nu</span>') : '<span class="ka-tag ka-tag--go">Altijd aan</span>';
      var per100 = (Math.round(r.rate * 1000) / 10).toString().replace('.', ',');
      return '<tr' + (r.betaald && !r.inzet ? ' class="ka-off"' : '') + '><td><b>' + esc(r.naam) + '</b><br>' + tag + '</td><td class="r">' + (r.betaald ? (r.inzet ? eur(r.inzet) : '€0') : '€0') + '</td>' +
        '<td class="r">' + (r.soll ? r.soll[0] + ' tot ' + r.soll[1] : '·') + '</td>' +
        '<td class="r">' + (r.rateGemeten ? per100 : '±' + per100) + '</td>' +
        '<td class="r">' + (r.betaald ? (r.cpa ? eurR(r.cpa) : 'nog onbekend') : 'gratis') + '</td>' +
        '<td><b>' + r.zeker + '</b><br><small class="hint">' + esc(r.waarom) + (r.blijf ? ', na 3 maanden nog in dienst: ' + r.blijf[0] + ' van ' + r.blijf[1] : '') + '</small></td></tr>';
    }).join('');
    return '<div class="card section ka"><div class="ka__head"><div><p class="card__label">' + esc(opts.label || 'Kanaaladvies vooraf') + '</p><p class="ka__q">' + esc(opts.vraag || 'Waar vind je deze monteur?') + '</p></div>' +
      '<div class="chips ka__b" role="group" aria-label="Testbudget voor 14 dagen">' + BUDGETS.map(function (b) { return '<button class="chip" data-action="kbudget" data-v="' + b + '" aria-pressed="' + (b === B) + '">' + eur(b) + '</button>'; }).join('') + '</div></div>' +
      '<div class="ka__wrap"><table class="tbl ka__tbl"><thead><tr><th>Kanaal</th><th class="r">Inzet</th><th class="r">Sollicitanten in 14 dagen</th><th class="r">Aangenomen per 100</th><th class="r">Kosten per aanname</th><th>Zekerheid</th></tr></thead><tbody>' + rows +
      '<tr class="ka-tot"><td><b>Totaal</b></td><td class="r"><b>' + eur(B) + '</b></td><td class="r"><b>' + m.tot[0] + ' tot ' + m.tot[1] + '</b></td><td></td><td class="r"><b>' + (m.cpa ? 'ca. ' + eurR(m.cpa) : '·') + '</b></td><td><small class="hint">bandbreedte, geen belofte</small></td></tr></tbody></table></div>' +
      '<div class="ka__advies"><p><b>Ons advies:</b> begin met ' + eur(B) + ': ' + esc(advies) + '. Vacaturesites, Google for Jobs en onze pool staan er gratis naast.</p>' +
      '<p>Na 7 dagen kijken we naar goede sollicitanten. Goed: opschalen. Niet goed: stoppen en eerst de vacature verbeteren. Je ziet elke euro terug per kanaal. Ter vergelijking: een lege stoel kost je ' + eur(1040000) + ' per maand.</p>' + (opts.cta || '') + '</div>' +
      '<p class="hint ka__bron">Gemeten over ' + num(m.totN) + ' sollicitanten uit onze campagnes sinds 2024, alle klanten samen, zonder namen. Per beroep en regio kan het flink verschillen. Daarom begint elke vacature met een kleine test, en wordt dit advies met elke vacature scherper.</p></div>';
  }
  function loadKanaal() {
    S.kanaal = null;
    api.kanaal().then(function (d) { S.kanaal = d && d.kanalen ? d : false; render(); }).catch(function () { S.kanaal = false; render(); });
  }
  function studioTekst(u) {
    var l = function (t, xs) { return xs && xs.length ? '\n' + t + '\n' + xs.map(function (x) { return '- ' + x; }).join('\n') + '\n' : ''; };
    return u.titel + '\n' + u.kop + '\n\n' + u.intro + '\n' + l('Wat je doet', u.taken) + l('Wat je meebrengt', u.eisen) + l('Wat je krijgt', u.aanbod) + weekTekst(u) + '\n' + u.solliciteren;
  }
  function weekTekst(u) {
    var w = u.week || {};
    if (!w.goede_dag && !w.zwaarste_kant) return '';
    return '\nZo ziet je week eruit\n' + (w.goede_dag ? 'Een goede dag: ' + w.goede_dag + '\n' : '') + (w.zwaarste_kant ? 'Eerlijk is eerlijk: ' + w.zwaarste_kant + '\n' : '');
  }
  function viewStudio() {
    var st = S.studio || (S.studio = { step: 'invoer', mode: 'vragen', inv: {} }), inv = st.inv, u = st.uit;
    var steps = ['Vacature', 'Kanaaladvies', 'Plaatsen'], cur = st.step === 'klaar' ? 1 : 0;
    var h = '<p><a class="hint" href="#/vacatures">&lsaquo; Vacatures</a></p><h1>Nieuwe vacature</h1><p class="sub">In 2 minuten een vacature die monteurs lezen. Daarna zie je per kanaal wat hij je oplevert, voordat je iets uitgeeft.</p>' +
      '<div class="card"><ol class="stepper">' + steps.map(function (s, i) { return '<li class="' + (i < cur ? 'done' : i === cur ? 'cur' : '') + '"><span>' + (i < cur ? '&#10003;' : i + 1) + '</span>' + s + '</li>'; }).join('') + '</ol></div>';
    if (st.step === 'invoer' || st.step === 'fout') {
      var f = function (id, lab, val, ph) { return '<label for="' + id + '">' + lab + '</label><input type="text" id="' + id + '" value="' + esc(val || '') + '" placeholder="' + esc(ph) + '">'; };
      var salarisVeld = f('st-salaris', 'Wat verdient hij? Van, tot en wat erbij', inv.salaris, 'Bijvoorbeeld €3.000 tot €3.600 bruto, bus mee naar huis');
      var weekVelden = f('st-werkdag', 'Wat maakt een goede werkdag bij jullie?', inv.werkdag, 'Bijvoorbeeld storing opgelost, klant blij, om half 5 thuis') +
        f('st-keerzijde', 'Wat is de zwaarste kant van dit werk?', inv.keerzijde, 'Eerlijk: bijvoorbeeld kruipruimtes, of één week per maand storingsdienst');
      h += '<div class="card section studio">' + (st.step === 'fout' ? '<p class="studio__err">' + esc(st.err || 'Dat lukte niet. Probeer het nog een keer.') + '</p>' : '') +
        '<div class="chips" role="group" aria-label="Hoe wil je beginnen"><button class="chip" data-action="stmode" data-v="vragen" aria-pressed="' + (st.mode === 'vragen') + '">Beantwoord 6 vragen</button><button class="chip" data-action="stmode" data-v="plak" aria-pressed="' + (st.mode === 'plak') + '">Plak je oude vacature</button></div>' +
        (st.mode === 'plak' ? '<label for="st-tekst">Je huidige vacaturetekst</label><textarea id="st-tekst" rows="10" placeholder="Plak hier de tekst van je vacature, of een link-tekst uit je eigen site.">' + esc(inv.tekst || '') + '</textarea>' + salarisVeld + weekVelden
          : f('st-functie', 'Welke functie?', inv.functie, 'Bijvoorbeeld servicemonteur warmtepompen') + f('st-werk', 'Wat gaat hij doen?', inv.werk, 'Bijvoorbeeld onderhoud en storingen bij particulieren') +
            f('st-plaats', 'Vanaf waar werkt hij?', inv.plaats, 'Bijvoorbeeld Nieuwegein, klanten in regio Utrecht') + salarisVeld + weekVelden +
            f('st-waarom', 'Waarom blijft iemand bij jullie?', inv.waarom, 'Wat zeggen je beste mensen als een vriend het vraagt?')) +
        '<p style="margin-top:18px"><button class="btn btn--gold" data-action="stgo">Schrijf mijn vacature</button></p><p class="hint">We schrijven in monteurstaal en verzinnen niets. Wat ontbreekt, zie je als fixpunt.</p></div>';
      return h;
    }
    if (st.step === 'bezig') return h + '<div class="card section studio studio--busy" aria-live="polite"><span class="spin" aria-hidden="true"></span><div><p><b>We schrijven je vacature.</b></p><p class="hint">Meestal binnen een halve minuut. Daarna zie je je score en het kanaaladvies.</p></div></div>';
    var li = function (xs) { return '<ul class="vprev__l">' + (xs || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; };
    var q = new URLSearchParams({ functie: u.titel || inv.functie || '', plaats: u.plaats || inv.plaats || '', salaris: inv.salaris || '', waarom: inv.waarom || '', bron: 'portaal-studio' });
    h += '<div class="studio-grid section"><div class="card vprev"><p class="card__label">Zo ziet de monteur hem</p><h2 class="vprev__t">' + esc(u.titel) + '</h2><p class="vprev__k">' + esc(u.kop) + '</p>' +
      '<div class="vprev__tags">' + (u.tags || []).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div><p>' + esc(u.intro) + '</p>' +
      '<p class="vprev__h">Wat je doet</p>' + li(u.taken) + '<p class="vprev__h">Wat je meebrengt</p>' + li(u.eisen) + '<p class="vprev__h">Wat je krijgt</p>' + li(u.aanbod) +
      (u.week && (u.week.goede_dag || u.week.zwaarste_kant) ? '<div class="vprev__week"><p class="vprev__h">Zo ziet je week eruit</p>' + (u.week.goede_dag ? '<p><b>Een goede dag.</b> ' + esc(u.week.goede_dag) + '</p>' : '') + (u.week.zwaarste_kant ? '<p><b>Eerlijk is eerlijk.</b> ' + esc(u.week.zwaarste_kant) + '</p>' : '') + '</div>' : '') +
      '<p><b>' + esc(u.solliciteren) + '</b></p>' +
      '<div class="row" style="margin-top:16px"><button class="btn btn--ghost btn--sm" data-action="stcopy">Kopieer tekst</button><button class="btn btn--ghost btn--sm" data-action="stnew">Nieuwe vacature</button></div></div>' +
      '<div class="studio-side"><div class="card card--dark"><p class="card__label">Aantrekkelijkheid</p><p class="big">' + u.score_na + ' <small>was ' + u.score_voor + '</small></p><p class="muted" style="margin-top:10px">Hoeveel van wat monteurs zoeken in je vacature staat: salaris, het werk, een echte werkdag, de eerlijke keerzijde, regio, tijden, bus, team, drempel, groei en taal.</p></div>' +
      ((u.fixpunten || []).length ? '<div class="card"><p class="card__label">Eerst fixen</p>' + u.fixpunten.map(function (x) { return '<p class="fix"><b>' + esc(x.kop) + '</b> ' + esc(x.tekst) + '</p>'; }).join('') + '<p class="hint" style="margin-top:12px">Vul aan en schrijf opnieuw: je score gaat omhoog.</p><p><button class="btn btn--ghost btn--sm" data-action="stedit">Aanvullen</button></p></div>' : '') +
      '</div></div>';
    h += kanaalCard({ cta: '<p class="row" style="margin-top:14px"><a class="btn btn--gold" href="/plaats-je-vacature/?' + esc(q.toString()) + '">Plaats deze vacature</a><span class="hint">Je kiest je pakket. De test zetten we samen met jou klaar.</span></p>' });
    return h;
  }
  function studioKeep() {
    var st = S.studio, v = function (id) { var el = document.getElementById(id); return el ? el.value : undefined; };
    ['tekst', 'functie', 'werk', 'plaats', 'salaris', 'werkdag', 'keerzijde', 'waarom'].forEach(function (k) { var x = v('st-' + k); if (x !== undefined) st.inv[k] = x; });
    return st.inv;
  }
  var studioPoll = null;
  function studioStart(inv) {
    S.studio.inv = inv; S.studio.step = 'bezig'; S.studio.err = null; render();
    clearInterval(studioPoll);
    api.studioStart(inv).then(function (id) {
      var t0 = Date.now();
      studioPoll = setInterval(function () {
        api.studioGet(id).then(function (r) {
          if (!r || r.status === 'wachtrij' || r.status === 'bezig') {
            if (Date.now() - t0 > 120000) { clearInterval(studioPoll); S.studio.step = 'fout'; S.studio.err = 'Dit duurt te lang. Probeer het nog een keer.'; if (route() === 'nieuw') render(); }
            return;
          }
          clearInterval(studioPoll);
          if (r.status === 'klaar' && r.uitkomst) { S.studio.uit = r.uitkomst; S.studio.step = 'klaar'; }
          else { S.studio.step = 'fout'; S.studio.err = 'Het schrijven lukte niet. Probeer het nog een keer.'; }
          if (route() === 'nieuw') { render(); window.scrollTo(0, 0); }
        }).catch(function () {});
      }, 2500);
    }).catch(function (e) { S.studio.step = 'fout'; S.studio.err = (e && e.message) || null; render(); });
  }
  /* ---------- wervingsmotor: budgetpot (fase 2), blijvers (fase 3), wervingsacties met één tik (fase 4) ---------- */
  var ACTIE = {
    test: ['Testtranche', 'We zetten de test klaar volgens het kanaaladvies.'],
    opschalen: ['Opschalen', 'Meer budget op het kanaal dat nu de beste sollicitanten geeft.'],
    pauzeren: ['Pauzeren', 'Betaalde advertenties stoppen. Gratis kanalen blijven aan.'],
    herstarten: ['Herstarten', 'Advertenties weer aan, met wat we geleerd hebben.'],
    nieuwe_advertentie: ['Nieuwe advertentie testen', 'Een nieuw beeld of nieuwe tekst naast de huidige, de beste wint.'],
    pool_uitnodigen: ['Monteurs uit de pool uitnodigen', 'Monteurs uit onze pool die passen krijgen je vacature.'],
    oude_sollicitanten: ['Oude sollicitanten opnieuw benaderen', 'Wie eerder solliciteerde en nog zoekt, krijgt een bericht.'],
    vacature_verbeteren: ['Vacature verbeteren', 'We herschrijven je vacature op de fixpunten.']
  };
  var A_STATUS = { aangevraagd: 'Aangevraagd', goedgekeurd: 'Goedgekeurd', loopt: 'Loopt', klaar: 'Klaar', afgewezen: 'Niet gedaan' };
  function isAdmin() { return demo ? S.as === 'yd' : !!(S.profile && S.profile.role === 'yd_admin'); }
  function loadMotor() {
    if (S.motorOrg === S.orgId) return; S.motorOrg = S.orgId; S.acties = null; S.blijvers = null;
    Promise.all([api.acties(S.orgId), api.blijvers(S.orgId)]).then(function (r) { S.acties = r[0] || []; S.blijvers = r[1] || []; render(); })
      .catch(function () { S.acties = S.acties || []; S.blijvers = S.blijvers || []; render(); });
  }
  function vacSpend(vacId) { return S.stats.filter(function (s) { return s.vacancy_id === vacId; }).reduce(function (t, s) { return t + (s.spend_cents || 0); }, 0); }
  function openBedrag(vacId) { return (S.acties || []).filter(function (a) { return a.vacancy_id === vacId && /aangevraagd|goedgekeurd|loopt/.test(a.status); }).reduce(function (t, a) { return t + (a.bedrag_cents || 0); }, 0); }
  function potCard(v) {
    var besteed = vacSpend(v.id), open = openBedrag(v.id), pl = v.budget_plafond_cents, edit = S.potEdit === v.id;
    var ruimte = pl == null ? null : Math.max(0, pl - besteed - open);
    var pB = pl ? Math.min(100, besteed / pl * 100) : 0, pO = pl ? Math.min(100 - pB, open / pl * 100) : 0;
    return '<div class="card section pot"><div class="pot__head"><div><p class="card__label">Budgetpot</p><p class="big">' + (pl == null ? eur(besteed) + ' <small>besteed, geen plafond</small>' : eur(ruimte) + ' <small>ruimte van ' + eur(pl) + '</small>') + '</p></div>' +
      (edit ? '' : '<button class="btn btn--ghost btn--sm" data-action="potedit" data-id="' + v.id + '">' + (pl == null ? 'Plafond instellen' : 'Plafond wijzigen') + '</button>') + '</div>' +
      (pl ? '<div class="pot__bar" role="img" aria-label="' + eur(besteed) + ' besteed, ' + eur(open) + ' aangevraagd, ' + eur(ruimte) + ' ruimte"><span class="pot__b" style="width:' + pB.toFixed(1) + '%"></span><span class="pot__o" style="width:' + pO.toFixed(1) + '%"></span></div>' : '') +
      '<div class="pot__legend"><span><i class="dot" style="background:#111"></i>Besteed <b>' + eur(besteed) + '</b></span><span><i class="dot" style="background:#d1b75c"></i>Aangevraagd <b>' + eur(open) + '</b></span>' + (pl != null ? '<span><i class="dot" style="background:#e7e4da"></i>Ruimte <b>' + eur(ruimte) + '</b></span>' : '') + '</div>' +
      (edit ? '<div class="pot__edit"><label for="pot-in">Maximaal mediabudget voor deze vacature</label><div class="row"><input id="pot-in" type="number" min="0" step="50" inputmode="numeric" value="' + (pl != null ? Math.round(pl / 100) : '') + '" placeholder="Bijvoorbeeld 900"><button class="btn btn--gold btn--sm" data-action="potsave" data-id="' + v.id + '">Opslaan</button><button class="btn btn--ghost btn--sm" data-action="potclear" data-id="' + v.id + '">Geen plafond</button></div></div>' : '') +
      '<p class="hint" style="margin-top:12px">Jij bepaalt het plafond. Wij zetten geld alleen in met tests van ' + eur(15000) + ' tot ' + eur(60000) + ', en schalen pas op als er goede sollicitanten uit komen. Boven je plafond gaat niets.</p></div>';
  }
  function actiesCard(v) {
    var mine = (S.acties || []).filter(function (a) { return a.vacancy_id === v.id; });
    var lopend = function (s) { return mine.some(function (a) { return a.soort === s && a.status === 'aangevraagd'; }); };
    var live = v.status === 'live';
    var knoppen = [['opschalen', 'Opschalen met ' + eur(15000)], [live ? 'pauzeren' : 'herstarten', live ? 'Pauzeren' : 'Herstarten'], ['nieuwe_advertentie'], ['pool_uitnodigen'], ['oude_sollicitanten'], ['vacature_verbeteren']];
    var h = '<div class="card section acts"><p class="card__label">Wervingsacties</p><p class="hint" style="margin:-4px 0 14px">Eén tik is genoeg. Wij zetten het klaar en je ziet hieronder wat we deden. Kost iets geld, dan gaat het pas live na jouw akkoord.</p><div class="acts__grid">' +
      knoppen.map(function (k) {
        var s = k[0], A = ACTIE[s], wacht = lopend(s);
        return '<button class="act" data-action="actie" data-soort="' + s + '" data-id="' + v.id + '"' + (wacht ? ' disabled' : '') + '><b>' + esc(k[1] || A[0]) + '</b><span>' + esc(wacht ? 'Aangevraagd, we pakken hem op.' : A[1]) + '</span></button>';
      }).join('') + '</div>';
    h += '<p class="card__label" style="margin-top:22px">Wat we deden</p>';
    h += mine.length ? '<ol class="tl">' + mine.map(function (a) {
      var A = ACTIE[a.soort] || [a.soort];
      return '<li class="tl__i tl__i--' + a.status + '"><div class="tl__top"><b>' + esc(A[0]) + (a.bedrag_cents ? ' · ' + eur(a.bedrag_cents) : '') + '</b><span class="pill pill--' + (a.status === 'klaar' || a.status === 'loopt' ? 'live' : a.status === 'afgewezen' ? 'gepauzeerd' : 'concept') + '">' + A_STATUS[a.status] + '</span></div>' +
        '<p class="hint">' + fdate(a.created_at) + (a.aangevraagd_naam ? ', aangevraagd door ' + esc(a.aangevraagd_naam) : '') + '</p>' +
        (a.uitkomst ? '<p>' + esc(a.uitkomst) + '</p>' : a.status === 'aangevraagd' ? '<p class="hint">We kijken er binnen een werkdag naar.</p>' : '') +
        (isAdmin() ? '<div class="tl__admin"><input type="text" id="au-' + a.id + '" placeholder="Wat we deden (ziet de klant)" value="' + esc(a.uitkomst || '') + '"><div class="row">' +
          ['goedgekeurd', 'loopt', 'klaar', 'afgewezen'].map(function (st) { return '<button class="btn btn--ghost btn--sm" data-action="actiestatus" data-id="' + a.id + '" data-v="' + st + '"' + (a.status === st ? ' aria-pressed="true"' : '') + '>' + A_STATUS[st] + '</button>'; }).join('') + '</div></div>' : '') + '</li>';
    }).join('') + '</ol>' : '<p class="hint">Nog geen acties. Na dag 7 kijken we naar je sollicitanten en zetten we hier wat we doen.</p>';
    return h + '</div>';
  }
  /* Blijvers: de monteur krijgt na 1 week en 1, 3 en 6 maanden een korte check. De werkgever ziet het signaal, nooit de woorden. */
  var MOMENTEN = [['1w', '1 week'], ['1m', '1 mnd'], ['3m', '3 mnd'], ['6m', '6 mnd']];
  var SIGNAAL = { goed: ['Gaat goed', 'ok'], let_op: ['Let op', 'warn'], risico: ['Aandacht nodig', 'risk'] };
  var COACH = {
    reistijd: ['Reistijd', 'De reistijd valt zwaar. Bespreek een andere startplek, eerder vrij op vrijdag, of de bus mee naar huis.'],
    afspraken: ['Afspraken', 'Iets klopt niet met wat is afgesproken (salaris, uren of bus). Loop de afspraken uit het gesprek samen na en zet ze op papier.'],
    werk: ['Het werk', 'Het werk is anders dan verwacht. Vraag welk werk je nieuwe collega meer of minder wil doen en kijk wat kan.'],
    begeleiding: ['Uitleg en hulp', 'Er is te weinig uitleg. Koppel je nieuwe collega aan een vaste maat en plan elke week een kwartier.'],
    spullen: ['Spullen', 'Gereedschap, kleding of bus is niet op orde. Dat is snel te fixen en zegt veel.']
  };
  function blijversVan(appId) { return (S.blijvers || []).filter(function (b) { return b.application_id === appId; }); }
  function blijverLaatste(appId) { return blijversVan(appId).filter(function (b) { return b.signaal; }).sort(function (a, b) { return new Date(b.beantwoord_at) - new Date(a.beantwoord_at); })[0] || null; }
  function blijversCard(vacId) {
    var hired = S.apps.filter(function (a) { return a.stage === 'aangenomen' && (!vacId || a.vacancy_id === vacId); });
    if (!hired.length) return '';
    var h = '<div class="card section blij"><p class="card__label">Blijvers</p><p class="hint" style="margin:-4px 0 14px">Na 1 week en na 1, 3 en 6 maanden vragen wij je nieuwe collega kort hoe het gaat. Jij ziet alleen het signaal, nooit de woorden. Zo hoor je eerlijk wat er speelt en stuur je op tijd bij.</p>';
    h += hired.map(function (a) {
      var l = blijversVan(a.id), last = blijverLaatste(a.id);
      var dots = MOMENTEN.map(function (m) {
        var b = l.find(function (x) { return x.moment === m[0]; });
        var cls = b && b.signaal ? SIGNAAL[b.signaal][1] : b && b.verstuurd_at ? 'sent' : 'todo';
        var tip = b && b.signaal ? SIGNAAL[b.signaal][0] : b && b.verstuurd_at ? 'Gevraagd, nog geen antwoord' : b ? 'Gepland ' + dday(b.due_at) : 'Gepland';
        return '<span class="bd bd--' + cls + '" title="' + esc(m[1] + ': ' + tip) + '"><i></i>' + m[1] + '</span>';
      }).join('');
      var tips = last && last.signaal !== 'goed' ? (last.thema || []).filter(function (t) { return COACH[t]; }).map(function (t) { return '<p class="coach"><b>' + COACH[t][0] + '.</b> ' + COACH[t][1] + '</p>'; }).join('') : '';
      if (last && last.signaal === 'risico' && !tips) tips = '<p class="coach"><b>Bel deze week.</b> Er speelt iets. Vraag open hoe het gaat en wat er beter kan. Wat er precies gezegd is, blijft bij ons.</p>';
      return '<div class="blij__r"><div class="blij__p"><b>' + esc(name(a)) + '</b><span class="hint">Aangenomen ' + (a.stage_changed_at ? dday(a.stage_changed_at) : '') + '</span>' +
        (last ? '<span class="sig sig--' + SIGNAAL[last.signaal][1] + '">' + SIGNAAL[last.signaal][0] + '</span>' : '') + '</div><div class="blij__d">' + dots + '</div>' + tips + '</div>';
    }).join('');
    return h + '</div>';
  }
  function blijversAlert() {
    var risk = S.apps.filter(function (a) { var l = blijverLaatste(a.id); return a.stage === 'aangenomen' && l && l.signaal !== 'goed' && hoursSince(l.beantwoord_at) < 24 * 30; });
    if (!risk.length) return '';
    return '<div class="card section blij blij--alert"><p class="card__label">Blijvers</p><p><b>' + (risk.length === 1 ? esc(name(risk[0])) + ' heeft' : risk.length + ' nieuwe collega\'s hebben') + ' aandacht nodig.</b> Kijk bij de vacature wat er speelt en wat je kunt doen.</p>' +
      '<p><a class="btn btn--ghost btn--sm" href="#/vacatures/' + risk[0].vacancy_id + '">Bekijk</a></p></div>';
  }
  function actieAanvragen(vacId, soort, bedrag, params) {
    return api.actieAanvragen(vacId, soort, bedrag || 0, params || {}).then(function (a) {
      S.acties = [a].concat(S.acties || []); toast('Aangevraagd. We zetten het klaar en melden het hier.'); render();
    }).catch(function (e) { var m = (e && e.message) || 'Dat lukte niet. Probeer het opnieuw.'; toast(m.charAt(0).toUpperCase() + m.slice(1) + '.'); render(); });
  }
  function chartMonthly(vacId) {
    var ds = S.stats.filter(function (s) { return vacId === 'all' || s.vacancy_id === vacId; }).map(function (s) { return s.date; }).sort();
    return ds.length > 1 && (new Date(ds[ds.length - 1]) - new Date(ds[0])) / 864e5 > 62;
  }
  function chart(vacId) {
    var st = S.stats.filter(function (s) { return vacId === 'all' || s.vacancy_id === vacId; });
    var ds = st.map(function (s) { return s.date; }).sort();
    var monthly = ds.length > 1 && (new Date(ds[ds.length - 1]) - new Date(ds[0])) / 864e5 > 62;
    var by = {}; st.forEach(function (s) { var k = monthly ? s.date.slice(0, 7) + '-01' : s.date; var d = by[k] || (by[k] = { spend: 0, leads: 0 }); d.spend += s.spend_cents; d.leads += s.leads; });
    var days = Object.keys(by).sort().slice(monthly ? -12 : -30);
    if (!days.length) return '<div class="empty">Nog geen campagnedata. Die verschijnt zodra de campagne draait.</div>';
    var W = 720, H = 220, P = { l: 44, r: 36, t: 12, b: 26 }, iw = W - P.l - P.r, ih = H - P.t - P.b;
    var maxS = Math.max.apply(null, days.map(function (d) { return by[d].spend; })) || 1;
    var maxL = Math.max(3, Math.max.apply(null, days.map(function (d) { return by[d].leads; })));
    var bw = iw / days.length;
    var bars = days.map(function (d, i) { var hgt = by[d].spend / maxS * ih; return '<rect x="' + (P.l + i * bw + bw * 0.18).toFixed(1) + '" y="' + (P.t + ih - hgt).toFixed(1) + '" width="' + (bw * 0.64).toFixed(1) + '" height="' + hgt.toFixed(1) + '" rx="3" fill="#d1b75c"><title>' + d + ': ' + eur(by[d].spend) + ', ' + by[d].leads + ' sollicitanten</title></rect>'; }).join('');
    var pts = days.map(function (d, i) { return (P.l + i * bw + bw / 2).toFixed(1) + ',' + (P.t + ih - by[d].leads / maxL * ih).toFixed(1); });
    var dots = days.map(function (d, i) { return by[d].leads ? '<circle cx="' + (P.l + i * bw + bw / 2).toFixed(1) + '" cy="' + (P.t + ih - by[d].leads / maxL * ih).toFixed(1) + '" r="3.5" fill="#00a882"/>' : ''; }).join('');
    var lbl = days.map(function (d, i) { return i % Math.ceil(days.length / 6) === 0 ? '<text x="' + (P.l + i * bw + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + new Date(d).toLocaleDateString('nl-NL', monthly ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }) + '</text>' : ''; }).join('');
    var grid = [0, 0.5, 1].map(function (f) { var y = P.t + ih - f * ih; return '<line x1="' + P.l + '" x2="' + (W - P.r) + '" y1="' + y + '" y2="' + y + '" stroke="#ece9df"/><text x="' + (P.l - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + eur(maxS * f) + '</text><text x="' + (W - P.r + 6) + '" y="' + (y + 4) + '">' + (f === 0.5 ? '' : Math.round(maxL * f)) + '</text>'; }).join('');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Besteding en sollicitanten per ' + (monthly ? 'maand' : 'dag') + '">' + grid + bars +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#00a882" stroke-width="2.5" stroke-linejoin="round"/>' + dots + lbl + '</svg>' +
      '<div class="legend"><span><i style="background:#d1b75c"></i>Besteed per ' + (monthly ? 'maand' : 'dag') + ' (links)</span><span><i style="background:#00a882"></i>Leads uit advertenties per ' + (monthly ? 'maand' : 'dag') + ' (rechts)</span></div>';
  }

  function viewResults() {
    if (S.vacFilter === 'all' && S.vacancies.length === 1) S.vacFilter = S.vacancies[0].id;
    var m = metrics(S.vacFilter);
    var left = Math.max(0, m.budget - m.spend);
    var perDay = m.days ? Math.round(m.spend / m.days) : 0;
    var h = '<div class="row" style="justify-content:space-between;align-items:flex-start"><div><h1>Resultaten</h1><p class="sub">Live. Waar je geld heen gaat en wat het oplevert.</p></div><a class="btn btn--ghost" href="#/rapport">Maandrapport (pdf)</a></div>' + vacChips(S.vacancies.length > 1);
    h += '<div class="kpis">' +
      '<div class="kpi"><span>Besteed</span><b>' + eur(m.spend) + '</b></div>' +
      '<div class="kpi"><span>Sollicitanten</span><b>' + m.apps + '</b></div>' +
      '<div class="kpi"><span>Per sollicitant</span><b>' + eur(m.cpa) + '</b></div>' +
      '<div class="kpi"><span>Geschikt</span><b>' + m.qual + '</b></div>' +
      (m.hired ? '<div class="kpi kpi--hl"><span>Per aangenomen medewerker</span><b>' + eur(m.cph) + '</b></div></div>' : '<div class="kpi kpi--hl"><span>Per geschikte kandidaat</span><b>' + (m.qual ? eur(m.cpq) : '–') + '</b></div></div>');
    h += '<div class="grid grid-2">' +
      '<div class="card"><p class="card__label">Waar gaat je geld heen</p>' +
        S.vacancies.filter(function (v) { return pakketOf(v); }).map(function (v) { var pk = pakketOf(v); return '<div class="money-row"><span>Pakket ' + pk.name + ': ' + esc(v.title) + '</span><b>' + eur(pk.price) + ' p/m</b></div>'; }).join('') +
        (S.vacancies.some(function (v) { return !v.pakket && v.plan === 'jaar'; }) ?
          '<div class="money-row"><span>Jaarmodel per vacature</span><b>' + eur(PRICE.jaar) + ' p/m</b></div>' +
          '' : '') +
        (S.vacancies.some(function (v) { return !v.pakket && v.plan === 'vacature'; }) ?
          '<div class="money-row"><span>Vacature, eenmalig</span><b>' + eur(PRICE.vacature) + '</b></div>' +
          '' : '') +
        '<div class="money-row"><span>Bereik</span><b>inbegrepen</b></div>' + sitesRow(S.vacFilter) +
        '<div class="money-row"><span>Ingezet in advertenties (Facebook en Instagram)</span><b>' + eur(m.spend) + '</b></div>' +
        (m.pending ? '<div class="money-row"><span>Extra budget, wacht op betaling</span><b>' + eur(m.pending) + '</b></div>' : '') +
        '<p style="margin-top:16px"><button class="btn btn--gold btn--block" data-action="buy">Meer reacties? Verhoog je budget</button></p></div>' +
      '<div class="card"><p class="card__label">Van bereik naar aanname</p><div class="funnel">' + funnelRows(m) + '</div>' +
        '<p class="hint" style="margin-top:12px">Een klik betekent: iemand opende je vacaturepagina of formulier.</p></div>' +
      '</div>';
    var cr = credit();
    if (demo) h += '<div class="card section"><p class="card__label">Cashback uit het netwerk</p><div class="row" style="justify-content:space-between"><div><b class="big" style="font-size:32px">' + eur(cr.credit) + '</b><p class="hint">Tegoed voor je volgende vacature</p></div><div class="hint" style="max-width:420px">Wijs je een geschikte kandidaat af die toestemming gaf, dan bieden wij hem aan in ons recruitersnetwerk. Wordt hij elders aangenomen, dan krijg jij een deel van de fee terug.</div></div>' +
      cr.list.map(function (p) { return '<div class="money-row"><span>' + esc(p.initials) + ' · ' + esc(p.role) + ', geplaatst via ' + esc(p.recruiter) + '</span><b>+ ' + eur(Math.round(p.fee_cents * 0.2)) + '</b></div>'; }).join('') + '</div>';
    h += '<div class="card section"><p class="card__label">' + (chartMonthly(S.vacFilter) ? 'Per maand, laatste 12 maanden met campagne' : 'Laatste 30 dagen') + '</p>' + chart(S.vacFilter) + '</div>';
    var src = {}; scope(S.apps).forEach(function (a) { src[a.source || 'Onbekend'] = (src[a.source || 'Onbekend'] || 0) + 1; });
    h += '<div class="card section"><p class="card__label">Waar komen je sollicitanten vandaan</p>' + Object.keys(src).sort(function (a, b) { return src[b] - src[a]; }).map(function (k) { return '<div class="money-row"><span>' + esc(k) + '</span><b>' + src[k] + '</b></div>'; }).join('') + '</div>';
    return h;
  }
  function funnelRows(m) {
    var rows = [['Bereik', m.reach], ['Klikken', m.clicks], ['Sollicitanten', m.apps], ['Geschikt', m.qual], ['Aangenomen', m.hired]];
    var max = Math.log10((rows[0][1] || 1) + 1);
    return rows.map(function (r) { var w = r[1] ? Math.max(3, Math.log10(r[1] + 1) / max * 100) : 0; return '<div class="funnel__row"><span>' + r[0] + '</span><div class="funnel__bar" style="width:' + w + '%"></div><b>' + num(r[1]) + '</b></div>'; }).join('');
  }

  function vacDay(v) { return !v.pakket && v.plan === 'vacature' && v.start_date ? Math.min(60, Math.max(1, Math.ceil((Date.now() - new Date(v.start_date)) / 864e5))) : null; }
  function viewVacancies() {
    var h = '<div class="row" style="justify-content:space-between;align-items:flex-start"><div><h1>Vacatures</h1><p class="sub">Alles wat nu voor je werft.</p></div>' +
      '<a class="btn btn--gold" href="#/nieuw">+ Nieuwe vacature</a>' + '</div><div class="list">';
    h += S.vacancies.map(function (v) {
      var m = metrics(v.id), day = vacDay(v);
      return '<a class="card vac vac--link" href="#/vacatures/' + v.id + '"><div class="vac__main"><span class="pill pill--' + v.status + '">' + esc(v.status) + '</span>' +
        '<p class="vac__title" style="margin-top:8px">' + esc(v.title) + '</p><p class="hint" style="margin:2px 0 0">' + esc(v.location || '') + ' · ' + (v.status === 'concept' ? 'Aanvraag ingediend' : pakketOf(v) ? 'Pakket ' + pakketOf(v).name + (v.opgezegd_per ? ', opgezegd' : '') : day ? 'Dag ' + day + ' van 60' : 'Jaarmodel') + (v.selection_by_yd ? ' · Selectie door ons' : '') + '</p></div>' +
        '<div class="row"><div class="kpi"><span>Sollicitanten</span><b>' + m.apps + '</b></div><div class="kpi"><span>Geschikt</span><b>' + m.qual + '</b></div><div class="kpi"><span>Besteed</span><b>' + eur(m.spend) + '</b></div></div>' +
        '<span class="vac__go" aria-hidden="true">&rsaquo;</span></a>';
    }).join('');
    return h + '</div>';
  }
  function viewVacancy(id) {
    var v = vac(id); if (!v.id) return viewVacancies();
    var m = metrics(id), day = vacDay(v);
    var steps = v.milestones || [{ label: 'Aanvraag', done: true }, { label: 'Kick-off', done: v.status !== 'concept' }, { label: 'Betaald', done: v.status !== 'concept' }, { label: 'Live', done: v.status === 'live' || v.status === 'vervuld' }, { label: 'Vervuld', done: v.status === 'vervuld' }];
    var h = '<p><a class="hint" href="#/vacatures">&lsaquo; Alle vacatures</a></p><h1>' + esc(v.title) + '</h1><p class="sub">' + esc(v.location || '') + ' · ' + (pakketOf(v) ? 'Pakket ' + pakketOf(v).name + ', ' + eur(pakketOf(v).price) + ' per maand' : day ? 'Dag ' + day + ' van 60, garantiecheck op dag 30' : v.plan === 'jaar' ? 'Jaarmodel, doorlopend' : '') + '</p>';
    h += '<div class="card"><ol class="stepper">' + steps.map(function (st, i) { var cur = !st.done && (i === 0 || steps[i - 1].done); return '<li class="' + (st.done ? 'done' : cur ? 'cur' : '') + '"><span>' + (st.done ? '&#10003;' : i + 1) + '</span>' + st.label + '</li>'; }).join('') + '</ol>' +
      journeyHint(v, steps) + '</div>' + (pakketOf(v) ? pakketCard(v) + afspraakCard(v) : v.status === 'live' ? guarantee(v, m, day) : '');
    h += '<div class="kpis section"><div class="kpi"><span>Sollicitanten</span><b>' + m.apps + '</b></div><div class="kpi"><span>Geschikt</span><b>' + m.qual + '</b></div><div class="kpi"><span>Aangenomen</span><b>' + m.hired + '</b></div><div class="kpi"><span>Besteed</span><b>' + eur(m.spend) + '</b></div><div class="kpi kpi--hl"><span>Per geschikte kandidaat</span><b>' + (m.qual ? eur(m.cpq) : '–') + '</b></div></div>';
    h += costCard(v.id);
    loadMotor();
    h += potCard(v);
    var tWacht = (S.acties || []).some(function (a) { return a.vacancy_id === v.id && a.soort === 'test' && a.status === 'aangevraagd'; });
    h += kanaalCard({ label: 'Kanaaladvies', vraag: 'Waar zet je de volgende test in?', cta: '<p class="row" style="margin-top:14px"><button class="btn btn--gold" data-action="ktest" data-id="' + v.id + '"' + (tWacht ? ' disabled' : '') + '>' + (tWacht ? 'Test aangevraagd' : 'Vraag deze test aan (' + eur(S.kBudget || BUDGETS[0]) + ')') + '</button><span class="hint">We zetten hem klaar, jij keurt eerst. Na 7 dagen zie je hier wat hij opleverde.</span></p>' });
    h += actiesCard(v);
    h += blijversCard(v.id);
    var ch = v.channels || [];
    if (ch.length) {
      var tot = ch.reduce(function (t, c) { return t + c.clicks; }, 0) || 1;
      h += '<div class="card section"><p class="card__label">Waar staat je vacature</p><p class="hint" style="margin:-4px 0 12px">Betaald op Instagram en Facebook, en gratis op vacaturesites en Google. Eén vacature, overal tegelijk.</p><table class="tbl"><thead><tr><th>Kanaal</th><th>Soort</th><th>Status</th><th class="r">Bezoekers</th></tr></thead><tbody>' +
        ch.map(function (c) { return '<tr><td><b>' + esc(c.name) + '</b><div class="minibar"><span style="width:' + Math.round(c.clicks / tot * 100) + '%"></span></div></td><td>' + c.kind + '</td><td><span class="pill pill--' + (c.status === 'live' ? 'live' : 'gepauzeerd') + '">' + c.status + '</span></td><td class="r">' + num(c.clicks) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    }
    h += '<div class="grid grid-2 section"><div class="card"><p class="card__label">Selectie</p>' +
      (v.selection_by_yd ? '<p><b>YoungDedicated doet de selectie.</b> Wij bellen elke sollicitant binnen 24 uur en zetten alleen geschikte mensen bij jou klaar.</p>' : '<p><b>Jij doet de selectie.</b> Geen tijd? Wij bellen elke sollicitant binnen 24 uur en zetten alleen geschikte mensen klaar.</p>') +
      (demo ? '<p><button class="btn ' + (v.selection_by_yd ? 'btn--ghost' : 'btn--gold') + ' btn--sm" data-action="togglesel" data-id="' + v.id + '">' + (v.selection_by_yd ? 'Zelf selecteren' : 'Selectie uitbesteden, €495') + '</button></p>' : '') + '</div>' +
      '<div class="card"><p class="card__label">Snel naar</p><div class="row"><button class="btn btn--sm" data-action="tovac" data-id="' + v.id + '">Kandidaten</button><button class="btn btn--ghost btn--sm" data-action="tores" data-id="' + v.id + '">Resultaten</button>' + (v.page_url ? '<a class="btn btn--ghost btn--sm" href="' + esc(v.page_url) + '" target="_blank" rel="noopener">Vacaturepagina</a>' : '') + '</div></div></div>';
    return h;
  }
  var JOURNEY = {
    'Kick-off': ['Opdracht bevestigd', 'Opdrachtbevestiging en factuur zijn verstuurd.'],
    'Betaald': ['Betaald', 'We bouwen je pagina en advertenties. Voorbeeld binnen 3 werkdagen.'],
    'Live': ['Live', 'Je vacature staat op Instagram, Facebook en 6 vacaturesites.'],
    'Vervuld': ['Vervuld', 'Gefeliciteerd. De campagne stopt en je rapport staat klaar.']
  };
  function journeyHint(v, steps) {
    var nx = steps.find(function (x) { return !x.done; });
    var txt = v.status === 'concept' ? 'Binnen 3 werkdagen krijg je je vacaturepagina ter goedkeuring.' : !nx ? 'Klaar. Deze vacature is vervuld.' : nx.label === 'Live' ? 'We bouwen je pagina en advertenties.' : '';
    return (txt ? '<p class="hint" style="margin-top:12px">' + txt + '</p>' : '') + (demo && nx ? '<p><button class="btn btn--gold btn--sm" data-action="advance" data-id="' + v.id + '">Demo: ' + esc(nx.label) + ' &rsaquo;</button></p>' : '');
  }
  function guarantee(v, m, day) {
    var tgt = v.target_qualified || 5, q = Math.min(m.qual, tgt), pq = Math.round(q / tgt * 100);
    if (v.plan !== 'vacature') return '<div class="card section"><p class="card__label">Doel</p><p class="big">' + m.qual + ' <small>van ' + tgt + ' geschikt</small></p><div class="bar bar--green"><span style="width:' + pq + '%"></span></div><p class="hint" style="margin-top:8px">Doorlopend: we sturen elke maand bij op dit doel.</p></div>';
    var d = day || 1, status = m.qual >= tgt ? ['ok', 'Doel gehaald. Garantie niet nodig.'] : d <= 30 ? ['run', 'Op koers. Check op dag 30, nog ' + (30 - d) + ' dagen.'] : d <= 60 ? ['act', 'Garantie actief: 30 dagen gratis extra.'] : ['end', 'Niet gehaald: je krijgt €500 terug.'];
    return '<div class="card section gmeter gmeter--' + status[0] + '"><p class="card__label">Garantiemeter</p><div class="gm"><div><span>Geschikt</span><b>' + m.qual + ' / ' + tgt + '</b><div class="bar bar--green"><span style="width:' + pq + '%"></span></div></div>' +
      '<div><span>Dag</span><b>' + d + ' / ' + (d > 30 ? 60 : 30) + '</b><div class="bar"><span style="width:' + Math.min(100, Math.round(d / (d > 30 ? 60 : 30) * 100)) + '%"></span></div></div></div><p class="gm__status">' + status[1] + '</p></div>';
  }
  /* ---------- meldingen ---------- */
  function notes() {
    var out = [];
    S.apps.forEach(function (a) {
      var h = hoursSince(a.created_at), mm = match(a);
      if (a.stage === 'nieuw' && h <= 24) out.push({ at: a.created_at, id: a.id, t: 'Nieuwe sollicitant: ' + name(a), s: (mm.of ? mm.n + '/' + mm.of + ' match · ' : '') + ago(a.created_at), k: 'new' });
      else if (a.stage === 'nieuw') out.push({ at: new Date(new Date(a.created_at).getTime() + 864e5).toISOString(), id: a.id, t: name(a) + ' wacht op je belletje', s: 'Langer dan 24 uur', k: 'late' });
    });
    S.vacancies.forEach(function (v) {
      var m = metrics(v.id), d = vacDay(v);
      if (m.budget && m.spend / m.budget >= 0.8) out.push({ at: new Date(Date.now() - 3 * 36e5).toISOString(), act: 'buy', t: 'Budget bijna op: ' + v.title, s: Math.round(m.spend / m.budget * 100) + '% besteed', k: 'budget' });
      if (d && d >= 20 && d <= 30 && m.qual < (v.target_qualified || 5)) out.push({ at: new Date(Date.now() - 5 * 36e5).toISOString(), href: '#/vacatures/' + v.id, t: 'Garantiecheck over ' + (30 - d) + ' dagen', s: v.title, k: 'guar' });
    });
    return out.sort(function (a, b) { return new Date(b.at) - new Date(a.at); }).slice(0, 12);
  }
  function bellBtn() {
    if (S.as === 'recruiter') return '';
    var n = notes().filter(function (x) { return new Date(x.at) > S.seenAt; }).length;
    return '<button class="bell" data-action="notif" aria-label="Meldingen">' + I.bell + (n ? '<span class="bell__n">' + n + '</span>' : '') + '</button>';
  }
  function panelNotif() {
    var l = notes();
    return '<div class="scrim scrim--clear" data-action="close"></div><div class="notif" role="dialog" aria-label="Meldingen"><p class="card__label">Meldingen</p>' +
      (l.length ? l.map(function (x) {
        var attr = x.id ? 'data-action="open" data-id="' + x.id + '"' : x.act ? 'data-action="' + x.act + '"' : 'data-action="go" data-href="' + x.href + '"';
        return '<button class="notif__i notif__i--' + x.k + '" ' + attr + '><b>' + esc(x.t) + '</b><small>' + esc(x.s) + '</small></button>';
      }).join('') : '<p class="hint">Niets nieuws. Lekker rustig.</p>') + '</div>';
  }
  function panelMe() {
    var p = S.profile || {}, org = (S.orgs.find(function (o) { return o.id === S.orgId; }) || {}).name || '';
    var team = S.team || [];
    var ask = 'mailto:team@youngdedicated.nl?subject=' + encodeURIComponent('Collega toegang geven tot het portaal' + (org ? ' (' + org + ')' : '')) + '&body=' + encodeURIComponent('Graag toegang voor:\nVoornaam:\nAchternaam:\nE-mailadres:\n\nGroet,\n' + (p.full_name || ''));
    var help = 'mailto:team@youngdedicated.nl?subject=' + encodeURIComponent('Vraag over het portaal' + (org ? ' (' + org + ')' : ''));
    return '<div class="scrim scrim--clear" data-action="close"></div><div class="notif me" role="dialog" aria-label="Mijn account">' +
      '<div class="me__head"><span class="avatar avatar--lg" aria-hidden="true">' + esc(initials(p.full_name)) + '</span><div><b>' + esc(p.full_name || 'Mijn account') + '</b>' + (org ? '<small>' + esc(org) + '</small>' : '') + '<small>' + esc(p.email || '') + '</small></div></div>' +
      (org ? '<p class="card__label">Mijn bedrijf</p>' + (S.team == null ? '<p class="hint">Laden...</p>' : team.length ? team.map(function (t) { return '<div class="me__row"><b>' + esc([t.voornaam, t.achternaam].filter(Boolean).join(' ') || t.email) + '</b><small>' + esc(t.email) + '</small></div>'; }).join('') : '<p class="hint">Nog niemand anders met toegang.</p>') +
        '<a class="btn btn--ghost btn--sm btn--block" href="' + ask + '">Collega toegang geven</a>' : '') +
      '<a class="me__link" href="' + help + '">Hulp nodig? Mail ons</a>' +
      '<button class="me__out" data-action="logout">Uitloggen</button></div>';
  }
  /* ---------- maandrapport ---------- */
  function viewReport() {
    var m = metrics('all'), org = (S.orgs.find(function (o) { return o.id === S.orgId; }) || {}).name || '';
    var month = new Date().toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' });
    var late = S.apps.filter(function (a) { return a.stage === 'nieuw' && hoursSince(a.created_at) > 24; }).length;
    var hires = S.apps.filter(function (a) { return a.stage === 'aangenomen'; });
    var src = {}; S.apps.forEach(function (a) { src[a.source || 'Onbekend'] = (src[a.source || 'Onbekend'] || 0) + 1; });
    var next = ['Budget naar de advertentie die nu de meeste geschikte mensen oplevert.'];
    if (late) next.unshift('Sneller bellen: ' + late + (late === 1 ? ' persoon wacht' : ' mensen wachten') + ' langer dan 24 uur.');
    if (m.qual < S.vacancies.reduce(function (t, v) { return t + (v.target_qualified || 0); }, 0)) next.push('Twee nieuwe advertenties testen met echte beelden van de werkvloer.');
    else next.push('Doel gehaald. We houden de instroom op peil.');
    return '<div class="report"><div class="report__bar no-print"><a class="hint" href="#/resultaten">&lsaquo; Resultaten</a><button class="btn btn--gold" data-action="print">Download als pdf</button></div>' +
      '<div class="report__head"><img src="' + LOGO + '" alt="YoungDedicated"><div><p class="card__label">Maandrapport</p><h1>' + esc(org) + '</h1><p class="sub">' + month + ' · ' + S.vacancies.map(function (v) { return esc(v.title); }).join(', ') + '</p></div></div>' +
      '<div class="kpis"><div class="kpi"><span>Sollicitanten</span><b>' + m.apps + '</b></div><div class="kpi"><span>Geschikt</span><b>' + m.qual + '</b></div><div class="kpi"><span>Aangenomen</span><b>' + m.hired + '</b></div><div class="kpi"><span>Besteed</span><b>' + eur(m.spend) + '</b></div><div class="kpi kpi--hl"><span>Per geschikte</span><b>' + (m.qual ? eur(m.cpq) : '–') + '</b></div></div>' +
      '<div class="card section"><p class="card__label">In het kort</p><p>' + m.apps + ' mensen solliciteerden, ' + m.qual + ' zijn geschikt en ' + m.hired + (m.hired === 1 ? ' is' : ' zijn') + ' aangenomen. Elke geschikte kandidaat kostte ' + (m.qual ? eur(m.cpq) : '–') + ' aan media' + (m.hired ? ', elke aanname ' + eur(m.cph) : '') + '.' + (function () { var so = sitesOud('all'); return so.n ? ' Vacaturesites kostten in het oude systeem ' + eur(SITES_OUD) + ' per maand per vacature. Dat vervalt: het zit nu in je pakket. Dat scheelt je ' + eur(so.cents) + ' per maand.' : ''; })() + '</p></div>' +
      '<div class="card section"><p class="card__label">' + (chartMonthly('all') ? 'Per maand' : 'Per dag') + '</p>' + chart('all') + '</div>' +
      '<div class="grid grid-2 section"><div class="card"><p class="card__label">Van bereik naar aanname</p><div class="funnel">' + funnelRows(m) + '</div></div>' +
      '<div class="card"><p class="card__label">Bronnen</p>' + Object.keys(src).sort(function (a, b) { return src[b] - src[a]; }).map(function (k) { return '<div class="money-row"><span>' + esc(k) + '</span><b>' + src[k] + '</b></div>'; }).join('') +
      '<div class="money-row"><span>Bereik</span><b>inbegrepen</b></div>' + sitesRow('all') + '<div class="money-row"><span>Besteed</span><b>' + eur(m.spend) + '</b></div></div></div>' +
      (hires.length ? '<div class="card section"><p class="card__label">Aangenomen</p>' + hires.map(function (a) { return '<div class="money-row"><span>' + esc(name(a)) + '</span><b>' + esc(vac(a.vacancy_id).title || '') + '</b></div>'; }).join('') + '</div>' : '') +
      '<div class="card card--dark section"><p class="card__label">Volgende maand</p><ul class="must must--dark">' + next.map(function (x) { return '<li class="ok">' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
      '<p class="hint section">YoungDedicated · team@youngdedicated.nl · Cijfers uit Meta en het kandidatensysteem.</p></div>';
  }
  /* ---------- rondleiding ---------- */
  var TOUR = [
    ['vandaag', 'Welkom.', 'Je werving op één scherm. Elke ochtend zie je wie je moet bellen. Beste match bovenaan.'],
    ['kandidaten', 'Iedereen op één bord.', 'Tik of sleep. Bevestiging, herinnering en afwijzing gaan automatisch.'],
    ['vandaag', 'Beslissen in één minuut.', 'Na het gesprek: Niet, Later of Aannemen. Meta leert welk profiel werkt.'],
    ['resultaten', 'Elke euro zichtbaar.', 'Live cijfers, meer reacties met één klik en elke maand een rapport als pdf.'],
    ['vacatures', 'Nieuwe vacature in 3 stappen.', 'Probeer ook "+ Nieuwe sollicitant" rechtsonder. Zo voelt het als het live is.']
  ];
  function tourCard() {
    var i = S.tour, t = TOUR[i];
    return '<div class="tour" role="dialog" aria-label="Rondleiding"><p class="card__label">' + (i + 1) + ' van ' + TOUR.length + '</p><h2>' + t[1] + '</h2><p>' + t[2] + '</p>' +
      '<div class="row"><button class="btn btn--ghost btn--sm" data-action="tour-end">Overslaan</button><button class="btn btn--gold btn--sm" data-action="tour-next">' + (i === TOUR.length - 1 ? 'Aan de slag' : 'Volgende') + '</button></div></div>';
  }
  var PLANS = [
    { key: 'gezien', name: 'Gezien', price: 24900, unit: 'p/m', note: 'Zichtbaar in je regio, geen kandidaten beloofd. Minimaal 2 maanden' },
    { key: 'monteurs', name: 'Monteurs', price: 189900, unit: 'voor 60 dagen', note: 'Binnen 30 dagen 3 monteurs die je wilt spreken, anders de helft terug' },
    { key: 'doorlopend', name: 'Doorlopend', price: 79900, unit: 'p/m', note: 'Het hele jaar zichtbaar, elke maand monteurs. Jaarcontract' }
  ];
  function planOf(key) { return PLANS.find(function (x) { return x.key === key; }) || PLANS[0]; }
  function modalWizard() {
    var w = S.wiz, step = w.step;
    var h = '<div class="scrim" data-action="close"></div><div class="modal modal--wide" role="dialog" aria-modal="true" aria-label="Nieuwe vacature"><p class="card__label">Stap ' + step + ' van 3</p>';
    if (step === 1) h += '<h2>Wie zoek je?</h2><label for="w-title">Functie</label><input id="w-title" type="text" value="' + esc(w.title) + '" placeholder="Bijvoorbeeld: servicemonteur"><label for="w-loc">Plaats</label><input id="w-loc" type="text" value="' + esc(w.location) + '" placeholder="Bijvoorbeeld: Utrecht">';
    if (step === 2) h += '<h2>Welk pakket past bij de functie?</h2><div class="packs">' +
      PLANS.map(function (pl) { return '<button class="pack" data-action="wset" data-k="plan" data-v="' + pl.key + '" aria-pressed="' + (w.plan === pl.key) + '"><span><b>' + pl.name + '</b><small>' + pl.note + '</small></span><span>' + eur(pl.price) + ' ' + pl.unit + '</span></button>'; }).join('') + '</div>' +
      '<div class="money-row"><span>Pagina, campagnes, vacaturesites, systeem, opvolging, dashboard</span><b>inbegrepen</b></div><div class="money-row"><span>Bereik</span><b>inbegrepen</b></div>' +
      '<p class="hint">Geen tijd om te bellen? Wij selecteren voor (+€399, bij Doorlopend +€199 p/m) of regelen het tot de handtekening (+€1.050, bij Doorlopend +€495 p/m). Geen kosten per aanname.</p>';
    if (step === 3) {
      var once = w.beeld ? PRICE.beeld : 0;
      h += '<h2>Wat mogen wij nog doen?</h2><div class="packs">' +
        '<button class="pack" data-action="wset" data-k="beeld" aria-pressed="' + !!w.beeld + '"><span><b>Foto en video door ons</b><small>Wervende video en foto&#39;s op locatie, ook voor je eigen site en socials</small></span><span>+ ' + eur(PRICE.beeld) + '</span></button></div>' +
        '<div class="money-row"><span>' + (w.plan === 'monteurs' ? 'Per vacature, 60 dagen' : 'Per maand, per vacature') + '</span><b>' + eur(planOf(w.plan).price) + '</b></div>' + (once ? '<div class="money-row"><span>Eenmalig</span><b>' + eur(once) + '</b></div>' : '') +
        '<p class="hint">Inclusief vacaturepagina, campagnes, portaal, opvolging en koppeling met vacaturesites. Bedragen excl. btw. Je krijgt een factuur met betaallink.</p>';
    }
    h += '<div class="row" style="margin-top:16px">' + (step > 1 ? '<button class="btn btn--ghost" data-action="wback">Terug</button>' : '') +
      '<button class="btn ' + (step === 3 ? 'btn--gold' : '') + '" data-action="wnext">' + (step === 3 ? 'Aanvraag versturen' : 'Volgende') + '</button></div></div>';
    return h;
  }

  /* ---------- cashback, netwerk, cockpit, recruiter (demo) ---------- */
  function credit() {
    if (!demo) return { credit: 0, list: [] };
    var list = window.YD_DEMO.placements.filter(function (p) { return p.org === S.orgId && p.status === 'geplaatst'; });
    return { credit: list.reduce(function (t, p) { return t + Math.round(p.fee_cents * 0.2); }, 0), list: list };
  }
  function split(fee) { return { recruiter: Math.round(fee / 2), yd: Math.round(fee / 2), client: Math.round(fee * 0.2), ydNet: Math.round(fee * 0.3) }; }
  function viewCockpit() {
    var C = window.YD_DEMO.cockpit, mrr = C.mrr_trend[C.mrr_trend.length - 1];
    var act = C.clients.reduce(function (t, c) { return t + c.vacancies; }, 0);
    var speed = C.clients.map(function (c) { return c.speed_h; }).sort(function (a, b) { return a - b; })[Math.floor(C.clients.length / 2)];
    var cpq = Math.round(C.clients.reduce(function (t, c) { return t + c.cpq; }, 0) / C.clients.length);
    var mix = [['Pakketten', mrr, '#111'], ['Beeld op locatie', C.once_month_cents, '#d1b75c'], ['Fee op extra budget', C.media_fee_month_cents, '#9c8740'], ['Recruitersnetwerk', C.network_month_cents, '#02daac']];
    var tot = mix.reduce(function (t, x) { return t + x[1]; }, 0);
    var maxT = Math.max.apply(null, C.mrr_trend);
    var h = '<h1>Cockpit</h1><p class="sub">De cijfers waar een koper naar kijkt. Demo met verzonnen klanten.</p>';
    h += '<div class="kpis"><div class="kpi kpi--hl"><span>MRR</span><b>' + eur(mrr) + '</b></div><div class="kpi"><span>ARR</span><b>' + eur(mrr * 12) + '</b></div><div class="kpi"><span>Netto-omzetretentie</span><b>' + C.nrr + '%</b></div><div class="kpi"><span>Mediaan belsnelheid</span><b>' + speed + ' uur</b></div><div class="kpi"><span>Per geschikte kandidaat</span><b>' + eur(cpq) + '</b></div></div>';
    h += '<div class="grid grid-2"><div class="card"><p class="card__label">Terugkerende omzet per maand</p><div class="mrr">' + C.mrr_trend.map(function (v, i) { return '<div><span style="height:' + Math.max(4, Math.round(v / maxT * 140)) + 'px"></span><b>' + eur(v) + '</b><small>' + C.months[i] + '</small></div>'; }).join('') + '</div></div>' +
      '<div class="card"><p class="card__label">Omzetmix deze maand</p><div class="stack">' + mix.map(function (x) { return '<span style="width:' + (x[1] / tot * 100).toFixed(1) + '%;background:' + x[2] + '"></span>'; }).join('') + '</div>' +
      mix.map(function (x) { return '<div class="money-row"><span><i class="dot" style="background:' + x[2] + '"></i>' + x[0] + '</span><b>' + eur(x[1]) + '</b></div>'; }).join('') + '</div></div>';
    h += '<div class="card section"><p class="card__label">Klanten (' + C.clients.length + ', ' + act + ' vacatures)</p><table class="tbl"><thead><tr><th>Klant</th><th>Model</th><th class="r">MRR</th><th class="r">Per geschikte</th><th class="r">Belsnelheid</th><th>Status</th></tr></thead><tbody>' +
      C.clients.map(function (c) { return '<tr><td><b>' + esc(c.name) + '</b></td><td>' + c.plan + '</td><td class="r">' + (c.mrr ? eur(c.mrr) : '–') + '</td><td class="r">' + eur(c.cpq) + '</td><td class="r">' + c.speed_h + ' uur</td><td><span class="pill pill--' + (c.health === 'op koers' ? 'live' : 'gepauzeerd') + '">' + esc(c.health) + '</span></td></tr>'; }).join('') + '</tbody></table>' +
      '<p class="hint">Belsnelheid = mediaan tijd tussen sollicitatie en eerste contact. Traag bellen is de grootste oorzaak van uitval. De cockpit laat zien bij wie je moet bijsturen.</p></div>';
    return h;
  }
  function viewPool() {
    var D = window.YD_DEMO, fits = ['all', 'Techniek', 'Sales'];
    var list = D.pool.filter(function (p) { return p.status === 'beschikbaar' && (S.poolFit === 'all' || p.fit === S.poolFit); });
    var h = '<h1>Kandidatenpool</h1><p class="sub">Gescreende kandidaten die toestemming gaven om gedeeld te worden. Je betaalt alleen bij een plaatsing.</p>';
    h += '<div class="card card--dark" style="margin-bottom:16px"><p class="card__label">Zo werkt het</p><div class="how"><div><b>1</b>Claim een kandidaat. Je krijgt direct de contactgegevens.</div><div><b>2</b>Plaats hem bij jouw opdrachtgever, tegen jouw eigen fee.</div><div><b>3</b>Je deelt 50% van de fee met YoungDedicated. Meer niet.</div></div></div>';
    h += '<div class="chips">' + fits.map(function (f) { return '<button class="chip" data-action="fit" data-id="' + f + '" aria-pressed="' + (S.poolFit === f) + '">' + (f === 'all' ? 'Alles' : f) + '<span class="n">' + D.pool.filter(function (p) { return p.status === 'beschikbaar' && (f === 'all' || p.fit === f); }).length + '</span></button>'; }).join('') + '</div>';
    h += '<div class="pool">' + list.map(function (p) {
      return '<div class="card poolcard"><div class="row" style="justify-content:space-between"><span class="person__ini">' + esc(p.initials.replace(/[ .]/g, '').slice(0, 2).toUpperCase()) + '</span><span class="pill pill--live">' + esc(p.fit) + '</span></div>' +
        '<p class="vac__title" style="margin-top:10px">' + esc(p.role) + '</p><p class="hint" style="margin:2px 0 10px">' + esc(p.region) + ' · ' + esc(p.experience) + ' ervaring · start ' + esc(p.available.toLowerCase()) + '</p>' +
        '<button class="btn btn--sm btn--block" data-action="claim" data-id="' + p.id + '">Claim kandidaat</button></div>';
    }).join('') + '</div>';
    if (!list.length) h += '<div class="card empty">Geen kandidaten in deze categorie.</div>';
    return h;
  }
  function viewPlacements() {
    var D = window.YD_DEMO, mine = D.pool.filter(function (p) { return p.status !== 'beschikbaar'; });
    var h = '<h1>Mijn plaatsingen</h1><p class="sub">Geclaimde kandidaten en wat je eraan verdient.</p>';
    if (!mine.length) return h + '<div class="card empty"><strong>Nog niets geclaimd.</strong>Kies een kandidaat in de pool.</div>';
    return h + '<div class="list">' + mine.map(function (p) {
      var sp = split(p.fee_cents || 300000);
      return '<div class="card vac"><div class="vac__main"><span class="pill pill--' + (p.status === 'geplaatst' ? 'live' : 'gepauzeerd') + '">' + p.status + '</span><p class="vac__title" style="margin-top:8px">' + esc(p.contact || p.initials) + ' · ' + esc(p.role) + '</p><p class="hint" style="margin:2px 0 0">' + esc(p.region) + (p.contact ? ' · ' + esc(p.phone) : '') + '</p></div>' +
        '<div class="row"><div class="kpi"><span>Jouw fee</span><b>' + eur(p.fee_cents || 300000) + '</b></div><div class="kpi"><span>Jij houdt</span><b>' + eur(sp.recruiter) + '</b></div></div>' +
        (p.status !== 'geplaatst' ? '<button class="btn btn--green btn--sm" data-action="placed" data-id="' + p.id + '">Geplaatst</button>' : '') + '</div>';
    }).join('') + '</div>';
  }
  function modalClaim() {
    var p = window.YD_DEMO.pool.find(function (x) { return x.id === S.claim; }), fee = 300000, sp = split(fee);
    return '<div class="scrim" data-action="close"></div><div class="modal" role="dialog" aria-modal="true" aria-label="Kandidaat claimen"><h2>' + esc(p.role) + ' claimen</h2>' +
      '<p class="hint">' + esc(p.region) + ' · ' + esc(p.experience) + ' ervaring. Toestemming voor delen gegeven bij sollicitatie.</p>' +
      '<label for="c-fee">Jouw verwachte plaatsingsfee</label><input id="c-fee" type="number" min="500" step="250" value="' + fee / 100 + '" data-action="fee">' +
      '<div id="c-split">' + splitHtml(sp) + '</div>' +
      '<div class="row" style="margin-top:16px"><button class="btn btn--gold" data-action="confirm-claim">Claim en toon contactgegevens</button><button class="btn btn--ghost" data-action="close">Annuleren</button></div>' +
      '<p class="hint">Je betaalt alleen als de kandidaat via jou ergens begint. Afspraken liggen vast in de netwerkovereenkomst.</p></div>';
  }
  function splitHtml(sp) {
    return '<div class="money-row"><span>Jij houdt</span><b>' + eur(sp.recruiter) + '</b></div><div class="money-row"><span>YoungDedicated</span><b>' + eur(sp.yd) + '</b></div>' +
      '<p class="hint">Van het deel van YoungDedicated gaat ' + eur(sp.client) + ' als tegoed naar de werkgever waar de kandidaat eerst solliciteerde.</p>';
  }

  /* ---------- gesprek inplannen ---------- */
  function hookGesprek(token, kind) { try { fetch(window.YD_AGENDA.HOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token, kind: kind }), keepalive: true }); } catch (e) {} }
  function planLive(a) { return demo || !!vac(a.vacancy_id).berichten_live; }
  function gesprekVan(a) { var l = (S.gesprekken || []).filter(function (g) { return g.application_id === a.id && g.status !== 'vervangen'; }); return l[l.length - 1] || null; }
  function z2(n) { return (n < 10 ? '0' : '') + n; }
  function dval(d) { return d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()); }
  function planDefaults(a) {
    var out = [], d = new Date(), hrs = [10, 14, 10];
    while (out.length < 3) { d = new Date(d.getTime() + 864e5); if (d.getDay() === 0 || d.getDay() === 6) continue; out.push({ d: dval(d), t: z2(hrs[out.length]) + ':00' }); }
    var last = {}; try { last = JSON.parse(localStorage.getItem('yd-plan') || '{}'); } catch (e) {}
    return { a: a.id, slots: out, duur: last.duur || 45, soort: last.soort || 'op_locatie', locatie: last.locatie || vac(a.vacancy_id).location || '', bericht: '' };
  }
  function planSlots() { return (S.plan.slots || []).filter(function (x) { return x.d && x.t; }).map(function (x) { return new Date(x.d + 'T' + x.t); }).filter(function (d) { return !isNaN(d) && d > new Date(); }); }
  function gesprekPlanner(a) {
    var p = S.plan, so = { op_locatie: 'Op locatie', bellen: 'Bellen', video: 'Videobellen' };
    var ph = { op_locatie: 'Adres, bijvoorbeeld Industrieweg 1, Utrecht', bellen: 'Wie belt wie? Bijvoorbeeld: wij bellen je', video: 'Link naar Teams, Meet of Zoom' }[p.soort];
    return '<div class="card plan"><p class="card__label">Gesprek inplannen</p>' +
      '<div class="row">' + Object.keys(so).map(function (k) { return '<button class="chip" data-action="plan-soort" data-v="' + k + '" aria-pressed="' + (p.soort === k) + '">' + so[k] + '</button>'; }).join('') + '</div>' +
      '<label class="plan__l" for="plan-loc">' + (p.soort === 'op_locatie' ? 'Waar' : p.soort === 'video' ? 'Videolink' : 'Afspraak') + '</label><input id="plan-loc" class="plan__in" data-plan="locatie" value="' + esc(p.locatie) + '" placeholder="' + esc(ph) + '">' +
      '<p class="plan__l">Bied 1 tot 3 momenten aan</p>' + p.slots.map(function (x, i) {
        return '<div class="plan__slot"><input type="date" class="plan__in" data-plan="d" data-i="' + i + '" value="' + esc(x.d) + '" min="' + dval(new Date()) + '" aria-label="Datum ' + (i + 1) + '"><input type="time" class="plan__in" data-plan="t" data-i="' + i + '" value="' + esc(x.t) + '" step="900" aria-label="Tijd ' + (i + 1) + '">' +
          '<button class="icon-btn" data-action="plan-del" data-i="' + i + '" aria-label="Moment weghalen">' + I.close + '</button></div>';
      }).join('') + (p.slots.length < 3 ? '<p><button class="btn btn--ghost btn--sm" data-action="plan-add">+ Moment</button></p>' : '') +
      '<label class="plan__l" for="plan-duur">Duur</label><select id="plan-duur" class="plan__in" data-plan="duur">' + [20, 30, 45, 60, 90].map(function (m) { return '<option value="' + m + '"' + (+p.duur === m ? ' selected' : '') + '>' + m + ' minuten</option>'; }).join('') + '</select>' +
      '<label class="plan__l" for="plan-msg">Persoonlijk bericht (mag leeg)</label><textarea id="plan-msg" data-plan="bericht" placeholder="Bijvoorbeeld: neem je rijbewijs mee, je wordt ontvangen door Mark.">' + esc(p.bericht) + '</textarea>' +
      '<div class="row" style="margin-top:12px"><button class="btn btn--green" data-action="plan-send">Stuur uitnodiging</button><button class="btn btn--ghost" data-action="plan-cancel">Annuleren</button></div>' +
      '<p class="hint">' + esc(a.candidate.first_name || 'De kandidaat') + ' krijgt een mail en kiest met één tik. Jullie krijgen allebei een agenda-uitnodiging en de dag ervoor een herinnering.</p></div>';
  }
  function gesprekCard(a) {
    var g = gesprekVan(a); if (!g) return '';
    var A = window.YD_AGENDA, so = A.SOORT[g.soort] + (g.locatie ? ', ' + g.locatie : '');
    var st = { aangeboden: ['Wacht op keuze kandidaat', 'wait'], bevestigd: ['Bevestigd', 'ok'], ander_moment: ['Kandidaat vraagt ander moment', 'no'], afgezegd: ['Kandidaat heeft afgezegd', 'no'], geannuleerd: ['Geannuleerd', 'no'] }[g.status] || ['', ''];
    var past = g.status === 'bevestigd' && new Date(g.starts_at) < new Date();
    var h = '<div class="card gesprek"><p class="card__label">Gesprek</p><p class="gesprek__st gesprek__st--' + st[1] + '">' + (past ? 'Geweest' : st[0]) + '</p>';
    if (g.status === 'bevestigd') h += '<p class="gesprek__when">' + esc(A.when(g.starts_at)) + '</p><p class="hint">' + esc(so) + ' · ' + g.duur_min + ' min</p>' +
      '<div class="row" style="margin-top:10px"><button class="btn btn--sm" data-action="g-ics">Zet in mijn agenda</button><a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="' + esc(A.google(gCal(a, g))) + '">Google Agenda</a></div>';
    else if (g.status === 'aangeboden') h += '<ul class="must">' + (g.slots || []).map(function (s) { return '<li class="wait">' + esc(A.when(s, true)) + '</li>'; }).join('') + '</ul><p class="hint">' + esc(so) + ' · uitgenodigd ' + ago(g.created_at) + '</p>';
    if (g.kandidaat_bericht && g.status !== 'geannuleerd') h += '<p class="gesprek__msg">' + esc(g.kandidaat_bericht) + '</p>';
    if (S.gCancel && !past) h += '<label class="plan__l" for="g-why">' + esc(a.candidate.first_name || 'De kandidaat') + ' krijgt een nette mail. Wil je er iets bij zetten? (mag leeg)</label><textarea id="g-why"></textarea><div class="row" style="margin-top:10px"><button class="btn btn--red btn--sm" data-action="g-cancel">Ja, annuleer gesprek</button><button class="btn btn--ghost btn--sm" data-action="plan-cancel">Toch niet</button></div>';
    else if (!past && (g.status === 'aangeboden' || g.status === 'bevestigd')) h += '<div class="row" style="margin-top:10px"><button class="btn btn--ghost btn--sm" data-action="g-new">Ander moment voorstellen</button><button class="btn btn--ghost btn--sm" data-action="g-cancel">Annuleren</button></div>';
    else if (!past) h += '<p style="margin-top:10px"><button class="btn btn--sm" data-action="g-new">Nieuwe momenten sturen</button></p>';
    return h + '</div>';
  }
  function gCal(a, g) {
    return { start: g.starts_at, duur: g.duur_min, titel: 'Gesprek ' + name(a) + ' (' + (vac(a.vacancy_id).title || 'sollicitatie') + ')', locatie: g.soort !== 'bellen' ? g.locatie : '',
      tekst: window.YD_AGENDA.SOORT[g.soort] + (g.soort === 'bellen' && a.candidate.phone ? '. Telefoon: ' + a.candidate.phone : '') + '.\nKandidaat in het portaal: ' + location.origin + '/portaal/', uid: g.token || g.id, bestand: 'gesprek-' + name(a).toLowerCase().replace(/[^a-z0-9]+/g, '-') };
  }

  /* ---------- berichten (mail en WhatsApp via YoungDedicated) ---------- */
  var SJABLONEN = [
    { k: 'bellen', l: 'Even bellen?', o: 'Je sollicitatie als {vacature}', t: 'Hoi {voornaam},\n\nBedankt voor je sollicitatie als {vacature}. Ik wil je graag even bellen om kennis te maken. Wanneer kan ik je het beste bereiken?\n\nGroet,\n{ik}' },
    { k: 'geduld', l: 'Nog even geduld', o: 'Je sollicitatie als {vacature}', t: 'Hoi {voornaam},\n\nDank voor je sollicitatie als {vacature}. We kijken er goed naar en laten uiterlijk {datum} van ons horen.\n\nGroet,\n{ik}' },
    { k: 'na', l: 'Na het gesprek', o: 'Bedankt voor het gesprek', t: 'Hoi {voornaam},\n\nBedankt voor het fijne gesprek. We laten je uiterlijk {datum} weten hoe we verder gaan.\n\nGroet,\n{ik}' },
    { k: 'af', l: 'Nette afwijzing', o: 'Je sollicitatie als {vacature}', t: 'Hoi {voornaam},\n\nBedankt voor je interesse in de functie {vacature} bij {bedrijf}. We hebben gekozen voor iemand die nog net beter aansluit. Dat zegt niets over wat jij kunt. We wensen je veel succes.\n\nGroet,\n{ik}' }
  ];
  function werkdagen(n) { var d = new Date(); while (n > 0) { d = new Date(d.getTime() + 864e5); if (d.getDay() % 6) n--; } return d.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }); }
  function vul(t, a) {
    var org = (S.orgs.find(function (o) { return o.id === a.organization_id; }) || {}).name || '';
    return t.replace(/\{voornaam\}/g, a.candidate.first_name || '').replace(/\{vacature\}/g, vac(a.vacancy_id).title || 'de vacature').replace(/\{bedrijf\}/g, org)
      .replace(/\{ik\}/g, (S.profile.full_name || '').split(' ')[0] || '').replace(/\{datum\}/g, werkdagen(5));
  }
  function berichtenCard(a) {
    var c = a.candidate, m = S.msg || {}, k = m.kanaal || (c.email ? 'mail' : 'whatsapp'), list = S.berichten || [];
    var ST = { wachtrij: 'Wordt verstuurd', bezig: 'Wordt verstuurd', verstuurd: 'Verstuurd', fout: 'Niet verstuurd', ontvangen: '' };
    var bubbles = list.map(function (x) {
      var uit = x.richting === 'uit', who = uit ? (x.afzender_naam || 'Jij') : x.van_rol === 'onbekend' ? 'Onbekende afzender' : (c.first_name || 'Kandidaat');
      var meta = (x.kanaal === 'whatsapp' ? 'WhatsApp' : 'Mail') + ' · ' + who + (x.via === 'eigen_mail' ? ' (uit eigen mail)' : '') + ' · ' + fdate(x.created_at) + (ST[x.status] ? ' · ' + ST[x.status] : '');
      return '<div class="tmsg ' + (uit ? 'tmsg--wg' : 'tmsg--m') + (x.status === 'fout' ? ' tmsg--fout' : '') + '">' + (x.onderwerp && x.kanaal === 'mail' ? '<b>' + esc(x.onderwerp) + '</b>' : '') + '<span class="tmsg__t">' + esc(x.body) + '</span>' + ((x.bijlagen || []).length ? '<span class="tmsg__bl">' + x.bijlagen.map(function (b) { return I.clip + esc(b.naam); }).join('<br>') + '</span>' : '') + '<small>' + esc(meta) + '</small></div>';
    }).join('');
    return '<div class="card berichten" id="berichten"><p class="card__label">Berichten</p>' +
      '<div class="tchat" id="bchat">' + (bubbles || '<p class="hint">Nog geen berichten. Alles wat je hier stuurt, en elk antwoord, ziet je hele team terug.</p>') + '</div>' +
      '<div class="row" style="margin-top:14px">' +
        '<button class="chip" data-action="msg-kanaal" data-v="mail" aria-pressed="' + (k === 'mail') + '"' + (c.email ? '' : ' disabled') + '>' + I.mail + ' Mail</button>' +
        '<button class="chip" data-action="msg-kanaal" data-v="whatsapp" aria-pressed="' + (k === 'whatsapp') + '"' + (c.phone ? '' : ' disabled') + '>' + I.wa + ' WhatsApp</button></div>' +
      '<div class="row sjablonen">' + SJABLONEN.map(function (t) { return '<button class="chip chip--sm" data-action="msg-sjabloon" data-v="' + t.k + '">' + esc(t.l) + '</button>'; }).join('') + '</div>' +
      (k === 'mail' ? '<input class="plan__in" id="msg-onderwerp" data-msg="onderwerp" placeholder="Onderwerp" value="' + esc(m.onderwerp || '') + '">' : '') +
      '<textarea id="msg-body" data-msg="body" placeholder="' + (k === 'mail' ? 'Schrijf je mail' : 'Schrijf je WhatsApp-bericht') + '">' + esc(m.body || '') + '</textarea>' +
      (k === 'mail' && (S.bestanden || []).length ? '<div class="row bijlagen"><span class="hint">Meesturen:</span>' + S.bestanden.slice(0, 8).map(function (f) { return '<button class="chip chip--sm" data-action="msg-bijlage" data-id="' + f.id + '" aria-pressed="' + ((m.bijlagen || []).indexOf(f.id) > -1) + '">' + I.clip + esc(kort(f.naam)) + '</button>'; }).join('') + '</div>' : '') +
      '<p><button class="btn btn--sm" data-action="msg-send">Verstuur ' + (k === 'mail' ? 'mail' : 'WhatsApp') + '</button></p>' +
      '<p class="hint">' + (k === 'mail' ? 'Gaat via YoungDedicated naar ' + esc(c.email || '') + '. Antwoordt de kandidaat, dan krijg jij een mail. Antwoord je daar vanuit je eigen mail op, dan komt dat ook hier te staan.' : 'Gaat via het WhatsApp-nummer van YoungDedicated naar ' + esc(c.phone || '') + '. Antwoorden komen hier binnen en je krijgt een mail.') + '</p></div>';
  }
  function loadBerichten(a) { if (!planLive(a)) return; api.berichten(a).then(function (l) { var ch = JSON.stringify(l) !== JSON.stringify(S.berichten); S.berichten = l; if (ch && S.open === a.id) { render(); var bc = document.getElementById('bchat'); if (bc) bc.scrollTop = bc.scrollHeight; } }).catch(function () {}); }
  setInterval(function () { if (!S.open || document.hidden) return; var a = S.apps.find(function (x) { return x.id === S.open; }); if (a && planLive(a)) loadBerichten(a); }, 20000);

  /* ---------- bestanden (7 dec 2026): per kandidaat opslaan, bekijken en per mail meesturen ---------- */
  function kort(n) { n = String(n || ''); return n.length > 28 ? n.slice(0, 18) + '…' + n.slice(-8) : n; }
  function grootte(b) { return !b ? '' : b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' kB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB'; }
  function bestandenCard(a) {
    var c = a.candidate, fs = S.bestanden || [], m = S.msg || {};
    var rows = (c.cv_path ? '<div class="bestand"><span class="bestand__i">' + I.clip + '</span><span class="bestand__m"><b>Cv</b><small>Bij de sollicitatie</small></span><span class="bestand__a"><button class="btn btn--ghost btn--sm" data-action="cv">Open</button></span></div>' : '') +
      fs.map(function (f) {
        var wie = f.bron === 'kandidaat' ? 'Van ' + (c.first_name || 'kandidaat') : (f.afzender_naam || 'Je team');
        var mee = (m.bijlagen || []).indexOf(f.id) > -1;
        return '<div class="bestand"><span class="bestand__i">' + I.clip + '</span><span class="bestand__m"><b title="' + esc(f.naam) + '">' + esc(kort(f.naam)) + '</b><small>' + esc(wie) + ' · ' + fdate(f.created_at) + (f.grootte ? ' · ' + grootte(f.grootte) : '') + '</small></span>' +
          '<span class="bestand__a"><button class="btn btn--ghost btn--sm" data-action="f-open" data-id="' + f.id + '">Open</button>' +
          (c.email ? '<button class="btn btn--ghost btn--sm" data-action="f-mee" data-id="' + f.id + '" aria-pressed="' + mee + '">' + (mee ? 'Gaat mee' : 'Meesturen') + '</button>' : '') +
          (S.fDel === f.id ? '<button class="btn btn--red btn--sm" data-action="f-weg" data-id="' + f.id + '">Zeker weg?</button>' : '<button class="icon-btn" data-action="f-weg" data-id="' + f.id + '" aria-label="Verwijder ' + esc(f.naam) + '">' + I.close + '</button>') + '</span></div>';
      }).join('');
    return '<div class="card bestanden" id="bestanden"><p class="card__label">Bestanden</p>' + (rows || '<p class="hint">Nog geen bestanden. Stuurt de kandidaat iets mee in een mail, dan komt het hier vanzelf.</p>') +
      '<p style="margin-top:12px"><label class="btn btn--ghost btn--sm file-btn">' + (S.fBusy ? 'Uploaden...' : '+ Bestand toevoegen') + '<input type="file" multiple data-action="f-upload" hidden' + (S.fBusy ? ' disabled' : '') + '></label></p>' +
      '<p class="hint">Contract, diploma, rooster of foto. Max 15 MB per bestand. Alleen jouw team ziet ze.</p></div>';
  }
  function loadBestanden(a) { if (!planLive(a)) return; api.bestanden(a).then(function (l) { S.bestanden = l; if (S.open === a.id) render(); }).catch(function () {}); }

  /* ---------- afwijzen in bulk (7 dec 2026) ---------- */
  function bulkApps() { var sel = S.sel || {}; return S.apps.filter(function (a) { return sel[a.id]; }); }
  function bulkMailbaar(a) { return planLive(a) && a.candidate.email && a.stage !== 'afgewezen'; }
  function modalBulk() {
    var l = bulkApps(), b = S.bulk || {}, mb = l.filter(bulkMailbaar);
    if (b.klaar) return '<div class="scrim" data-action="bulk-close"></div><div class="modal" role="dialog" aria-modal="true" aria-label="Afgewezen"><h2>Klaar.</h2><p class="sub">' + b.klaar + '</p><button class="btn" data-action="bulk-close">Sluiten</button></div>';
    return '<div class="scrim" data-action="bulk-close"></div><div class="modal modal--wide" role="dialog" aria-modal="true" aria-label="Afwijzen"><h2>' + l.length + (l.length === 1 ? ' kandidaat' : ' kandidaten') + ' afwijzen</h2>' +
      '<p class="sub">' + esc(l.slice(0, 6).map(name).join(', ')) + (l.length > 6 ? ' en ' + (l.length - 6) + ' anderen' : '') + '</p>' +
      (mb.length ? '<label class="check"><input type="checkbox" data-action="bulk-mail"' + (b.mail !== false ? ' checked' : '') + '> Stuur een nette afwijzing per mail (' + mb.length + ' van ' + l.length + ' met mailadres)</label>' +
        (b.mail !== false ? '<label class="plan__l" for="bulk-tekst">Tekst. {voornaam} en {vacature} vullen we per kandidaat in.</label><textarea id="bulk-tekst" data-action="bulk-tekst" rows="8">' + esc(b.tekst) + '</textarea>' : '') : '<p class="hint">Geen mail: ' + (l.some(function (a) { return !planLive(a); }) ? 'berichten staan nog niet aan voor deze vacature.' : 'geen mailadressen bekend.') + '</p>') +
      '<div class="row" style="margin-top:16px"><button class="btn btn--red" data-action="bulk-go">' + (b.busy ? 'Bezig... ' + b.busy : 'Wijs ' + l.length + ' af' + (mb.length && b.mail !== false ? ' en mail' : '')) + '</button><button class="btn btn--ghost" data-action="bulk-close">Annuleren</button></div></div>';
  }
  function bulkTekst(a) {
    var sj = SJABLONEN.find(function (x) { return x.k === 'af'; });
    return sj.t.replace(/\{(ik|datum|bedrijf)\}/g, function (m0) { return vul(m0, a); });
  }

  /* ---------- drawer ---------- */
  function drawer() {
    var a = S.apps.find(function (x) { return x.id === S.open; }); if (!a) return '';
    var v = vac(a.vacancy_id), idx = STAGES.findIndex(function (s) { return s.key === a.stage; });
    var bar = STAGES.slice(0, 4).map(function (s, i) { var cls = a.stage === 'afgewezen' ? 'rej' : a.stage === 'aangenomen' ? 'hired' : i <= idx ? 'on' : ''; return '<span class="' + cls + '"></span>'; }).join('');
    var next = { nieuw: ['gebeld', 'Gebeld, past goed'], gebeld: ['invite', 'Uitnodigen'], gesprek: ['aangenomen', 'Aannemen'] }[a.stage];
    if (a.stage === 'gesprek' && planLive(a) && !gesprekVan(a) && !S.inviting) next = ['invite', 'Gesprek inplannen'];
    var decide = next
      ? '<div class="decide"><button class="btn ' + (next[0] === 'aangenomen' ? 'btn--green' : '') + '" data-action="' + (next[0] === 'invite' ? 'invite' : 'stage') + '" data-stage="' + next[0] + '">' + next[1] + '</button><button class="btn btn--red" data-action="stage" data-stage="afgewezen">Afwijzen</button></div>'
      : '<div class="card" style="text-align:center"><b>' + (a.stage === 'aangenomen' ? 'Aangenomen. Gefeliciteerd!' : 'Afgewezen') + '</b><p><button class="btn btn--ghost btn--sm" data-action="stage" data-stage="gebeld">Terugzetten</button></p></div>';
    var SKK = ['Vakgebied', 'Kan ik', 'Certificaten', 'Ervaring', 'Rijbewijs'], SKL = { 'Vakgebied': 'Vak', 'Kan ik': 'Goed in', 'Certificaten': 'Papieren', 'Ervaring': 'Ervaring', 'Rijbewijs': 'Rijbewijs' };
    var skill = SKK.filter(function (k) { return (a.answers || {})[k]; }).map(function (k) { return '<dt>' + SKL[k] + '</dt><dd>' + esc(a.answers[k]) + '</dd>'; }).join('');
    var qa = Object.keys(a.answers || {}).filter(function (k) { return SKK.indexOf(k) < 0 && k !== 'recruitee_id' && k.charAt(0) !== '_'; }).map(function (k) { return '<dt>' + esc(k) + '</dt><dd>' + esc(a.answers[k]) + '</dd>'; }).join('');
    var tl = S.events.slice().reverse().map(function (e) {
      var txt = e.type === 'fase' ? 'Van ' + (STAGE_LABEL[e.from_stage] || e.from_stage) + ' naar <b>' + (STAGE_LABEL[e.to_stage] || e.to_stage) + '</b>' : esc(e.body || '');
      return '<li>' + txt + '<small>' + esc(e.actor_name || '') + ' · ' + fdate(e.created_at) + '</small></li>';
    }).join('');
    var c = a.candidate;
    return '<div class="scrim" data-action="close"></div><aside class="drawer" role="dialog" aria-modal="true" aria-label="' + esc(name(a)) + '">' +
      '<div class="drawer__head"><button class="icon-btn drawer__close" data-action="close" aria-label="Sluiten">' + I.close + '</button>' +
      '<h2>' + esc(name(a)) + '</h2><p>' + esc(v.title || '') + ' · ' + esc(c.city || '') + ' · ' + ago(a.created_at) + '</p><div class="stagebar">' + bar + '</div></div>' +
      '<div class="drawer__body">' +
        (planLive(a)
          ? '<div class="row">' + (c.phone ? '<a class="btn btn--green" href="tel:' + esc(c.phone) + '" data-action="called" data-id="' + a.id + '">' + I.phone + 'Bel</a><button class="btn" style="background:#25d366" data-action="msg-kanaal" data-v="whatsapp" data-scroll="1">' + I.wa + 'WhatsApp</button>' : '') +
            (c.email ? '<button class="btn btn--ghost" data-action="msg-kanaal" data-v="mail" data-scroll="1">' + I.mail + 'Mail</button>' : '') + '</div>'
          : '<div class="row">' + (c.phone ? '<a class="btn btn--green" href="tel:' + esc(c.phone) + '" data-action="called" data-id="' + a.id + '">' + I.phone + 'Bel</a><a class="btn" style="background:#25d366" href="https://wa.me/' + intlPhone(c.phone) + '" target="_blank" rel="noopener" data-action="called" data-id="' + a.id + '">' + I.wa + 'WhatsApp</a>' : '') +
            (c.email ? '<a class="btn btn--ghost" href="mailto:' + esc(c.email) + '">' + I.mail + 'Mail</a>' : '') + '</div>') +
        (a.first_contact_at && !(a.answers || {}).recruitee_id ? '<p class="hint">Eerste contact na ' + dur(Math.max(0, (new Date(a.first_contact_at) - new Date(a.created_at)) / 36e5)) + '.</p>' : '') +
        (skill ? '<div class="card skills"><p class="card__label">Vakmanschap</p><dl class="qa" style="margin:0">' + skill + '</dl></div>' : '') +
        (S.vid ? '<div class="card vid"><p class="card__label">' + (S.vid.mode === 'klus' ? 'Video: zo werkt deze vakman' : S.vid.mode === 'klus+mij' ? 'Video: het werk en de persoon' : 'Video-interview') + '</p><video id="vidplayer" controls playsinline preload="metadata"></video><p class="vid__q" id="vidq"></p></div>' : '') +
        (S.profile && S.profile.role === 'yd_admin' && !S.vid ? '<p><button class="btn btn--ghost btn--sm" data-action="vidlink">Videolink kopiëren</button></p>' : '') +
        decide + (retDue(a) ? retCard(a, retDue(a)) : '') + (S.inviting ? (planLive(a) ? gesprekPlanner(a) : invitePicker(a)) : gesprekCard(a)) +
        (match(a).of ? '<div class="card"><p class="card__label">Harde eisen</p><ul class="must">' + match(a).items.map(function (i) { return '<li class="' + (i.ok ? 'ok' : 'no') + '">' + esc(i.label) + '</li>'; }).join('') + '</ul></div>' : '') +
        (planLive(a) ? berichtenCard(a) + bestandenCard(a) : '') + autoCard(a) +
        '<div class="card"><p class="card__label">Geschikte kandidaat?</p><div class="row"><button class="chip" data-action="qual" data-v="true" aria-pressed="' + (a.qualified === true) + '">Ja, geschikt</button><button class="chip" data-action="qual" data-v="false" aria-pressed="' + (a.qualified === false) + '">Nee</button></div><p class="hint">Telt mee voor de afspraak en leert de campagne wie je zoekt.</p></div>' +
        (a.stage === 'afgewezen' && demo ? '<div class="card"><p class="card__label">Netwerk</p>' + (a.candidate.consent_network
            ? (a.network_status ? '<p><b>Aangeboden aan het recruitersnetwerk.</b> Wordt deze kandidaat elders aangenomen, dan krijg jij cashback als tegoed.</p>' : '<p>Past niet bij jou, maar misschien wel ergens anders. De kandidaat gaf toestemming om gedeeld te worden.</p><p><button class="btn btn--gold btn--sm" data-action="network">Doorplaatsen via netwerk</button></p>')
            : '<p class="hint">Geen toestemming om te delen. Deze kandidaat wordt na 4 weken verwijderd.</p>') + '</div>' : '') +
        '<div class="card"><p class="card__label">Antwoorden</p><dl class="qa" style="margin:0">' + (qa || '<dd class="muted">Geen extra vragen.</dd>') + '</dl>' +
          (c.cv_path ? '<p><button class="btn btn--ghost btn--sm" data-action="cv">Bekijk cv</button></p>' : '') + '</div>' +
        '<div class="card"><p class="card__label">Notitie</p><textarea id="note" placeholder="Wat viel op in het gesprek?"></textarea><p><button class="btn btn--sm" data-action="note">Opslaan</button></p></div>' +
        '<div class="card"><p class="card__label">Tijdlijn</p><ul class="timeline">' + (tl || '<li>Nog niets gebeurd.</li>') + '</ul></div>' +
      '</div></aside>';
  }
  var SLOTS = (function () {
    var out = [], d = new Date(); var days = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
    while (out.length < 3) { d = new Date(d.getTime() + 864e5); if (d.getDay() === 0 || d.getDay() === 6) continue; out.push(days[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1) + ' ' + (out.length === 1 ? '14:00' : '10:00')); }
    return out;
  })();
  function invitePicker(a) {
    return '<div class="card"><p class="card__label">Kies een moment</p><div class="row">' + SLOTS.map(function (sl, i) { return '<button class="chip" data-action="slot" data-v="' + i + '" aria-pressed="' + (S.slot === i) + '">' + sl + '</button>'; }).join('') + '</div>' +
      '<p><button class="btn btn--green" data-action="send-invite">Stuur uitnodiging</button></p><p class="hint">Kandidaat bevestigt met één tik. Herinnering gaat automatisch.</p></div>';
  }
  function autoCard(a) {
    var l = [['Bevestiging gestuurd', 1]];
    if (a.stage === 'nieuw') l.push(hoursSince(a.created_at) > 48 ? ['Herinnering aan jou gestuurd', 1] : ['Herinnering aan jou na 48 uur', 0]);
    if (a.stage === 'gesprek') l.push(['Herinnering gesprek, dag van tevoren', 0]);
    if (a.stage === 'afgewezen') l.push(['Nette afwijzing verstuurd', 1]);
    if (a.stage === 'aangenomen') l.push(['Meta leert: dit profiel werkt', 1]);
    return '<div class="card"><p class="card__label">Automatisch</p><ul class="must">' + l.map(function (x) { return '<li class="' + (x[1] ? 'ok' : 'wait') + '">' + x[0] + '</li>'; }).join('') + '</ul></div>';
  }
  function modalDecide() {
    var q = S.dq || [], a = S.apps.find(function (x) { return x.id === q[S.di]; });
    var h = '<div class="scrim" data-action="dclose"></div><div class="modal decide-modal" role="dialog" aria-modal="true" aria-label="Beslissen">';
    if (!a) return h + '<h2>Klaar.</h2><p class="sub">' + (S.dhired ? S.dhired + ' aangenomen. Meta leert welk profiel werkt.' : 'Alles beslist.') + '</p><button class="btn" data-action="dclose">Sluiten</button></div>';
    var m = match(a), note = (S.devents || []).filter(function (e) { return e.type === 'notitie'; }).pop();
    return h + '<p class="card__label">' + (S.di + 1) + ' van ' + q.length + '</p>' +
      '<div class="dcard"><span class="person__ini">' + esc(ini(a)) + '</span><h2>' + esc(name(a)) + '</h2><p class="hint">' + esc(vac(a.vacancy_id).title || '') + ' · ' + esc(a.candidate.city || '') + '</p>' +
      (m.of ? '<ul class="must must--inline">' + m.items.map(function (i) { return '<li class="' + (i.ok ? 'ok' : 'no') + '">' + esc(i.label) + '</li>'; }).join('') + '</ul>' : '') +
      (note ? '<p class="dnote">&ldquo;' + esc(note.body) + '&rdquo;</p>' : '') + '</div>' +
      '<div class="decide decide--3"><button class="btn btn--red" data-action="dpick" data-v="afgewezen">Niet</button><button class="btn btn--ghost" data-action="dpick" data-v="later">Later</button><button class="btn btn--green" data-action="dpick" data-v="aangenomen">Aannemen</button></div></div>';
  }
  function loadDecide() { var a = S.apps.find(function (x) { return x.id === (S.dq || [])[S.di]; }); S.devents = []; if (a) api.events(a).then(function (e) { S.devents = e; if (modal === 'decide') render(); }); }
  function kpiBar() {
    if (S.as === 'recruiter') return '';
    var m = metrics('all');
    return '<a class="kpibar" href="#/resultaten"><span><b>' + m.apps + '</b> sollicitanten</span><span><b>' + m.qual + '</b> geschikt</span><span><b>' + m.hired + '</b> aangenomen</span><span><b>' + (m.qual ? eur(m.cpq) : '–') + '</b> per geschikte</span><span><b>' + eur(m.spend) + '</b> ingezet</span></a>';
  }
  function modalBuy() {
    var vacId = S.vacFilter === 'all' ? (S.vacancies[0] || {}).id : S.vacFilter;
    var m = metrics(vacId);
    return '<div class="scrim" data-action="close"></div><div class="modal" role="dialog" aria-modal="true" aria-label="Meer reacties">' +
      '<h2>Meer reacties voor ' + esc(vac(vacId).title || '') + '</h2><p class="hint">Kies een extra budget. Wij zetten het in op de advertenties die nu het best werken.</p>' +
      '<div class="packs">' + PACKS.map(function (p, i) {
        var est = m.cpa ? Math.round(p / m.cpa) : null, eq = est && m.apps ? Math.round(est * m.qual / m.apps) : null;
        return '<button class="pack" data-action="pack" data-v="' + p + '" aria-pressed="' + (i === 1) + '"><span><b>' + eur(p) + '</b><small>' + (est ? '≈ ' + est + ' sollicitanten' + (eq ? ', ≈ ' + eq + ' geschikt' : '') : 'Extra bereik') + '</small></span><span>' + (i === 1 ? 'Meest gekozen' : '') + '</span></button>';
      }).join('') + '</div>' +
      (m.cpa ? '<p class="hint">Schatting op basis van je huidige ' + eur(m.cpa) + ' per sollicitant. Geen garantie op aantallen.</p>' : '') +
      '<div class="row" style="margin-top:12px"><button class="btn btn--gold" data-action="confirm-buy" data-vac="' + vacId + '">Bestellen</button><button class="btn btn--ghost" data-action="close">Annuleren</button></div>' +
      '<p class="hint">Je krijgt een betaallink per mail. Na betaling staat het budget binnen 1 werkdag live. Bedragen excl. btw.</p></div>';
  }

  /* ---------- demo: live en klantreis ---------- */
  function simulate() {
    var D = window.YD_DEMO, N = D.names;
    var v = (S.vacFilter !== 'all' && vac(S.vacFilter).status === 'live') ? vac(S.vacFilter) : S.vacancies.filter(function (x) { return x.status === 'live'; }).pop();
    if (!v) { toast('Zet eerst een vacature live.'); return; }
    function pk(a) { return a[Math.floor(Math.random() * a.length)]; }
    var ans = {}; Object.keys(v.qa || {}).forEach(function (k) { ans[k] = Math.random() < 0.7 ? v.qa[k][0] : pk(v.qa[k]); });
    var fn = pk(N.first), ln = pk(N.last), now = new Date().toISOString();
    var a = { id: 'app-live-' + Date.now(), organization_id: v.organization_id, vacancy_id: v.id, stage: 'nieuw', qualified: null, source: pk(N.sources), created_at: now, stage_changed_at: now, first_contact_at: null, answers: ans,
      candidate: { first_name: fn, last_name: ln, email: (fn + '.' + ln.replace(/ /g, '')).toLowerCase() + '@voorbeeld.nl', phone: '0612' + String(100000 + Math.floor(Math.random() * 899999)), city: pk(N.cities), cv_path: 'demo.pdf', consent_network: false } };
    D.apps.unshift(a); S.apps.unshift(a);
    D.events.push({ application_id: a.id, type: 'systeem', body: 'Gesolliciteerd via ' + a.source + '. Bevestiging verstuurd.', created_at: now, actor_name: 'Systeem' });
    var today = now.slice(0, 10), st = S.stats.find(function (x) { return x.vacancy_id === v.id && x.date === today; });
    if (st) st.leads++;
    var mm = match(a); toast('Nieuwe sollicitant: ' + name(a) + (mm.of ? ' · ' + mm.n + '/' + mm.of : ''));
    render();
  }
  function advance(v) {
    var D = window.YD_DEMO;
    if (!v.milestones) v.milestones = [{ label: 'Aanvraag', done: true }, { label: 'Kick-off', done: true }, { label: 'Betaald', done: true }, { label: 'Live', done: v.status === 'live' }, { label: 'Vervuld', done: false }];
    var nx = v.milestones.find(function (x) { return !x.done; }); if (!nx) return;
    nx.done = true;
    if (nx.label === 'Kick-off') v.status = 'concept';
    if (nx.label === 'Live') {
      v.status = 'live'; v.start_date = new Date().toISOString().slice(0, 10);
      var b = { id: 'b' + Date.now(), organization_id: v.organization_id, vacancy_id: v.id, amount_cents: v.plan === 'jaar' ? PRICE.budgetJaar : PRICE.budgetVac, type: 'toegekend', status: 'actief', created_at: new Date().toISOString() };
      D.budget.push(b); S.budget.push(b);
      var st = { organization_id: v.organization_id, vacancy_id: v.id, date: v.start_date, channel: 'meta', impressions: 1800, reach: 1150, clicks: 31, spend_cents: 2400, leads: 0 };
      D.stats.push(st); S.stats.push(st);
      v.channels = [['Instagram en Facebook', 'Betaald'], ['Google for Jobs', 'Gratis'], ['werk.nl', 'Gratis'], ['Adzuna', 'Gratis'], ['Jooble', 'Gratis'], ['Careerjet', 'Gratis'], ['Indeed', 'Gratis']].map(function (c, i) { return { key: 'c' + i, name: c[0], kind: c[1], status: i === 6 ? 'in test' : 'live', clicks: i ? Math.round(2 + Math.random() * 8) : 31 }; });
    }
    if (nx.label === 'Vervuld') v.status = 'vervuld';
    toast(JOURNEY[nx.label][0] + '. ' + JOURNEY[nx.label][1]);
    render();
  }


  /* ---------- monteurs: pakketten en kandidatenbak (fase 1 blauwdruk) ---------- */
  var PAKKETTEN = {
    basis: { key: 'basis', name: 'Kandidaten', price: 49900, note: 'Reacties met video, jij kiest', early: false },
    versneld: { key: 'versneld', name: 'Voorgeselecteerd', price: 99900, note: 'Wij selecteren voor en plannen het gesprek', early: true },
    moeilijk: { key: 'moeilijk', name: 'Ontzorgd', price: 99900, note: 'Wij doen alles tot de handtekening', early: true },
    gezien: { key: 'gezien', name: 'Gezien', price: 24900, note: 'Zichtbaar in je regio', early: false },
    monteurs: { key: 'monteurs', name: 'Monteurs', price: 189900, per: 'voor 60 dagen', note: '3 monteurs in 30 dagen', early: false },
    doorlopend: { key: 'doorlopend', name: 'Doorlopend', price: 79900, note: 'Het hele jaar, elke maand monteurs', early: true }
  };
  var NIEUW = ['gezien', 'monteurs', 'doorlopend'];
  var EARLY_H = 48;
  function pakketOf(v) { return v && v.pakket ? PAKKETTEN[v.pakket] : null; }
  function activePakket() {
    if (S.noPack) return null;
    var best = null;
    S.vacancies.forEach(function (v) { var p = pakketOf(v); if (p && v.status === 'live' && !v.opgezegd_per && (!best || p.price > best.price)) best = p; });
    return best;
  }
  function stopDate(v) { var minTo = addMonths(v.start_date || new Date().toISOString(), 2), n = new Date(), eom = new Date(n.getFullYear(), n.getMonth() + 1, 0); return minTo > eom ? minTo : eom; }
  function addMonths(iso, n) { var d = new Date(iso); d.setMonth(d.getMonth() + n); return d; }
  function dday(d) { return new Date(d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' }); }
  function tStat(t) { return S.picked[t.id] || null; }
  function tYes(t) { var st = tStat(t); return st === 'ja' || st === 'zelf'; }
  function tPill(t) { var st = tStat(t); return st === 'zelf' ? '<span class="pill pill--live">Solliciteerde bij jou</span>' : st === 'ja' ? '<span class="pill pill--live">Zegt ja</span>' : st === 'uitgenodigd' ? '<span class="pill">Wacht op antwoord</span>' : st === 'nee' ? '<span class="pill">Past niet</span>' : ''; }
  function tName(t) { return t.first_name + ' ' + t.last_initial + '.'; }
  function tHours(t) { return hoursSince(t.created_at); }
  function tVisible(t, pk) { return tHours(t) >= EARLY_H || (pk && pk.early); }
  function videoTile(t, big) {
    return '<div class="tvid' + (big ? ' tvid--big' : '') + '" role="img" aria-label="Video van ' + esc(tName(t)) + '"><span class="tvid__ini">' + esc(t.first_name.charAt(0) + t.last_initial) + '</span>' +
      '<span class="tvid__play" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span><span class="tvid__len">0:' + t.video_sec + '</span></div>';
  }
  function openTalent(id) {
    S.tOpen = id; S.tTab = 'profiel'; S.tSlot = 0; modal = 'talent'; S.tContact = S.tContact || {};
    var t = (S.talent || []).find(function (x) { return x.id === id; });
    render();
    if (!t || !activePakket() || !tStat(t)) return;
    if (tYes(t)) api.contact(t).then(function (c) { S.tContact[id] = c || {}; if (modal === 'talent' && S.tOpen === id) render(); });
    if (!demo) api.messages(id).then(function (m) { S.chats[id] = m; if (modal === 'talent' && S.tOpen === id) render(); });
  }
  function slotDate(i) {
    var d = new Date(), n = 0;
    while (true) { d = new Date(d.getTime() + 864e5); if (d.getDay() === 0 || d.getDay() === 6) continue; if (n === i) break; n++; }
    d.setHours(i === 1 ? 14 : 10, 0, 0, 0); return d;
  }
  function viewTalent() {
    var pk = activePakket(), kinds = ['all', 'Installatie', 'Elektro', 'Montage'];
    var all = (S.talent || []).slice().sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
    var list = all.filter(function (t) { return S.tKind === 'all' ? true : S.tKind === 'gekozen' ? S.picked[t.id] : t.kind === S.tKind; });
    var nPicked = Object.keys(S.picked).filter(function (k) { return S.picked[k]; }).length;
    var h = '<div class="row" style="justify-content:space-between;align-items:flex-start"><div><h1>Monteurs</h1><p class="sub">Hier kiest de monteur. Jij solliciteert, de monteur zegt ja of nee.</p></div>' +
      (demo ? '<label class="hint tswitch"><input type="checkbox" data-action="nopack"' + (S.noPack ? ' checked' : '') + '> Bekijk zonder pakket</label>' : '') + '</div>';
    h += pk
      ? '<div class="card card--dark tband"><div><p class="card__label">Pakket ' + pk.name + ' loopt</p><p>Solliciteer bij monteurs die je aanspreken. Zegt de monteur ja, dan zie je het nummer en plan je een gesprek.' + (pk.early ? ' Nieuwe monteurs zie je ' + EARLY_H + ' uur eerder dan bij Kandidaten.' : '') + '</p></div></div>'
      : '<div class="card tband tband--lock"><div><p class="card__label">Geen pakket actief</p><p>' + (all.length ? all.length + ' monteurs zoeken nu werk. ' : 'Monteurs zoeken nu werk. ') + 'Hun profielen en video\'s zie je vanaf Gezien (&euro;249 p/m). Dan sta je zichtbaar in de pool. Zelf monteurs benaderen kan vanaf Monteurs.</p></div><a class="btn btn--gold btn--sm" href="#/vacatures">Start een pakket</a></div>';
    if (!pk) return h + '<div class="tgrid">' + [0, 1, 2].map(function () { return '<div class="card tcard tcard--wait"><div class="tvid"><span class="tvid__ini">?</span></div><p class="vac__title">Monteur</p><p class="hint">Zichtbaar met een pakket.</p></div>'; }).join('') + '</div>';
    h += '<div class="chips">' + kinds.map(function (k) { return '<button class="chip" data-action="tkind" data-id="' + k + '" aria-pressed="' + (S.tKind === k) + '">' + (k === 'all' ? 'Alle monteurs' : k) + '<span class="n">' + all.filter(function (t) { return k === 'all' || t.kind === k; }).length + '</span></button>'; }).join('') +
      '<button class="chip" data-action="tkind" data-id="gekozen" aria-pressed="' + (S.tKind === 'gekozen') + '">Gesolliciteerd<span class="n">' + nPicked + '</span></button></div>';
    h += '<div class="tgrid">' + list.map(function (t) {
      var fresh = tHours(t) < EARLY_H, vis = tVisible(t, pk);
      if (!vis) return '<div class="card tcard tcard--wait"><div class="tvid"><span class="tvid__ini">?</span></div><p class="vac__title">' + esc(t.role) + '</p><p class="hint">' + esc(t.city) + '. Nieuw profiel, zichtbaar over ' + Math.ceil(EARLY_H - tHours(t)) + ' uur.</p><p class="hint"><b>Met voorselectie of Doorlopend zie je dit nu al.</b></p></div>';
      return '<div class="card tcard" role="button" tabindex="0" data-action="topen" data-id="' + t.id + '">' + videoTile(t) +
        '<div class="row tcard__top"><p class="vac__title">' + esc(tName(t)) + '</p>' + (tStat(t) ? tPill(t) : fresh ? '<span class="pill tpill--new">Nieuw</span>' : '') + '</div>' +
        '<p class="hint tcard__role">' + esc(t.role) + '</p><p class="hint">' + esc(t.city) + ' · ' + t.km + ' km · ' + t.years + ' jaar ervaring · ' + esc(t.available.toLowerCase()) + '</p>' +
        '<div class="tbadges">' + t.badges.map(function (b) { return '<span class="tbadge" title="' + esc(b.text) + '">' + esc(b.name) + '</span>'; }).join('') + '</div></div>';
    }).join('') + '</div>';
    if (!list.length) h += '<div class="card empty">' + (S.tKind === 'gekozen' ? '<strong>Nog bij niemand gesolliciteerd.</strong>Open een profiel en tik op Solliciteer.' : 'Geen monteurs in deze categorie.') + '</div>';
    return h;
  }
  function modalTalent() {
    var t = (S.talent || []).find(function (x) { return x.id === S.tOpen; }); if (!t) return '';
    var pk = activePakket(), chat = S.chats[t.id] || [], tab = S.tTab;
    var ct = S.tContact && S.tContact[t.id];
    var st = tStat(t);
    var contact = pk && tYes(t)
      ? (ct ? '<div class="row">' + (ct.phone ? '<a class="btn btn--green btn--sm" href="tel:' + esc(ct.phone) + '">' + I.phone + esc(ct.phone) + '</a><a class="btn btn--sm" style="background:#25d366" href="https://wa.me/' + intlPhone(ct.phone) + '" target="_blank" rel="noopener">' + I.wa + 'WhatsApp</a>' : '') + (ct.email ? '<a class="btn btn--ghost btn--sm" href="mailto:' + esc(ct.email) + '">' + I.mail + 'Mail</a>' : '') + '</div>' : '<p class="hint">Contactgegevens laden...</p>')
      : '<div class="tlock"><span>06 •• •• •• ••</span><span>••••••@••••••.nl</span>' + (pk ? '<p class="hint">Je ziet het nummer zodra ' + esc(t.first_name) + ' ja zegt.</p>' : '<a class="btn btn--gold btn--sm" href="#/vacatures">Start een pakket om contact te zien</a>') + '</div>';
    var h = '<div class="scrim" data-action="close"></div><div class="modal modal--wide tmodal" role="dialog" aria-modal="true" aria-label="' + esc(tName(t)) + '">' +
      '<button class="icon-btn drawer__close" data-action="close" aria-label="Sluiten">' + I.close + '</button>' + videoTile(t, true) +
      '<h2 style="margin-top:16px">' + esc(tName(t)) + '</h2><p class="hint">' + esc(t.role) + ' · ' + esc(t.city) + ' · ' + t.km + ' km · ' + t.years + ' jaar ervaring · start ' + esc(t.available.toLowerCase()) + '</p>' +
      '<blockquote class="tquote">"' + esc(t.quote) + '"</blockquote>' +
      '<div class="row tacts">' + (st ? tPill(t) : !pk ? '<a class="btn btn--gold" href="#/vacatures">Start een pakket om te solliciteren</a>' : '<button class="btn btn--gold" data-action="tpick" data-id="' + t.id + '">Solliciteer bij ' + esc(t.first_name) + '</button>') +
      '<button class="chip" data-action="ttab" data-id="profiel" aria-pressed="' + (tab === 'profiel') + '">Profiel</button><button class="chip" data-action="ttab" data-id="chat" aria-pressed="' + (tab === 'chat') + '">Chat' + (chat.length ? '<span class="n">' + chat.length + '</span>' : '') + '</button><button class="chip" data-action="ttab" data-id="plan" aria-pressed="' + (tab === 'plan') + '">Plan gesprek</button></div>';
    if (tab === 'profiel') {
      h += '<div class="card tsub"><p class="card__label">Trainingsbadges</p><ul class="tblist">' + t.badges.map(function (b) { return '<li><b>' + esc(b.name) + '</b><span>' + esc(b.text) + '</span></li>'; }).join('') + '</ul></div>' +
        '<div class="card tsub"><p class="card__label">Contact</p>' + contact + '</div>';
    } else if (!pk) {
      h += '<div class="card tsub tlock"><p><b>Chat en agenda openen met een pakket.</b> Zo weet de monteur dat er een echte werkgever aan de andere kant zit.</p><a class="btn btn--gold btn--sm" href="#/vacatures">Start een pakket</a></div>';
    } else if (!st || st === 'nee') {
      h += '<div class="card tsub tlock"><p><b>' + (st === 'nee' ? esc(t.first_name) + ' heeft bedankt.' : 'Solliciteer eerst bij ' + esc(t.first_name) + '.') + '</b> ' + (st === 'nee' ? 'Er zijn er meer. Kijk verder in de lijst.' : 'Daarna kun je berichten sturen. Zegt ' + esc(t.first_name) + ' ja, dan zie je het nummer en plan je een gesprek.') + '</p></div>';
    } else if (tab === 'plan' && !tYes(t)) {
      h += '<div class="card tsub tlock"><p><b>Wacht op ' + esc(t.first_name) + '.</b> Een gesprek plannen kan zodra ' + esc(t.first_name) + ' ja zegt. Stuur gerust alvast een bericht.</p></div>';
    } else if (tab === 'chat') {
      h += '<div class="card tsub"><div class="tchat">' + (chat.length ? chat.map(function (m) { return '<p class="tmsg tmsg--' + m.from + '">' + esc(m.text) + '<small>' + esc(/T/.test(m.at) ? fdate(m.at) : m.at) + '</small></p>'; }).join('') : '<p class="hint">Stuur ' + esc(t.first_name) + ' een eerste bericht. Kort en eerlijk werkt het best.</p>') + '</div>' +
        '<div class="row tchat__in"><input id="tmsg" type="text" placeholder="Hoi ' + esc(t.first_name) + ', ik zag je video..." autocomplete="off"><button class="btn btn--sm" data-action="tsend" data-id="' + t.id + '">Stuur</button></div></div>';
    } else {
      h += '<div class="card tsub"><p class="card__label">Kies een moment</p><div class="row">' + SLOTS.map(function (sl, i) { return '<button class="chip" data-action="tslot" data-v="' + i + '" aria-pressed="' + (S.tSlot === i) + '">' + sl + '</button>'; }).join('') + '</div>' +
        '<p><button class="btn btn--green" data-action="tinvite" data-id="' + t.id + '">Stuur uitnodiging</button></p><p class="hint">' + esc(t.first_name) + ' bevestigt met één tik. Herinnering gaat automatisch, de dag ervoor en een uur van tevoren.</p></div>';
    }
    return h + '</div>';
  }
  function afspraakCard(v) {
    if (!v || !v.pakket || v.pakket === 'gezien') return '';
    var start = new Date(v.start_date || v.created_at || Date.now()), m1 = addMonths(start, 1), apps = S.apps.filter(function (a) { return a.vacancy_id === v.id; });
    var fit = apps.filter(function (a) { return ['geschikt', 'gesprek', 'aanbod', 'aangenomen'].indexOf(a.stage) > -1; }).length;
    var rt = demo ? 3 : null, ok = function (b) { return b ? '<b style="color:var(--green-d,#0a8f6a)">&#10003;</b>' : '<b style="color:var(--gold-d,#8a7430)">&bull;</b>'; };
    var row = function (txt, val, good) { return '<div class="money-row"><span>' + ok(good) + ' ' + txt + '</span><b>' + val + '</b></div>'; };
    return '<div class="card section"><p class="card__label">De afspraak</p><p class="hint" style="margin-top:0">We doen dit samen. Zo staan we ervoor.</p>' +
      '<p class="hint" style="margin:10px 0 4px"><b>Wij</b></p>' + row('Live binnen 5 werkdagen', dday(start), true) + row('Geschikte monteur gesproken in maand 1 (tot ' + dday(m1) + ')', fit ? fit + ' geschikt' : 'nog niet', fit > 0) +
      '<p class="hint" style="margin:10px 0 4px"><b>Jij</b></p>' + row('Reageren binnen 1 werkdag', rt != null ? 'gemiddeld ' + rt + ' uur' : 'wordt gemeten', rt == null || rt <= 24) + row('Salaris past bij de markt', 'vastgelegd', true) + row('Beeld en info aangeleverd', 'binnen 5 werkdagen', true) + row('Eisen zoals afgesproken', 'ja', true) +
      '<p class="hint">Doen we allebei wat we afspraken en spreek je in maand 1 geen geschikte monteur? Dan betaal je maand 2 niet. Wij gaan gewoon door.</p></div>';
  }
  function afspraakMini(v) {
    var m1 = addMonths(v.start_date || v.created_at || Date.now(), 1), left = Math.max(0, Math.ceil((m1 - Date.now()) / 864e5));
    var fit = S.apps.filter(function (a) { return a.vacancy_id === v.id && ['geschikt', 'gesprek', 'aanbod', 'aangenomen'].indexOf(a.stage) > -1; }).length;
    return '<div class="card"><p class="card__label">De afspraak</p><p class="big">' + Math.min(fit, 1) + ' <small>van 1 geschikt gesproken</small></p>' +
      '<div class="bar bar--green"><span style="width:' + (fit ? 100 : 0) + '%"></span></div>' +
      '<div class="bar-legend"><span>' + (fit ? 'Afspraak nagekomen' : 'Op koers') + '</span><span>' + (left ? 'Maand 1, nog ' + left + ' dagen' : 'Maand 1 voorbij') + '</span></div></div>';
  }
  function pakketCard(v) {
    var pk = pakketOf(v); if (!pk) return '';
    var start = v.start_date || new Date().toISOString(), minTo = addMonths(start, 2), canStop = Date.now() >= minTo.getTime();
    var stopAt = stopDate(v);
    var h = '<div class="card section"><div class="row" style="justify-content:space-between"><p class="card__label" style="margin:0">Pakket</p>' + (v.opgezegd_per ? '<span class="pill pill--gepauzeerd">Opgezegd</span>' : '<span class="pill pill--live">Loopt</span>') + '</div>' +
      '<p class="big" style="margin-top:8px">' + pk.name + ' <small>' + eur(pk.price) + ' ' + (pk.per || 'per maand') + ', bereik inbegrepen</small></p>' +
      '<div class="money-row"><span>Gestart</span><b>' + dday(start) + '</b></div><div class="money-row"><span>Minimaal tot</span><b>' + dday(minTo) + '</b></div>' +
      (v.opgezegd_per ? '<div class="money-row"><span>Stopt op</span><b>' + dday(v.opgezegd_per) + '</b></div><p><button class="btn btn--ghost btn--sm" data-action="pkundo" data-id="' + v.id + '">Toch doorgaan</button></p>'
        : ('<p class="hint">Wijzig je pakket per volgende maand' + (v.pakket_next && v.pakket_next !== v.pakket ? ' (gepland: ' + PAKKETTEN[v.pakket_next].name + ')' : '') + ':</p><div class="row">' + NIEUW.map(function (k) { return '<button class="chip" data-action="pkset" data-id="' + v.id + '" data-v="' + k + '" aria-pressed="' + ((v.pakket_next || v.pakket) === k) + '">' + PAKKETTEN[k].name + ' · ' + eur(PAKKETTEN[k].price) + '</button>'; }).join('') + '</div>') +
          '<p class="hint">Stoel gevuld? Zeg op met één knop. ' + (canStop ? 'Je pakket stopt dan op ' + dday(stopAt) + '.' : 'Dat kan per ' + dday(minTo) + ', na de eerste 2 maanden.') + '</p><p><button class="btn btn--red btn--sm" data-action="pkstop" data-id="' + v.id + '">Opzeggen</button></p>') +
      '</div>';
    return h;
  }

  /* ---------- render ---------- */
  var modal = null;
  function render() {
    if (!S.profile) return;
    var r = route(), parts = routeParts();
    if (S.as === 'recruiter' && r !== 'pool' && r !== 'plaatsingen') r = 'pool';
    if (S.as !== 'recruiter' && (r === 'pool' || r === 'plaatsingen')) r = 'vandaag';
    if (r === 'cockpit' && !(demo && S.as === 'yd')) r = 'vandaag';
    if (S.as === 'recruiter') S.tour = null;
    var body = r === 'rapport' ? viewReport() : r === 'kandidaten' ? viewCandidates() : r === 'resultaten' ? viewResults() : r === 'vacatures' ? (parts[1] ? viewVacancy(parts[1]) : viewVacancies()) :
      r === 'cockpit' ? viewCockpit() : r === 'nieuw' ? viewStudio() : r === 'monteurs' ? viewTalent() : r === 'pool' ? viewPool() : r === 'plaatsingen' ? viewPlacements() : viewToday();
    app.innerHTML = shell(body) + (S.open ? drawer() : '') + (modal === 'buy' ? modalBuy() : modal === 'wiz' ? modalWizard() : modal === 'claim' ? modalClaim() : modal === 'decide' ? modalDecide() : modal === 'notif' ? panelNotif() : modal === 'me' ? panelMe() : modal === 'talent' ? modalTalent() : modal === 'bulk' ? modalBulk() : '') + (S.tour != null ? tourCard() : '');
    document.body.classList.toggle('is-report', r === 'rapport');
    bindDnD(); bindVideo();
  }
  function openApp(id) {
    S.open = id; S.events = []; S.inviting = false; S.slot = 0; S.vid = null; S.plan = null; S.gCancel = false; S.berichten = []; S.msg = {}; S.bestanden = []; S.fDel = null;
    var a = S.apps.find(function (x) { return x.id === id; });
    render();
    api.video(a).then(function (x) { S.vid = x; if (S.open === id && x) render(); }).catch(function () {});
    api.events(a).then(function (e) { S.events = e; if (S.open === id) render(); });
    loadBerichten(a); loadBestanden(a);
  }
  function bindDnD() {
    app.querySelectorAll('.kcard').forEach(function (k) { k.addEventListener('dragstart', function (e) { e.dataTransfer.setData('text/plain', k.dataset.id); }); });
    app.querySelectorAll('.col').forEach(function (c) {
      c.addEventListener('dragover', function (e) { e.preventDefault(); c.classList.add('drop'); });
      c.addEventListener('dragleave', function () { c.classList.remove('drop'); });
      c.addEventListener('drop', function (e) {
        e.preventDefault(); c.classList.remove('drop');
        var a = S.apps.find(function (x) { return x.id === e.dataTransfer.getData('text/plain'); });
        if (a && a.stage !== c.dataset.stage) changeStage(a, c.dataset.stage);
      });
    });
  }
  function changeStage(a, stage) {
    api.setStage(a, stage).then(function () {
      toast(name(a) + ': ' + STAGE_LABEL[stage]);
      if (S.open === a.id) return api.events(a).then(function (e) { S.events = e; render(); });
      render();
    }).catch(function () { toast('Opslaan mislukt. Probeer het opnieuw.'); });
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-action]'); if (!t) return;
    var act = t.dataset.action;
    var a = S.apps.find(function (x) { return x.id === S.open; });
    if (act === 'called') {
      e.stopPropagation();
      var ca = S.apps.find(function (x) { return x.id === t.dataset.id; });
      if (ca) {
        api.addEvent(ca, 'contact', t.href.indexOf('wa.me') > -1 ? 'WhatsApp gestuurd' : 'Gebeld').catch(function () {});
        if (!ca.first_contact_at) api.firstContact(ca).then(function () { if (route() === 'vandaag' && !S.open) render(); }).catch(function () {});
      }
      return;
    }
    if (act === 'vidlink' && a) {
      return api.videoLink(a).then(function (url) {
        var done = function () { toast('Videolink gekopieerd.'); };
        if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { window.prompt('Videolink', url); }); else window.prompt('Videolink', url);
      }).catch(function () { toast('Link maken mislukt.'); });
    }
    if (act === 'ret') {
      e.stopPropagation();
      var ra = S.apps.find(function (x) { return x.id === t.dataset.id; }); if (!ra) return;
      var body = 'Na ' + t.dataset.m + ' maanden nog in dienst: ' + t.dataset.v;
      return api.addEvent(ra, 'systeem', body).then(function () {
        (S.retention = S.retention || []).push({ application_id: ra.id, body: body, created_at: new Date().toISOString() });
        toast(t.dataset.v === 'ja' ? 'Mooi. Genoteerd.' : 'Genoteerd. Dank voor je eerlijkheid.');
        if (S.open === ra.id) return api.events(ra).then(function (ev) { S.events = ev; render(); });
        render();
      }).catch(function () { toast('Opslaan mislukt.'); });
    }
    if (act === 'open') { modal = null; return openApp(t.dataset.id); }
    if (act === 'sel-mode') { S.selMode = !S.selMode; if (!S.selMode) S.sel = {}; return render(); }
    if (act === 'sel') { S.sel = S.sel || {}; if (S.sel[t.dataset.id]) delete S.sel[t.dataset.id]; else S.sel[t.dataset.id] = 1; return render(); }
    if (act === 'sel-col') { S.sel = S.sel || {}; var cl = scope(S.apps).filter(function (x) { return x.stage === t.dataset.stage; }), allOn = cl.every(function (x) { return S.sel[x.id]; }); cl.forEach(function (x) { if (allOn) delete S.sel[x.id]; else S.sel[x.id] = 1; }); return render(); }
    if (act === 'sel-clear') { S.sel = {}; return render(); }
    if (act === 'bulk-af') { var l0 = bulkApps(); if (!l0.length) return; S.bulk = { mail: true, tekst: bulkTekst(l0[0]) }; modal = 'bulk'; return render(); }
    if (act === 'bulk-close') { var wasKlaar = S.bulk && S.bulk.klaar; if (S.bulk && S.bulk.busy) return; modal = null; S.bulk = null; if (wasKlaar) { S.sel = {}; S.selMode = false; } return render(); }
    if (act === 'bulk-go') {
      var bb = S.bulk || {}; if (bb.busy) return;
      var bl = bulkApps(), tekst = (bb.tekst || '').trim(), doMail = bb.mail !== false;
      if (doMail && bl.some(bulkMailbaar) && tekst.length < 10) return toast('Schrijf eerst de afwijzing.');
      var sj2 = SJABLONEN.find(function (x) { return x.k === 'af'; }), nAf = 0, nMail = 0, nFout = 0, i0 = 0;
      bb.busy = '0/' + bl.length; render();
      return bl.reduce(function (pr, x) {
        return pr.then(function () {
          var mailen = doMail && bulkMailbaar(x);
          var st = x.stage === 'afgewezen' ? Promise.resolve() : api.setStage(x, 'afgewezen').then(function () { nAf++; });
          return st.then(function () { if (mailen) return api.berichtVersturen(x, 'mail', vul(sj2.o, x), vul(tekst, x)).then(function () { nMail++; }); })
            .catch(function () { nFout++; }).then(function () { i0++; bb.busy = i0 + '/' + bl.length; render(); });
        });
      }, Promise.resolve()).then(function () {
        bb.busy = null; bb.klaar = nAf + (nAf === 1 ? ' kandidaat' : ' kandidaten') + ' afgewezen' + (nMail ? ', ' + nMail + ' nette ' + (nMail === 1 ? 'mail' : 'mails') + ' verstuurd' : '') + '.' + (nFout ? ' Bij ' + nFout + ' ging iets mis, probeer die apart.' : ' Alles staat in de tijdlijn.');
        render();
      });
    }
    if (act === 'me') { modal = modal === 'me' ? null : 'me'; if (modal) { S.team = null; api.team(S.orgId).then(function (t) { S.team = t; if (modal === 'me') render(); }, function () { S.team = []; if (modal === 'me') render(); }); } return render(); }
    if (act === 'notif') { modal = modal === 'notif' ? null : 'notif'; S.seenAt = Date.now(); return render(); }
    if (act === 'go') { modal = null; location.hash = t.dataset.href; return; }
    if (act === 'print') return window.print();
    if (act === 'tour') { S.tour = 0; modal = null; S.open = null; location.hash = '#/' + TOUR[0][0]; return render(); }
    if (act === 'tour-next') { if (S.tour >= TOUR.length - 1) { S.tour = null; tourDone(); return render(); } S.tour++; location.hash = '#/' + TOUR[S.tour][0]; return render(); }
    if (act === 'tour-end') { S.tour = null; tourDone(); return render(); }
    if (act === 'sim') return simulate();
    if (act === 'advance') return advance(vac(t.dataset.id));
    if (act === 'close') { S.open = null; modal = null; return render(); }
    if (act === 'vac') { S.vacFilter = t.dataset.id; return render(); }
    if (act === 'kbudget') { S.kBudget = +t.dataset.v; return render(); }
    if (act === 'ktest') { var kb = S.kBudget || BUDGETS[0], km = kanaalModel(S.kanaal, kb); t.disabled = true; return actieAanvragen(t.dataset.id, 'test', kb, { verdeling: km.paid.map(function (r) { return { kanaal: r.key, naam: r.naam, cents: r.inzet }; }), gratis: ['sites', 'gfj', 'pool'] }); }
    if (act === 'actie') { var sr = t.dataset.soort; if (sr === 'vacature_verbeteren') { var vv = vac(t.dataset.id); S.studio = { step: 'invoer', mode: 'plak', inv: { tekst: vv.description || '' } }; actieAanvragen(t.dataset.id, sr, 0, {}); location.hash = '#/nieuw'; return; } t.disabled = true; return actieAanvragen(t.dataset.id, sr, sr === 'opschalen' ? 15000 : 0, {}); }
    if (act === 'actiestatus') { var ai = document.getElementById('au-' + t.dataset.id), ax = (S.acties || []).find(function (x) { return x.id === t.dataset.id; }); return api.actieBijwerken(t.dataset.id, t.dataset.v, ai ? ai.value : null).then(function () { if (ax) { ax.status = t.dataset.v; if (ai && ai.value) ax.uitkomst = ai.value; } toast('Bijgewerkt.'); render(); }).catch(function (e) { toast((e && e.message) || 'Dat lukte niet.'); }); }
    if (act === 'potedit') { S.potEdit = t.dataset.id; render(); var pi = document.getElementById('pot-in'); if (pi) pi.focus(); return; }
    if (act === 'potsave' || act === 'potclear') {
      var pv = vac(t.dataset.id), raw = act === 'potclear' ? '' : ((document.getElementById('pot-in') || {}).value || '').trim(), cents = raw === '' ? null : Math.round(parseFloat(raw.replace(',', '.')) * 100);
      if (cents !== null && (isNaN(cents) || cents < 0)) { toast('Vul een bedrag in.'); return; }
      return api.plafond(pv.id, cents).then(function () { pv.budget_plafond_cents = cents; S.potEdit = null; toast(cents === null ? 'Geen plafond meer.' : 'Plafond staat op ' + eur(cents) + '.'); render(); }).catch(function (e) { toast((e && e.message) || 'Dat lukte niet.'); });
    }
    if (act === 'stmode') { studioKeep(); S.studio.mode = t.dataset.v; return render(); }
    if (act === 'stgo') {
      var inv = studioKeep();
      if (S.studio.mode === 'plak' ? (inv.tekst || '').trim().length < 40 : !(inv.functie || '').trim()) { toast(S.studio.mode === 'plak' ? 'Plak eerst je vacaturetekst.' : 'Vul in elk geval de functie in.'); return; }
      if (!/\d/.test(inv.salaris || '')) { toast('Vul het salaris in, van en tot. Zonder salaris solliciteert bijna geen monteur.'); var se = document.getElementById('st-salaris'); if (se) se.focus(); return; }
      var wk = { salaris: inv.salaris, werkdag: inv.werkdag, keerzijde: inv.keerzijde };
      return studioStart(S.studio.mode === 'plak' ? Object.assign({ tekst: inv.tekst }, wk) : Object.assign({ functie: inv.functie, werk: inv.werk, plaats: inv.plaats, waarom: inv.waarom }, wk));
    }
    if (act === 'stedit') { S.studio.step = 'invoer'; return render(); }
    if (act === 'stnew') { S.studio = null; return render(); }
    if (act === 'stcopy') { var txt = studioTekst(S.studio.uit); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { toast('Tekst gekopieerd.'); }, function () { toast('Kopiëren lukte niet.'); }); return; }
    if (act === 'mstage') { S.mStage = t.dataset.id; return render(); }
    if (act === 'tovac') { S.vacFilter = t.dataset.id; location.hash = '#/kandidaten'; return; }
    if (act === 'stage' && a) return changeStage(a, t.dataset.stage);
    if (act === 'invite' && a) { S.inviting = !S.inviting; if (S.inviting && planLive(a)) S.plan = planDefaults(a); return render(); }
    if ((act === 'g-new') && a) { S.inviting = true; S.plan = planDefaults(a); return render(); }
    if (act === 'plan-cancel') { S.inviting = false; S.gCancel = false; return render(); }
    if (act === 'plan-soort' && S.plan) { S.plan.soort = t.dataset.v; return render(); }
    if (act === 'plan-add' && S.plan) { var lp = S.plan.slots[S.plan.slots.length - 1] || { d: dval(new Date()), t: '10:00' }; S.plan.slots.push({ d: lp.d, t: lp.t === '10:00' ? '14:00' : '10:00' }); return render(); }
    if (act === 'plan-del' && S.plan) { S.plan.slots.splice(+t.dataset.i, 1); return render(); }
    if (act === 'plan-send' && a && S.plan) {
      var ps = planSlots();
      if (!ps.length) return toast('Kies minstens één moment in de toekomst.');
      if (S.plan.soort === 'op_locatie' && !String(S.plan.locatie).trim()) return toast('Vul het adres in.');
      try { localStorage.setItem('yd-plan', JSON.stringify({ duur: S.plan.duur, soort: S.plan.soort, locatie: S.plan.locatie })); } catch (er) {}
      t.disabled = true; t.textContent = 'Versturen...';
      return api.gesprekAanbieden(a, { slots: ps.map(function (d) { return d.toISOString(); }), duur: +S.plan.duur, soort: S.plan.soort, locatie: S.plan.locatie, bericht: S.plan.bericht }).then(function () {
        S.inviting = false; toast('Uitnodiging verstuurd naar ' + (a.candidate.first_name || 'de kandidaat') + '.');
        return api.events(a).then(function (ev) { S.events = ev; render(); });
      }).catch(function (er) { t.disabled = false; t.textContent = 'Stuur uitnodiging'; toast(/niet aan/.test((er && er.message) || '') ? 'Gesprek plannen staat nog niet aan voor deze vacature.' : 'Versturen mislukt. Probeer het opnieuw.'); });
    }
    if (act === 'msg-bijlage' && a) { S.msg = S.msg || {}; var bl0 = S.msg.bijlagen = S.msg.bijlagen || [], bi = bl0.indexOf(t.dataset.id); if (bi > -1) bl0.splice(bi, 1); else if (bl0.length >= 5) return toast('Maximaal 5 bijlagen per mail.'); else bl0.push(t.dataset.id); return render(); }
    if (act === 'f-mee' && a) {
      S.msg = S.msg || {}; S.msg.kanaal = 'mail'; var bl1 = S.msg.bijlagen = S.msg.bijlagen || [], bj = bl1.indexOf(t.dataset.id);
      if (bj > -1) { bl1.splice(bj, 1); return render(); }
      if (bl1.length >= 5) return toast('Maximaal 5 bijlagen per mail.');
      bl1.push(t.dataset.id); render(); var be1 = document.getElementById('berichten'); if (be1) be1.scrollIntoView({ behavior: 'smooth', block: 'start' }); return;
    }
    if (act === 'f-open' && a) { var fo = (S.bestanden || []).find(function (x) { return x.id === t.dataset.id; }); if (!fo) return; var fw = window.open('', '_blank'); return api.bestandUrl(fo).then(function (u) { if (u && fw) fw.location = u; else { if (fw) fw.close(); toast('Openen mislukt.'); } }); }
    if (act === 'f-weg' && a) {
      var fd = (S.bestanden || []).find(function (x) { return x.id === t.dataset.id; }); if (!fd) return;
      if (S.fDel !== fd.id) { S.fDel = fd.id; return render(); }
      S.fDel = null; return api.bestandWeg(a, fd).then(function () { if (S.msg && S.msg.bijlagen) S.msg.bijlagen = S.msg.bijlagen.filter(function (x) { return x !== fd.id; }); toast('Bestand verwijderd.'); return api.bestanden(a); }).then(function (l) { S.bestanden = l; render(); }).catch(function () { toast('Verwijderen mislukt.'); render(); });
    }
    if (act === 'msg-kanaal' && a) {
      S.msg = S.msg || {}; S.msg.kanaal = t.dataset.v; render();
      if (t.dataset.scroll) { var be = document.getElementById('berichten'); if (be) be.scrollIntoView({ behavior: 'smooth', block: 'start' }); var tb = document.getElementById('msg-body'); if (tb) setTimeout(function () { tb.focus(); }, 300); }
      return;
    }
    if (act === 'msg-sjabloon' && a) {
      var sj = SJABLONEN.find(function (x) { return x.k === t.dataset.v; }); if (!sj) return;
      S.msg = S.msg || {}; S.msg.body = vul(sj.t, a); if (!S.msg.onderwerp) S.msg.onderwerp = vul(sj.o, a); return render();
    }
    if (act === 'msg-send' && a) {
      var mk = (S.msg && S.msg.kanaal) || (a.candidate.email ? 'mail' : 'whatsapp'), mb = ((S.msg && S.msg.body) || '').trim(), mo = ((S.msg && S.msg.onderwerp) || '').trim();
      if (mb.length < 2) return toast('Schrijf eerst een bericht.');
      if (mk === 'mail' && !mo) mo = 'Je sollicitatie als ' + (vac(a.vacancy_id).title || 'medewerker');
      t.disabled = true; t.textContent = 'Versturen...';
      var mbl = mk === 'mail' ? (S.msg.bijlagen || []).filter(function (id) { return (S.bestanden || []).some(function (f) { return f.id === id; }); }) : [];
      return api.berichtVersturen(a, mk, mo, mb, mbl).then(function () {
        S.msg = { kanaal: mk }; toast(mk === 'mail' ? (mbl.length ? 'Mail met ' + mbl.length + (mbl.length === 1 ? ' bijlage' : ' bijlagen') + ' verstuurd.' : 'Mail verstuurd.') : 'WhatsApp verstuurd.');
        return api.berichten(a).then(function (l) { S.berichten = l; return api.events(a); }).then(function (ev) { S.events = ev; render(); var bc = document.getElementById('bchat'); if (bc) bc.scrollTop = bc.scrollHeight; setTimeout(function () { loadBerichten(a); }, 6000); });
      }).catch(function (er) { t.disabled = false; t.textContent = 'Verstuur'; toast((er && er.message && /kandidaat heeft|staan nog niet|bijlage|20 MB/.test(er.message)) ? er.message.charAt(0).toUpperCase() + er.message.slice(1) + '.' : 'Versturen mislukt. Probeer het opnieuw.'); });
    }
    if (act === 'g-ics' && a) { var gi = gesprekVan(a); if (gi) window.YD_AGENDA.download(gCal(a, gi)); return; }
    if (act === 'g-cancel' && a) {
      var gc = gesprekVan(a); if (!gc) return;
      if (!S.gCancel) { S.gCancel = true; return render(); }
      var why = ((document.getElementById('g-why') || {}).value || '').trim(); S.gCancel = false;
      return api.gesprekAnnuleren(gc, why).then(function () { toast('Gesprek geannuleerd.'); return api.events(a).then(function (ev) { S.events = ev; render(); }); }).catch(function () { toast('Annuleren mislukt.'); });
    }
    if (act === 'slot') { S.slot = +t.dataset.v; return render(); }
    if (act === 'send-invite' && a) {
      var sl = SLOTS[S.slot || 0], msg = 'Hoi ' + (a.candidate.first_name || '') + ', leuk dat je gesolliciteerd hebt als ' + (vac(a.vacancy_id).title || '') + '. Kun je ' + sl + ' langskomen voor een kennismaking?';
      if (!demo && a.candidate.phone) window.open('https://wa.me/' + intlPhone(a.candidate.phone) + '?text=' + encodeURIComponent(msg), '_blank');
      S.inviting = false;
      return api.addEvent(a, 'contact', 'Uitgenodigd voor ' + sl).then(function () { changeStage(a, 'gesprek'); toast('Uitnodiging verstuurd: ' + sl); });
    }
    if (act === 'decide-start') { S.dq = S.apps.filter(function (x) { return x.stage === 'gesprek'; }).map(function (x) { return x.id; }); S.di = 0; S.dhired = 0; modal = 'decide'; loadDecide(); return render(); }
    if (act === 'dclose') { modal = null; return render(); }
    if (act === 'dpick') {
      var da = S.apps.find(function (x) { return x.id === S.dq[S.di]; }), dv = t.dataset.v;
      var go = function () { S.di++; loadDecide(); render(); };
      if (!da || dv === 'later') return go();
      if (dv === 'aangenomen') S.dhired++;
      return api.setStage(da, dv).then(go).catch(function () { toast('Opslaan mislukt.'); });
    }
    if (act === 'qual' && a) { var q = t.dataset.v === 'true'; return api.setFields(a, { qualified: a.qualified === q ? null : q }).then(render).catch(function () { toast('Opslaan mislukt.'); }); }
    if (act === 'note' && a) {
      var txt = (document.getElementById('note').value || '').trim(); if (!txt) return;
      return api.addEvent(a, 'notitie', txt).then(function () { return api.events(a); }).then(function (ev) { S.events = ev; toast('Notitie opgeslagen'); render(); }).catch(function () { toast('Opslaan mislukt.'); });
    }
    if (act === 'cv' && a) { var w = demo ? null : window.open('', '_blank'); return api.cv(a.candidate.cv_path).then(function (u) { if (u && w) w.location = u; else if (w) w.close(); }); }
    if (act === 'buy') { modal = 'buy'; S.open = null; return render(); }
    if (act === 'pack') { app.querySelectorAll('.pack').forEach(function (p) { p.setAttribute('aria-pressed', p === t); }); return; }
    if (act === 'confirm-buy') {
      var sel = app.querySelector('.pack[aria-pressed=true]'); var cents = +sel.dataset.v;
      return api.buy(t.dataset.vac, cents).then(function () { modal = null; render(); toast('Besteld: ' + eur(cents) + '. De betaallink komt per mail.'); }).catch(function () { toast('Bestellen mislukt. Mail team@youngdedicated.nl.'); });
    }
    if (act === 'tores') { S.vacFilter = t.dataset.id; location.hash = '#/resultaten'; return; }
    if (act === 'newvac') { S.wiz = { step: 1, title: '', location: '', plan: 'monteurs', selection: false, beeld: false }; modal = 'wiz'; return render(); }
    if (act === 'wset') { if (t.dataset.v) S.wiz[t.dataset.k] = t.dataset.v; else S.wiz[t.dataset.k] = !S.wiz[t.dataset.k]; return render(); }
    if (act === 'wback') { S.wiz.step--; return render(); }
    if (act === 'wnext') {
      if (S.wiz.step === 1) { S.wiz.title = document.getElementById('w-title').value.trim(); S.wiz.location = document.getElementById('w-loc').value.trim(); if (!S.wiz.title) { toast('Vul een functie in.'); return; } }
      if (S.wiz.step < 3) { S.wiz.step++; return render(); }
      var nv = { id: 'vac-' + Date.now(), organization_id: S.orgId, title: S.wiz.title, location: S.wiz.location, status: 'concept', plan: S.wiz.plan, pakket: S.wiz.plan, selection_by_yd: S.wiz.selection, target_qualified: 5, channels: [], branch: (S.vacancies[0] || {}).branch,
        milestones: [{ label: 'Aanvraag', done: true }, { label: 'Kick-off', done: false }, { label: 'Betaald', done: false }, { label: 'Live', done: false }, { label: 'Vervuld', done: false }],
        qa: { 'Relevante ervaring': ['Ja, meer dan 2 jaar', 'Ja, 1 tot 2 jaar', 'Nee'], 'Wanneer kun je starten': ['Direct', 'Binnen een maand', 'Na opzegtermijn'], 'Uren per week': ['32 tot 40', '24 tot 32', '12 tot 24'] },
        must: [{ label: 'Relevante ervaring', q: 'Relevante ervaring', ok: '^Ja' }, { label: 'Start binnen een maand', q: 'Wanneer kun je starten', ok: 'Direct|Binnen' }, { label: 'Minimaal 24 uur', q: 'Uren per week', ok: '^24|^32' }] };
      window.YD_DEMO.vacancies.push(nv); S.vacancies.push(nv); modal = null; S.wiz = null;
      toast('Aanvraag verstuurd. We bellen je binnen 1 werkdag.'); location.hash = '#/vacatures/' + nv.id; return render();
    }
    if (act === 'togglesel') { var tv = vac(t.dataset.id); tv.selection_by_yd = !tv.selection_by_yd; toast(tv.selection_by_yd ? 'Selectie uitbesteed. Wij bellen binnen 24 uur.' : 'Je selecteert weer zelf.'); return render(); }
    if (act === 'network' && a) {
      a.network_status = 'aangeboden';
      window.YD_DEMO.pool.unshift({ id: 'pool-' + a.id, app_id: a.id, initials: a.candidate.first_name.charAt(0) + '. ' + a.candidate.last_name.charAt(0) + '.', role: vac(a.vacancy_id).title, region: a.candidate.city, experience: '1 tot 3 jaar', available: 'Direct', fit: vac(a.vacancy_id).branch || 'Techniek', status: 'beschikbaar', from_org: a.organization_id });
      api.addEvent(a, 'notitie', 'Aangeboden aan het recruitersnetwerk').then(function () { return api.events(a); }).then(function (ev) { S.events = ev; render(); });
      toast('Aangeboden aan het netwerk'); return;
    }
    if (act === 'fit') { S.poolFit = t.dataset.id; return render(); }
    if (act === 'claim') { S.claim = t.dataset.id; modal = 'claim'; return render(); }
    if (act === 'confirm-claim') {
      var cp = window.YD_DEMO.pool.find(function (x) { return x.id === S.claim; }), fee = Math.round((+document.getElementById('c-fee').value || 3000) * 100);
      var src = cp.app_id && window.YD_DEMO.apps.find(function (x) { return x.id === cp.app_id; });
      cp.status = 'geclaimd'; cp.fee_cents = fee; cp.contact = src ? name(src) : cp.initials; cp.phone = src ? src.candidate.phone : '06 12 34 56 78';
      modal = null; S.claim = null; toast('Geclaimd. Contactgegevens staan in Mijn plaatsingen.'); location.hash = '#/plaatsingen'; return render();
    }
    if (act === 'placed') {
      var pp = window.YD_DEMO.pool.find(function (x) { return x.id === t.dataset.id; }); pp.status = 'geplaatst';
      window.YD_DEMO.placements.push({ id: 'pl' + Date.now(), org: pp.from_org, initials: pp.initials, role: pp.role, placed_at: new Date().toISOString(), recruiter: 'Demo Techniek Recruitment', fee_cents: pp.fee_cents, status: 'geplaatst' });
      toast('Gefeliciteerd. De werkgever krijgt ' + eur(Math.round(pp.fee_cents * 0.2)) + ' tegoed.'); return render();
    }
    if (act === 'tkind') { S.tKind = t.dataset.id; return render(); }
    if (act === 'topen') return openTalent(t.dataset.id);
    if (act === 'ttab') { S.tTab = t.dataset.id; return render(); }
    if (act === 'tpick') {
      if (!activePakket()) { toast('Solliciteren kan met een lopend pakket.'); return; }
      var pid = t.dataset.id, pt = (S.talent || []).find(function (x) { return x.id === pid; });
      return api.pick(pid, true).then(function () {
        S.picked[pid] = 'uitgenodigd'; toast('Je sollicitatie staat bij ' + pt.first_name + '. Je hoort het zodra er antwoord is.'); render();
        if (demo) setTimeout(function () { S.picked[pid] = 'ja'; api.contact(pt).then(function (c) { S.tContact[pid] = c; toast(pt.first_name + ' zegt ja. Je ziet nu het nummer.'); render(); }); }, 2500);
      }).catch(function () { toast('Opslaan mislukt.'); });
    }
    if (act === 'tslot') { S.tSlot = +t.dataset.v; return render(); }
    if (act === 'tsend' || act === 'tinvite') {
      var tt = (S.talent || []).find(function (x) { return x.id === t.dataset.id; }); if (!tt) return;
      var slot = SLOTS[S.tSlot || 0], txt = act === 'tinvite' ? 'Uitnodiging voor een kennismaking: ' + slot + '.' : ((document.getElementById('tmsg') || {}).value || '').trim();
      if (!txt) return;
      var done = function () {
        if (act === 'tinvite') { S.tTab = 'chat'; toast('Uitnodiging verstuurd aan ' + tt.first_name); }
        render();
        if (demo) setTimeout(function () { (S.chats[tt.id] = S.chats[tt.id] || []).push({ from: 'm', text: act === 'tinvite' ? 'Bevestigd. Tot dan!' : 'Hoi, dank voor je bericht. Ik bel je vanavond even, past dat?', at: new Date().toISOString() }); if (modal === 'talent') render(); }, 1400);
      };
      var pr = act === 'tinvite' ? api.interview(tt.id, slotDate(S.tSlot || 0)).then(function () { return api.send(tt.id, txt); }) : api.send(tt.id, txt);
      return pr.then(done).catch(function () { toast('Versturen mislukt. Probeer het opnieuw.'); });
    }
    if (act === 'pkset') { var pv = vac(t.dataset.id), np = t.dataset.v; return api.pakketSet(pv, np).then(function () { toast('Pakket ' + PAKKETTEN[np].name + ' gaat in per volgende maand.'); render(); }).catch(function () { toast('Wijzigen mislukt. Mail team@youngdedicated.nl.'); }); }
    if (act === 'pkstop') { var sv = vac(t.dataset.id); return api.pakketStop(sv, false).then(function () { toast('Opgezegd. Je pakket stopt op ' + dday(sv.opgezegd_per) + '.'); render(); }).catch(function () { toast('Opzeggen mislukt. Mail team@youngdedicated.nl.'); }); }
    if (act === 'pkundo') { var uv = vac(t.dataset.id); return api.pakketStop(uv, true).then(function () { uv.opgezegd_per = null; toast('Je pakket loopt door.'); render(); }).catch(function () { toast('Opslaan mislukt.'); }); }
    if (act === 'logout') return api.signOut();
    if (act === 'demo') { sessionStorage.setItem('yd-demo', '1'); location.reload(); }
  });
  document.addEventListener('change', function (e) {
    if (e.target.dataset.action === 'f-upload') {
      var ua = S.apps.find(function (x) { return x.id === S.open; }), files = Array.prototype.slice.call(e.target.files || []);
      if (!ua || !files.length) return;
      var te = files.filter(function (f) { return f.size > 15728640; });
      if (te.length) toast(te[0].name + ' is groter dan 15 MB.');
      files = files.filter(function (f) { return f.size <= 15728640; }).slice(0, 10); if (!files.length) return;
      S.fBusy = true; render();
      return files.reduce(function (pr, f) { return pr.then(function () { return api.bestandUpload(ua, f); }); }, Promise.resolve())
        .then(function () { toast(files.length === 1 ? 'Bestand opgeslagen.' : files.length + ' bestanden opgeslagen.'); }, function () { toast('Uploaden mislukt. Probeer het opnieuw.'); })
        .then(function () { return api.bestanden(ua); }).then(function (l) { S.fBusy = false; S.bestanden = l; render(); }, function () { S.fBusy = false; render(); });
    }
    if (e.target.dataset.action === 'bulk-mail') { S.bulk.mail = e.target.checked; return render(); }
    if (e.target.dataset.action === 'nopack') { S.noPack = e.target.checked; return render(); }
    if (e.target.dataset.action === 'org') { S.orgId = e.target.value; S.vacFilter = 'all'; loadOrg(); }
    if (e.target.dataset.action === 'role') { S.as = e.target.value; S.open = null; modal = null; if (S.as === 'klant' && S.orgId === 'org-yd') { S.orgId = 'org-walsem'; S.vacFilter = 'all'; loadOrg(); } location.hash = S.as === 'recruiter' ? '#/pool' : S.as === 'yd' ? '#/cockpit' : '#/vandaag'; render(); }
  });
  function planInput(e) {
    if (e.target.dataset && e.target.dataset.action === 'bulk-tekst' && S.bulk) { S.bulk.tekst = e.target.value; return; }
    var mk2 = e.target.dataset && e.target.dataset.msg; if (mk2) { S.msg = S.msg || {}; S.msg[mk2] = e.target.value; return; }
    var k = e.target.dataset && e.target.dataset.plan; if (!k || !S.plan) return;
    if (k === 'd' || k === 't') S.plan.slots[+e.target.dataset.i][k] = e.target.value; else S.plan[k] = e.target.value;
  }
  document.addEventListener('input', planInput);
  document.addEventListener('change', planInput);
  document.addEventListener('input', function (e) { if (e.target.dataset.action === 'fee') { var el = document.getElementById('c-split'); if (el) el.innerHTML = splitHtml(split(Math.round((+e.target.value || 0) * 100))); } });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && (S.open || modal)) { S.open = null; modal = null; render(); }
    if (e.key === 'Enter' && e.target.matches('.person')) openApp(e.target.dataset.id);
    if (e.key === 'Enter' && e.target.matches('.tcard[data-id]')) openTalent(e.target.dataset.id);
    if (e.key === 'Enter' && e.target.id === 'tmsg') { var sb2 = app.querySelector('[data-action=tsend]'); if (sb2) sb2.click(); }
  });
  window.addEventListener('hashchange', function () { S.open = null; modal = null; render(); window.scrollTo(0, 0); });
  function tourDone() { try { localStorage.setItem('yd-tour-v1', '1'); } catch (e) {} }

  /* ---------- login ---------- */
  function viewLogin(sent) {
    app.innerHTML = '<div class="login"><div class="login__art"><h2>Hier kiest<br>de monteur.</h2><p>Monteurs die bij jou willen, je pakket en de afspraak. Altijd live, op één plek.</p></div>' +
      '<form class="login__form" id="login"><img src="' + LOGO + '" alt="YoungDedicated">' +
      (sent ? '<h1>Check je mail.</h1><p class="sub">Staat dit adres bij ons bekend, dan staat er binnen een minuut een inloglink in ' + esc(sent) + '. Tik erop en je bent binnen.</p>'
        : '<h1>Inloggen</h1><p class="sub">Geen wachtwoord nodig. Je krijgt een link per mail.</p><label for="email">E-mailadres</label><input id="email" type="email" required autocomplete="email" placeholder="naam@bedrijf.nl"><p style="margin-top:16px"><button class="btn btn--block" type="submit">Stuur mijn inloglink</button></p>') +
      '<p style="margin-top:8px"><button class="btn btn--ghost btn--block" type="button" data-action="demo">Bekijk de demo</button></p>' +
      '<div class="note">Nog geen account? Je krijgt toegang zodra je vacature bij ons live gaat.</div></form></div>';
    var f = document.getElementById('login');
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var em = document.getElementById('email').value.trim();
      // Inloglink gaat via ons eigen mailadres (n8n), niet via de Supabase-standaardmail met limiet.
      fetch('https://shegani.app.n8n.cloud/webhook/yd-portaal-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: em }) })
        .then(function (r) { if (!r.ok) throw new Error(r.status); viewLogin(em); })
        .catch(function () { toast('Versturen lukte niet. Probeer het over een minuut opnieuw.'); });
    });
  }

  /* ---------- boot ---------- */
  function loadOrg() {
    return api.load(S.orgId).then(function (d) {
      Object.assign(S, d); S.gesprekken = [];
      api.gesprekken(S.orgId).then(function (g) { S.gesprekken = g; render(); }).catch(function () {});
      S.score = null; api.score(S.orgId).then(function (x) { S.score = x; if (route() === 'vandaag' && !S.open) render(); }).catch(function () {});
      deepLink();
      api.talent().then(function (t) { S.talent = t.list; if (!demo || !Object.keys(S.picked).length) S.picked = t.picks; if (route() === 'monteurs') render(); }).catch(function () { S.talent = []; });
      if (demo && S.tour == null && !S.tourChecked) { S.tourChecked = true; var seen = '1'; try { seen = localStorage.getItem('yd-tour-v1'); } catch (e) {} if (!seen) { S.tour = 0; location.hash = '#/vandaag'; } }
      render();
    });
  }
  /* Link uit een seintje: /portaal/?open=<id> opent de sollicitant, &bel=1 noteert het contact en start het bellen. */
  function deepLink() {
    var q = new URLSearchParams(location.search), id = q.get('open'); if (!id) return;
    history.replaceState(null, '', location.pathname + location.hash);
    var a = S.apps.find(function (x) { return x.id === id; }); if (!a) return;
    if (route() !== 'vandaag') location.hash = '#/vandaag';
    openApp(a.id);
    if (q.get('bel') === '1' && a.candidate && a.candidate.phone) api.firstContact(a).then(function () { S.score && api.score(S.orgId).then(function (x) { S.score = x; }); location.href = 'tel:' + String(a.candidate.phone).replace(/[^+\d]/g, ''); }).catch(function () {});
  }
  function boot() {
    api.session().then(function (p) {
      if (!p) return viewLogin();
      S.profile = p;
      return api.orgs().then(function (o) {
        S.orgs = o;
        S.orgId = p.organization_id || (o[0] && o[0].id);
        if (!S.orgId) { app.innerHTML = '<div class="login__form"><img src="' + LOGO + '" alt=""><h1>Bijna klaar.</h1><p class="sub">Je account wordt nog gekoppeld aan je bedrijf. We laten het je weten.</p></div>'; return; }
        return loadOrg();
      });
    }).catch(function () { app.innerHTML = '<div class="login__form"><h1>Even geen verbinding.</h1><p class="sub">Ververs de pagina.</p></div>'; });
  }
  if (sb) sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_IN' && !S.profile) boot(); });
  boot();
})();
