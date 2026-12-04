// 管理画面（運営用）：作品の一覧・絞り込み・並び順・削除・非公開・公開に戻す・確認と修正（PUT /artworks/:id）・書き出し
// 箕輪小版 workshop/present/admin_script.js（761c8fd）をもとに、場所（固定5か所）・出席番号を外し、
// ws・2つの説明（マーブリング／コラージュ）・ピン（地図で動かす）を直せるようにした。ws で絞り込める。
// 合言葉（ADMIN_KEY）はコードに書かない。入力した値を localStorage（このPCで覚える）か sessionStorage（タブを閉じたら忘れる）の
// bosaiAdminKey に入れるだけ。
(function () {
  "use strict";

  var B = window.BOSAI;
  var WORKER = B.WORKER_URL;
  var KEY_NAME = "bosaiAdminKey";
  var OPS = {
    delete: { label: "削除", verb: "削除します", method: "DELETE", btnClass: "btn-danger" },
    hide:   { label: "非公開", verb: "非公開にします", method: "PATCH", status: "hidden", btnClass: "btn-primary" },
    show:   { label: "公開", verb: "公開に戻します", method: "PATCH", status: "approved", btnClass: "btn-primary" }
  };
  var PHASE_VALUES = B.PHASES.map(function (x) { return x.value; });

  var $ = function (id) { return document.getElementById(id); };
  var items = [];             // /export の作品（properties に lat/lon を足したもの）
  var selected = new Set();   // 選んでいる作品の id（文字列）
  var pendingOp = null;
  var running = false;

  // ---------------- 合言葉の保存 ----------------
  function storedKey() {
    try { return localStorage.getItem(KEY_NAME) || sessionStorage.getItem(KEY_NAME) || ""; } catch (e) { return ""; }
  }
  function saveKey(key, remember) {
    try {
      if (remember) { localStorage.setItem(KEY_NAME, key); sessionStorage.removeItem(KEY_NAME); }
      else { sessionStorage.setItem(KEY_NAME, key); localStorage.removeItem(KEY_NAME); }
    } catch (e) {}
  }
  function forgetKey() {
    try { localStorage.removeItem(KEY_NAME); sessionStorage.removeItem(KEY_NAME); } catch (e) {}
  }

  // ---------------- Worker を呼ぶ ----------------
  function api(method, path, key, body) {
    var opt = { method: method, headers: { "Authorization": "Bearer " + key }, cache: "no-store" };
    if (body) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
    return fetch(WORKER + path, opt);
  }

  function loadList(key) {
    return api("GET", "/export", key).then(function (r) {
      if (r.status === 401) { var e = new Error("unauthorized"); e.unauthorized = true; throw e; }
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (gj) {
      items = (gj.features || []).map(function (f) {
        var p = Object.assign({}, f.properties || {});
        var c = (f.geometry && f.geometry.coordinates) || [];
        p.lon = c[0]; p.lat = c[1];
        return p;
      }).sort(function (a, b) { return Number(a.id) - Number(b.id); });
      var ids = new Set(items.map(function (p) { return String(p.id); }));
      selected.forEach(function (id) { if (!ids.has(id)) selected.delete(id); });
      renderWsOptions();
    });
  }

  // ---------------- 画面の切り替え ----------------
  function showLogin(message) {
    $("listView").hidden = true;
    $("actionBar").hidden = true;
    $("logoutBtn").hidden = true;
    $("loginView").hidden = false;
    $("loginError").hidden = !message;
    $("loginError").textContent = message || "";
    $("keyInput").value = "";
    $("keyInput").focus();
  }
  function showList() {
    $("loginView").hidden = true;
    $("listView").hidden = false;
    $("actionBar").hidden = false;
    $("logoutBtn").hidden = false;
    render();
  }
  function unauthorized() {
    forgetKey();
    closeConfirm(true);
    closeEdit(true);
    closeDialog(false);
    showLogin("合言葉がちがいます（または変わりました）。もう一度入れてください。");
  }

  // ---------------- 表示用の言葉 ----------------
  function listOf(v) { return B.splitList(v); }
  function joinList(v) { return listOf(v).join("・"); }
  function jstDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return String(iso);
    var j = new Date(d.getTime() + 9 * 3600e3);
    var z = function (n) { return (n < 10 ? "0" : "") + n; };
    return j.getUTCFullYear() + "/" + z(j.getUTCMonth() + 1) + "/" + z(j.getUTCDate()) + " " + z(j.getUTCHours()) + ":" + z(j.getUTCMinutes());
  }
  function itemLabel(p) {
    return "id " + p.id + "　" + (p.field_25 || "ペンネームなし") + "　「" + (p.Message || "（タイトルなし）") + "」";
  }

  // ---------------- 一覧 ----------------
  function renderWsOptions() {
    var sel = $("wsFilter"), cur = sel.value;
    var list = Array.from(new Set(items.map(function (p) { return p.ws; }).filter(Boolean))).sort().reverse();
    sel.textContent = "";
    var all = document.createElement("option"); all.value = ""; all.textContent = "すべて（" + items.length + "件）"; sel.appendChild(all);
    list.forEach(function (w) {
      var o = document.createElement("option");
      o.value = w;
      o.textContent = B.wsName(w) + (B.WS_NAMES[w] ? "（" + w + "）" : "") + " " + items.filter(function (p) { return p.ws === w; }).length + "件";
      sel.appendChild(o);
    });
    sel.value = list.indexOf(cur) >= 0 ? cur : "";
  }
  function visibleItems() {
    var ws = $("wsFilter").value;
    var status = $("statusFilter").value;
    var q = $("searchInput").value.trim().toLowerCase();
    var byName = $("sortOrder").value === "name";
    return items.filter(function (p) {
      if (ws && p.ws !== ws) return false;
      if (status === "hidden" && p.status !== "hidden") return false;
      if (status === "approved" && p.status === "hidden") return false;
      if (q) {
        var hay = (String(p.field_25 || "") + " " + String(p.Message || "")).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    }).sort(function (a, b) {
      // 並び順：ペンネームの順（あいうえお順。ペンネームのない作品は最後、同じペンネームは id の順）／登録した順（id）
      if (byName) {
        var na = String(a.field_25 || ""), nb = String(b.field_25 || "");
        if (!na !== !nb) return na ? -1 : 1;
        var c = na.localeCompare(nb, "ja");
        if (c) return c;
      }
      return Number(a.id) - Number(b.id);
    });
  }

  function render() {
    var list = visibleItems();
    var tbody = $("rows");
    tbody.textContent = "";
    list.forEach(function (p) {
      var id = String(p.id);
      var hidden = p.status === "hidden";
      var tr = document.createElement("tr");
      tr.dataset.id = id;
      if (hidden) tr.classList.add("is-hidden");
      if (selected.has(id)) tr.classList.add("selected");

      var tdChk = cell("c-chk");
      var chk = document.createElement("input");
      chk.type = "checkbox"; chk.checked = selected.has(id); chk.setAttribute("aria-label", "id " + id + " を選ぶ");
      chk.addEventListener("click", function (ev) { ev.stopPropagation(); toggle(id, chk.checked); });
      tdChk.appendChild(chk);

      var tdImg = cell("c-img");
      var src = B.imageUrl(p);
      if (src) { var img = document.createElement("img"); img.loading = "lazy"; img.alt = ""; img.src = src; tdImg.appendChild(img); }
      else tdImg.textContent = "（画像なし）";

      var tdStatus = cell("c-status");
      var badge = document.createElement("span");
      badge.className = "badge " + (hidden ? "badge-off" : "badge-on");
      badge.textContent = hidden ? "非公開" : "公開中";
      tdStatus.appendChild(badge);
      if (!B.inArea(Number(p.lat), Number(p.lon))) {
        var out = document.createElement("div"); out.className = "upd-date"; out.textContent = "範囲外のピン";
        tdStatus.appendChild(out);
      }

      tr.appendChild(tdChk);
      tr.appendChild(tdImg);
      tr.appendChild(cell("c-id", id));
      tr.appendChild(cell("c-ws", B.wsName(p.ws)));
      tr.appendChild(cell("c-num", p.field_25 || ""));
      tr.appendChild(cell("td-title", p.Message || "（タイトルなし）"));
      tr.appendChild(cell("c-place", joinList(p.field_24)));
      tr.appendChild(cell("c-phase", joinList(p.field_23)));
      tr.appendChild(cell("c-date", jstDate(p.created_at)));
      tr.appendChild(tdStatus);
      var tdUpd = cell("c-upd");
      if (p.updated_at) {
        tr.classList.add("is-edited");
        var ub = document.createElement("span"); ub.className = "badge badge-edited"; ub.textContent = "修正済み";
        var ud = document.createElement("div"); ud.className = "upd-date"; ud.textContent = jstDate(p.updated_at);
        tdUpd.appendChild(ub); tdUpd.appendChild(ud);
      } else tdUpd.textContent = "—";
      tr.appendChild(tdUpd);
      var tdEdit = cell("c-edit");
      var eb = document.createElement("button");
      eb.type = "button"; eb.className = "btn btn-edit"; eb.textContent = "確認・修正";
      eb.setAttribute("aria-label", "id " + id + " を確認・修正する");
      eb.addEventListener("click", function (ev) { ev.stopPropagation(); openEdit(id); });
      tdEdit.appendChild(eb);
      tr.appendChild(tdEdit);
      tr.addEventListener("click", function () { toggle(id, !selected.has(id)); });
      tbody.appendChild(tr);
    });

    var nHidden = items.filter(function (p) { return p.status === "hidden"; }).length;
    $("countInfo").textContent = "全" + items.length + "件（公開中 " + (items.length - nHidden) + "・非公開 " + nHidden + "）" +
      (list.length !== items.length ? "／表示 " + list.length + "件" : "");
    $("emptyMsg").hidden = list.length > 0;
    $("emptyMsg").textContent = items.length ? "条件に合う作品がありません。" : "作品がありません。";
    updateSelection();
  }

  function cell(cls, text) {
    var td = document.createElement("td");
    if (cls) td.className = cls;
    if (text !== undefined) td.textContent = text;
    return td;
  }

  function toggle(id, on) {
    if (on) selected.add(id); else selected.delete(id);
    var tr = $("rows").querySelector('tr[data-id="' + id + '"]');
    if (tr) { tr.classList.toggle("selected", on); tr.querySelector("input").checked = on; }
    updateSelection();
  }

  function updateSelection() {
    var vis = visibleItems();
    var nVisSel = vis.filter(function (p) { return selected.has(String(p.id)); }).length;
    $("checkAll").checked = vis.length > 0 && nVisSel === vis.length;
    $("checkAll").indeterminate = nVisSel > 0 && nVisSel < vis.length;
    $("selInfo").textContent = selected.size + "件を選んでいます" +
      (selected.size > nVisSel ? "（うち " + (selected.size - nVisSel) + "件は今の絞り込みでは見えていません）" : "");
    document.querySelectorAll(".act-btns button").forEach(function (b) { b.disabled = selected.size === 0 || running; });
  }

  function selectVisible(on) {
    visibleItems().forEach(function (p) { if (on) selected.add(String(p.id)); else selected.delete(String(p.id)); });
    render();
  }

  function showResult(text, ok) {
    var el = $("resultMsg");
    el.textContent = text;
    el.className = "adm-result " + (ok ? "ok" : "ng");
    el.hidden = false;
    window.scrollTo(0, 0);
  }

  // ---------------- 書き出し（GET /export。今の WS の絞り込みで） ----------------
  function exportGeoJSON() {
    var ws = $("wsFilter").value;
    $("exportBtn").disabled = true;
    api("GET", "/export" + (ws ? "?ws=" + encodeURIComponent(ws) : ""), storedKey()).then(function (r) {
      if (r.status === 401) { unauthorized(); return; }
      if (!r.ok) throw new Error("HTTP " + r.status);
      var cd = r.headers.get("Content-Disposition") || "";
      var m = /filename="([^"]+)"/.exec(cd);
      return r.blob().then(function (blob) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = m ? m[1] : "artworks_" + (ws || "all") + ".geojson";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
        showResult("書き出しました（" + (ws ? B.wsName(ws) : "すべての WS") + "。非公開の作品もふくむ）", true);
      });
    }).catch(function (e) { showResult("書き出せませんでした（" + (e && e.message || e) + "）", false); })
      .then(function () { $("exportBtn").disabled = false; });
  }

  // ---------------- 確認パネル ----------------
  function openConfirm(opKey) {
    var op = OPS[opKey];
    var targets = items.filter(function (p) { return selected.has(String(p.id)); });
    if (!targets.length) return;
    pendingOp = { key: opKey, targets: targets };
    $("confirmTitle").textContent = targets.length + "件を" + op.verb + "。よろしいですか？";
    $("confirmWarn").hidden = opKey !== "delete";
    var ul = $("confirmList");
    ul.textContent = "";
    targets.forEach(function (p) {
      var li = document.createElement("li");
      li.textContent = itemLabel(p) + (p.status === "hidden" ? "（今は非公開）" : "");
      ul.appendChild(li);
    });
    $("confirmProgress").hidden = true;
    $("confirmOk").className = "btn " + op.btnClass;
    $("confirmOk").textContent = op.label === "削除" ? "削除する" : op.label === "非公開" ? "非公開にする" : "公開に戻す";
    $("confirmOk").disabled = false;
    $("confirmCancel").disabled = false;
    $("confirmOverlay").hidden = false;
    $("confirmCancel").focus();
  }
  function closeConfirm(force) {
    if (running && !force) return;
    $("confirmOverlay").hidden = true;
    pendingOp = null;
  }

  // 1件ずつ順番に呼ぶ
  function runOp() {
    if (!pendingOp || running) return;
    var op = OPS[pendingOp.key];
    var targets = pendingOp.targets.slice();
    var key = storedKey();
    var ok = 0, ng = 0, failed = [];
    running = true;
    $("resultMsg").hidden = true;
    $("confirmOk").disabled = true;
    $("confirmCancel").disabled = true;
    $("confirmProgress").hidden = false;
    updateSelection();

    var i = 0;
    function next() {
      if (i >= targets.length) return finish();
      var p = targets[i++];
      $("confirmProgress").textContent = "実行中… " + i + " / " + targets.length;
      var body = op.method === "PATCH" ? { status: op.status } : null;
      return api(op.method, "/artworks/" + encodeURIComponent(p.id), key, body).then(function (r) {
        if (r.status === 401) { var e = new Error("unauthorized"); e.unauthorized = true; throw e; }
        if (r.ok) { ok++; selected.delete(String(p.id)); }
        else { ng++; failed.push("id " + p.id + "（HTTP " + r.status + "）"); }
      }, function () {
        ng++; failed.push("id " + p.id + "（通信できませんでした）");
      }).then(next);
    }
    function finish() {
      running = false;
      closeConfirm(true);
      var text = op.label + "：" + ok + "件成功・" + ng + "件失敗" + (failed.length ? "　失敗：" + failed.join("、") : "");
      showResult(text, ng === 0);
      return reload();
    }
    next().catch(function (e) {
      running = false;
      if (e && e.unauthorized) unauthorized();
      else { closeConfirm(true); showResult("エラー：" + (e && e.message || e), false); reload(); }
    });
  }

  function reload() {
    var key = storedKey();
    if (!key) { showLogin(); return Promise.resolve(); }
    $("reloadBtn").disabled = true;
    return loadList(key).then(function () { showList(); }).catch(function (e) {
      if (e && e.unauthorized) unauthorized();
      else { showList(); showResult("一覧を読めませんでした（" + (e && e.message || e) + "）。Worker の URL：" + WORKER, false); }
    }).then(function () { $("reloadBtn").disabled = false; });
  }

  // ---------------- ページの中の確認（confirm() のかわり） ----------------
  var dlgResolve = null;
  function askDialog(title, bodyHTML, okLabel, okClass) {
    $("dlgTitle").textContent = title;
    $("dlgBody").innerHTML = bodyHTML || "";
    $("dlgOk").textContent = okLabel || "OK";
    $("dlgOk").className = "btn " + (okClass || "btn-primary");
    $("dlgOverlay").hidden = false;
    $("dlgOk").focus();
    return new Promise(function (resolve) { dlgResolve = resolve; });
  }
  function closeDialog(result) {
    if ($("dlgOverlay").hidden) return;
    $("dlgOverlay").hidden = true;
    var r = dlgResolve; dlgResolve = null;
    if (r) r(result);
  }

  // ---------------- 確認・修正パネル ----------------
  var FIELD_NAMES = { ws: "WS", field_25: "ペンネーム", Message: "作品タイトル", Body: "伝えたいメッセージ", Mabling: "マーブリングで表現したこと", collage: "コラージュで表現したこと", field_23: "いつの行動か", field_24: "題材にした災害", pin: "ピンの位置" };
  var TEXT_INPUTS = { ws: "efWs", field_25: "efName", Message: "efTitle", Body: "efBody", Mabling: "efMabling", collage: "efCollage" };
  var MAX = { Message: 300, Body: 2000, Mabling: 3000, collage: 3000, field_25: 100 };
  var editing = null;     // { id, orig: {...}, pin, phaseAll, hazardAll }
  var saving = false;

  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  // 選択肢を作る（作品ごと）。作品にもとからある、今の選択肢にない値は「古い値」として足す（チェックしたまま保存すれば残る）
  function buildChoices(boxId, name, options, legacy) {
    var box = $(boxId);
    box.textContent = "";
    options.concat(legacy).forEach(function (v, i) {
      var isOld = i >= options.length;
      var lb = document.createElement("label"); lb.className = "ef-choice" + (isOld ? " ef-old" : "");
      var input = document.createElement("input"); input.type = "checkbox"; input.name = name; input.value = v;
      var span = document.createElement("span"); span.textContent = v;
      lb.appendChild(input); lb.appendChild(span);
      if (isOld) { var sm = document.createElement("small"); sm.textContent = "古い値"; lb.appendChild(sm); }
      box.appendChild(lb);
    });
  }

  // ---- ピンの位置（範囲の枠の中だけ） ----
  var pinMap = null, pinMarker = null;
  function fmtPin(lat, lon) { return (Math.round(lat * 1e6) / 1e6) + "," + (Math.round(lon * 1e6) / 1e6); }
  function parsePin(s) { var a = String(s || "").split(","); return a.length === 2 && a[0] !== "" && isFinite(+a[0]) && isFinite(+a[1]) ? { lat: +a[0], lon: +a[1] } : null; }
  function ensurePinMap() {
    if (pinMap || typeof L === "undefined") return;
    var bounds = L.latLngBounds(B.areaBounds());
    pinMap = L.map("efPinMap", { zoomControl: true, minZoom: 12 });
    L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "地理院タイル" }).addTo(pinMap);
    L.rectangle(bounds, { color: "#e8731c", weight: 2, dashArray: "6 5", fill: false, interactive: false }).addTo(pinMap);
    pinMap.on("click", function (e) {
      if (!editing) return;
      if (!B.inArea(e.latlng.lat, e.latlng.lng)) { setPinNote("オレンジの枠（綱島・日吉周辺）の中をタップしてください。", true); return; }
      editing.pin = fmtPin(e.latlng.lat, e.latlng.lng);
      showEditError("");
      showPin();
      refreshEdit();
    });
  }
  function setPinNote(t, warn) { var n = $("efPinNote"); n.textContent = t; n.className = "ef-pin-note" + (warn ? " warn" : ""); }
  function showPin() {
    var p = parsePin(editing && editing.pin);
    if (pinMarker) { pinMap.removeLayer(pinMarker); pinMarker = null; }
    if (!p) return;
    pinMarker = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: "adm-pin", html: "<span></span>", iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false }).addTo(pinMap);
    var out = !B.inArea(p.lat, p.lon);
    setPinNote("📍 北緯 " + p.lat + "・東経 " + p.lon + (editing.pin !== editing.orig.pin ? "（動かしました）" : "") +
      (out ? "　※ 範囲の外にあるピンです（移行した作品など）。動かすときは枠の中をタップしてください" : ""), out);
  }
  function syncPinMap() {
    ensurePinMap();
    if (!pinMap || !editing) return;
    var p = parsePin(editing.pin);
    setTimeout(function () {
      pinMap.invalidateSize();
      if (p) pinMap.setView([p.lat, p.lon], 15); else pinMap.fitBounds(B.areaBounds(), { padding: [6, 6] });
    }, 30);
    showPin();
  }

  function checkedValues(name) {
    return Array.prototype.map.call(document.querySelectorAll('input[name="' + name + '"]:checked'), function (i) { return i.value; });
  }
  function currentValues() {
    // 選択肢の順にならべる（変更前と同じ並びで比べるため）
    var order = function (list, all) { return all.filter(function (v) { return list.indexOf(v) >= 0; }); };
    return {
      ws: $("efWs").value.trim(),
      field_25: B.cleanName($("efName").value),
      Message: $("efTitle").value.trim(),
      Body: $("efBody").value.trim(),
      Mabling: $("efMabling").value.trim(),
      collage: $("efCollage").value.trim(),
      field_23: order(checkedValues("efPhase"), editing ? editing.phaseAll : PHASE_VALUES).join(", "),
      field_24: order(checkedValues("efHazard"), editing ? editing.hazardAll : B.HAZARDS).join(", "),
      pin: editing ? editing.pin : ""
    };
  }
  function changedFields() {
    if (!editing) return [];
    var now = currentValues();
    return Object.keys(FIELD_NAMES).filter(function (k) { return now[k] !== editing.orig[k]; });
  }
  function refreshEdit() {
    var ch = changedFields();
    document.querySelectorAll("#editForm .ef").forEach(function (el) { el.classList.toggle("changed", ch.indexOf(el.dataset.field) >= 0); });
    var w = $("efWs").value.trim();
    $("efWsName").textContent = B.wsOk(w) ? "画面に出る名前：" + B.wsName(w) : "";
    $("editSave").disabled = saving || ch.length === 0;
    $("editSave").textContent = ch.length ? "保存する（" + ch.length + "か所）" : "保存する";
  }

  function openEdit(id) {
    var p = items.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!p) return;
    var ph = listOf(p.field_23), hz = listOf(p.field_24);
    var phaseOld = ph.filter(function (x) { return PHASE_VALUES.indexOf(x) < 0; });
    var hazardOld = hz.filter(function (x) { return B.HAZARDS.indexOf(x) < 0; });
    var phaseAll = PHASE_VALUES.concat(phaseOld), hazardAll = B.HAZARDS.concat(hazardOld);
    var orderedJoin = function (list, all) { return all.filter(function (x) { return list.indexOf(x) >= 0; }).join(", "); };
    var hasPin = isFinite(Number(p.lat)) && isFinite(Number(p.lon));
    editing = {
      id: String(p.id),
      phaseAll: phaseAll,
      hazardAll: hazardAll,
      orig: {
        ws: String(p.ws || ""),
        field_25: B.cleanName(p.field_25),
        Message: String(p.Message || "").trim(),
        Body: String(p.Body || "").trim(),
        Mabling: String(p.Mabling || "").trim(),
        collage: String(p.collage || "").trim(),
        field_23: orderedJoin(ph, phaseAll),
        field_24: orderedJoin(hz, hazardAll),
        pin: hasPin ? fmtPin(Number(p.lat), Number(p.lon)) : ""
      }
    };
    editing.pin = editing.orig.pin;
    buildChoices("efPhases", "efPhase", PHASE_VALUES, phaseOld);
    buildChoices("efHazards", "efHazard", B.HAZARDS, hazardOld);
    $("editTitle").textContent = "作品の確認・修正（id " + p.id + "）";
    var src = B.imageUrl(p);
    $("editImg").hidden = !src; if (src) $("editImg").src = src;
    $("editId").textContent = p.id;
    $("editStatus").innerHTML = p.status === "hidden" ? '<span class="badge badge-off">非公開</span>' : '<span class="badge badge-on">公開中</span>';
    $("editCreated").textContent = jstDate(p.created_at) || "—";
    $("editUpdated").textContent = p.updated_at ? jstDate(p.updated_at) : "（まだ直していません）";
    var lg = p.legacy;
    $("editLegacy").textContent = lg ? "もとの id " + lg.id + (lg.group ? "・班 " + lg.group : "") + (lg.no_image ? "・画像なし" : "") : "—";
    Object.keys(TEXT_INPUTS).forEach(function (k) { $(TEXT_INPUTS[k]).value = editing.orig[k]; });
    document.querySelectorAll('input[name="efPhase"]').forEach(function (i) { i.checked = ph.indexOf(i.value) >= 0; });
    document.querySelectorAll('input[name="efHazard"]').forEach(function (i) { i.checked = hz.indexOf(i.value) >= 0; });
    showEditError("");
    saving = false;
    $("editOverlay").hidden = false;
    $("editOverlay").scrollTop = 0;
    syncPinMap();
    refreshEdit();
    $("efTitle").focus();
  }
  function closeEdit(force) {
    if (saving && !force) return;
    $("editOverlay").hidden = true;
    editing = null;
  }
  function tryCloseEdit() {
    if (!editing || saving) return;
    if (!changedFields().length) { closeEdit(); return; }
    askDialog("保存せずに閉じますか？", "<p>直したところは消えます。</p>", "保存せずに閉じる", "btn-danger").then(function (ok) { if (ok) closeEdit(); });
  }
  function showEditError(t) { $("editError").textContent = t || ""; $("editError").hidden = !t; }

  // 画面の中で先に確かめる
  function validate(v, ch) {
    if (!B.wsOk(v.ws)) return "WS は半角の英数字・-・_（40文字まで）で入れてください。";
    if (!v.field_25) return "ペンネームが空です。ペンネームを入れてください。";
    if (!v.Message) return "作品タイトルが空です。タイトルを入れてください。";
    for (var k in MAX) if (v[k] && v[k].length > MAX[k]) return "「" + FIELD_NAMES[k] + "」が長すぎます（" + MAX[k] + "文字まで）。";
    if (ch.indexOf("pin") >= 0) { var pp = parsePin(v.pin); if (!pp || !B.inArea(pp.lat, pp.lon)) return "ピンは枠（綱島・日吉周辺）の中に置いてください。"; }
    return "";
  }
  // Worker のエラーを、わかりやすい言葉にする
  function friendlyError(code, field, max) {
    switch (code) {
      case "invalid ws": return "WS は半角の英数字・-・_（40文字まで）で入れてください。";
      case "invalid name": return "ペンネームが空です。ペンネームを入れてください。";
      case "title required": return "作品タイトルが空です。タイトルを入れてください。";
      case "invalid phase": return "いつの行動かを選び直してください。";
      case "invalid hazard": return "題材にした災害を選び直してください。";
      case "location out of area": return "ピンは枠（綱島・日吉周辺）の中に置いてください。";
      case "too long": return "「" + (FIELD_NAMES[field] || field) + "」が長すぎます（" + max + "文字まで）。";
      case "not found": return "この作品は見つかりませんでした。もう削除されているかもしれません。一覧を読み直してください。";
      case "nothing to update": return "直したところがありません。";
      default: return "保存できませんでした（" + code + "）。もう一度ためしてください。";
    }
  }
  function showValue(k, v) {
    if (!v) return '<span class="dlg-none">（なし）</span>';
    if (k === "field_23" || k === "field_24") return esc(joinList(v));
    if (k === "ws") return esc(B.wsName(v) + (B.WS_NAMES[v] ? "（" + v + "）" : ""));
    if (k === "pin") { var pp = parsePin(v); return pp ? esc("北緯 " + pp.lat + "・東経 " + pp.lon) : esc(v); }
    return esc(v);
  }

  function saveEdit() {
    if (!editing || saving) return;
    var v = currentValues(), ch = changedFields();
    if (!ch.length) { showEditError("直したところがありません。"); return; }
    var bad = validate(v, ch);
    if (bad) { showEditError(bad); return; }
    showEditError("");
    var rows = ch.map(function (k) {
      return "<tr><th>" + FIELD_NAMES[k] + '</th><td class="dlg-before">' + showValue(k, editing.orig[k]) + '</td><td class="dlg-arrow">→</td><td class="dlg-after">' + showValue(k, v[k]) + "</td></tr>";
    }).join("");
    var target = editing;
    askDialog("この内容で保存しますか？", '<p>id ' + esc(target.id) + ' の作品を、次のように直します。</p><table class="dlg-diff"><thead><tr><th></th><th>変更前</th><th></th><th>変更後</th></tr></thead><tbody>' + rows + "</tbody></table>", "保存する").then(function (ok) {
      if (!ok || editing !== target) return;
      var body = {};
      ch.forEach(function (k) { if (k !== "pin") body[k] = v[k]; });
      if (ch.indexOf("pin") >= 0) { var pp = parsePin(v.pin); body.lat = pp.lat; body.lon = pp.lon; }
      saving = true;
      $("editSave").disabled = true; $("editSave").textContent = "保存中…";
      api("PUT", "/artworks/" + encodeURIComponent(target.id), storedKey(), body).then(function (r) {
        if (r.status === 401) { saving = false; unauthorized(); return; }
        return r.json().catch(function () { return {}; }).then(function (j) {
          saving = false;
          if (r.ok && j.ok) {
            closeEdit(true);
            return reload().then(function () { showResult("保存しました（id " + target.id + "：" + ch.map(function (k) { return FIELD_NAMES[k]; }).join("・") + "）", true); });
          }
          showEditError(friendlyError(j.error || ("HTTP " + r.status), j.field, j.max));
          refreshEdit();
        });
      }, function () {
        saving = false;
        showEditError("通信できませんでした。インターネットにつながっているか確かめて、もう一度「保存する」を押してください。");
        refreshEdit();
      });
    });
  }

  $("editForm").addEventListener("input", refreshEdit);
  $("editForm").addEventListener("change", refreshEdit);
  $("editForm").addEventListener("submit", function (ev) { ev.preventDefault(); saveEdit(); });
  $("editCancel").addEventListener("click", tryCloseEdit);
  $("editClose").addEventListener("click", tryCloseEdit);
  $("dlgOk").addEventListener("click", function () { closeDialog(true); });
  $("dlgCancel").addEventListener("click", function () { closeDialog(false); });

  // ---------------- 入口 ----------------
  $("loginForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var key = $("keyInput").value.trim();
    if (!key) return;
    var remember = $("rememberChk").checked;
    $("loginBtn").disabled = true;
    $("loginError").hidden = true;
    loadList(key).then(function () {
      saveKey(key, remember);
      $("resultMsg").hidden = true;
      showList();
    }).catch(function (e) {
      if (e && e.unauthorized) { forgetKey(); showLogin("合言葉がちがいます"); }
      else { $("loginError").hidden = false; $("loginError").textContent = "Worker につながりませんでした（" + (e && e.message || e) + "）"; }
    }).then(function () { $("loginBtn").disabled = false; });
  });

  $("logoutBtn").addEventListener("click", function () {
    forgetKey();
    items = []; selected.clear();
    $("resultMsg").hidden = true;
    showLogin();
  });

  // ---------------- 一覧の操作 ----------------
  $("wsFilter").addEventListener("change", render);
  $("statusFilter").addEventListener("change", render);
  $("sortOrder").addEventListener("change", render);
  $("searchInput").addEventListener("input", render);
  $("reloadBtn").addEventListener("click", function () { $("resultMsg").hidden = true; reload(); });
  $("exportBtn").addEventListener("click", exportGeoJSON);
  $("checkAll").addEventListener("click", function () { selectVisible($("checkAll").checked); });
  $("selectAllBtn").addEventListener("click", function () { selectVisible(true); });
  $("selectNoneBtn").addEventListener("click", function () { selected.clear(); render(); });
  document.querySelectorAll(".act-btns button").forEach(function (b) {
    b.addEventListener("click", function () { openConfirm(b.dataset.op); });
  });
  $("confirmCancel").addEventListener("click", function () { closeConfirm(); });
  $("confirmOk").addEventListener("click", runOp);
  $("confirmOverlay").addEventListener("click", function (ev) { if (ev.target === $("confirmOverlay")) closeConfirm(); });
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape") return;
    if (!$("dlgOverlay").hidden) closeDialog(false);
    else if (!$("editOverlay").hidden) tryCloseEdit();
    else if (!$("confirmOverlay").hidden) closeConfirm();
  });

  $("workerInfo").textContent = "Worker：" + WORKER.replace(/^https?:\/\//, "");

  // 覚えている合言葉があれば、そのまま一覧へ
  if (storedKey()) reload(); else showLogin();
  // テストで使う
  window.WS_admin = { openEdit: openEdit, items: function () { return items; } };
})();
