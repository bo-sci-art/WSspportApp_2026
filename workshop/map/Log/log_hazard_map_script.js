// workshop/map/Log/log_hazard_map_script.js：① 災害と地点の記録
// - 災害は config.js の BOSAI.HAZARDS（Worker と同じ値・同じ順）から選ぶ（いくつでも）
// - 地点は地図の枠（綱島・日吉周辺、BOSAI.AREA）の中にピンを置き、「この地点に決定する」で決める。枠の外はおけない
// - 選ぶたびに localStorage.bosai_hazardMapLog = { hazards:[…], location:{ lat, lon } } に保存する
// - 次へ（nav.js）を押したとき、災害と地点がそろっていなければ進まない
(function () {
  var B = window.BOSAI;
  var KEY = 'bosai_hazardMapLog';
  var state = { hazards: [], temp: null, confirmed: null };
  var map, tempMarker = null, confirmedMarker = null;
  function $(id) { return document.getElementById(id); }

  // ---------- 保存・読み込み ----------
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ hazards: state.hazards, location: state.confirmed })); } catch (e) { console.warn(e); }
  }
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY) || '{}');
      if (Array.isArray(d.hazards)) state.hazards = B.HAZARDS.filter(function (h) { return d.hazards.indexOf(h) >= 0; });
      var L0 = d.location;
      if (L0 && B.inArea(+L0.lat, +L0.lon)) state.confirmed = { lat: +L0.lat, lon: +L0.lon };
    } catch (e) {}
  }

  // ---------- 災害 ----------
  function renderHazards() {
    var box = $('hazardSelection');
    box.innerHTML = '';
    B.HAZARDS.forEach(function (h, i) {
      var lab = document.createElement('label');
      lab.className = 'hz' + (state.hazards.indexOf(h) >= 0 ? ' on' : '');
      lab.innerHTML = '<input type="checkbox" id="hz-' + i + '"><span></span>';
      lab.querySelector('span').textContent = h;
      var cb = lab.querySelector('input');
      cb.value = h;
      cb.checked = state.hazards.indexOf(h) >= 0;
      cb.addEventListener('change', function () {
        var set = state.hazards.filter(function (x) { return x !== h; });
        if (cb.checked) set.push(h);
        state.hazards = B.HAZARDS.filter(function (x) { return set.indexOf(x) >= 0; });
        lab.classList.toggle('on', cb.checked);
        if (state.hazards.length) $('hazardValidation').hidden = true;
        save();
      });
      box.appendChild(lab);
    });
  }

  // ---------- 地図 ----------
  function pin(cls) {
    return L.divIcon({ className: 'pin ' + cls, html: '<span></span>', iconSize: [30, 40], iconAnchor: [15, 38] });
  }
  var toastTimer = null;
  function toast() {
    var t = $('mapToast');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }
  function initMap() {
    var bounds = L.latLngBounds(B.areaBounds());
    // 地図はオレンジの枠（綱島・日吉周辺）にぴったり合わせて固定する。
    // ずらす・拡大・縮小はできない（縮尺を変えると使いにくいため）。zoomSnap 0 で枠が地図いっぱいに入る縮尺にする
    map = L.map('map', {
      zoomSnap: 0, zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false,
      doubleClickZoom: false, boxZoom: false, keyboard: false, tap: true
    });
    var fit = function () { map.invalidateSize(); map.fitBounds(bounds, { padding: [8, 8], animate: false }); };
    fit();
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors', maxZoom: 19
    }).addTo(map);

    // 枠の外を少し暗くする（世界全体の四角に、枠の形の穴をあける）
    var A = B.AREA;
    var outer = [[-85, -180], [-85, 180], [85, 180], [85, -180]];
    var hole = [[A.south, A.west], [A.north, A.west], [A.north, A.east], [A.south, A.east]];
    L.polygon([outer, hole], { stroke: false, fillColor: '#17375e', fillOpacity: 0.28, interactive: false }).addTo(map);
    L.rectangle(bounds, { color: '#e8731c', weight: 3, fill: false, dashArray: '8 6', interactive: false }).addTo(map);

    map.on('click', function (e) {
      var lat = e.latlng.lat, lon = e.latlng.lng;
      if (!B.inArea(lat, lon)) { toast(); return; }
      state.temp = { lat: lat, lon: lon };
      if (tempMarker) map.removeLayer(tempMarker);
      tempMarker = L.marker([lat, lon], { icon: pin('pin--temp') }).addTo(map);
      renderLoc();
    });
    if (state.confirmed) {
      confirmedMarker = L.marker([state.confirmed.lat, state.confirmed.lon], { icon: pin('pin--ok') }).addTo(map);
    }
    // 画面の大きさや向きが変わったら、枠に合わせ直す
    if (window.ResizeObserver) new ResizeObserver(fit).observe($('map'));
  }

  function renderLoc() {
    var st = $('locStatus'), ok = $('confirmLocationBtn'), ch = $('changeLocationBtn');
    if (state.temp) {
      st.textContent = '📍 ピンを置きました（まだ決まっていません）';
      st.className = 'loc-status loc-status--temp';
      ok.hidden = false; ch.hidden = true;
    } else if (state.confirmed) {
      st.textContent = '✓ 地点が決まりました';
      st.className = 'loc-status loc-status--ok';
      ok.hidden = true; ch.hidden = false;
    } else {
      st.textContent = 'まだ地点を決めていません';
      st.className = 'loc-status';
      ok.hidden = true; ch.hidden = true;
    }
  }
  function confirmLocation() {
    if (!state.temp) return;
    state.confirmed = state.temp; state.temp = null;
    if (tempMarker) { map.removeLayer(tempMarker); tempMarker = null; }
    if (confirmedMarker) map.removeLayer(confirmedMarker);
    confirmedMarker = L.marker([state.confirmed.lat, state.confirmed.lon], { icon: pin('pin--ok') }).addTo(map);
    $('locationValidation').hidden = true;
    save();
    renderLoc();
  }
  function changeLocation() {
    if (confirmedMarker) { map.removeLayer(confirmedMarker); confirmedMarker = null; }
    state.confirmed = null;
    save();
    renderLoc();
  }

  // 次へ（nav.js から呼ばれる）：そろっていなければ進まない
  function validate() {
    var ok = true;
    if (!state.hazards.length) { $('hazardValidation').hidden = false; ok = false; } else $('hazardValidation').hidden = true;
    if (!state.confirmed) {
      var v = $('locationValidation');
      v.textContent = state.temp ? '⚠️ 「この地点に決定する」を押してください' : '⚠️ 地点を決めてください';
      v.hidden = false; ok = false;
    } else $('locationValidation').hidden = true;
    if (!ok) {
      var first = document.querySelector('.log-error:not([hidden])');
      if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return ok;
  }

  load();
  renderHazards();
  initMap();
  renderLoc();
  $('confirmLocationBtn').addEventListener('click', confirmLocation);
  $('changeLocationBtn').addEventListener('click', changeLocation);
  window.WS_STEP.beforeNext = validate;
  window.WS_STEP.beforeLeave = save;
  // テストで使う
  window.WS_hazardLog = { state: state, map: function () { return map; } };
})();
