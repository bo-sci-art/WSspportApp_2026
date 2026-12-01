// workshop/common/config.js（大人向けWS版）
// アプリ全体の設定。値を変えるのは、たいていこのファイルだけでよい。
//
// ■ どの WS の作品か（ws）
//   スタート画面を URL に ?ws=<WSの名前> をつけて開く（例：…/workshop/start/?ws=20261212）。
//   名前は半角の英数字・ハイフン・アンダーバー（40文字まで）。その iPad に覚えられ、登録する作品につく。
//   一度覚えた iPad は、?ws なしで開いても覚えている WS で登録できる（スタート画面の右下に WS 名が出る）。
//   防災行動マップは …/workshop/present/?ws=20261212 でその WS の作品だけ、?ws をつけなければ全部の作品を出す。
//   WS_NAMES に書いておくと、画面にその名前で出る（書いていなければ ws の値をそのまま出す）。
//
// ■ 作品の受け付け
//   REGISTRATION_OPEN を false にすると、スタート画面は「防災行動マップを見る」だけになり、登録できなくなる。
//   Worker 側も worker/wrangler.toml の [vars] REGISTRATION_OPEN を同じ値にすること。
//
// ■ 手元で試すとき
//   ページの URL に ?worker=http://127.0.0.1:8787 をつけると、その Worker を使う（そのブラウザに記憶される。?worker=default で戻す）
//
// ■ 端末に保存する名前
//   localStorage・IndexedDB の名前は、すべて bosai_ で始める（同じ bo-sci-art.github.io の矢上小版などと混ざらないように）
var REGISTRATION_OPEN = true;

