// 管理画面（確認・修正パネル・絞り込み・書き出し・非公開／公開／削除）を、手元の Worker・アプリで確かめるテスト（PC 幅と iPad 縦の幅）
// 箕輪小版 tools/test_admin_edit.mjs（bfa6636）から、場所（固定5か所）・出席番号を外し、ws・2つの説明・ピン・古い値を確かめるようにした。
//
// 使い方:
//   1) node tools/serve.mjs 5500   と   手元の Worker（cd worker && npx wrangler dev --local --port 8787）を動かす
//   2) node tools/test_admin_edit.mjs [WorkerのURL=http://127.0.0.1:8787] [ADMIN_KEY=local-admin-key-for-test] [--app http://127.0.0.1:5500]
//
// スクリーンショットは tools/out/admin_edit/ に保存する。テストで登録した作品は最後に消す。
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const W = (args[0] && !args[0].startsWith("--") ? args[0] : "http://127.0.0.1:8787").replace(/\/+$/, "");
const KEY = args[1] && !args[1].startsWith("--") ? args[1] : "local-admin-key-for-test";
const APP = (args.includes("--app") ? args[args.indexOf("--app") + 1] : "http://127.0.0.1:5500").replace(/\/+$/, "");
const OUT = path.resolve("tools/out/admin_edit");
fs.mkdirSync(OUT, { recursive: true });
const AUTH = { Authorization: "Bearer " + KEY };
const SECRET = process.env.SUBMIT_SECRET || "bosai-ws-2026";
const WS = "test-admin";

let fails = 0;
const ok = (name, cond, extra) => { console.log((cond ? "OK  " : "NG  ") + name + (extra !== undefined ? "  → " + extra : "")); if (!cond) fails++; };
const exportOne = async (id) => (await (await fetch(W + "/export", { headers: AUTH })).json()).features.find(f => f.properties.id === String(id));
const ORIG = { ws: WS, field_25: "管理テスト", field_23: "事前", field_24: "洪水（外水氾濫）", Message: "テスト：まちがえたタイトル", Body: "大雨のときは早めに逃げる。", Mabling: "あふれる川", collage: "", lat: 35.545, lon: 139.645 };

