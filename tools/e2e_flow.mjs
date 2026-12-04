// スタート → 登録 → 防災行動マップ → 作品ページ までの通しテスト＋全画面のスクリーンショット（大人版）
// 箕輪小版 tools/e2e_flow.mjs（bfa6636）を、大人版の流れ（ハザードマップ → 災害と地点 → マーブリング → コラージュ →
// メッセージ → 確認・登録 → 防災行動マップ）に直した。
//
// 使い方:
//   1) node tools/serve.mjs 5500                 （アプリを http://127.0.0.1:5500 で配信）
//   2) Worker を用意する
//        ローカル：cd worker && npx wrangler dev --local --port 8787（.dev.vars に SUBMIT_SECRET と ADMIN_KEY）
//        本番   ：デプロイ済みの URL
//   3) node tools/e2e_flow.mjs <WorkerのURL> <ADMIN_KEY> [--app http://127.0.0.1:5500] [--ws test-e2e]
//      BROWSER=webkit で Safari と同じエンジン（ふつうは毎回まっさら＝プライベートモードと同じ）。PERSIST=1 でデータを残す
//
// iPad の横（1180×820）・縦（820×1180）で1回ずつ通し、tools/out/screens/ に全画面のスクリーンショットを保存する。
// 各画面で横のはみ出しと JS のエラーを調べ、tools/out/report.json に書く。テストで登録した作品は最後に消す。

import { chromium, webkit, devices } from "playwright";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const ENGINE = process.env.BROWSER === "webkit" ? "webkit" : "chromium";
const PERSIST = process.env.PERSIST === "1";
const NAV = { waitUntil: "domcontentloaded" };

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
// 位置で渡す引数（Worker の URL・ADMIN_KEY）。--app・--ws・--only の値は数えない
const POS = args.filter((v, i) => !v.startsWith("--") && !(i > 0 && /^--(app|ws|only)$/.test(args[i - 1])));
const WORKER = (POS[0] || "http://127.0.0.1:8787").replace(/\/+$/, "");
const ADMIN_KEY = POS[1] || "local-admin-key-for-test";
const APP = opt("--app", "http://127.0.0.1:5500").replace(/\/+$/, "");
const WS = opt("--ws", "test-e2e");
// --only landscape|portrait：片方の向きだけ通す。--keep：登録した作品を消さない（本番で ADMIN_KEY を使わずに確かめるとき。消すのは管理画面で）
const ONLY = opt("--only", "");
const KEEP = args.includes("--keep");
const SECRET = "bosai-ws-2026";
const OUT = path.resolve("tools/out/screens");
fs.mkdirSync(OUT, { recursive: true });

const report = { worker: WORKER, app: APP, ws: WS, engine: ENGINE + (PERSIST ? "（データを残す）" : "（まっさら）"), runs: [], api: {} };
console.log("ブラウザ:", report.engine, " WS:", WS);

// 横のはみ出しを調べる（各フレームで実行）
const CHECK = () => { const de = document.documentElement; return { hOverflow: de.scrollWidth - de.clientWidth }; };
async function check(page, name, run) {
  const res = { name, frames: [] };
  for (const f of page.frames()) {
    try { res.frames.push({ url: f.url().replace(APP, ""), ...(await f.evaluate(CHECK)) }); } catch (e) { /* 読み込み中のフレーム */ }
  }
  run.pages.push(res);
}
async function shot(page, run, name) {
  const file = `${run.label}_${String(run.n++).padStart(2, "0")}_${name}.png`;
  await page.waitForTimeout(600);
  for (let i = 0; ; i++) {
    try { await page.screenshot({ path: path.join(OUT, file) }); break; }
    catch (e) { if (i >= 2) throw e; await page.waitForTimeout(1000); }
  }
  await check(page, name, run);
  run.shots.push(file);
}
const ls = (page, k) => page.evaluate(k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return localStorage.getItem(k); } }, k);

