// workshop/start/start.js：スタート画面（箕輪小版 workshop/start/index.html の仕組みを大人向けに）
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

  // =====================================================================
  // 背景：マーブリングの模様（決まった形を1回だけ描く）
  //   横縞の絵の具に「櫛でひく」「波を入れる」「渦をつくる」を順にかけた形を、逆にたどって色を決める
  // =====================================================================
  var BANDS = [ // [色, 幅]
    ['#f3f7f8', 5], ['#cfe6e8', 3], ['#1d7480', 4], ['#f3f7f8', 2], ['#17375e', 6], ['#8cc5cc', 3],
    ['#f3f7f8', 4], ['#e8731c', 1.2], ['#fde7d2', 1.4], ['#f3f7f8', 3], ['#2b8c97', 4], ['#d9ecee', 3],
    ['#24507e', 3], ['#f3f7f8', 3], ['#5fa9b2', 2.5], ['#17375e', 2]
  ];
  var BAND_RGB = BANDS.map(function (b) {
    var h = b[0]; return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)];
  });
  var CUM = [], total = 0;
  BANDS.forEach(function (b) { total += b[1]; CUM.push(total); });

  function bandIndex(v) {   // v：縦の位置（1 = 模様1まわり）
    var t = ((v % 1) + 1) % 1 * total;
    for (var i = 0; i < CUM.length; i++) if (t < CUM[i]) return i;
    return CUM.length - 1;
  }
  function drawMarble() {
    var cv = $('marble');
    var w = window.innerWidth, h = window.innerHeight;
    var s = Math.min(1, 720 / Math.max(w, h));   // 小さく描いて引きのばす（にじんだ境目になり、iPad でも軽い）
    var W = Math.max(2, Math.round(w * s)), H = Math.max(2, Math.round(h * s));
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    var img = ctx.createImageData(W, H), d = img.data;
    var asp = w / h;
    var TAU = Math.PI * 2;
    // 渦の中心（右下寄り）
    var cx = 0.8 * asp, cy = 0.62;
    function colorAt(u, v) {
      // 3) 渦をもどす（中心に近いほど大きく回っている）
      var dx = u - cx, dy = v - cy, r2 = dx * dx + dy * dy;
      var th = -2.2 * Math.exp(-r2 / 0.09);
      var cs = Math.cos(th), sn = Math.sin(th);
      u = cx + dx * cs - dy * sn; v = cy + dx * sn + dy * cs;
      // 2) 横方向の波をもどす
      u -= 0.05 * Math.sin(TAU * v * 1.6 + 0.8);
      // 1) 縦にひいた櫛（間隔 0.21）をもどす。櫛の歯に近いほど大きく下に引かれている
      var c = 0.21, k = u / c, dd = Math.abs(k - Math.round(k)) * c;
      v -= 0.19 * 0.03 / (dd + 0.03);
      // 横縞の色（縞はゆるく傾ける）
      return BAND_RGB[bandIndex(v * 1.05 + u * 0.12 + 0.07 * Math.sin(TAU * u * 0.7))];
    }
    // 1つの点を 2×2 で調べて平均する（境目のギザギザを消す）
    var SS = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var R = 0, G = 0, Bl = 0;
        for (var s2 = 0; s2 < 4; s2++) {
          var rgb = colorAt(((x + SS[s2][0]) / W) * asp, (y + SS[s2][1]) / H);
          R += rgb[0]; G += rgb[1]; Bl += rgb[2];
        }
        var o = (y * W + x) * 4;
        d[o] = R >> 2; d[o + 1] = G >> 2; d[o + 2] = Bl >> 2; d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // =====================================================================
  // 背景：綱島・日吉の線（緯度・経度で書いた飾りの線。正確な地図ではない）
  //   viewBox 1000×1000 に 北緯35.515〜35.575・東経139.608〜139.682 を入れ、画面いっぱいに切り取る
  // =====================================================================
  var LAT0 = 35.575, LAT1 = 35.515, LON0 = 139.608, LON1 = 139.682;
  function px(p) { return [((p[1] - LON0) / (LON1 - LON0) * 1000), ((LAT0 - p[0]) / (LAT0 - LAT1) * 1000)]; }
  function smooth(pts) {   // 点を通るなめらかな線（Catmull-Rom → ベジェ）
    var P = pts.map(px), s = 'M' + P[0][0].toFixed(1) + ',' + P[0][1].toFixed(1);
    for (var i = 0; i < P.length - 1; i++) {
      var p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
      var c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      var c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      s += 'C' + c1[0].toFixed(1) + ',' + c1[1].toFixed(1) + ' ' + c2[0].toFixed(1) + ',' + c2[1].toFixed(1) + ' ' + p2[0].toFixed(1) + ',' + p2[1].toFixed(1);
    }
    return s;
  }
  var RIVER = [[35.512, 139.606], [35.519, 139.616], [35.526, 139.625], [35.5315, 139.633], [35.5338, 139.6385], [35.5330, 139.646],
               [35.5305, 139.653], [35.5318, 139.660], [35.5365, 139.667], [35.542, 139.676], [35.546, 139.690]];
  var YAGAMI = [[35.578, 139.632], [35.567, 139.640], [35.559, 139.651], [35.552, 139.659], [35.545, 139.664], [35.5385, 139.6675]];
  var TOYOKO = [[35.505, 139.623], [35.5225, 139.6296], [35.5365, 139.6347], [35.545, 139.6405], [35.5536, 139.6467], [35.5643, 139.654], [35.580, 139.663]];
  var STATIONS = [{ name: '綱島', p: [35.5365, 139.6347], dx: 16, dy: -12 }, { name: '日吉', p: [35.5536, 139.6467], dx: 18, dy: -10 }];
  // 等高線ふうの線（日吉の台地・綱島の西の丘のまわり）
  function contour(lat, lon, rx, ry, seed) {
    var pts = [];
    for (var i = 0; i <= 24; i++) {
      var a = i / 24 * Math.PI * 2;
      var wob = 1 + 0.12 * Math.sin(a * 3 + seed) + 0.07 * Math.sin(a * 5 + seed * 2);
      pts.push([lat + Math.sin(a) * ry * wob, lon + Math.cos(a) * rx * wob]);
    }
    return smooth(pts) + 'Z';
  }
  function drawMap() {
    var svg = $('mapLines'), html = '';
    [[35.5535, 139.6385, 0.0062, 0.0048, 1.1], [35.5405, 139.6215, 0.0055, 0.0042, 2.3], [35.5625, 139.6305, 0.005, 0.004, 0.4]].forEach(function (c) {
      for (var k = 1; k <= 4; k++) html += '<path class="contour" d="' + contour(c[0], c[1], c[2] * k / 2.2, c[3] * k / 2.2, c[4] + k * 0.6) + '"/>';
    });
    html += '<path class="river draw" d="' + smooth(RIVER) + '"/>';
    html += '<path class="stream draw" d="' + smooth(YAGAMI) + '"/>';
    html += '<path class="rail" d="' + smooth(TOYOKO) + '"/>';
    STATIONS.forEach(function (s) {
      var q = px(s.p);
      html += '<circle class="station" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="7"/>';
      html += '<text x="' + (q[0] + s.dx).toFixed(1) + '" y="' + (q[1] + s.dy).toFixed(1) + '">' + s.name + '</text>';
    });
    var rl = px([35.5288, 139.6505]);
    html += '<text class="river-label" x="' + rl[0].toFixed(1) + '" y="' + rl[1].toFixed(1) + '">鶴見川</text>';
    svg.innerHTML = html;
    Array.prototype.forEach.call(svg.querySelectorAll('.draw'), function (p) {
      try { p.style.setProperty('--len', Math.ceil(p.getTotalLength())); } catch (e) {}
    });
  }

  try { drawMarble(); } catch (e) { console.warn('[start] 模様を描けませんでした', e); }
  try { drawMap(); } catch (e) { console.warn('[start] 線を描けませんでした', e); }
  // 向きを変えたら描き直す（動きはつけない）
  var rt = null, lastAsp = window.innerWidth / window.innerHeight;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () {
      var a = window.innerWidth / window.innerHeight;
      if (Math.abs(a - lastAsp) > 0.05) { lastAsp = a; $('marble').style.animation = 'none'; try { drawMarble(); } catch (e) {} }
    }, 250);
  });
})();
