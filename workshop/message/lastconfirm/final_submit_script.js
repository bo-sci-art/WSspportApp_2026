// workshop/message/lastconfirm/final_submit_script.js：確認して登録
// 箕輪小版の final_submit_script.js（3f6aef4・ecb0a21・f236266）をもとに、大人版の項目にした。
// 入力内容と作品画像を Cloudflare Worker（POST /submit）に送り、D1（文章・地点）と R2（画像）に登録する。
//
// 送る項目（Worker の properties）
//   ws       : どの WS の作品か（スタート画面で覚えた bosai_ws）
//   Message  : 作品タイトル
//   Body     : この作品で伝えたいメッセージ
//   Mabling  : マーブリングで表現したこと（任意）
//   collage  : コラージュで表現したこと（任意）
//   field_23 : いつの行動か（事前／災害時／復旧時。カンマ区切り）
//   field_24 : 題材にした災害（config.js の HAZARDS。カンマ区切り）
//   field_25 : 作者名（ニックネーム可）
//   lat / lon: ① で置いたピン（綱島・日吉周辺の範囲の中）
(function () {
  var B = window.BOSAI;
  var PAGES = {
    place: '../../map/Log/log_hazard_map.html?edit=1',
    artwork: '../artwork/artwork_submit.html?edit=1',
    marblingApp: '../../marbling/app/index.html?edit=1',   // 作り直し（修正完了で確認画面にもどる）
    collageApp: '../../collage/app/index.html?edit=1',
    map: '../../present/index.html'
  };
  var data = { ws: null, location: null, hazards: [], art: {} };
  var isSubmitting = false;
  function $(id) { return document.getElementById(id); }
  function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { return {}; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function loadData() {
    data.ws = B.currentWs();
    var h = readJSON('bosai_hazardMapLog');
    var L0 = h.location;
    data.location = (L0 && B.inArea(+L0.lat, +L0.lon)) ? { lat: +L0.lat, lon: +L0.lon } : null;
    data.hazards = B.HAZARDS.filter(function (v) { return Array.isArray(h.hazards) && h.hazards.indexOf(v) >= 0; });
    var a = readJSON('bosai_artworkSubmit');
    var phases = Array.isArray(a.phases) ? a.phases : [];
    data.art = {
      title: (a.title || '').trim(), body: (a.body || '').trim(), marbling: (a.marbling || '').trim(), collage: (a.collage || '').trim(),
      name: B.cleanName(a.name), creationDate: a.creationDate || '',
      phases: B.PHASES.map(function (p) { return p.value; }).filter(function (v) { return phases.indexOf(v) >= 0; })
    };
  }

  // ---------- 確認の一覧 ----------
  function row(label, valueHTML, edit, empty, extraCls) {
    return '<div class="cf-row' + (empty ? ' empty' : '') + (extraCls ? ' ' + extraCls : '') + '">' +
      '<div class="cf-row__label">' + label + '</div>' +
      '<div class="cf-row__value">' + valueHTML + '</div>' +
      (edit ? '<button type="button" class="cf-edit" data-edit="' + edit + '">✏️ 直す</button>' : '') +
      '</div>';
  }
  var miniMap = null;
  function renderSummary() {
    var a = data.art;
    var NONE = '<span class="cf-none">（まだ入力していません）</span>';
    var NONE_SEL = '<span class="cf-none">（まだ選んでいません）</span>';
    var OPT = '<span class="cf-none">（書いていません・任意）</span>';
    function text(v, cls) { return '<span class="' + cls + '">' + esc(v) + '</span>'; }
    var html = [
      row('作品タイトル', a.title ? text(a.title, 'cf-v-title') : NONE, 'artwork#f-title', !a.title),
      row('伝えたいメッセージ', a.body ? text(a.body, 'cf-v-text') : NONE, 'artwork#f-body', !a.body),
      row('マーブリングで表現したこと', a.marbling ? text(a.marbling, 'cf-v-text') : OPT, 'artwork#f-marbling', false),
      row('コラージュで表現したこと', a.collage ? text(a.collage, 'cf-v-text') : OPT, 'artwork#f-collage', false),
      row('いつの行動か', a.phases.length ? a.phases.map(function (v) { return '<span class="cf-tag">' + esc(B.phaseLabel(v)) + '</span>'; }).join('') : NONE_SEL, 'artwork#f-phases', !a.phases.length),
      row('作者名', a.name ? text(a.name, 'cf-v-name') : NONE, 'artwork#f-name', !a.name),
      row('題材にした災害', data.hazards.length ? data.hazards.map(function (v) { return '<span class="cf-tag cf-tag--hz">' + esc(v) + '</span>'; }).join('') : NONE_SEL, 'place', !data.hazards.length),
      row('作品の地点', data.location ? '<div class="cf-minimap" id="miniMap" aria-label="地点の地図"></div>' : NONE_SEL, 'place', !data.location, 'cf-row--map'),
      row('WS', data.ws ? esc(B.wsName(data.ws)) : '<span class="cf-none cf-none--err">WS 名がありません。運営スタッフに声をかけてください</span>', null, !data.ws)
    ].join('');
    var list = $('summaryList');
    list.innerHTML = html;
    Array.prototype.forEach.call(list.querySelectorAll('.cf-edit'), function (b) {
      b.addEventListener('click', function () {
        var e = b.dataset.edit.split('#');
        location.href = (e[0] === 'place' ? PAGES.place : PAGES.artwork) + (e[1] ? '#' + e[1] : '');
      });
    });
    if (data.location && window.L) {
      try {
        miniMap = L.map('miniMap', { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false, touchZoom: false, attributionControl: true })
          .setView([data.location.lat, data.location.lon], 15);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 19 }).addTo(miniMap);
        L.circleMarker([data.location.lat, data.location.lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#1d7480', fillOpacity: 1 }).addTo(miniMap);
      } catch (e) { console.warn(e); }
    }
  }
  function missingItems() {
    var a = data.art, m = [];
    if (!a.title) m.push('作品タイトル');
    if (!a.body) m.push('伝えたいメッセージ');
    if (!a.phases.length) m.push('いつの行動か');
    if (!a.name) m.push('作者名');
    if (!data.hazards.length) m.push('題材にした災害');
    if (!data.location) m.push('作品の地点');
    return m;
  }

  // ---------- 作品画像 ----------
  function showArtwork(src) {
    var img = $('artwork-preview-img'), empty = $('artwork-preview-empty');
    if (src) { img.src = src; img.hidden = false; empty.hidden = true; }
    else { img.hidden = true; empty.hidden = false; empty.textContent = '作品の絵が見つかりません。「コラージュを作り直す」を押してください。'; }
  }

  // ---------- 送信 ----------
  function buildPayload(imageDataURL) {
    var a = data.art;
    return {
      secret: B.SUBMIT_SECRET,
      lat: data.location.lat,
      lon: data.location.lon,
      properties: {
        ws: data.ws,
        field_23: a.phases.join(', ') || null,
        field_24: data.hazards.join(', ') || null,
        field_25: a.name,
        Message: a.title,
        Body: a.body,
        Mabling: a.marbling || null,
        collage: a.collage || null,
        creationDate: a.creationDate || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
      },
      imageBase64: imageDataURL,
      imageExt: window.BOSAI_ART.ext()
    };
  }
  function registrationClosed() { return B.REGISTRATION_OPEN === false; }
  var CLOSED_MSG = '作品の登録の受け付けは終わりました。作品は防災行動マップで見られます。';
  function showClosed() {
    var btn = $('btn-submit-artwork');
    btn.disabled = true;
    btn.textContent = '登録の受け付けは終わりました';
    setStatus('info', CLOSED_MSG);
  }
  async function submitArtwork() {
    if (isSubmitting) return;
    if (registrationClosed()) { showClosed(); return; }   // URL を直接開かれても送信しない
    loadData();
    if (!data.ws) { setStatus('error', 'WS 名がありません。運営スタッフに声をかけてください。'); return; }
    var miss = missingItems();
    if (miss.length) { setStatus('error', 'まだ入っていない項目があります：' + miss.join('・')); return; }
    var img = await window.BOSAI_ART.ensure();
    if (!img) { setStatus('error', '作品の絵が見つかりません。「コラージュを作り直す」を押してください。'); return; }
    await send(buildPayload(img));
  }
  // Worker に送る。電波が切れたときのために、送り終わるまで「まだ登録できていない」の印を残す
  async function send(payload) {
    isSubmitting = true;
    setButton('sending');
    setStatus('info', '登録しています。少しお待ちください…');
    try {
      try { localStorage.setItem('bosai_pendingArtworkSubmitPayload', '1'); } catch (e) { /* 画像が大きいので中身は残さない */ }
      var res = await fetch(B.WORKER_URL + '/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      var json = null;
      try { json = await res.json(); } catch (e) { /* ignore */ }
      if (res.ok && json && json.ok) {
        try {
          localStorage.removeItem('bosai_pendingArtworkSubmitPayload');
          if (json.id) localStorage.setItem('bosai_lastSubmittedArtworkId', json.id);
        } catch (e) {}
        setButton('success');
        setStatus(null);
        showCompletion();
      } else if (res.status === 403 && json && json.error === 'registration closed') {
        setButton('error');
        showClosed();
      } else if (res.status === 400 && json && json.error === 'location out of area') {
        setButton('error');
        setStatus('error', '作品の地点が範囲（綱島・日吉周辺）の外です。「作品の地点」の「直す」から置き直してください。');
      } else {
        setButton('error');
        setStatus('error', '登録できませんでした。運営スタッフに声をかけてください（' + ((json && json.error) ? json.error : 'status ' + res.status) + '）');
      }
    } catch (err) {
      console.error('送信エラー:', err);
      setButton('error');
      setStatus('error', 'インターネットにつながりませんでした。もう一度押してください。それでも登録できないときは、運営スタッフに声をかけてください。');
    } finally {
      isSubmitting = false;
    }
  }
  function setButton(st) {
    var btn = $('btn-submit-artwork');
    if (st === 'sending') { btn.disabled = true; btn.textContent = '登録しています…'; }
    else if (st === 'success') { btn.disabled = true; btn.textContent = '✅ 登録しました'; }
    else { btn.disabled = false; btn.textContent = '📤 もう一度登録する'; }
  }
  function setStatus(kind, msg) {
    var el = $('submit-status');
    if (!kind) { el.hidden = true; return; }
    el.className = 'cf-status ' + kind;
    el.textContent = (kind === 'error' ? '⚠ ' : '') + msg;
    el.hidden = false;
  }
  function showCompletion() { $('step-complete').hidden = false; }

  // ---------- 作り直し ----------
  function redoWork(page) {
    var msg = page === 'marblingApp'
      ? 'マーブリングを作り直す画面を開きます。\n「修正完了」を押すと、この画面に戻ります。\n（コラージュのスタンプと入力した内容は残ります）'
      : 'コラージュを作り直す画面を開きます。\n「修正完了」を押すと、この画面に戻ります。\n（入力した内容は残ります）';
    $('redoText').textContent = msg;
    $('redoDialog').hidden = false;
    $('redoYes').onclick = function () { location.href = PAGES[page]; };
    $('redoNo').onclick = function () { $('redoDialog').hidden = true; };
  }

  document.addEventListener('DOMContentLoaded', function () {
    loadData();
    renderSummary();
    Array.prototype.forEach.call(document.querySelectorAll('[data-redo]'), function (b) {
      b.addEventListener('click', function () { redoWork(b.dataset.redo); });
    });
    $('btn-submit-artwork').addEventListener('click', submitArtwork);
    $('btn-goto-map').addEventListener('click', function () {
      location.href = PAGES.map + (data.ws ? '?ws=' + encodeURIComponent(data.ws) : '');
    });
    if (registrationClosed()) showClosed();
    else if (localStorage.getItem('bosai_pendingArtworkSubmitPayload')) setStatus('info', 'まだ登録できていない作品があります。「登録する」を押すと、もう一度送ります。');
    // 登録が終わったあとにこの画面を開き直したときは、二重に登録しないように完了画面を出す
    if (localStorage.getItem('bosai_lastSubmittedArtworkId')) { setButton('success'); showCompletion(); }
    window.BOSAI_ART.ensure().then(showArtwork);
  });
  // テストで使う
  window.WS_confirm = { data: data, submit: submitArtwork };
})();