async function flow(label, viewport, data) {
  const run = { label, viewport, n: 1, shots: [], pages: [], steps: [], errors: [], checks: {}, otherWorkerHosts: new Set() };
  report.runs.push(run);
  const step = (s) => { run.steps.push(s); console.log(`[${label}] ${s}`); };

  const o = { viewport, deviceScaleFactor: 2, acceptDownloads: true, locale: "ja-JP" };
  if (ENGINE === "webkit") Object.assign(o, { userAgent: devices["iPad Pro 11"].userAgent, hasTouch: true });
  const GL = ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"];
  let browser, ctx;
  if (PERSIST) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ws-e2e-"));
    ctx = await (ENGINE === "webkit" ? webkit : chromium).launchPersistentContext(dir, ENGINE === "webkit" ? o : { ...o, args: GL });
    browser = { close: () => ctx.close() };
  } else {
    browser = ENGINE === "webkit" ? await webkit.launch() : await chromium.launch({ args: GL });
    ctx = await browser.newContext(o);
  }
  let page = await ctx.newPage();
  const watch = (p) => {
    p.on("pageerror", e => run.errors.push(`${p.url().replace(APP, "")}: ${e.message}`));
    p.on("dialog", d => d.accept());
    // ほかの版（矢上小・箕輪小・10/18 の wsapp-submit）の Worker に1回もアクセスしないこと
    p.on("request", r => { try { const h = new URL(r.url()).host; if (/workers\.dev$/.test(h) && !/^bosai-art-submit\./.test(h)) run.otherWorkerHosts.add(h); } catch (e) {} });
  };
  watch(page);

  // ---- スタート画面：WS なし → 「はじめる」を押せない ----
  await page.goto(`${APP}/workshop/start/index.html?worker=${encodeURIComponent(WORKER)}`);
  await page.waitForSelector("#viewNoWs", { state: "visible" });
  run.checks.noWs = { startDisabled: await page.locator("#viewNoWs .btn--primary").isDisabled(), msg: (await page.locator("#noWsMsg").innerText()).replace(/\s+/g, "") };
  await shot(page, run, "S0_start_no_ws");
  step(`スタート（WS なし）：はじめるを押せない=${run.checks.noWs.startDisabled}、「${run.checks.noWs.msg}」`);

  // ---- スタート画面：?ws= あり ----
  await page.goto(`${APP}/workshop/start/index.html?ws=${encodeURIComponent(WS)}`);
  await page.waitForSelector("#startBtn", { state: "visible" });
  await page.waitForTimeout(2200);   // 開いたときの動きが終わるまで
  run.checks.wsShown = (await page.locator("#wsName").innerText()).trim();
  run.checks.wsSaved = await page.evaluate(() => localStorage.getItem("bosai_ws"));
  await shot(page, run, "S0_start");
  await page.click("#startBtn");

  // ---- ① ハザードマップを見る ----
  await page.waitForURL(/workshop\/map\/app\/index\.html/, NAV);
  await page.waitForTimeout(2500);
  await shot(page, run, "S1_hazardmap");
  await page.click("#nextBtn");

  // ---- ① 災害と地点の記録 ----
  await page.waitForURL(/workshop\/map\/Log\/log_hazard_map/, NAV);
  await page.waitForTimeout(1500);
  run.checks.hazardOptions = await page.locator("#hazardSelection .hz").count();
  // 何も選ばずに「次へ」→ 進まない
  await page.click("#nextBtn");
  await page.waitForTimeout(600);
  run.checks.emptyNextBlocked = /map\/Log/.test(page.url()) && await page.locator("#hazardValidation").isVisible() && await page.locator("#locationValidation").isVisible();
  // 枠の外をタップ → 置けない
  await page.evaluate(() => WS_hazardLog.map().fire("click", { latlng: L.latLng(35.60, 139.70) }));
  await page.waitForTimeout(300);
  run.checks.outOfAreaBlocked = (await page.locator("#mapToast").isVisible()) && !(await page.locator("#confirmLocationBtn").isVisible());
  await shot(page, run, "S1b_log_outside");
  // 枠の中（地図のまん中あたり）をタップ →「この地点に決定する」
  const mb = await page.locator("#map").boundingBox();
  await page.mouse.click(mb.x + mb.width * data.pinAt[0], mb.y + mb.height * data.pinAt[1]);
  await page.waitForSelector("#confirmLocationBtn", { state: "visible", timeout: 5000 });
  await page.click("#confirmLocationBtn");
  for (const h of data.hazards) await page.locator("#hazardSelection .hz", { hasText: h }).first().click();
  await page.waitForTimeout(400);
  run.pin = (await ls(page, "bosai_hazardMapLog") || {}).location;
  run.checks.hazardsSaved = (await ls(page, "bosai_hazardMapLog") || {}).hazards;
  run.checks.pinInArea = !!run.pin && run.pin.lat >= 35.525 && run.pin.lat <= 35.565 && run.pin.lon >= 139.620 && run.pin.lon <= 139.670;
  await shot(page, run, "S1c_log");
  step(`① 記録：選択肢 ${run.checks.hazardOptions} 個、空では進めない=${run.checks.emptyNextBlocked}、枠の外は置けない=${run.checks.outOfAreaBlocked}、地点 ${JSON.stringify(run.pin)}、災害 ${JSON.stringify(run.checks.hazardsSaved)}`);
  await page.click("#nextBtn");

  // ---- タブを閉じて開き直す → 「つづきから」（?ws なしでも、覚えた WS で） ----
  await page.waitForURL(/workshop\/marbling\/app\//, NAV);
  await page.waitForTimeout(1000);
  await page.close();
  page = await ctx.newPage();
  watch(page);
  await page.goto(`${APP}/workshop/start/index.html`);
  await page.waitForSelector("#resumeBtn", { state: "visible" });
  run.checks.resumeWhere = (await page.locator("#resumeWhere").innerText()).trim();
  run.checks.resumeWs = (await page.locator("#wsName").innerText()).trim();
  await shot(page, run, "S0b_resume");
  await page.click("#resumeBtn");
  await page.waitForURL(/workshop\/marbling\/app\//, NAV);
  run.checks.stepper = await page.evaluate(() => [...document.querySelectorAll(".ws-stepper__label")].map(e => e.textContent).join("/"));
  run.checks.marblingMapBtn = await page.locator("#mapBtn").count();
  step(`つづきから：「${run.checks.resumeWhere}」・${run.checks.resumeWs} → マーブリング、ステップ表示 ${run.checks.stepper}`);

  // ---- ② マーブリング ----
  await page.waitForTimeout(1500);
  async function paint(color) {
    const c = await page.frameLocator("iframe[data-ws-work]").locator("canvas").boundingBox();
    const sw = page.frameLocator("iframe[data-ws-work]").locator("#swatches button, #swatches .swatch").nth(color);
    if (await sw.count()) await sw.click();
    await page.mouse.move(c.x + c.width * 0.3, c.y + c.height * 0.4);
    await page.mouse.down();
    for (let i = 0; i <= 20; i++) await page.mouse.move(c.x + c.width * (0.3 + i * 0.02), c.y + c.height * (0.4 + Math.sin(i / 3) * 0.15));
    await page.mouse.up();
    await page.waitForTimeout(800);
  }
  run.checks.marblingPalette = await page.frameLocator("iframe[data-ws-work]").locator("#palette-select option").count();
  await paint(0);
  await paint(3);
  await shot(page, run, "S2_marbling");
  step(`② マーブリング：2色で描画（パレット ${run.checks.marblingPalette} 種類）`);
  await page.click("#nextBtn");

  // ---- ③ コラージュ（スタンプを2つ） ----
  await page.waitForURL(/workshop\/collage\/app\//, NAV);
  const cfr = () => page.frames().find(f => f.url().includes("collage/app/detail"));
  await page.waitForTimeout(1500);
  const cl = page.frameLocator("iframe[data-ws-work]");
  const stage = await cl.locator("#stage").boundingBox();
  await cl.locator(".thumb").nth(4).click();
  await page.mouse.click(stage.x + stage.width * 0.35, stage.y + stage.height * 0.5);
  await cl.locator(".thumb").nth(11).click();
  await cl.locator(".swatch").nth(2).click();
  await page.mouse.click(stage.x + stage.width * 0.65, stage.y + stage.height * 0.4);
  await page.waitForTimeout(800);
  run.checks.collageWords = await cfr().evaluate(() => ["undoBtn", "flipXBtn", "deleteSelectedBtn"].map(id => (document.getElementById(id) || {}).textContent || "").join("/"));
  run.checks.collagePalette = await cl.locator("#palette-select option").count();
  await shot(page, run, "S3_collage");
  const stampsBefore = await cfr().evaluate(() => stamps.length);
  run.checks.collagePrevLabel = (await page.locator("#backBtn").innerText()).trim();
  step(`③ コラージュ：スタンプ ${stampsBefore} 個、ボタン「${run.checks.collageWords}」、戻る「${run.checks.collagePrevLabel}」`);

  // マーブリングを直す → 描き足す → 次へ（スタンプが残る）
  await page.click("#backBtn");
  await page.waitForURL(/workshop\/marbling\/app\/index\.html\?from=collage/, NAV);
  await page.waitForTimeout(2000);
  run.checks.returnNotice = await page.locator(".ws-return-notice").count();
  await shot(page, run, "S2b_marbling_redo");
  await paint(5);
  await page.click("#nextBtn");
  await page.waitForURL(/workshop\/collage\/app\//, NAV);
  await page.waitForFunction(() => { const f = document.querySelector("iframe[data-ws-work]"); try { return f && f.contentWindow && f.contentWindow.WS_isReady; } catch (e) { return false; } }, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(500);
  const stampsAfter = await cfr().evaluate(() => stamps.length);
  run.restore = { stampsBefore, stampsAfter };
  step(`マーブリングを直して戻る → スタンプ ${stampsAfter} 個（前は ${stampsBefore} 個）、案内 ${run.checks.returnNotice} 個`);
  await page.click("#nextBtn");

  // ---- ④ メッセージ ----
  await page.waitForURL(/workshop\/message\/artwork\//, NAV);
  await page.waitForSelector("#artPreview", { state: "visible", timeout: 10000 });
  await page.click("#nextBtn");
  await page.waitForTimeout(600);
  run.checks.msgEmptyBlocked = /message\/artwork/.test(page.url()) && await page.locator("#fld-title .fld__err").isVisible();
  await page.fill("#f-title", data.title);
  await page.fill("#f-marbling", data.marbling);
  await page.fill("#f-collage", data.collage);
  for (const ph of data.phases) await page.locator("#f-phases .phase", { hasText: ph }).first().click();
  run.checks.phaseSingle = await page.locator("#f-phases input:checked").count() === 1 && await page.locator("#f-phases input[type=radio]").count() === 3;
  run.checks.nameLabel = (await page.locator("#fld-name .fld__label").innerText()).includes("ペンネーム") && !(await page.locator("#fld-name").innerText()).includes("本名") && await page.locator("#f-body").count() === 0;
  await page.fill("#f-name", "  " + data.name + "  ");
  run.checks.msgLayout = await page.evaluate(() => {
    const a = document.querySelector(".msg-art").getBoundingClientRect(), f = document.querySelector(".msg-form").getBoundingClientRect();
    return { side: Math.round(a.right) <= Math.round(f.left) + 1, stacked: Math.round(a.bottom) <= Math.round(f.top) + 1, pageScroll: document.documentElement.scrollHeight - innerHeight };
  });
  // 戻って来ても入力が残る（自動保存）
  await page.reload();
  await page.waitForTimeout(800);
  run.checks.msgRestored = (await page.inputValue("#f-title")) === data.title && (await page.inputValue("#f-collage")) === data.collage;
  await shot(page, run, "S4_message");
  // 拡大
  await page.click("#artFrame");
  await page.waitForTimeout(300);
  run.checks.zoom = await page.locator("#artZoom").isVisible();
  await shot(page, run, "S4b_message_zoom");
  await page.click("#artZoom");
  step(`④ メッセージ：空では進めない=${run.checks.msgEmptyBlocked}、配置 ${JSON.stringify(run.checks.msgLayout)}、開き直して復元=${run.checks.msgRestored}、拡大=${run.checks.zoom}`);
  await page.click("#nextBtn");

  // ---- 確認して登録 ----
  await page.waitForURL(/workshop\/message\/lastconfirm\//, NAV);
  await page.waitForSelector("#artwork-preview-img", { state: "visible", timeout: 10000 });
  await page.waitForTimeout(800);
  run.checks.confirm = await page.evaluate(() => ({ rows: document.querySelectorAll(".cf-row").length, empty: document.querySelectorAll(".cf-row.empty").length, minimap: !!document.querySelector("#miniMap .leaflet-tile-pane") }));
  await shot(page, run, "S5_confirm");
  // 「直す」（タイトル）→ ?edit=1 →「修正完了」で確認画面へ
  await page.locator(".cf-edit[data-edit='artwork#f-title']").click();
  await page.waitForURL(/artwork_submit\.html\?edit=1#f-title/, NAV);
  run.checks.editLabel = (await page.locator("#nextBtn").innerText()).trim();
  await page.fill("#f-title", data.title + "（直した）");
  await page.click("#nextBtn");
  await page.waitForURL(/workshop\/message\/lastconfirm\//, NAV);
  run.checks.editBack = (await page.locator(".cf-v-title").innerText()).includes("（直した）");
  // 「直す」（地点）→ 記録の画面（修正完了で戻る）
  await page.locator(".cf-edit[data-edit='place']").last().click();
  await page.waitForURL(/log_hazard_map\.html\?edit=1/, NAV);
  run.checks.placeEditLabel = (await page.locator("#nextBtn").innerText()).trim();
  await page.click("#nextBtn");
  await page.waitForURL(/workshop\/message\/lastconfirm\//, NAV);
  step(`確認：項目 ${run.checks.confirm.rows}（未入力 ${run.checks.confirm.empty}）、小さな地図=${run.checks.confirm.minimap}、直す「${run.checks.editLabel}」→ 戻った=${run.checks.editBack}、地点の直す「${run.checks.placeEditLabel}」`);

  // 作り直し（マーブリング・コラージュ）
  const artNow = () => page.evaluate(() => localStorage.getItem("bosai_artworkImage") || "");
  await page.waitForSelector("#artwork-preview-img", { state: "visible", timeout: 10000 });
  const art0 = await artNow();
  await page.click("[data-redo='marblingApp']");
  await page.click("#redoYes");
  await page.waitForURL(/workshop\/marbling\/app\/index\.html\?edit=1/, NAV);
  await page.waitForTimeout(2000);
  const editUI = await page.evaluate(() => ({ next: (document.getElementById("nextBtn") || {}).textContent || "", back: !!document.getElementById("backBtn"), badge: !!document.querySelector(".ws-edit-badge") }));
  await paint(1);
  await page.click("#nextBtn");
  await page.waitForURL(/workshop\/message\/lastconfirm\//, { ...NAV, timeout: 20000 });
  await page.waitForSelector("#artwork-preview-img", { state: "visible", timeout: 10000 });
  const art1 = await artNow();
  await page.click("[data-redo='collageApp']");
  await page.click("#redoYes");
  await page.waitForURL(/workshop\/collage\/app\/index\.html\?edit=1/, NAV);
  await page.waitForTimeout(2000);
  const st2 = await page.frameLocator("iframe[data-ws-work]").locator("#stage").boundingBox();
  await page.frameLocator("iframe[data-ws-work]").locator(".thumb").nth(0).click();
  await page.mouse.click(st2.x + st2.width * 0.5, st2.y + st2.height * 0.7);
  await page.waitForTimeout(800);
  await page.click("#nextBtn");
  await page.waitForURL(/workshop\/message\/lastconfirm\//, { ...NAV, timeout: 20000 });
  await page.waitForSelector("#artwork-preview-img", { state: "visible", timeout: 10000 });
  const art2 = await artNow();
  run.redo = { editUI, marblingUpdated: art1 !== art0, collageUpdated: art2 !== art1 };
  step(`作り直し：マーブリング ${run.redo.marblingUpdated ? "更新" : "そのまま"}、コラージュ ${run.redo.collageUpdated ? "更新" : "そのまま"}、修正用のボタン ${JSON.stringify(editUI)}`);

  // 登録
  let downloads = 0;
  page.on("download", () => { downloads++; });
  await page.click("#btn-submit-artwork");
  await page.waitForSelector("#step-complete", { state: "visible", timeout: 20000 });
  const id = await page.evaluate(() => localStorage.getItem("bosai_lastSubmittedArtworkId"));
  run.submittedId = id;
  await shot(page, run, "S5b_done");
  await page.reload();
  await page.waitForSelector("#step-complete", { state: "visible", timeout: 10000 });
  run.checks.downloads = downloads;
  const saved = await fetch(`${WORKER}/artworks?ws=${encodeURIComponent(WS)}`).then(r => r.json());
  const mine = saved.features.find(f => f.properties.id === id);
  const P = mine && mine.properties;
  run.checks.saved = P && { ws: P.ws, title: P.Message, body: P.Body || null, marbling: P.Mabling, collage: P.collage, phase: P.field_23, hazard: P.field_24, name: P.field_25, lat: mine.geometry.coordinates[1], lon: mine.geometry.coordinates[0] };
  run.checks.savedOK = !!P && P.ws === WS && P.Message === data.title + "（直した）" && !P.Body && P.Mabling === data.marbling && P.collage === data.collage &&
    P.field_23 === data.phases[data.phases.length - 1] && P.field_24 === data.hazards.join(", ") && P.field_25 === data.name &&
    Math.abs(mine.geometry.coordinates[1] - run.pin.lat) < 1e-6 && Math.abs(mine.geometry.coordinates[0] - run.pin.lon) < 1e-6;
  run.checks.imageServed = !!(P && P.images[0]) && (await fetch(`${WORKER}/${P.images[0]}`)).status === 200;
  step(`登録：id=${id}、保存された値が正しい=${run.checks.savedOK}、画像=${run.checks.imageServed}、ダウンロード ${downloads} 回`);

  // ---- 防災行動マップ（?ws=） ----
  await page.click("#btn-goto-map");
  await page.waitForURL(/workshop\/present\/index\.html\?ws=/, NAV);
  await page.waitForSelector(`#card-${id}`, { timeout: 15000 });
  await page.waitForTimeout(1500);
  run.checks.mapWs = { badge: (await page.locator("#ws-badge").innerText()).trim(), wsGroupHidden: !(await page.locator("#ws-filter-group").isVisible()), cards: await page.locator(".art-card").count() };
  await shot(page, run, "S6_present_ws");
  await page.fill("#art-search", data.name);
  await page.waitForTimeout(400);
  run.checks.search = await page.evaluate(id => { const c = [...document.querySelectorAll(".art-card")]; return { count: c.length, hasMine: c.some(x => x.id === "card-" + id) }; }, id);
  await page.fill("#art-search", "該当しない名前ZZZ");
  await page.waitForTimeout(300);
  run.checks.searchNone = await page.locator(".art-card").count();
  await page.fill("#art-search", "");
  step(`マップ（?ws=${WS}）：「${run.checks.mapWs.badge}」、作品 ${run.checks.mapWs.cards} 件、検索 ${JSON.stringify(run.checks.search)}、ないとき ${run.checks.searchNone} 件`);

  // ---- 防災行動マップ（?ws なし＝全部） ----
  await page.goto(`${APP}/workshop/present/index.html`);
  await page.waitForSelector(`#card-${id}`, { timeout: 15000 });
  await page.waitForTimeout(1500);
  run.checks.mapAll = await page.evaluate(ws => ({ cards: document.querySelectorAll(".art-card").length, wsOption: !!document.querySelector(`#ws-filter option[value="${ws}"]`), gear: !!document.getElementById("header-admin-btn") }), WS);
  await shot(page, run, "S6b_present_all");
  // 絞り込みは、はじめは閉じている（作品の一覧を広く見せるため）。ハザードマップのボタンは閉じていても見える
  run.checks.filterClosed = !(await page.locator("#filter-content").isVisible()) && await page.locator("#open-hazard-btn").isVisible();
  await page.click("#filter-toggle");
  await page.selectOption("#ws-filter", WS);
  run.checks.filterBadge = await page.locator("#filter-active-badge").isVisible();
  await page.waitForTimeout(600);
  run.checks.mapAllFiltered = await page.locator(".art-card").count();
  step(`マップ（全部）：作品 ${run.checks.mapAll.cards} 件、WS の選択肢に ${WS}=${run.checks.mapAll.wsOption}、⚙=${run.checks.mapAll.gear}、WS で絞ると ${run.checks.mapAllFiltered} 件`);

  // ---- 作品ページ ----
  await page.goto(`${APP}/workshop/present/detail.html?id=${id}&ws=${encodeURIComponent(WS)}`);
  await page.waitForTimeout(2000);
  await shot(page, run, "S7_detail_tutorial");
  for (let k = 0; k < 5 && await page.locator("#detail-tutorial-overlay").isVisible(); k++) { await page.click("#dt-next-btn"); await page.waitForTimeout(300); }
  await shot(page, run, "S7b_detail_menu");
  await page.evaluate(() => startQuest(1)); await page.waitForTimeout(1500);
  run.checks.detail = { marbling: (await page.locator("#mabling-text").innerText()).trim() };
  await shot(page, run, "S7c_detail_q1");
  await page.evaluate(() => { finishQuest(1); startQuest(2); }); await page.waitForTimeout(2000);
  run.checks.detail.collage = (await page.locator("#collage-text").innerText()).trim();
  await shot(page, run, "S7d_detail_q2");
  await page.evaluate(() => { finishQuest(2); startQuest(3); }); await page.waitForTimeout(800);
  run.checks.detail.body = (await page.locator("#author-message-text").innerText()).trim();
  run.checks.detail.title = (await page.locator("#letter-title").innerText()).trim();
  await shot(page, run, "S7e_detail_q3");
  await page.click("#btn-heart");
  run.checks.detail.heart = await page.evaluate(id => JSON.parse(localStorage.getItem("bousai_hearts") || "[]").includes(id), id);
  await page.evaluate(() => finishQuest(3)); await page.waitForTimeout(500);
  await page.evaluate(() => goToNearbyWorks()); await page.waitForTimeout(1500);
  await shot(page, run, "S7f_detail_nearby");
  step(`作品ページ：マーブリング「${run.checks.detail.marbling}」、コラージュ「${run.checks.detail.collage}」、メッセージ「${run.checks.detail.body}」、共感=${run.checks.detail.heart}`);

  // 後片付け
  if (KEEP) { run.deleted = true; run.kept = id; step(`後片付け：--keep のため作品 ${id} は消していない（管理画面で消す）`); await browser.close(); delete run.n; run.otherWorkerHosts = [...run.otherWorkerHosts]; return; }
  const del = await fetch(`${WORKER}/artworks/${id}`, { method: "DELETE", headers: { Authorization: "Bearer " + ADMIN_KEY } }).then(r => r.json());
  const left = await fetch(`${WORKER}/artworks`).then(r => r.json());
  run.deleted = del.ok && !left.features.some(f => f.properties.id === id);
  step(`後片付け：DELETE /artworks/${id} → ${run.deleted ? "消えた" : "残っている！"}`);

  await browser.close();
  delete run.n;
  run.otherWorkerHosts = [...run.otherWorkerHosts];
}

// Worker が「範囲外」「WS なし」をはじくか
async function apiChecks() {
  const img = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64");
  const base = { secret: SECRET, lat: 35.545, lon: 139.645, imageBase64: img, imageExt: "jpg",
    properties: { ws: WS, field_23: "事前", field_24: "津波", field_25: "API", Message: "API テスト", Body: "" } };
  const post = (b) => fetch(`${WORKER}/submit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then(async r => ({ status: r.status, ...(await r.json()) }));
  const out = await post({ ...base, lat: 35.60, lon: 139.70 });
  const noWs = await post({ ...base, properties: { ...base.properties, ws: "" } });
  const badWs = await post({ ...base, properties: { ...base.properties, ws: "bad ws!" } });
  const badHz = await post({ ...base, properties: { ...base.properties, field_24: "川の水があふれる洪水（外水氾濫）" } });
  report.api = { outOfArea: out, noWs, badWs, badHazard: badHz };
  for (const r of [out, noWs, badWs, badHz]) if (r.ok && r.id) await fetch(`${WORKER}/artworks/${r.id}`, { method: "DELETE", headers: { Authorization: "Bearer " + ADMIN_KEY } });
  console.log(`[Worker] 範囲外 ${out.status} ${out.error}、WS なし ${noWs.status} ${noWs.error}、WS の形がちがう ${badWs.status} ${badWs.error}、古い災害名 ${badHz.status} ${badHz.error}`);
}

// 前に止まったテストの作品（ws が ${WS} のもの）が残っていたら消す
async function cleanupLeftovers() {
  const gj = await fetch(`${WORKER}/export?ws=${encodeURIComponent(WS)}`, { headers: { Authorization: "Bearer " + ADMIN_KEY } }).then(r => r.ok ? r.json() : { features: [] });
  for (const f of gj.features || []) await fetch(`${WORKER}/artworks/${f.properties.id}`, { method: "DELETE", headers: { Authorization: "Bearer " + ADMIN_KEY } });
  if ((gj.features || []).length) console.log(`前のテストの作品 ${gj.features.length} 件（ws=${WS}）を消しました`);
}
if (!KEEP) { await cleanupLeftovers(); await apiChecks(); } else report.api = null;
if (ONLY !== "portrait") await flow("landscape", { width: 1180, height: 820 }, {
  pinAt: [0.5, 0.5], hazards: ["洪水（外水氾濫）", "内水氾濫"], phases: ["事前", "災害時"],   // ラジオなので、あとに押した「災害時」だけが残る
  title: "E2Eテスト 鶴見川があふれる前に", body: "大雨のときは、早めに坂の上へ避難してほしいです。", marbling: "川の水がまちに広がる様子", collage: "家族で声をかけ合って避難する様子", name: "E2Eつなしま"
});
if (ONLY !== "landscape") await flow("portrait", { width: 820, height: 1180 }, {
  pinAt: [0.45, 0.4], hazards: ["液状化危険度", "地震の揺れ（震度）", "地震火災（焼失棟数）"], phases: ["復旧時"],
  title: "E2Eテスト 揺れのあとに", body: "地震のあとは、近所の人と声をかけ合いましょう。", marbling: "ゆれて割れる地面", collage: "助け合う人たち", name: "E2E日吉"
});

fs.writeFileSync(path.resolve("tools/out/report.json"), JSON.stringify(report, null, 2));
const problems = [];
const a = report.api || { outOfArea: { status: 400, error: "location out of area" }, noWs: { status: 400 }, badWs: { status: 400 }, badHazard: { status: 400 } };
if (a.outOfArea.status !== 400 || a.outOfArea.error !== "location out of area") problems.push("Worker が範囲外の地点を受け付けた");
if (a.noWs.status !== 400 || a.badWs.status !== 400) problems.push("Worker が WS なし・形のちがう WS を受け付けた");
if (a.badHazard.status !== 400) problems.push("Worker が選択肢にない災害名を受け付けた");
for (const r of report.runs) {
  const c = r.checks;
  if (r.errors.length) problems.push(`[${r.label}] JSエラー: ${r.errors.join(" / ")}`);
  if (r.otherWorkerHosts.length) problems.push(`[${r.label}] ほかの版の Worker にアクセスした: ${r.otherWorkerHosts.join(", ")}`);
  if (!r.deleted) problems.push(`[${r.label}] テスト作品を削除できていない`);
  if (!c.noWs.startDisabled) problems.push(`[${r.label}] WS なしで「はじめる」を押せてしまう`);
  if (c.wsSaved !== WS || !c.wsShown.includes(WS)) problems.push(`[${r.label}] WS を覚えていない／表示していない ${c.wsSaved} ${c.wsShown}`);
  if (c.hazardOptions !== 8 || !c.emptyNextBlocked || !c.outOfAreaBlocked || !c.pinInArea) problems.push(`[${r.label}] ① 記録がおかしい ${JSON.stringify({ n: c.hazardOptions, empty: c.emptyNextBlocked, out: c.outOfAreaBlocked, pin: c.pinInArea })}`);
  if (!c.resumeWs.includes(WS)) problems.push(`[${r.label}] ?ws なしで開き直したときに覚えた WS を使っていない`);
  if (c.stepper !== "ハザードマップ/マーブリング/コラージュ/メッセージ") problems.push(`[${r.label}] ステップ表示がおかしい ${c.stepper}`);
  if (c.marblingMapBtn !== 1) problems.push(`[${r.label}] マーブリングに「ハザードマップ」ボタンがない`);
  if (c.marblingPalette !== 4 || c.collagePalette !== 4) problems.push(`[${r.label}] パレットの切り替えがない ${c.marblingPalette}/${c.collagePalette}`);
  if (!/1つ戻す/.test(c.collageWords) || !/左右反転/.test(c.collageWords) || !/削除/.test(c.collageWords)) problems.push(`[${r.label}] コラージュの言葉が大人向けでない ${c.collageWords}`);
  if (r.restore.stampsAfter !== r.restore.stampsBefore) problems.push(`[${r.label}] スタンプが復元されない`);
  if (c.returnNotice !== 1) problems.push(`[${r.label}] マーブリングを直すときの案内が出ない`);
  if (!c.phaseSingle || !c.nameLabel) problems.push(`[${r.label}] ④ のいつの行動か（1つ）・ペンネームの欄がおかしい`);
  if (!c.msgEmptyBlocked || !c.msgRestored || !c.zoom) problems.push(`[${r.label}] ④ メッセージがおかしい ${JSON.stringify({ empty: c.msgEmptyBlocked, restored: c.msgRestored, zoom: c.zoom })}`);
  if (r.viewport.width > r.viewport.height ? !c.msgLayout.side : !c.msgLayout.stacked) problems.push(`[${r.label}] ④ の配置（左右／上下）がおかしい ${JSON.stringify(c.msgLayout)}`);
  if (c.msgLayout.pageScroll > 0) problems.push(`[${r.label}] ④ のページ全体がスクロールする（右側だけにする）`);
  if (c.confirm.rows !== 8 || c.confirm.empty || !c.confirm.minimap) problems.push(`[${r.label}] 確認画面の項目がおかしい ${JSON.stringify(c.confirm)}`);
  if (!/修正完了/.test(c.editLabel) || !c.editBack || !/修正完了/.test(c.placeEditLabel)) problems.push(`[${r.label}] 「直す」から確認画面に戻れない`);
  if (r.redo.editUI.back || !/修正完了/.test(r.redo.editUI.next) || !r.redo.editUI.badge || !r.redo.marblingUpdated || !r.redo.collageUpdated) problems.push(`[${r.label}] 作り直しがおかしい ${JSON.stringify(r.redo)}`);
  if (!c.savedOK) problems.push(`[${r.label}] 保存された値がおかしい ${JSON.stringify(c.saved)}`);
  if (!c.imageServed) problems.push(`[${r.label}] R2 の画像が読めない`);
  if (c.downloads !== 0) problems.push(`[${r.label}] 登録したときにダウンロードした（${c.downloads} 回）`);
  if (!c.mapWs.badge || !c.mapWs.wsGroupHidden) problems.push(`[${r.label}] ?ws のマップに WS 名が出ない／WS の絞り込みが出ている`);
  if (!c.search.hasMine || c.searchNone !== 0) problems.push(`[${r.label}] 検索がおかしい ${JSON.stringify(c.search)} / ${c.searchNone}`);
  if (!c.filterClosed || !c.filterBadge) problems.push(`[${r.label}] 絞り込みの開け閉め・「絞り込み中」の表示がおかしい`);
  if (!c.mapAll.wsOption || !c.mapAll.gear || c.mapAll.cards <= c.mapAllFiltered || c.mapAllFiltered < 1) problems.push(`[${r.label}] 全部のマップがおかしい ${JSON.stringify(c.mapAll)} / ${c.mapAllFiltered}`);
  const d = c.detail;
  if (!d.marbling.includes("川") && !d.marbling.includes("地面")) problems.push(`[${r.label}] 作品ページにマーブリングの説明が出ない`);
  if (!d.collage || d.collage === "（コメントなし）" || !d.body.includes("E2E") || !d.heart) problems.push(`[${r.label}] 作品ページの表示がおかしい ${JSON.stringify(d)}`);
  for (const p of r.pages) for (const f of p.frames) if (f.hOverflow > 0) problems.push(`[${r.label}] ${p.name} ${f.url}: 横にはみ出し ${f.hOverflow}px`);
}
console.log(problems.length ? "\n要確認:\n" + problems.join("\n") : "\n問題なし");
