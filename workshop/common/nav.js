// workshop/common/nav.js（大人向けWS版。箕輪小版 3f6aef4・562577c・2fbedb6 の nav.js から。言葉は大人向け）
// ヘッダー（戻る／次へ・4ステップ表示）を作る。
// 各ページで window.WS_STEP を定義しておく：
//   title     : 左に出す画面名
//   flow      : { current: 1〜4 }（ステップ表示。ラベルは共通）
//   prev/next : 戻る先・進む先の URL
//   nextLabel : 「次へ ▶」の代わりの文字（任意）
//   mapUrl    : 「ハザードマップ」ボタンで開く地図（任意）
//   frameSave : iframe 内の保存関数名（例 'WS_flushSave'）。「次へ」「戻る」の前に呼んで、保存が終わってから移動する
//   beforeNext: function（任意。Promise でもよい）。false を返すと移動しない
//   beforeLeave: function（任意）。「次へ」「戻る」の前に呼ぶ（入力の保存など）
//   editNext  : 確認画面から「直す」で開いたとき（URL に ?edit=1）の「修正完了」の行き先
//   prevLabel : 「◀ 戻る」の代わりの文字（任意。例：コラージュでは「◀ マーブリングを直す」）
//   returnNotice: { param, badge, html }（任意）。URL に param（例 'from=collage'）がついて開いたときだけ、
//               ヘッダーに badge、ヘッダーの下に html の案内を出す
// ※10/18 版にあった「作品を保存しましたか？」の確認バナーは使わない（自動保存にしたため）
(function () {
  var S = window.WS_STEP || {};
  // 行き先は、このページ（外側）を基準にした完全なアドレスにしておく。
  // Safari は、iframe の中の保存が終わったあとに location.href = '../../…' とすると、
  // iframe の場所を基準に読んでしまい、行き先がずれる（404 になる）ため。
  function abs(u) { try { return u ? new URL(u, location.href).href : u; } catch (e) { return u; } }
  S.prev = abs(S.prev); S.next = abs(S.next); S.editNext = abs(S.editNext);
  // 確認画面の「直す」から開いたとき：「修正完了」だけを出し、保存して確認画面へもどる
  var EDIT = /[?&]edit=1(&|$)/.test(location.search) && !!S.editNext;
  if (EDIT) { S.prev = null; S.next = S.editNext; S.nextLabel = '✓ 修正完了'; }
  var LABELS = ['ハザードマップ', 'マーブリング', 'コラージュ', 'メッセージ'];

  var header = document.createElement('header');
  header.className = 'ws-header';

  var stepperHtml = '';
  if (S.flow && S.flow.current) {
    stepperHtml = '<div class="ws-stepper" role="list">' + LABELS.map(function (label, i) {
      var n = i + 1, cur = n === S.flow.current, done = n < S.flow.current;
      var cls = 'ws-stepper__item' + (done ? ' done' : '') + (cur ? ' current' : '') + (!done && !cur ? ' todo' : '');
      return '<div class="' + cls + '" role="listitem" aria-current="' + (cur ? 'step' : 'false') + '">' +
               '<div class="ws-stepper__dot">' + (done ? '✓' : n) + '</div>' +
               '<div class="ws-stepper__label">' + label + '</div>' +
             '</div>';
    }).join('') + '</div>';
  }

  // 別の画面から「直す」ためにもどってきたとき（例：コラージュ →「マーブリングを直す」）
  var RN = S.returnNotice;
  var RETURNED = !EDIT && RN && RN.param && new RegExp('[?&]' + RN.param.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(&|$)').test(location.search);

  header.innerHTML =
    '<div class="left">' + (EDIT ? '<span class="ws-edit-badge">✏️ 修正中</span>' : '') +
      (RETURNED && RN.badge ? '<span class="ws-edit-badge">' + RN.badge + '</span>' : '') + (S.title || '') + '</div>' +
    '<div class="center">' + stepperHtml + '</div>' +
    '<div class="right">' +
      (S.mapUrl ? '<button class="btn" id="mapBtn" type="button">ハザードマップ</button>' : '') +
      (S.prev ? '<button class="btn" id="backBtn" type="button">' + (S.prevLabel || '◀ 戻る') + '</button>' : '') +
      (S.next ? '<button class="btn accent" id="nextBtn" type="button">' + (S.nextLabel || '次へ ▶') + '</button>' : '') +
    '</div>';
  document.body.prepend(header);

  if (RETURNED && RN.html) {
    var note = document.createElement('div');
    note.className = 'ws-return-notice';
    note.setAttribute('role', 'status');
    // 右はしの「×」で案内を消せる（制作のじゃまにならないように）。案内の文字の部分はタップを下の絵に通す
    note.innerHTML = '<span class="ws-return-notice__text">' + RN.html + '</span>' +
      '<button type="button" class="ws-return-notice__close" aria-label="案内を閉じる">×</button>';
    note.querySelector('.ws-return-notice__close').addEventListener('click', function (ev) {
      ev.stopPropagation();
      note.remove();
      window.removeEventListener('resize', place);
    });
    header.insertAdjacentElement('afterend', note);
    var place = function () { note.style.top = (header.getBoundingClientRect().bottom + 8) + 'px'; };
    place();
    window.addEventListener('resize', place);
  }

  // --- ハザードマップのパネル（マーブリング・コラージュ中に見返す用） ---
  if (S.mapUrl) {
    var panel = document.createElement('aside');
    panel.className = 'panel';
    panel.id = 'mapPanel';
    var loaded = false;
    panel.innerHTML =
      '<header><div>ハザードマップ</div><button id="mapClose" class="btn" type="button">✕ 閉じる</button></header>' +
      '<div class="body"></div>';
    document.body.appendChild(panel);
    document.getElementById('mapBtn').addEventListener('click', function () {
      // 地図は開いたときに初めて読む（制作の画面を重くしないため）
      if (!loaded) {
        loaded = true;
        var fr = document.createElement('iframe');
        fr.src = S.mapUrl;
        fr.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
        panel.querySelector('.body').appendChild(fr);
      }
      panel.classList.add('open');
    });
    document.getElementById('mapClose').addEventListener('click', function () { panel.classList.remove('open'); });
  }

  // --- iframe 内の作品を保存してから移動する ---
  function saveFrame() {
    if (!S.frameSave) return Promise.resolve();
    var fr = document.querySelector('iframe[data-ws-work]') || document.querySelector('main iframe');
    try {
      var fn = fr && fr.contentWindow && fr.contentWindow[S.frameSave];
      if (typeof fn === 'function') {
        // 保存が終わらなくても 4 秒で先へ進む（固まらないように）
        return Promise.race([Promise.resolve(fn()), new Promise(function (r) { setTimeout(r, 4000); })]);
      }
    } catch (e) { console.warn('[nav.js] 保存に失敗', e); }
    return Promise.resolve();
  }

  var busy = false;
  function go(url, btn, isNext) {
    if (busy || !url) return;
    busy = true;
    var label = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.textContent = '保存中…'; }
    Promise.resolve().then(function () {
      if (typeof S.beforeLeave === 'function') return S.beforeLeave();
    }).then(saveFrame).then(function () {
      if (isNext && typeof S.beforeNext === 'function') return S.beforeNext();
    }).then(function (ok) {
      if (ok === false) throw new Error('cancel');
      location.href = url;
    }).catch(function () {
      busy = false;
      if (btn) { btn.disabled = false; btn.innerHTML = label; }
    });
  }

  var nextBtn = document.getElementById('nextBtn');
  var backBtn = document.getElementById('backBtn');
  if (nextBtn) nextBtn.addEventListener('click', function () { go(S.next, nextBtn, true); });
  if (backBtn) backBtn.addEventListener('click', function () { go(S.prev, backBtn, false); });
  window.WS_NAV = { go: function (url) { go(abs(url), null, false); } };
})();