const browser = await chromium.launch();
const ids = [];
try {
  const page0 = await browser.newPage();
  const img = await page0.evaluate(() => { const c = document.createElement("canvas"); c.width = 400; c.height = 300; const x = c.getContext("2d"); x.fillStyle = "#1d7480"; x.fillRect(0, 0, 400, 300); x.fillStyle = "#e8731c"; x.beginPath(); x.arc(200, 150, 80, 0, 7); x.fill(); return c.toDataURL("image/png"); });
  await page0.close();
  for (const [name, title] of [["管理テスト", ORIG.Message], ["管理テスト2", "テスト：そのままの作品"]]) {
    const { lat, lon, ...props } = ORIG;
    const r = await (await fetch(W + "/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ secret: SECRET, lat, lon, imageBase64: img, imageExt: "png",
      properties: { ...props, field_25: name, Message: title } }) })).json();
    ids.push(r.id);
  }
  const [id, id2] = ids;

  for (const [label, viewport] of [["pc", { width: 1280, height: 800 }], ["ipad", { width: 820, height: 1180 }]]) {
    await fetch(`${W}/artworks/${id}`, { method: "PUT", headers: { ...AUTH, "Content-Type": "application/json" }, body: JSON.stringify(ORIG) });
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, acceptDownloads: true });
    const page = await ctx.newPage();
    page.on("dialog", d => { ok(`[${label}] ブラウザの confirm/alert は出さない`, false, d.message()); d.dismiss(); });
    page.on("pageerror", e => ok(`[${label}] JS エラーなし`, false, e.message));
    await page.goto(`${APP}/workshop/present/admin.html?worker=${encodeURIComponent(W)}`, { waitUntil: "domcontentloaded" });
    await page.fill("#keyInput", KEY);
    await page.click("#loginBtn");
    await page.locator("#listView").waitFor();
    ok(`[${label}] 合言葉は bosaiAdminKey にだけ入る`, await page.evaluate(() => !!sessionStorage.getItem("bosaiAdminKey") && !localStorage.getItem("bosaiAdminKey")));

    // WS で絞る・ペンネームで探す・並び順
    await page.selectOption("#wsFilter", WS);
    ok(`[${label}] WS で絞り込める`, (await page.locator("#rows tr").count()) === 2, await page.locator("#rows tr").count());
    await page.fill("#searchInput", "管理テスト2");
    ok(`[${label}] ペンネームで探せる`, (await page.locator("#rows tr").count()) === 1);
    await page.fill("#searchInput", "");
    await page.selectOption("#sortOrder", "name");
    ok(`[${label}] ペンネームの順に並ぶ`, (await page.locator("#rows tr").first().getAttribute("data-id")) === String(id));
    await page.screenshot({ path: path.join(OUT, `${label}_00_list.png`) });

    // 書き出し（今の WS で）
    if (label === "pc") {
      const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#exportBtn")]);
      const file = path.join(OUT, dl.suggestedFilename()); await dl.saveAs(file);
      const gj = JSON.parse(fs.readFileSync(file, "utf8"));
      ok("[pc] 書き出し：今の WS の作品だけ（GeoJSON）", gj.features.length === 2 && gj.features.every(f => f.properties.ws === WS) && /artworks_test-admin_/.test(dl.suggestedFilename()), dl.suggestedFilename());
    }

    const row = page.locator(`#rows tr[data-id="${id}"]`);
    await row.locator(".btn-edit").click();
    await page.locator("#editOverlay").waitFor();
    ok(`[${label}] 「確認・修正」でパネルが開く・行のチェックはつかない`, await page.locator("#editOverlay").isVisible() && !(await row.locator("input[type=checkbox]").isChecked()));
    ok(`[${label}] 今の値が入っている`, (await page.inputValue("#efWs")) === WS && (await page.inputValue("#efName")) === "管理テスト" && (await page.inputValue("#efMabling")) === "あふれる川" && await page.locator('input[name="efHazard"][value="洪水（外水氾濫）"]').isChecked());
    ok(`[${label}] 災害の選択肢は8つ・いつの行動かは3つ`, (await page.locator('input[name="efHazard"]').count()) === 8 && (await page.locator('input[name="efPhase"]').count()) === 3);
    ok(`[${label}] まだ直していないので「保存する」は押せない`, await page.locator("#editSave").isDisabled());
    await page.screenshot({ path: path.join(OUT, `${label}_01_panel.png`) });

    // 直す
    await page.fill("#efWs", "bad ws!");
    await page.fill("#efTitle", "直したタイトル");
    await page.fill("#efCollage", "直したコラージュ");
    await page.locator('input[name="efPhase"][value="災害時"]').check();
    await page.locator('input[name="efHazard"][value="高潮"]').check();
    const changed = await page.locator("#editForm .ef.changed").evaluateAll(els => els.map(e => e.dataset.field));
    ok(`[${label}] 直したところに色がつく`, ["ws", "Message", "collage", "field_23", "field_24"].every(f => changed.includes(f)) && !changed.includes("Body"), changed.join(","));
    await page.locator("#editSave").scrollIntoViewIfNeeded();
    await page.click("#editSave");
    ok(`[${label}] WS の形がちがう → 止める`, /WS は半角/.test(await page.locator("#editError").innerText()) && await page.locator("#dlgOverlay").isHidden());
    await page.fill("#efWs", WS + "-2");
    // ピンを動かす（地図の枠の中）
    await page.locator("#efPinMap").scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const mb = await page.locator("#efPinMap").boundingBox();
    await page.mouse.click(mb.x + mb.width * 0.4, mb.y + mb.height * 0.4);
    await page.waitForTimeout(300);
    ok(`[${label}] 地図をタップするとピンが動く`, /動かしました/.test(await page.locator("#efPinNote").innerText()), await page.locator("#efPinNote").innerText());
    await page.screenshot({ path: path.join(OUT, `${label}_02_changed.png`) });

    // やめる → 「保存せずに閉じますか？」→ 戻る
    await page.click("#editCancel");
    ok(`[${label}] 直しているときの「やめる」→「保存せずに閉じますか？」`, (await page.locator("#dlgTitle").innerText()) === "保存せずに閉じますか？");
    await page.click("#dlgCancel");

    // 保存する
    await page.click("#editSave");
    await page.locator("#dlgOverlay").waitFor();
    const diff = (await page.locator(".dlg-diff tbody tr").allInnerTexts()).map(t => t.replace(/\s+/g, ""));
    ok(`[${label}] 保存の確認に「変更前 → 変更後」（6か所）`, diff.length === 6 && diff.some(t => /ピンの位置.*北緯/.test(t)) && diff.some(t => /WS.*test-admin.*test-admin-2/.test(t)), diff.join(" | "));
    await page.screenshot({ path: path.join(OUT, `${label}_03_confirm.png`) });
    await page.click("#dlgOk");
    await page.locator("#resultMsg").filter({ hasText: "保存しました" }).waitFor({ timeout: 10000 });
    const f = await exportOne(id), P = f.properties, c = f.geometry.coordinates;
    ok(`[${label}] Worker に保存された`, P.ws === WS + "-2" && P.Message === "直したタイトル" && P.collage === "直したコラージュ" && P.field_23 === "事前, 災害時" && P.field_24 === "洪水（外水氾濫）, 高潮" && P.Body === ORIG.Body,
      [P.ws, P.Message, P.collage, P.field_23, P.field_24].join(" / "));
    ok(`[${label}] ピンが動いた（範囲の中）`, (c[0] !== ORIG.lon || c[1] !== ORIG.lat) && c[1] > 35.525 && c[1] < 35.565 && c[0] > 139.62 && c[0] < 139.67, JSON.stringify(c));
    await page.selectOption("#wsFilter", "");
    ok(`[${label}] 一覧に「修正済み」`, await page.locator(`#rows tr[data-id="${id}"] .badge-edited`).isVisible());
    if (label === "ipad") {
      await page.locator(`#rows tr[data-id="${id2}"] .btn-edit`).click();
      await page.locator("#editSave").scrollIntoViewIfNeeded();
      const box = await page.locator(".edit-panel").boundingBox();
      const hOver = await page.evaluate(() => { const el = document.querySelector(".edit-panel"); return el.scrollWidth - el.clientWidth; });
      ok(`[ipad] パネルが画面の幅に入り、中が横にはみ出さない`, box.x >= 0 && box.x + box.width <= 820 && hOver <= 0, `${Math.round(box.x)}〜${Math.round(box.x + box.width)} / ${hOver}`);
      await page.screenshot({ path: path.join(OUT, `ipad_04_panel_bottom.png`) });
      await page.click("#editCancel");
    }

    // 非公開 → 公開に戻す
    await page.locator(`#rows tr[data-id="${id2}"] .td-title`).click();
    await page.click('.act-btns button[data-op="hide"]');
    await page.click("#confirmOk");
    await page.locator("#resultMsg").filter({ hasText: /^非公開：1件成功・0件失敗$/ }).waitFor({ timeout: 10000 });
    const pub = await (await fetch(W + "/artworks")).json();
    ok(`[${label}] 非公開にするとマップの一覧から消える`, !pub.features.some(f => f.properties.id === String(id2)));
    await page.locator(`#rows tr[data-id="${id2}"]`).click();
    await page.click('.act-btns button[data-op="show"]');
    await page.click("#confirmOk");
    await page.locator("#resultMsg").filter({ hasText: /^公開：1件成功・0件失敗$/ }).waitFor({ timeout: 10000 });
    ok(`[${label}] 公開に戻せる`, (await exportOne(id2)).properties.status === "approved");
    await ctx.close();
  }

  // 移行した作品：古い値が「古い値」として出て、チェックしたまま保存すると残る
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(`${APP}/workshop/present/admin.html?worker=${encodeURIComponent(W)}`, { waitUntil: "domcontentloaded" });
    await page.fill("#keyInput", KEY); await page.click("#loginBtn");
    await page.locator("#listView").waitFor();
    const legacy = (await (await fetch(W + "/export", { headers: AUTH })).json()).features.find(f => f.properties.legacy && /川の水があふれる洪水/.test(f.properties.field_24 || ""));
    if (legacy) {
      const L0 = legacy.properties;
      await page.locator(`#rows tr[data-id="${L0.id}"] .btn-edit`).click();
      const old = await page.locator(".ef-old").count();
      ok("移行した作品：選択肢にない値が「古い値」として出る（チェックつき）", old >= 1 && await page.locator('.ef-old input[value="川の水があふれる洪水（外水氾濫）"]').isChecked(), old + " 個");
      await page.screenshot({ path: path.join(OUT, "legacy_panel.png") });
      await page.locator('input[name="efHazard"][value="高潮"]').check();
      await page.click("#editSave"); await page.click("#dlgOk");
      await page.locator("#resultMsg").filter({ hasText: "保存しました" }).waitFor({ timeout: 10000 });
      const after = (await exportOne(L0.id)).properties.field_24;
      ok("移行した作品：古い値を残したまま高潮を足せる", after.includes("川の水があふれる洪水（外水氾濫）") && after.includes("高潮"), after);
      await fetch(`${W}/artworks/${L0.id}`, { method: "PUT", headers: { ...AUTH, "Content-Type": "application/json" }, body: JSON.stringify({ field_24: L0.field_24 }) });
      ok("移行した作品：元にもどす", ((await exportOne(L0.id)).properties.field_24 || "").replace(/,\s*/g, ",") === String(L0.field_24).replace(/,\s*/g, ","));
    } else ok("移行した作品が見つかる", false);

    // 削除（画面から）
    await page.fill("#searchInput", "管理テスト");
    for (const i of ids) await page.locator(`#rows tr[data-id="${i}"] input[type=checkbox]`).check();
    await page.click('.act-btns button[data-op="delete"]');
    await page.click("#confirmOk");
    await page.locator("#resultMsg").filter({ hasText: "削除：2件成功・0件失敗" }).waitFor({ timeout: 10000 });
    ok("削除（画面から）", !(await exportOne(ids[0])) && !(await exportOne(ids[1])));
    ids.length = 0;
    await page.click("#logoutBtn");
    ok("ログアウトで合言葉を消す", await page.evaluate(() => !sessionStorage.getItem("bosaiAdminKey") && !localStorage.getItem("bosaiAdminKey")) && await page.locator("#loginView").isVisible());
    await ctx.close();
  }
} finally {
  for (const i of ids) await fetch(`${W}/artworks/${i}`, { method: "DELETE", headers: AUTH });
  await browser.close();
}
console.log(`\nスクリーンショット：${OUT}`);
console.log(fails ? `${fails}件 NG` : "すべて OK");
process.exit(fails ? 1 : 0);