(function () {
  var DEFAULT_WORKER = 'https://bosai-art-submit.kazuki131214.workers.dev';

  // Worker の SUBMIT_SECRET と同じ値（ページのソースを見ればだれでも分かる。ADMIN_KEY はここに書かない）
  var SUBMIT_SECRET = 'bosai-ws-2026';

  // WS の表示名（ws の値 → 画面に出す名前）。過去の WS は、移行したときの制作日の値。名前はあとで書きかえてよい
  var WS_NAMES = {
    '20241221': '2024/12/21 WS',
    '20250113': '2025/1/13 WS',
    '20250925': '2025/9/25 WS',
    '20251024': '2025/10/24 WS',
    '20251025': '2025/10/25 WS',
    '20260104': '2026/1/4 WS',
    '20260106': '2026/1/6 WS',
    '20260118': '2026/1/18 WS',
    '20260902': '2026/9/2 WS',
    '20261007': '2026/10/7（試し）',
    '20261011': '2026/10/11（試し）',
    '20261012': '2026/10/12（試し）',
    '20261013': '2026/10/13（試し）',
    '20261015': '2026/10/15（試し）',
    '20261016': '2026/10/16（試し）',
    '20261018': '2026/10/18 WS',
    '20261212': '2026/12/12 WS'
  };

  // ピンを置ける範囲（綱島・日吉周辺）。worker/src/index.js の AREA と同じ値にする
  //   中心 北緯35.545・東経139.645、南北 約4.4km × 東西 約4.5km
  var AREA = { south: 35.525, north: 35.565, west: 139.620, east: 139.670 };

  // 題材にした災害（保存する値）。worker/src/index.js の HAZARDS と同じ値・同じ順にする
  var HAZARDS = ['洪水（外水氾濫）', '内水氾濫', '高潮', '津波', '土砂災害（急傾斜地の崩壊）', '液状化危険度', '地震の揺れ（震度）', '地震火災（焼失棟数）'];

  // いつの行動か（保存する値と、画面の説明）
  var PHASES = [
    { value: '事前',   label: '事前',   desc: '災害が起きる前の備え',   key: 'prior' },
    { value: '災害時', label: '災害時', desc: '命を守る・避難する',     key: 'during' },
    { value: '復旧時', label: '復旧時', desc: '暮らしを取り戻す',       key: 'recovery' }
  ];

  // 端末に保存する名前（スタート画面の「さいしょから」で消すもの）
  var LS_KEYS = ['bosai_hazardMapLog', 'bosai_marblingLog', 'bosai_collageLog', 'bosai_artworkSubmit',
                 'bosai_artworkImage', 'bosai_artworkImageExt', 'bosai_pendingArtworkSubmitPayload',
                 'bosai_lastSubmittedArtworkId', 'bosai_wsResumePage'];
  var IDB_NAME = 'bosai_ws_art_db';
  var IDB_KEYS = ['latest_marbling_base', 'collage_stamps', 'artwork_image'];

  var WS_RE = /^[A-Za-z0-9_-]{1,40}$/;
  var LS_WS = 'bosai_ws';

  var url = DEFAULT_WORKER;
  try {
    var q = new URLSearchParams(location.search).get('worker');
    if (q === 'default') localStorage.removeItem('bosaiWorkerOverride');
    else if (q && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(q)) localStorage.setItem('bosaiWorkerOverride', q);
    url = localStorage.getItem('bosaiWorkerOverride') || DEFAULT_WORKER;
  } catch (e) {}

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  // カンマ区切りを分ける。かっこの中の「、」では分けない（worker/src/index.js の splitList と同じ）
  function splitList(v) {
    if (v === null || v === undefined) return [];
    if (Array.isArray(v)) return v.map(function (x) { return String(x).trim(); }).filter(Boolean);
    var out = [], depth = 0, cur = '', s = String(v);
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === '（' || ch === '(') depth++;
      else if ((ch === '）' || ch === ')') && depth > 0) depth--;
      if (depth === 0 && (ch === ',' || ch === '、')) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(function (x) { return x.trim(); }).filter(Boolean);
  }

  window.BOSAI = {
    WORKER_URL: url.replace(/\/+$/, ''),
    SUBMIT_SECRET: SUBMIT_SECRET,
    REGISTRATION_OPEN: REGISTRATION_OPEN,
    WS_NAMES: WS_NAMES,
    AREA: AREA,
    HAZARDS: HAZARDS,
    PHASES: PHASES,
    LS_KEYS: LS_KEYS,
    IDB_NAME: IDB_NAME,
    IDB_KEYS: IDB_KEYS,
    splitList: splitList,
    // 画像の URL（Worker の /images/<key>。properties.images[0] は "images/<key>"）
    imageUrl: function (p) {
      var rel = p && p.images && p.images[0];
      if (!rel) return '';
      if (/^https?:/.test(rel)) return rel;
      return url.replace(/\/+$/, '') + '/' + String(rel).replace(/^\/+/, '');
    },
    wsOk: function (v) { return typeof v === 'string' && WS_RE.test(v); },
    wsName: function (v) { return (v && WS_NAMES[v]) || v || ''; },
    // この iPad に覚えている WS（スタート画面で ?ws= から覚える）
    currentWs: function () { var v = lsGet(LS_WS); return WS_RE.test(v || '') ? v : null; },
    setWs: function (v) { try { localStorage.setItem(LS_WS, v); } catch (e) {} },
    inArea: function (lat, lon) {
      return isFinite(lat) && isFinite(lon) && lat >= AREA.south && lat <= AREA.north && lon >= AREA.west && lon <= AREA.east;
    },
    areaBounds: function () { return [[AREA.south, AREA.west], [AREA.north, AREA.east]]; },
    areaCenter: function () { return [(AREA.south + AREA.north) / 2, (AREA.west + AREA.east) / 2]; },
    phaseLabel: function (v) {
      for (var i = 0; i < PHASES.length; i++) if (PHASES[i].value === v) return PHASES[i].label;
      return v || '';
    },
    // 作者名：空白は1つにまとめ、前後の空白はとる（Worker の oneLine と同じ）
    cleanName: function (v) { return String(v == null ? '' : v).replace(/[\s　]+/g, ' ').trim(); }
  };
})();
