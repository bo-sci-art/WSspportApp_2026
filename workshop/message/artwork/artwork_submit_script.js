// workshop/message/artwork/artwork_submit_script.js：④ 作品のメッセージ
// 保存先：localStorage.bosai_artworkSubmit = { title, body, marbling, collage, phases:[…], name, creationDate, updatedAt }
//   入力するたびに保存し、戻ってきたら復元する。「確認へ」（nav.js）で必須の項目がそろっていなければ進まない
//   必須：タイトル・メッセージ・いつの行動か（1つ以上）・作者名。マーブリング／コラージュで表現したことは任意
(function () {
  var B = window.BOSAI;
  var KEY = 'bosai_artworkSubmit';
  var state = { title: '', body: '', marbling: '', collage: '', phases: [], name: '', creationDate: '' };
  function $(id) { return document.getElementById(id); }
  function err(fld, show) { var e = $(fld).querySelector('.fld__err'); if (e) e.hidden = !show; $(fld).classList.toggle('has-err', !!show); }

  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
      ['title', 'body', 'marbling', 'collage', 'name', 'creationDate'].forEach(function (k) { state[k] = typeof d[k] === 'string' ? d[k] : ''; });
      var known = B.PHASES.map(function (p) { return p.value; });
      state.phases = Array.isArray(d.phases) ? known.filter(function (v) { return d.phases.indexOf(v) >= 0; }) : [];
    } catch (e) { console.warn(e); }
    $('f-title').value = state.title;
    $('f-body').value = state.body;
    $('f-marbling').value = state.marbling;
    $('f-collage').value = state.collage;
    $('f-name').value = state.name;
  }
  function save() {
    if (!state.creationDate) state.creationDate = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    try { localStorage.setItem(KEY, JSON.stringify(Object.assign({}, state, { updatedAt: new Date().toISOString() }))); } catch (e) { console.warn(e); }
  }

  function renderPhases() {
    var box = $('f-phases');
    box.innerHTML = '';
    B.PHASES.forEach(function (p) {
      var on = state.phases.indexOf(p.value) >= 0;
      var lab = document.createElement('label');
      lab.className = 'phase' + (on ? ' on' : '');
      lab.innerHTML = '<input type="checkbox"><span class="phase__name"></span><span class="phase__desc"></span>';
      lab.querySelector('.phase__name').textContent = p.label;
      lab.querySelector('.phase__desc').textContent = p.desc;
      var cb = lab.querySelector('input');
      cb.value = p.value; cb.checked = on;
      cb.addEventListener('change', function () {
        var set = state.phases.filter(function (v) { return v !== p.value; });
        if (cb.checked) set.push(p.value);
        state.phases = B.PHASES.map(function (x) { return x.value; }).filter(function (v) { return set.indexOf(v) >= 0; });
        lab.classList.toggle('on', cb.checked);
        if (state.phases.length) err('fld-phases', false);
        save();
      });
      box.appendChild(lab);
    });
  }

  function bind(id, key, fld, required) {
    var el = $(id);
    el.addEventListener('input', function () {
      state[key] = el.value.trim();
      if (required && state[key]) err(fld, false);
      save();
    });
    if (required) el.addEventListener('blur', function () { if (!state[key]) err(fld, true); });
  }
  bind('f-title', 'title', 'fld-title', true);
  bind('f-body', 'body', 'fld-body', true);
  bind('f-marbling', 'marbling', 'fld-marbling', false);
  bind('f-collage', 'collage', 'fld-collage', false);
  bind('f-name', 'name', 'fld-name', true);

  function validate() {
    state.name = B.cleanName($('f-name').value);
    var miss = [];
    if (!state.title) { err('fld-title', true); miss.push('fld-title'); }
    if (!state.body) { err('fld-body', true); miss.push('fld-body'); }
    if (!state.phases.length) { err('fld-phases', true); miss.push('fld-phases'); }
    if (!state.name) { err('fld-name', true); miss.push('fld-name'); }
    save();
    if (miss.length) { $(miss[0]).scrollIntoView({ behavior: 'smooth', block: 'center' }); return false; }
    return true;
  }

  // ---------- 作品（左半分）。タップで拡大 ----------
  function showArtwork() {
    window.BOSAI_ART.ensure().then(function (src) {
      var img = $('artPreview'), empty = $('artEmpty');
      if (!src) { empty.textContent = '作品の絵が見つかりません。「◀ 戻る」でコラージュを開いてください。'; return; }
      img.src = src; img.hidden = false; empty.hidden = true; $('artHint').hidden = false;
      $('artZoomImg').src = src;
      $('artFrame').addEventListener('click', function () { $('artZoom').hidden = false; });
      $('artZoom').addEventListener('click', function () { $('artZoom').hidden = true; });
    });
  }

  // 確認画面の「直す」から開いたとき：#f-body などの欄へ移る
  function focusFromHash() {
    var id = (location.hash || '').slice(1);
    var el = id && document.getElementById(id);
    if (!el) return;
    var fld = el.closest('.fld');
    if (fld) { fld.scrollIntoView({ block: 'center' }); fld.classList.add('flash'); }
  }

  load();
  renderPhases();
  showArtwork();
  focusFromHash();
  window.WS_STEP.beforeNext = validate;
  window.WS_STEP.beforeLeave = save;
})();
