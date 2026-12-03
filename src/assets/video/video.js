/* YoungDedicated: monteur neemt in 60 seconden een video op, direct in de browser. Geen app, geen account. */
(function () {
  'use strict';
  var SB_URL = 'https://spcnezlzxaqnjexuzeck.supabase.co';
  var SB_KEY = 'sb_publishable_1-tmttt2Tgvn59t8i6ZSJw_0tPoK8iF';
  var LOGO = '<img class="v__logo" src="/assets/email/youngdedicated-logo.png" alt="YoungDedicated" width="127" height="26">';
  var PER_Q = 20, MAX_MB = 45;
  var MODES = {
    mij: { icon: '🙋', title: 'Vertel over jezelf', text: 'Selfie, drie korte vragen', facing: 'user',
      qs: ['Wie ben je en wat voor werk doe je?', 'Op welke klus ben je trots?', 'Wat zoek je in je volgende werkgever?'] },
    klus: { icon: '🔧', title: 'Laat je werk zien', text: 'Film een klus, praat erbij', facing: 'environment',
      qs: ['Wat zien we hier?', 'Wat was lastig en hoe heb je het opgelost?', 'Waarom ben je hier trots op?'] }
  };
  var v = document.getElementById('v');
  var token = (new URLSearchParams(location.search).get('k') || '').trim();
  var test = /^test$/i.test(token);
  var sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false } }) : null;
  var S = { info: null, mode: null, stream: null, rec: null, chunks: [], blob: null, secs: 0, mime: '' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function show(h) { v.innerHTML = h; window.scrollTo(0, 0); }
  function stopStream() { if (S.stream) S.stream.getTracks().forEach(function (t) { t.stop(); }); S.stream = null; }
  function pickMime() {
    if (!window.MediaRecorder) return null;
    var list = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < list.length; i++) if (!MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(list[i])) return list[i];
    return '';
  }

  /* 1. Welkom */
  function viewStart() {
    var f = S.info && S.info.first_name ? esc(S.info.first_name) : '';
    show(LOGO + '<h1>Hoi' + (f ? ' ' + f : '') + '. Laat je <em>zien</em>.</h1>' +
      '<p class="sub">Een werkgever kiest sneller voor een gezicht dan voor een cv. Het kost je 60 seconden.' + (S.info && S.info.vacature ? ' Je video komt bij je sollicitatie als ' + esc(S.info.vacature) + '.' : '') + '</p>' +
      '<div class="choice">' + Object.keys(MODES).map(function (k) { var m = MODES[k]; return '<button class="pick" data-mode="' + k + '"><i aria-hidden="true">' + m.icon + '</i><span><b>' + m.title + '</b>' + m.text + '</span></button>'; }).join('') + '</div>' +
      '<p class="hint">Geen app nodig. Opnieuw opnemen mag zo vaak je wilt.</p>');
  }
  /* 2. Spiekbriefje */
  function viewBrief() {
    var m = MODES[S.mode];
    show(LOGO + '<h1>' + m.title + '</h1><p class="sub">Drie vragen, elk zo\'n 20 seconden. De vraag staat in beeld tijdens het opnemen.</p>' +
      '<ol class="qs">' + m.qs.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ol>' +
      '<p class="hint">Tip: zet je telefoon rechtop, zorg voor licht van voren en praat zoals je tegen een collega praat.</p>' +
      '<button class="btn" data-go="cam">Start camera</button>' +
      '<label class="link" style="text-align:center">Liever een video uit je galerij<input type="file" accept="video/*" data-file hidden></label>' +
      '<button class="link" data-go="start">Terug</button>');
  }
  /* 3. Opnemen */
  function viewCam() {
    var m = MODES[S.mode];
    S.mime = pickMime();
    if (S.mime === null || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return viewBrief(), toastErr('Je browser kan hier niet filmen. Kies een video uit je galerij.');
    var land = window.innerWidth > window.innerHeight;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: m.facing, width: { ideal: land ? 1280 : 720 }, height: { ideal: land ? 720 : 1280 } }, audio: true }).then(function (st) {
      S.stream = st;
      v.insertAdjacentHTML('beforeend', '<div class="stage" id="stage"><video id="live" playsinline muted autoplay class="' + (m.facing === 'user' ? 'mirror' : '') + '"></video>' +
        '<div class="prog">' + m.qs.map(function () { return '<span><i></i></span>'; }).join('') + '</div>' +
        '<div class="prompt"><small>Vraag 1 van ' + m.qs.length + '</small><b id="q">' + esc(m.qs[0]) + '</b></div>' +
        '<div class="ctrl"><button class="btn btn--ghost" style="color:#fff;border-color:rgba(255,255,255,.5)" data-go="cancel">Annuleer</button><button class="rec" data-go="rec" aria-label="Start opname"></button><span style="flex:1;max-width:220px"></span></div></div>');
      document.getElementById('live').srcObject = st;
    }).catch(function () { toastErr('Geen toegang tot je camera. Sta camera en microfoon toe in je browser, of kies een video uit je galerij.'); });
  }
  function countdown(n, done) {
    var stage = document.getElementById('stage'); var el = document.createElement('div'); el.className = 'count'; stage.appendChild(el);
    (function tick() { if (n === 0) { el.remove(); return done(); } el.textContent = n--; setTimeout(tick, 800); })();
  }
  function startRec() {
    var m = MODES[S.mode], stage = document.getElementById('stage');
    stage.querySelector('.ctrl').innerHTML = '<span style="flex:1"></span><button class="rec rec--stop" data-go="stop" aria-label="Stop opname"></button><button class="btn btn--ghost" style="color:#fff;border-color:rgba(255,255,255,.5)" data-go="next">Volgende</button>';
    countdown(3, function () {
      S.chunks = [];
      var opts = { videoBitsPerSecond: 1500000, audioBitsPerSecond: 96000 }; if (S.mime) opts.mimeType = S.mime;
      try { S.rec = new MediaRecorder(S.stream, opts); } catch (e) { S.rec = new MediaRecorder(S.stream); }
      S.rec.ondataavailable = function (e) { if (e.data && e.data.size) S.chunks.push(e.data); };
      S.rec.onstop = function () { S.blob = new Blob(S.chunks, { type: (S.rec.mimeType || S.mime || 'video/webm').split(';')[0] }); stopStream(); var st = document.getElementById('stage'); if (st) st.remove(); viewReview(); };
      S.rec.start(1000);
      S.t0 = Date.now(); S.q = 0; S.qStart = Date.now();
      S.timer = setInterval(function () {
        var bars = stage.querySelectorAll('.prog i'), el = (Date.now() - S.qStart) / 1000;
        if (bars[S.q]) bars[S.q].style.width = Math.min(100, el / PER_Q * 100) + '%';
        if (el >= PER_Q) nextQ();
      }, 100);
    });
  }
  function nextQ() {
    var m = MODES[S.mode], stage = document.getElementById('stage'); if (!stage) return;
    var bars = stage.querySelectorAll('.prog i'); if (bars[S.q]) bars[S.q].style.width = '100%';
    S.q++; S.qStart = Date.now();
    if (S.q >= m.qs.length) return stopRec();
    stage.querySelector('.prompt small').textContent = 'Vraag ' + (S.q + 1) + ' van ' + m.qs.length;
    stage.querySelector('#q').textContent = m.qs[S.q];
  }
  function stopRec() { clearInterval(S.timer); S.secs = Math.round((Date.now() - S.t0) / 1000); if (S.rec && S.rec.state !== 'inactive') S.rec.stop(); }
  /* 4. Terugkijken en versturen */
  function viewReview() {
    var url = URL.createObjectURL(S.blob), mb = S.blob.size / 1048576;
    show(LOGO + '<h1>Zo zie je eruit. <em>Sterk.</em></h1>' +
      '<video class="preview" src="' + url + '" controls playsinline></video>' +
      (mb > MAX_MB ? '<p class="err">Deze video is te groot (' + Math.round(mb) + ' MB). Neem hem korter op, maximaal een minuut.</p>' : '') +
      '<label class="check"><input type="checkbox" id="ok"> <span>YoungDedicated mag deze video laten zien aan de werkgever waar ik solliciteer. Ik kan hem altijd laten verwijderen via team@youngdedicated.nl.</span></label>' +
      '<button class="btn btn--green" data-go="send"' + (mb > MAX_MB ? ' disabled' : '') + '>Verstuur mijn video</button>' +
      '<button class="btn btn--ghost" data-go="again">Opnieuw opnemen</button>');
  }
  function send() {
    if (!document.getElementById('ok').checked) return toastErr('Vink eerst aan dat we je video mogen laten zien.');
    var type = S.blob.type || 'video/webm', ext = /mp4/.test(type) ? 'mp4' : /quicktime/.test(type) ? 'mov' : 'webm';
    show(LOGO + '<h1>Even versturen...</h1><div class="bar"><i id="pb"></i></div><p class="hint">Laat dit scherm open. Op wifi gaat het sneller.</p>');
    var pb = document.getElementById('pb'), p = 5, fake = setInterval(function () { p = Math.min(92, p + (95 - p) * 0.06); pb.style.width = p + '%'; }, 300);
    var path = token + '/' + Date.now() + '-' + S.mode + '.' + ext;
    var up = test ? new Promise(function (r) { setTimeout(function () { r({}); }, 1500); }) : sb.storage.from('videos').upload(path, S.blob, { contentType: type, upsert: false });
    up.then(function (r) {
      if (r.error) throw r.error;
      return test ? { data: true } : sb.rpc('video_invite_done', { t: token, p_path: path, p_seconds: S.secs || null, p_mode: S.mode });
    }).then(function (r) {
      if (r.error || r.data === false) throw r.error || new Error('niet opgeslagen');
      clearInterval(fake); pb.style.width = '100%'; viewDone();
    }).catch(function () { clearInterval(fake); viewReview(); toastErr('Versturen lukte niet. Probeer het opnieuw, liefst op wifi.'); });
  }
  function viewDone() {
    show(LOGO + '<div class="done"><div class="big" aria-hidden="true">🎬</div><h1>Je staat <em>erop</em>.</h1>' +
      '<p class="sub">Je video zit bij je sollicitatie' + (S.info && S.info.vacature ? ' als ' + esc(S.info.vacature) : '') + '. De werkgever ziet nu wie je bent, niet alleen wat er op papier staat.</p>' +
      '<p class="hint">Hier kiest de monteur.</p></div>');
  }
  function viewClosed(msg) { show(LOGO + '<div class="done"><h1>' + msg + '</h1><p class="sub">Vragen? Mail team@youngdedicated.nl.</p></div>'); }
  function toastErr(msg) { var e = v.querySelector('.err.js'); if (e) e.remove(); v.insertAdjacentHTML('beforeend', '<p class="err js">' + esc(msg) + '</p>'); }

  v.addEventListener('click', function (e) {
    var t = e.target.closest('[data-mode],[data-go]'); if (!t) return;
    if (t.dataset.mode) { S.mode = t.dataset.mode; return viewBrief(); }
    var g = t.dataset.go;
    if (g === 'start') return viewStart();
    if (g === 'cam') return viewCam();
    if (g === 'rec') return startRec();
    if (g === 'next') return nextQ();
    if (g === 'stop') return stopRec();
    if (g === 'cancel') { clearInterval(S.timer); stopStream(); var st = document.getElementById('stage'); if (st) st.remove(); return; }
    if (g === 'again') { S.blob = null; return viewCam(); }
    if (g === 'send') return send();
  });
  v.addEventListener('change', function (e) {
    if (!e.target.matches('[data-file]') || !e.target.files[0]) return;
    var f = e.target.files[0]; S.blob = f; S.secs = 0;
    var probe = document.createElement('video'); probe.preload = 'metadata';
    probe.onloadedmetadata = function () { S.secs = Math.round(probe.duration || 0); viewReview(); }; probe.onerror = viewReview;
    probe.src = URL.createObjectURL(f);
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
