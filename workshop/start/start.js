// workshop/start/start.js：スタート画面（箕輪小版 workshop/start/index.html の仕組みを大人向けに。見た目は 10/18 版の導入ページと同じ）
//   はじめる／つづきから／さいしょから（確認つき）／登録済みなら「さいしょから」と「マップを見る」／受付停止中はマップだけ
//   URL の ?ws= を読み、正しければこの iPad に覚える（bosai_ws）。?ws がなければ覚えている WS を使う。
//   どちらもない・形がちがうときは「はじめる」を押せない
(function () {
  var B = window.BOSAI;
  var FIRST_URL = '../map/app/index.html';
  var PAGE_NAMES = {
    'map/app/index.html': 'ハザードマップから',
    'map/Log/log_hazard_map.html': '地点の記録から',
    'marbling/app/index.html': 'マーブリングから',
    'collage/app/index.html': 'コラージュから',
    'message/artwork/artwork_submit.html': 'メッセージから',
    'message/lastconfirm/final_submit.html': '確認・登録から'
  };
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function $(id) { return document.getElementById(id); }
  function show(id) { $(id).hidden = false; }

  // ---------- WS ----------
  var params = new URLSearchParams(location.search);
  var qWs = params.has('ws') ? (params.get('ws') || '').trim() : null;
  var ws = null, wsError = '';
  if (qWs !== null) {
    if (B.wsOk(qWs)) { ws = qWs; B.setWs(ws); }
    else wsError = 'URL の WS 名の形がちがいます';
  } else {
    ws = B.currentWs();
    if (!ws) wsError = 'URL に WS 名がついていません';
  }
  if (ws) { $('wsName').textContent = 'WS：' + B.wsName(ws); $('wsName').hidden = false; }

  function mapUrl() { return '../present/index.html' + (ws ? '?ws=' + encodeURIComponent(ws) : ''); }

  // ---------- 前の人のデータを消す（「さいしょから」を押したときだけ） ----------
  function resetWorkshopSession() {
    try { B.LS_KEYS.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { console.warn(e); }
    return new Promise(function (resolve) {
      try {
        var req = indexedDB.open(B.IDB_NAME, 1);
        req.onupgradeneeded = function () {
          if (!req.result.objectStoreNames.contains('images')) req.result.createObjectStore('images');
        };
        req.onsuccess = function () {
          try {
            var tx = req.result.transaction('images', 'readwrite');
            B.IDB_KEYS.forEach(function (k) { tx.objectStore('images').delete(k); });
            tx.oncomplete = function () { resolve(); };
            tx.onerror = function () { resolve(); };
          } catch (e) { resolve(); }
        };
        req.onerror = function () { resolve(); };
      } catch (e) { resolve(); }
      setTimeout(resolve, 1500);
    });
  }
  function startFresh(btn) {
    if (btn) btn.disabled = true;
    resetWorkshopSession().then(function () { location.href = FIRST_URL; });
  }
  function ask(text, onYes) {
    $('confirmText').textContent = text;
    show('confirmBox');
    $('confirmYes').onclick = function () { $('confirmBox').hidden = true; onYes(); };
    $('confirmNo').onclick = function () { $('confirmBox').hidden = true; };
  }

  // ---------- どの表示にするか ----------
  var resume = lsGet('bosai_wsResumePage');
  var hasData = !!(resume || lsGet('bosai_hazardMapLog') || lsGet('bosai_artworkSubmit') || lsGet('bosai_artworkImage'));
  var done = !!lsGet('bosai_lastSubmittedArtworkId');
  var OPEN = B.REGISTRATION_OPEN !== false;
  if (!OPEN) show('viewClosed');
  else if (!ws) { $('noWsMsg').innerHTML = '運営スタッフに声をかけてください<br><small>（' + wsError + '）</small>'; show('viewNoWs'); }
  else if (done) show('viewDone');
  else if (hasData) show('viewResume');
  else show('viewNew');

  if (resume && PAGE_NAMES[resume]) $('resumeWhere').textContent = '（' + PAGE_NAMES[resume] + '）';

  $('startBtn').addEventListener('click', function () { startFresh(this); });
  $('resumeBtn').addEventListener('click', function () {
    location.href = '../' + (resume && PAGE_NAMES[resume] ? resume : 'map/app/index.html');
  });
  $('restartBtn').addEventListener('click', function () {
    var btn = this;
    ask('途中の作品のデータがこの iPad から消えます。\nさいしょから始めますか？', function () { startFresh(btn); });
  });
  $('nextPersonBtn').addEventListener('click', function () {
    var btn = this;
    ask('登録した作品のデータをこの iPad から消して、さいしょから始めますか？\n（防災行動マップに登録した作品は消えません）', function () { startFresh(btn); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-go-map]'), function (b) {
    b.addEventListener('click', function () { location.href = mapUrl(); });
  });
  $('closedMapBtn').addEventListener('click', function () { location.href = mapUrl(); });
})();
