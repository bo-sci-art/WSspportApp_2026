// 作品の修正（PUT /artworks/:id）と、登録（POST /submit）の入力チェックを手元の Worker で確かめるテスト（大人版）
// 箕輪小版 tools/test_edit_api.mjs（bfa6636）から、場所（固定5か所）・ペンネームの決まりを外し、
// ws・2つの説明・ピン（範囲の中）・移行した作品の古い値を確かめるようにした。
//
// 使い方（Node.js 18 以上）:
//   node tools/test_edit_api.mjs [WorkerのURL=http://127.0.0.1:8787] [ADMIN_KEY=local-admin-key-for-test]
//
// テストで登録した作品は、最後に DELETE で消す。移行した作品で「古い値が残せる」ことを確かめるとき、その作品を一度直して元にもどす
// （extra.updated_at は残る）。本番の Worker では使わない。
const BASE = (process.argv[2] || "http://127.0.0.1:8787").replace(/\/+$/, "");
const KEY = process.argv[3] || "local-admin-key-for-test";
const SECRET = process.env.SUBMIT_SECRET || "bosai-ws-2026";
const AUTH = { Authorization: "Bearer " + KEY };
const PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

let fails = 0;
const ok = (name, cond, extra) => { console.log((cond ? "OK  " : "NG  ") + name + (extra !== undefined ? "  → " + extra : "")); if (!cond) fails++; };
const put = (id, body, headers = AUTH) => fetch(`${BASE}/artworks/${id}`, { method: "PUT", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
const exportAll = async () => (await (await fetch(BASE + "/export", { headers: AUTH })).json()).features;
const findExport = async (id) => (await exportAll()).find(f => f.properties.id === String(id));
const findPublic = async (id, ws) => (await (await fetch(BASE + "/artworks" + (ws ? "?ws=" + ws : ""))).json()).features.find(f => f.properties.id === String(id));

const ids = [];
const submitRaw = (body) => fetch(BASE + "/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({}))) }));
const base = (props = {}, extra = {}) => ({ secret: SECRET, lat: 35.545, lon: 139.645, imageBase64: PX, imageExt: "png", ...extra,
  properties: { ws: "test-edit", field_25: "修正テスト", field_23: "事前", field_24: "洪水（外水氾濫）", Message: "修正テスト", Body: "もとの文", Mabling: "もとのマーブリング", collage: "もとのコラージュ", ...props } });
async function submit(props, extra) { const r = await submitRaw(base(props, extra)); if (r.id) ids.push(r.id); return r.id; }

try {
  // 0. 登録（POST /submit）の入力チェック
  const badSubmit = async (name, body, code) => { const r = await submitRaw(body); if (r.id) ids.push(r.id); ok("0. 登録：" + name + " → 400 " + code, r.status === 400 && r.error === code, r.status + " " + r.error); };
  await badSubmit("範囲の外", base({}, { lat: 35.60, lon: 139.70 }), "location out of area");
  await badSubmit("範囲のすぐ外（北緯35.5651）", base({}, { lat: 35.5651 }), "location out of area");
  await badSubmit("ws なし", base({ ws: "" }), "invalid ws");
  await badSubmit("ws の形がちがう", base({ ws: "2026/12/12" }), "invalid ws");
  await badSubmit("ws 41文字", base({ ws: "a".repeat(41) }), "invalid ws");
  await badSubmit("タイトルなし", base({ Message: " " }), "title required");
  await badSubmit("ペンネームなし", base({ field_25: "　" }), "invalid name");
  await badSubmit("災害がちがう名前", base({ field_24: "竜巻" }), "invalid hazard");
  await badSubmit("災害が古い書き方", base({ field_24: "川の水があふれる洪水（外水氾濫）" }), "invalid hazard");
  await badSubmit("いつの行動かがちがう", base({ field_23: "A班" }), "invalid phase");
  { const r = await submitRaw({ ...base(), secret: "wrong" }); if (r.id) ids.push(r.id); ok("0. 登録：合言葉ちがい → 403 secret mismatch", r.status === 403 && r.error === "secret mismatch", r.status + " " + r.error); }
  const r0 = await submitRaw(base({}, { imageBase64: "data:image/jpeg;base64," + "A".repeat(4.2 * 1024 * 1024) }));
  ok("0. 登録：画像 3MB より大きい → 400", r0.status === 400 && /image too large|invalid image size/.test(r0.error), r0.status + " " + r0.error);

  const id = await submit({});
  const before = await findExport(id);
  ok("テスト作品を登録（範囲のまん中）", !!before && before.properties.ws === "test-edit", "id " + id);
  ok("登録した作品は /artworks?ws=test-edit に出る", !!(await findPublic(id, "test-edit")));
  ok("登録した作品は /artworks?ws=ほかの WS には出ない", !(await findPublic(id, "20261018")));

  // 1. 合言葉
  let r = await put(id, { Message: "x" }, {});
  ok("1. 合言葉なし → 401", r.status === 401, r.status);
  r = await put(id, { Message: "x" }, { Authorization: "Bearer wrong-key" });
  ok("1. 合言葉ちがい → 401", r.status === 401, r.status);
  r = await put(id, { Message: "直したタイトル" });
  let j = await r.json();
  ok("1. 正しい合言葉 → 200・直した作品が返る", r.status === 200 && j.ok && j.properties.Message === "直したタイトル");

  // 2. 入力チェック
  const bad = async (name, body, code) => { const r = await put(id, body); const j = await r.json().catch(() => ({})); ok("2. " + name + " → 400 " + code, r.status === 400 && j.error === code, r.status + " " + j.error); };
  await bad("ペンネーム 空", { field_25: "" }, "invalid name");
  await bad("ペンネーム 空白だけ", { field_25: "　 " }, "invalid name");
  await bad("ペンネーム null", { field_25: null }, "invalid name");
  await bad("タイトル 空", { Message: "" }, "title required");
  await bad("ws 形がちがう", { ws: "12/12" }, "invalid ws");
  await bad("いつの行動 ちがう", { field_23: "事前, あした" }, "invalid phase");
  await bad("災害 ちがう名前", { field_24: "高潮, 竜巻" }, "invalid hazard");
  await bad("災害 ほかの作品にある古い書き方", { field_24: "土砂災害マップ" }, "invalid hazard");
  await bad("ピンが範囲の外", { lat: 35.60, lon: 139.70 }, "location out of area");
  await bad("タイトル 長すぎ", { Message: "あ".repeat(301) }, "too long");
  await bad("メッセージ 長すぎ", { Body: "あ".repeat(2001) }, "too long");
  await bad("直す項目なし", { image_key: "x", status: "hidden" }, "nothing to update");
  await bad("JSON でない", "xx", "invalid json");
  r = await put(999999, { Message: "x" });
  ok("2. ない id → 404", r.status === 404, r.status);

  // 3. まとめて直す
  r = await put(id, { ws: "test-edit-2", field_23: ["災害時", "事前"], field_24: "津波, 洪水（外水氾濫）, 津波", field_25: "  ぼうさい　ヒーロー ",
    Body: "直した文", Mabling: "直したマーブリング", collage: "", lat: 35.5300, lon: 139.6300 });
  j = await r.json();
  const pub = await findPublic(id);
  const p = pub && pub.properties, c = pub && pub.geometry.coordinates;
  ok("3. ws を直す", j.ok && p.ws === "test-edit-2", p && p.ws);
  ok("3. いつの行動・災害を選択肢の順で保存（重なりは1つに）", p.field_23 === "事前, 災害時" && p.field_24 === "洪水（外水氾濫）, 津波", p.field_23 + " / " + p.field_24);
  ok("3. ペンネーム（空白を整えて）・メッセージ・マーブリングを保存、空のコラージュは null", p.field_25 === "ぼうさい ヒーロー" && p.Body === "直した文" && p.Mabling === "直したマーブリング" && p.collage === null, JSON.stringify([p.field_25, p.collage]));
  ok("3. ピンが動く（範囲の中）", c && c[0] === 139.63 && c[1] === 35.53, JSON.stringify(c));
  r = await put(id, { field_25: "あ".repeat(120) });
  ok("3. ペンネームは 100 文字で切って保存", r.status === 200 && (await findExport(id)).properties.field_25.length === 100);

  // 3b. 移行した作品：もとからある古い値はそのまま残せる
  const legacy = (await exportAll()).find(f => f.properties.legacy && /津波（浸水深、慶長型地震）/.test(f.properties.field_24 || ""));
  if (legacy) {
    const L0 = legacy.properties;
    r = await put(L0.id, { Message: L0.Message + "（テスト）" });
    let e = await findExport(L0.id);
    ok("3b. 移行した作品：タイトルだけ直しても災害（古い書き方）は変わらない", r.status === 200 && e.properties.field_24 === L0.field_24, e.properties.field_24);
    r = await put(L0.id, { field_24: L0.field_24 + ", 高潮" });
    e = await findExport(L0.id);
    const kept = e.properties.field_24 || "";
    ok("3b. 古い書き方（かっこの中の「、」もふくむ）を残したまま、今の選択肢を足せる", r.status === 200 && kept.includes("津波（浸水深、慶長型地震）") && kept.includes("高潮"), kept);
    r = await put(L0.id, { field_24: "土砂災害マップ" });
    ok("3b. その作品にない古い書き方は足せない", r.status === 400);
    r = await put(L0.id, { Message: L0.Message, field_24: L0.field_24 });
    e = await findExport(L0.id);
    ok("3b. 元にもどす", r.status === 200 && e.properties.Message === L0.Message && listEq(e.properties.field_24, L0.field_24), e.properties.field_24);
  } else ok("3b. 移行した作品（津波（浸水深、慶長型地震））が見つかる", false, "移行していない？");

  // 4. 画像と status は変わらない
  const after = await findExport(id);
  ok("4. 画像が変わらない", JSON.stringify(after.properties.images) === JSON.stringify(before.properties.images), after.properties.images[0]);
  ok("4. status・登録日時が変わらない", after.properties.status === before.properties.status && after.properties.created_at === before.properties.created_at);
  ok("4. 画像がまだ見られる", (await fetch(BASE + "/" + after.properties.images[0])).status === 200);

  // 5. updated_at
  ok("5. /export に updated_at", /^\d{4}-\d\d-\d\dT/.test(after.properties.updated_at || ""), after.properties.updated_at);
  ok("5. 公開の /artworks には updated_at・legacy を出さない", !("updated_at" in pub.properties) && !("legacy" in pub.properties));

  // 6. 既存の操作
  r = await fetch(`${BASE}/artworks/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json", ...AUTH }, body: JSON.stringify({ status: "hidden" }) });
  ok("6. 非公開にする（PATCH）→ 公開の一覧から消える", r.status === 200 && !(await findPublic(id)));
  r = await put(id, { Message: "非公開のまま直す" });
  ok("6. 非公開の作品も直せる・非公開のまま", r.status === 200 && (await findExport(id)).properties.status === "hidden" && !(await findPublic(id)));
  r = await fetch(`${BASE}/artworks/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json", ...AUTH }, body: JSON.stringify({ status: "approved" }) });
  ok("6. 公開に戻す（PATCH）", r.status === 200 && !!(await findPublic(id)));
  const ex = await fetch(BASE + "/export?ws=test-edit-2", { headers: AUTH });
  const exJ = await ex.json();
  ok("6. /export?ws= で絞れる・ファイル名に ws", exJ.features.length === 1 && /artworks_test-edit-2_/.test(ex.headers.get("content-disposition") || ""), ex.headers.get("content-disposition"));
  const imgUrl = BASE + "/" + after.properties.images[0];
  r = await fetch(`${BASE}/artworks/${id}`, { method: "DELETE", headers: AUTH });
  ok("6. 削除（DELETE）→ D1 の行と R2 の画像が消える", r.status === 200 && !(await findExport(id)) && (await fetch(imgUrl)).status === 404);
  ids.splice(ids.indexOf(id), 1);

  // CORS
  r = await fetch(`${BASE}/artworks/1`, { method: "OPTIONS", headers: { Origin: "http://127.0.0.1:5500", "Access-Control-Request-Method": "PUT" } });
  ok("CORS に PUT", /PUT/.test(r.headers.get("access-control-allow-methods") || ""), r.headers.get("access-control-allow-methods"));
  r = await fetch(`${BASE}/artworks`, { headers: { Origin: "https://example.com" } });
  ok("CORS：知らないオリジンには許可を出さない", !r.headers.get("access-control-allow-origin"));
} finally {
  for (const id of ids) await fetch(`${BASE}/artworks/${id}`, { method: "DELETE", headers: AUTH });
  console.log(`後片付け：テスト作品 ${ids.length} 件を削除`);
}
function listEq(a, b) { const n = s => String(s || "").replace(/,\s*/g, ","); return n(a) === n(b); }
console.log(fails ? `\n${fails}件 NG` : "\nすべて OK");
process.exit(fails ? 1 : 0);
