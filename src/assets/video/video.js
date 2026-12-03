/* YoungDedicated: monteur neemt een korte video-interview op in de browser. Eén makkelijke vraag per keer,
   elk antwoord een los fragment. Het portaal speelt de fragmenten achter elkaar af als één verhaal. */
(function () {
  'use strict';
  var SB_URL = 'https://spcnezlzxaqnjexuzeck.supabase.co';
  var SB_KEY = 'sb_publishable_1-tmttt2Tgvn59t8i6ZSJw_0tPoK8iF';
  var LOGO = '<img class="v__logo" src="/assets/email/youngdedicated-logo.png" alt="YoungDedicated" width="127" height="26">';
  var MAX_S = 20, MAX_MB = 45;
  var MODES = window.YD_VIDEO_QS = window.YD_VIDEO_QS || {
    mij: { icon: '🙋', title: 'Vertel over jezelf', text: 'Selfie, 4 makkelijke vragen', facing: 'user', qs: [
      ['Hoe heet je en wat voor werk doe je?', 'Ik ben Mo, ik ben servicemonteur cv-ketels.'],
      ['Hoe lang doe je dit werk al?', 'Zes jaar. Ik begon als leerling bij een installateur.'],
      ['Wat vind je het leukste aan je vak?', 'Een storing vinden waar een ander op vastliep.'],
      ['Wat maakt een werkgever goed voor jou?', 'Eerlijk, goed gereedschap en een team dat elkaar helpt.']] },
    klus: { icon: '🔧', title: 'Laat je werk zien', text: 'Film een klus, 3 vragen', facing: 'environment', qs: [
      ['Wat zien we hier?', 'Een warmtepomp die ik vorige week heb aangesloten.'],
      ['Wat heb je gedaan?', 'Leidingwerk, aansluiten en inregelen.'],
      ['Waar ben je trots op?', 'Dat het strak is weggewerkt en de klant blij was.']] }
  };
  var v = document.getElementById('v');
  var token = (new URLSearchParams(location.search).get('k') || '').trim();
  var test = /^test$/i.test(token);
  var sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false } }) : null;
  var S = { info: null, mode: null, stream: null, rec: null, clips: [], q: 0, mime: '' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function show(h) { v.innerHTML = h; window.scrollTo(0, 0); }
  function stage() { return document.getElementById('stage'); }
  function stopStream() { if (S.stream) S.stream.getTracks().forEach(function (t) { t.stop(); }); S.stream = null; var st = stage(); if (st) st.remove(); }
  function pickMime() {
    if (!window.MediaRecorder) return null;
    var list = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < list.length; i++) if (!MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(list[i])) return list[i];
    return '';
  }
  function err(msg) { var e = document.querySelector('.err.js'); if (e) e.remove(); (stage() || v).insertAdjacentHTML('beforeend', '<p class="err js">' + esc(msg) + '</p>'); }
  function done() { return S.clips.filter(Boolean).length; }

  /* 1. Welkom */
  function viewStart() {
    var f = S.info && S.info.first_name ? esc(S.info.first_name) : '';
    show(LOGO + '<h1>Hoi' + (f ? ' ' + f : '') + '. Laat je <em>zien</em>.</h1>' +
      '<p class="sub">Een kort interview, één vraag tegelijk. Je krijgt bij elke vraag een voorbeeld. Wij plakken je antwoorden aan elkaar tot één verhaal' + (S.info && S.info.vacature ? ' bij je sollicitatie als ' + esc(S.info.vacature) : '') + '.</p>' +
      '<div class="choice">' + Object.keys(MODES).map(function (k) { var m = MODES[k]; return '<button class="pick" data-mode="' + k + '"><i aria-hidden="true">' + m.icon + '</i><span><b>' + m.title + '</b>' + m.text + '</span></button>'; }).join('') + '</div>' +
      '<p class="hint">Geen app nodig. Elk antwoord mag je overdoen. Max 20 seconden per vraag.</p>');
  }
  /* 2. Camera aan, interview */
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
    var bars = st.querySelectorAll('.prog i'); for (var i = 0; i < bars.length; i++) bars[i].style.width = S.clips[i] ? '100%' : '0';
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
    var st = stage(); st.querySelector('#ctrl').innerHTML = '';
    st.querySelector('#eg').style.display = 'none';
    countdown(3, function () {
      var chunks = [], opts = { videoBitsPerSecond: 1500000, audioBitsPerSecond: 96000 }; if (S.mime) opts.mimeType = S.mime;
      try { S.rec = new MediaRecorder(S.stream, opts); } catch (e) { S.rec = new MediaRecorder(S.stream); }
      S.rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      S.rec.onstop = function () {
        S.clips[S.q] = { blob: new Blob(chunks, { type: (S.rec.mimeType || S.mime || 'video/webm').split(';')[0] }), secs: Math.round((Date.now() - S.t0) / 1000) };
        var m = MODES[S.mode];
        if (S.redo || S.q >= m.qs.length - 1) { S.redo = false; stopStream(); return viewReview(); }
        S.q++; askQ();
      };
      S.rec.start(500); S.t0 = Date.now();
      st.querySelector('#ctrl').innerHTML = '<span class="ctrl__tip"></span><button class="rec rec--stop" data-go="stop" aria-label="Klaar met deze vraag"></button><span class="ctrl__tip" id="left">' + MAX_S + '</span>';
      var bar = st.querySelectorAll('.prog i')[S.q];
      S.timer = setInterval(function () {
        var el = (Date.now() - S.t0) / 1000; if (bar) bar.style.width = Math.min(100, el / MAX_S * 100) + '%';
        var l = document.getElementById('left'); if (l) l.textContent = Math.max(0, Math.ceil(MAX_S - el)) + ' sec';
        if (el >= MAX_S) stopRec();
      }, 100);
    });
  }
  function stopRec() { clearInterval(S.timer); if (S.rec && S.rec.state !== 'inactive') S.rec.stop(); }
  /* 3. Je verhaal terugkijken */
  function viewReview() {
    var m = MODES[S.mode], mb = S.clips.reduce(function (t, c) { return t + (c ? c.blob.size : 0); }, 0) / 1048576;
    show(LOGO + '<h1>Dit is je <em>verhaal</em>.</h1><p class="sub">Zo ziet de werkgever het: je antwoorden achter elkaar.</p>' +
      '<div class="story"><video id="story" class="preview" controls playsinline></video><p class="story__q" id="storyq"></p></div>' +
      '<ol class="qs qs--redo">' + m.qs.map(function (q, i) { return '<li><span>' + esc(q[0]) + '</span>' + (S.clips[i] ? '<button class="link" data-redo="' + i + '">Overdoen</button>' : '<button class="link" data-redo="' + i + '">Opnemen</button>') + '</li>'; }).join('') + '</ol>' +
      (mb > MAX_MB ? '<p class="err">Je video is te groot (' + Math.round(mb) + ' MB). Doe een antwoord korter over.</p>' : '') +
      '<label class="check"><input type="checkbox" id="ok"> <span>YoungDedicated mag deze video laten zien aan de werkgever waar ik solliciteer. Ik kan hem altijd laten verwijderen via team@youngdedicated.nl.</span></label>' +
      '<button class="btn btn--green" data-go="send"' + (mb > MAX_MB || !done() ? ' disabled' : '') + '>Verstuur mijn video</button>');
    playStory(document.getElementById('story'), S.clips.map(function (c, i) { return c ? { src: URL.createObjectURL(c.blob), q: m.qs[i][0] } : null; }).filter(Boolean), document.getElementById('storyq'));
  }
  function playStory(el, list, label) {
    var i = 0; if (!list.length) return;
    function load(n) { i = n; el.src = list[i].src; if (label) label.textContent = list[i].q; }
    el.addEventListener('ended', function () { if (i < list.length - 1) { load(i + 1); el.play(); } else load(0); });
    load(0);
  }
  function send() {
    if (!document.getElementById('ok').checked) return err('Vink eerst aan dat we je video mogen laten zien.');
    var list = S.clips.map(function (c, i) { return c ? { c: c, i: i } : null; }).filter(Boolean);
    var folder = token + '/' + Date.now() + '-' + S.mode;
    show(LOGO + '<h1>Even versturen...</h1><div class="bar"><i id="pb"></i></div><p class="hint" id="pt">Antwoord 1 van ' + list.length + '</p><p class="hint">Laat dit scherm open. Op wifi gaat het sneller.</p>');
    var pb = document.getElementById('pb'), secs = 0, n = 0;
    var chain = list.reduce(function (pr, x) {
      return pr.then(function () {
        var type = x.c.blob.type || 'video/webm', ext = /mp4/.test(type) ? 'mp4' : /quicktime/.test(type) ? 'mov' : 'webm';
        secs += x.c.secs || 0;
        var up = test ? new Promise(function (r) { setTimeout(function () { r({}); }, 500); }) : sb.storage.from('videos').upload(folder + '/q' + (x.i + 1) + '.' + ext, x.c.blob, { contentType: type, upsert: false });
        return up.then(function (r) { if (r.error) throw r.error; n++; pb.style.width = Math.round(n / list.length * 95) + '%'; var t = document.getElementById('pt'); if (t) t.textContent = 'Antwoord ' + Math.min(n + 1, list.length) + ' van ' + list.length; });
      });
    }, Promise.resolve());
    chain.then(function () {
      return test ? { data: true } : sb.rpc('video_invite_done', { t: token, p_path: folder, p_seconds: secs || null, p_mode: S.mode });
    }).then(function (r) {
      if (r.error || r.data === false) throw r.error || new Error('niet opgeslagen');
      pb.style.width = '100%'; viewDone();
    }).catch(function () { viewReview(); err('Versturen lukte niet. Probeer het opnieuw, liefst op wifi.'); });
  }
  function viewDone() {
    show(LOGO + '<div class="done"><div class="big" aria-hidden="true">🎬</div><h1>Je staat <em>erop</em>.</h1>' +
      '<p class="sub">Je verhaal zit bij je sollicitatie' + (S.info && S.info.vacature ? ' als ' + esc(S.info.vacature) : '') + '. De werkgever ziet nu wie je bent, niet alleen wat er op papier staat.</p>' +
      '<p class="hint">Hier kiest de monteur.</p></div>');
  }
  function viewClosed(msg) { show(LOGO + '<div class="done"><h1>' + msg + '</h1><p class="sub">Vragen? Mail team@youngdedicated.nl.</p></div>'); }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-mode],[data-go],[data-redo]'); if (!t) return;
    if (t.dataset.mode) { S.mode = t.dataset.mode; S.clips = []; S.q = 0; return openCam(); }
    if (t.dataset.redo != null) { S.q = +t.dataset.redo; S.redo = true; return openCam(); }
    var g = t.dataset.go;
    if (g === 'rec') return rec();
    if (g === 'stop') return stopRec();
    if (g === 'cancel') { clearInterval(S.timer); stopStream(); return done() ? viewReview() : viewStart(); }
    if (g === 'send') return send();
  });

  if (test) { S.info = { first_name: 'Test', vacature: 'Servicemonteur' }; return viewStart(); }
  if (!/^[0-9a-f-]{36}$/i.test(token) || !sb) return viewClosed('Deze link klopt niet.');
  sb.rpc('video_invite_info', { t: token }).then(function (r) {
    var d = r.data && r.data[0];
    if (r.error || !d) return viewClosed('Deze link klopt niet of is verlopen.');
    S.info = d;
    if (d.uploaded) return viewClosed('Je video is al binnen. Top.');
    viewStart();
  }, function () { viewClosed('Er ging iets mis. Probeer het later opnieuw.'); });
})();
