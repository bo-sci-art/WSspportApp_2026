// workshop/common/progress.js（大人向けWS版。箕輪小版 3f6aef4 の progress.js から）
// 今いる画面を localStorage（bosai_wsResumePage）に覚えておく。スタート画面の「つづきから」でここにもどる。
// iPad のスリープ・タブの閉じ直し・休憩のあとでも続きから始められるように。
// ※ 確認画面からの作り直し（?edit=1）や作品の仕上げ（?compose=1）のときは、確認画面を覚える。
(function () {
  try {
    var path = location.pathname;
    var i = path.indexOf('/workshop/');
    if (i < 0) return;
    var rel = path.slice(i + '/workshop/'.length);      // 例 marbling/app/index.html
    if (/[?&](edit|compose)=1(&|$)/.test(location.search)) rel = 'message/lastconfirm/final_submit.html';
    localStorage.setItem('bosai_wsResumePage', rel);
  } catch (e) { /* localStorage が使えないときは何もしない */ }
})();
