// workshop/message/artwork_image.js：作品画像を用意する（メッセージの画面・確認画面で共通）
// 箕輪小版 workshop/message/lastconfirm/final_submit_script.js（3f6aef4）の ensureArtworkImage などを、2つの画面で使えるように分けた。
//   1) localStorage.bosai_artworkImage（コラージュの自動保存で作られる data URL）
//   2) IndexedDB の artwork_image（プライベートモードでは data URL の文字で入っている）
//   3) どちらもないときは、マーブリングの画像（latest_marbling_base）とスタンプの配置（collage_stamps）から作り直す
(function () {
  var B = window.BOSAI;
  var LS_IMG = 'bosai_artworkImage', LS_EXT = 'bosai_artworkImageExt';
  var STAMP_DIR = new URL('../collage/app/detail/asset/stamps/', document.currentScript.src).href;

  function idbGet(key) {
    return new Promise(function (resolve) {
      try {
        var req = indexedDB.open(B.IDB_NAME, 1);
        req.onupgradeneeded = function () { if (!req.result.objectStoreNames.contains('images')) req.result.createObjectStore('images'); };
        req.onsuccess = function () {
          try {
            var g = req.result.transaction('images', 'readonly').objectStore('images').get(key);
            g.onsuccess = function () {
              var v = g.result || null;
              // プライベートモードでは data URL（文字）で保存しているので Blob に戻す
              if (typeof v === 'string' && v.indexOf('data:') === 0) { fetch(v).then(function (r) { return r.blob(); }).then(resolve, function () { resolve(null); }); return; }
              resolve(v);
            };
            g.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  }
  function blobToDataURL(blob) {
    return new Promise(function (resolve, reject) { var r = new FileReader(); r.onload = function () { resolve(r.result); }; r.onerror = reject; r.readAsDataURL(blob); });
  }
  function loadImg(src) {
    return new Promise(function (resolve, reject) { var img = new Image(); img.onload = function () { resolve(img); }; img.onerror = reject; img.src = src; });
  }
  // マーブリング画像＋スタンプ配置から作品画像を作り直す（自動保存の画像が見つからないときの予備）
  async function rebuildFromParts() {
    var base = await idbGet('latest_marbling_base');
    if (!base) return null;
    var baseImg = await loadImg(URL.createObjectURL(base));
    var scale = Math.min(1, 1000 / Math.max(baseImg.naturalWidth, baseImg.naturalHeight));
    var W = Math.round(baseImg.naturalWidth * scale), H = Math.round(baseImg.naturalHeight * scale);
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(baseImg, 0, 0, W, H);
    var saved = await idbGet('collage_stamps');
    var list = (saved && saved.stamps) || [];
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      var name = String(d.name || '').replace(/(-[0-9]+)+$/, '');
      var tex;
      try { tex = await loadImg(STAMP_DIR + name + '.png'); } catch (e) { continue; }
      var w = d.nw * W, h = w * (tex.naturalHeight / tex.naturalWidth);
      var src = tex;
      if (d.color && d.color.toLowerCase() !== '#ffffff') {
        var t = document.createElement('canvas'); t.width = tex.naturalWidth; t.height = tex.naturalHeight;
        var tc = t.getContext('2d');
        tc.drawImage(tex, 0, 0); tc.globalCompositeOperation = 'source-in';
        tc.fillStyle = d.color; tc.fillRect(0, 0, t.width, t.height);
        src = t;
      }
      ctx.save();
      ctx.globalAlpha = d.alpha == null ? 0.68 : d.alpha;
      ctx.translate(d.nx * W, d.ny * H);
      ctx.rotate((d.angleDeg || 0) * Math.PI / 180);
      ctx.scale(d.flipX ? -1 : 1, d.flipY ? -1 : 1);
      ctx.drawImage(src, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    return c.toDataURL('image/jpeg', 0.85);
  }
  // 作品画像を必ず用意する。用意できたら data URL を返す（なければ null）
  async function ensure() {
    var have = null;
    try { have = localStorage.getItem(LS_IMG); } catch (e) {}
    if (have) return have;
    try {
      var blob = await idbGet('artwork_image');
      var dataURL = blob ? await blobToDataURL(blob) : null;
      if (!dataURL) dataURL = await rebuildFromParts();
      if (dataURL) {
        try { localStorage.setItem(LS_IMG, dataURL); localStorage.setItem(LS_EXT, 'jpg'); } catch (e) { /* 容量オーバーでも画面には出す */ }
      }
      return dataURL;
    } catch (e) { console.error('作品画像の用意に失敗', e); return null; }
  }
  window.BOSAI_ART = { ensure: ensure, ext: function () { try { return localStorage.getItem(LS_EXT) || 'jpg'; } catch (e) { return 'jpg'; } } };
})();
