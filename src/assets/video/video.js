/* YoungDedicated monteursprofiel: geen cv nodig. Stap 1 skills aantikken, stap 2 je werk laten zien,
   stap 3 kort wie je bent (optioneel). Video's per vraag, het portaal speelt ze achter elkaar af. */
(function () {
  'use strict';
  var SB_URL = 'https://spcnezlzxaqnjexuzeck.supabase.co';
  var SB_KEY = 'sb_publishable_1-tmttt2Tgvn59t8i6ZSJw_0tPoK8iF';
  var LOGO = '<img class="v__logo" src="/assets/email/youngdedicated-logo.png" alt="YoungDedicated" width="127" height="26">';
  var MAX_S = 20, MAX_MB = 45;
  var SKILLS = {
    'Vakgebied': { multi: true, opts: ['Installatietechniek', 'Elektrotechniek', 'Service en onderhoud', 'Koeltechniek', 'Montage', 'Werktuigbouw'] },
    'Kan ik': { multi: true, other: true, opts: ['Cv-ketels', 'Warmtepompen', 'Airco', 'Storingen zoeken', 'Inregelen', 'Leidingwerk', 'Elektra aanleggen', 'Zonnepanelen', 'Sanitair', 'Ventilatie', 'Kachels en haarden', 'Lassen', 'Meet- en regeltechniek', 'Klantcontact'] },
    'Certificaten': { multi: true, opts: ['VCA', 'VCA-VOL', 'F-gassen', 'NEN 3140', 'BEI/BLS', 'Lasdiploma', 'Nog geen'] },
    'Ervaring': { multi: false, opts: ['Net begonnen', '1 tot 3 jaar', '3 tot 5 jaar', '5 tot 10 jaar', 'Meer dan 10 jaar'] },
    'Rijbewijs': { multi: false, opts: ['B', 'BE', 'C', 'Geen'] }
  };
  var LABEL = { 'Vakgebied': 'Je vak', 'Kan ik': 'Hier ben je goed in', 'Certificaten': 'Papieren', 'Ervaring': 'Hoe lang al', 'Rijbewijs': 'Rijbewijs' };
  var MODES = {
    klus: { step: 2, title: 'Laat je werk zien', sub: 'Film een klus waar je trots op bent. Of laat je bus en gereedschap zien. Praat erbij alsof je het aan een collega uitlegt.', facing: 'environment', qs: [
      ['Wat zien we hier?', 'Een warmtepomp die ik vorige week heb aangesloten.'],
      ['Wat heb je gedaan?', 'Leidingwerk, aansluiten en inregelen.'],
      ['Waar ben je trots op?', 'Dat het strak is weggewerkt en de klant blij was.']] },
    mij: { step: 3, title: 'Wie ben jij?', sub: 'Nu jij. Twee vragen, camera naar je toe.', facing: 'user', qs: [
      ['Hoe heet je en wat voor werk doe je?', 'Ik ben Mo, ik ben servicemonteur cv-ketels.'],
      ['Wat maakt een werkgever goed voor jou?', 'Eerlijk, goed gereedschap en een team dat elkaar helpt.']] }
  };
  var v = document.getElementById('v');
  var token = (new URLSearchParams(location.search).get('k') || '').trim();
  var test = /^test$/i.test(token);
  var sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false } }) : null;
  var S = { info: null, mode: null, stream: null, rec: null, clips: { klus: [], mij: [] }, q: 0, mime: '', sk: {} };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function show(h) { v.innerHTML = h; window.scrollTo(0, 0); }
  function stage() { return document.getElementById('stage'); }
  function steps(n) { return '<div class="steps">' + ['Wat kun je', 'Je werk', 'Wie ben jij'].map(function (s, i) { return '<span class="' + (i + 1 < n ? 'ok' : i + 1 === n ? 'on' : '') + '">' + (i + 1) + '. ' + s + '</span>'; }).join('') + '</div>'; }
  function stopStream() { if (S.stream) S.stream.getTracks().forEach(function (t) { t.stop(); }); S.stream = null; var st = stage(); if (st) st.remove(); }
  function pickMime() {
    if (!window.MediaRecorder) return null;
    var list = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < list.length; i++) if (!MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(list[i])) return list[i];
    return '';
  }
  function err(msg) { var e = document.querySelector('.err.js'); if (e) e.remove(); (stage() || v).insertAdjacentHTML('beforeend', '<p class="err js">' + esc(msg) + '</p>'); }
  function count(mode) { return S.clips[mode].filter(Boolean).length; }
  function all() { var out = []; ['klus', 'mij'].forEach(function (m) { S.clips[m].forEach(function (c, i) { if (c) out.push({ c: c, mode: m, i: i }); }); }); return out; }

  /* 0. Welkom */
  function viewStart() {
    var f = S.info && S.info.first_name ? esc(S.info.first_name) : '';
    show(LOGO + '<h1>Hoi' + (f ? ' ' + f : '') + '. <em>Geen cv</em> nodig.</h1>' +
      '<p class="sub">Laat zien wat je kunt. Dat zegt een werkgever meer dan een papiertje' + (S.info && S.info.vacature ? '. Het komt bij je sollicitatie als ' + esc(S.info.vacature) : '') + '.</p>' +
      '<ol class="plan"><li><b>Wat kun je?</b><span>Aantikken, 30 seconden</span></li><li><b>Laat je werk zien</b><span>Film een klus, 1 minuut</span></li><li><b>Wie ben jij?</b><span>Twee vragen, mag je overslaan</span></li></ol>' +
      '<button class="btn" data-go="skills">Start</button><p class="hint">Geen app nodig. Alles mag je overdoen.</p>');
  }
  /* 1. Skills */
  function viewSkills() {
    show(LOGO + steps(1) + '<h1>Wat kun <em>je</em>?</h1><p class="sub">Tik aan wat bij je past. Meerdere mag.</p>' +
      Object.keys(SKILLS).map(function (k) {
        var g = SKILLS[k], sel = S.sk[k] || [];
        return '<fieldset class="sk"><legend>' + LABEL[k] + '</legend><div class="chips">' + g.opts.map(function (o) { return '<button type="button" class="chip" data-sk="' + esc(k) + '" data-v="' + esc(o) + '" aria-pressed="' + (sel.indexOf(o) > -1) + '">' + esc(o) + '</button>'; }).join('') + '</div>' +
          (g.other ? '<input class="other" id="other" placeholder="Iets anders? Typ het hier" maxlength="80" value="' + esc(S.other || '') + '">' : '') + '</fieldset>';
      }).join('') +
      '<button class="btn" data-go="skills-next"' + (ready() ? '' : ' disabled') + '>Volgende: laat je werk zien</button>' +
      '<p class="hint">' + (ready() ? 'Top. Nu het leukste deel.' : 'Kies minstens één ding dat je kunt en hoe lang je het al doet.') + '</p>');
  }
  function ready() { return ((S.sk['Kan ik'] || []).length || (S.other || '').trim()) && (S.sk['Ervaring'] || []).length; }
  function saveSkills() {
    var p = {}; Object.keys(SKILLS).forEach(function (k) { var a = (S.sk[k] || []).slice(); if (k === 'Kan ik' && (S.other || '').trim()) a.push(S.other.trim()); if (a.length) p[k] = a.join(', '); });
    if (test || !sb) return Promise.resolve();
    return sb.rpc('video_invite_skills', { t: token, p: p }).then(function (r) { if (r.error) throw r.error; });
  }
  /* 2 en 3. Uitleg per video-stap */
  function viewBrief(mode) {
    S.mode = mode; S.q = 0; var m = MODES[mode];
    show(LOGO + steps(m.step) + '<h1>' + m.title + '</h1><p class="sub">' + m.sub + '</p>' +
      '<ol class="qs">' + m.qs.map(function (q) { return '<li>' + esc(q[0]) + '</li>'; }).join('') + '</ol>' +
      '<p class="hint">Eén vraag tegelijk, max 20 seconden. Je ziet steeds een voorbeeld.</p>' +
      '<button class="btn" data-go="cam">Camera aan</button>' +
      (mode === 'mij' ? '<button class="link" data-go="review">Overslaan</button>' : '<button class="link" data-go="later">Nu geen tijd? Stuur alleen je skills</button>'));
  }
  function openCam() {
    var m = MODES[S.mode];
    S.mime = pickMime();
    if (S.mime === null || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return err('Je browser kan hier niet filmen. Open de link in Safari of Chrome op je telefoon.');
    var land = window.innerWidth > window.innerHeight;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: m.facing, width: { ideal: land ? 1280 : 720 }, height: { ideal: land ? 720 : 1280 } }, audio: true }).then(function (st) {
      S.stream = st;
      v.insertAdjacentHTML('beforeend', '<div class="stage" id="stage"><video id="live" playsinline muted autoplay class="' + (m.facing === 'user' ? 'mirror' : '') + '"></video>' +
        '<div class="prog">' + m.qs.map(function () { return '<span><i></i></span>'; }).join('') + '</div>' +
        '<div class="prompt"><small id="qn"></small><b id="q"></b><p class="eg" id="eg"></p></div>' +
        '<div class="ctrl" id="ctrl"></div></div>');
      document.getElementById('live').srcObject = st;
      askQ();
    }).catch(function () { err('Geen toegang tot je camera. Tik op het slotje of de "aA" naast het webadres en zet camera en microfoon aan.'); });
  }
  function askQ() {
    var m = MODES[S.mode], st = stage(); if (!st) return;
    var bars = st.querySelectorAll('.prog i'); for (var i = 0; i < bars.length; i++) bars[i].style.width = S.clips[S.mode][i] ? '100%' : '0';
    st.querySelector('#qn').textContent = 'Vraag ' + (S.q + 1) + ' van ' + m.qs.length;
    st.querySelector('#q').textContent = m.qs[S.q][0];
    st.querySelector('#eg').textContent = 'Bijvoorbeeld: "' + m.qs[S.q][1] + '"';
    st.querySelector('#eg').style.display = '';
    st.querySelector('#ctrl').innerHTML = '<button class="btn btn--ghost btn--dark" data-go="cancel">Stop</button><button class="rec" data-go="rec" aria-label="Neem antwoord op"></button><span class="ctrl__tip">Tik en praat</span>';
  }
  function countdown(n, cb) {
    var st = stage(), el = document.createElement('div'); el.className = 'count'; st.appendChild(el);
    (function tick() { if (n === 0) { el.remove(); return cb(); } el.textContent = n--; setTimeout(tick, 700); })();
  }
  function rec() {
    var st = stage(); st.querySelector('#ctrl').innerHTML = ''; st.querySelector('#eg').style.display = 'none';
    countdown(3, function () {
      var chunks = [], opts = { videoBitsPerSecond: 1500000, audioBitsPerSecond: 96000 }; if (S.mime) opts.mimeType = S.mime;
      try { S.rec = new MediaRecorder(S.stream, opts); } catch (e) { S.rec = new MediaRecorder(S.stream); }
      S.rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      S.rec.onstop = function () {
        S.clips[S.mode][S.q] = { blob: new Blob(chunks, { type: (S.rec.mimeType || S.mime || 'video/webm').split(';')[0] }), secs: Math.round((Date.now() - S.t0) / 1000) };
        var m = MODES[S.mode];
        if (S.redo) { S.redo = false; stopStream(); return viewReview(); }
        if (S.q >= m.qs.length - 1) { stopStream(); return S.mode === 'klus' && !count('mij') ? viewBrief('mij') : viewReview(); }
        S.q++; askQ();
      };
      S.rec.start(500); S.t0 = Date.now();
      st.querySelector('#ctrl').innerHTML = '<span class="ctrl__tip"></span><button class="rec rec--stop" data-go="stop" aria-label="Klaar met deze vraag"></button><span class="ctrl__tip" id="left">' + MAX_S + ' sec</span>';
      var bar = st.querySelectorAll('.prog i')[S.q];
      S.timer = setInterval(function () {
        var el = (Date.now() - S.t0) / 1000; if (bar) bar.style.width = Math.min(100, el / MAX_S * 100) + '%';
        var l = document.getElementById('left'); if (l) l.textContent = Math.max(0, Math.ceil(MAX_S - el)) + ' sec';
        if (el >= MAX_S) stopRec();
      }, 100);
    });
  }
  function stopRec() { clearInterval(S.timer); if (S.rec && S.rec.state !== 'inactive') S.rec.stop(); }
  /* 4. Je profiel terugkijken */
  function viewReview() {
    var list = all(), mb = list.reduce(function (t, x) { return t + x.c.blob.size; }, 0) / 1048576;
    var skills = Object.keys(SKILLS).map(function (k) { var a = (S.sk[k] || []).slice(); if (k === 'Kan ik' && (S.other || '').trim()) a.push(S.other.trim()); return a.length ? '<div><dt>' + LABEL[k] + '</dt><dd>' + esc(a.join(', ')) + '</dd></div>' : ''; }).join('');
    show(LOGO + '<h1>Dit is je <em>profiel</em>.</h1><p class="sub">Zo ziet de werkgever het. Eerst wat je kunt, dan je werk, dan jij.</p>' +
      '<dl class="skillcard">' + skills + '<button class="link" data-go="skills">Aanpassen</button></dl>' +
      (list.length ? '<div class="story"><video id="story" class="preview" controls playsinline></video><p class="story__q" id="storyq"></p></div>' : '') +
      ['klus', 'mij'].map(function (mode) {
        var m = MODES[mode];
        return '<p class="card__label">' + m.title + '</p><ol class="qs qs--redo">' + m.qs.map(function (q, i) { return '<li><span>' + esc(q[0]) + '</span><button class="link" data-redo="' + mode + ':' + i + '">' + (S.clips[mode][i] ? 'Overdoen' : 'Opnemen') + '</button></li>'; }).join('') + '</ol>';
      }).join('') +
      (mb > MAX_MB ? '<p class="err">Je video is te groot (' + Math.round(mb) + ' MB). Doe een antwoord korter over.</p>' : '') +
      '<label class="check"><input type="checkbox" id="ok"> <span>YoungDedicated mag mijn profiel en video laten zien aan de werkgever waar ik solliciteer. Ik kan het altijd laten verwijderen via team@youngdedicated.nl.</span></label>' +
      '<button class="btn btn--green" data-go="send"' + (mb > MAX_MB || !list.length ? ' disabled' : '') + '>Verstuur mijn profiel</button>');
    var el = document.getElementById('story');
    if (el) playStory(el, list.map(function (x) { return { src: URL.createObjectURL(x.c.blob), q: MODES[x.mode].qs[x.i][0] }; }), document.getElementById('storyq'));
  }
  function playStory(el, list, label) {
    var i = 0;
    function load(n) { i = n; el.src = list[i].src; if (label) label.textContent = list[i].q; }
    el.addEventListener('ended', function () { if (i < list.length - 1) { load(i + 1); el.play(); } else load(0); });
    load(0);
  }
  function send() {
    if (!document.getElementById('ok').checked) return err('Vink eerst aan dat we je profiel mogen laten zien.');
    var list = all(), folder = token + '/' + Date.now();
    show(LOGO + '<h1>Even versturen...</h1><div class="bar"><i id="pb"></i></div><p class="hint" id="pt">Video 1 van ' + list.length + '</p><p class="hint">Laat dit scherm open. Op wifi gaat het sneller.</p>');
    var pb = document.getElementById('pb'), secs = 0, n = 0;
    list.reduce(function (pr, x) {
      return pr.then(function () {
        var type = x.c.blob.type || 'video/webm', ext = /mp4/.test(type) ? 'mp4' : /quicktime/.test(type) ? 'mov' : 'webm';
        secs += x.c.secs || 0;
        var up = test ? new Promise(function (r) { setTimeout(function () { r({}); }, 400); }) : sb.storage.from('videos').upload(folder + '/' + x.mode + '-q' + (x.i + 1) + '.' + ext, x.c.blob, { contentType: type, upsert: false });
        return up.then(function (r) { if (r.error) throw r.error; n++; pb.style.width = Math.round(n / list.length * 95) + '%'; var t = document.getElementById('pt'); if (t) t.textContent = 'Video ' + Math.min(n + 1, list.length) + ' van ' + list.length; });
      });
    }, saveSkills()).then(function () {
      var mode = count('klus') && count('mij') ? 'klus+mij' : count('klus') ? 'klus' : 'mij';
      return test ? { data: true } : sb.rpc('video_invite_done', { t: token, p_path: folder, p_seconds: secs || null, p_mode: mode });
    }).then(function (r) {
      if (r.error || r.data === false) throw r.error || new Error('niet opgeslagen');
      pb.style.width = '100%'; viewDone(true);
    }).catch(function () { viewReview(); err('Versturen lukte niet. Probeer het opnieuw, liefst op wifi.'); });
  }
  function viewDone(withVideo) {
    show(LOGO + '<div class="done"><div class="big" aria-hidden="true">' + (withVideo ? '🎬' : '🔧') + '</div><h1>Je staat <em>erop</em>.</h1>' +
      '<p class="sub">' + (withVideo ? 'Je profiel en video zitten bij je sollicitatie' : 'Je skills zitten bij je sollicitatie') + (S.info && S.info.vacature ? ' als ' + esc(S.info.vacature) : '') + '. De werkgever ziet nu wat je kunt, niet alleen wat er op papier staat.</p>' +
      (withVideo ? '' : '<p class="hint">Wil je later toch je werk laten zien? Open deze link opnieuw.</p>') +
      '<p class="hint">Hier kiest de monteur.</p></div>');
  }
  function viewClosed(msg) { show(LOGO + '<div class="done"><h1>' + msg + '</h1><p class="sub">Vragen? Mail team@youngdedicated.nl.</p></div>'); }

  document.addEventListener('input', function (e) { if (e.target.id === 'other') { S.other = e.target.value; var b = v.querySelector('[data-go="skills-next"]'); if (b) b.disabled = !ready(); } });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-sk],[data-go],[data-redo]'); if (!t) return;
    if (t.dataset.sk) {
      var k = t.dataset.sk, val = t.dataset.v, cur = S.sk[k] || [];
      if (!SKILLS[k].multi) cur = cur[0] === val ? [] : [val];
      else if (cur.indexOf(val) > -1) cur = cur.filter(function (x) { return x !== val; });
      else cur = (val === 'Nog geen' ? [] : cur.filter(function (x) { return x !== 'Nog geen'; })).concat(val);
      S.sk[k] = cur; var y = window.scrollY; viewSkills(); window.scrollTo(0, y); return;
    }
    if (t.dataset.redo) { var p = t.dataset.redo.split(':'); S.mode = p[0]; S.q = +p[1]; S.redo = true; return openCam(); }
    var g = t.dataset.go;
    if (g === 'skills') return viewSkills();
    if (g === 'skills-next') { t.disabled = true; return saveSkills().then(function () { viewBrief('klus'); }, function () { t.disabled = false; err('Opslaan lukte niet. Probeer het opnieuw.'); }); }
    if (g === 'later') return viewDone(false);
    if (g === 'cam') return openCam();
    if (g === 'rec') return rec();
    if (g === 'stop') return stopRec();
    if (g === 'review') return viewReview();
    if (g === 'cancel') { clearInterval(S.timer); stopStream(); return all().length ? viewReview() : viewBrief(S.mode); }
    if (g === 'send') return send();
  });

  if (test) { S.info = { first_name: 'Test', vacature: 'Servicemonteur' }; return viewStart(); }
  if (!/^[0-9a-f-]{36}$/i.test(token) || !sb) return viewClosed('Deze link klopt niet.');
  sb.rpc('video_invite_info', { t: token }).then(function (r) {
    var d = r.data && r.data[0];
    if (r.error || !d) return viewClosed('Deze link klopt niet of is verlopen.');
    S.info = d;
    if (d.uploaded) return viewClosed('Je profiel is al binnen. Top.');
    viewStart();
  }, function () { viewClosed('Er ging iets mis. Probeer het later opnieuw.'); });
})();
