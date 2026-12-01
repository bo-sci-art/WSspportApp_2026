// これまでの作品（data/artworks.geojson と data/images/）を、新しい D1・R2 に移す
//
// 使い方（worker フォルダの wrangler を使う。D1 にテーブルを作ってから）
//   node tools/migrate_legacy.mjs --local     手元の Worker（wrangler dev --local）のデータに入れる
//   node tools/migrate_legacy.mjs --remote    本番の D1・R2 に入れる
//   node tools/migrate_legacy.mjs --dry       SQL を worker/migrate/legacy.sql に書き出すだけ
//
// 移し方
//   - ws は制作日（creationDate）の数字8桁（例：2026-10-18 → 20261018）。管理画面であとから直せる
//   - 画像は R2 に legacy_<もとのid>_<番号>.jpg で入れる（1枚目を作品の画像にする）
//   - field_23 が「A班」などいつの行動か以外の値のときは、field_23 を空にして extra.legacy.group に残す
//   - もとの id は extra.legacy.id に残す（D1 の id は新しく振られる）
//   - 画像が見つからない作品は非公開（hidden）で入れる
//   - 2回動かすと同じ作品が2つになるので、1回だけ動かす（やり直すときは D1 の artworks を消してから）
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORKER = path.join(ROOT, "worker");
const DB_NAME = "bosai-artworks";
const BUCKET = "bosai-artworks";
const PHASES = ["事前", "災害時", "復旧時"];

const mode = process.argv.includes("--remote") ? "remote" : process.argv.includes("--local") ? "local" : "dry";

const gj = JSON.parse(fs.readFileSync(path.join(ROOT, "data/artworks.geojson"), "utf8"));
// カンマ区切りを分ける。かっこの中の「、」では分けない（worker/src/index.js の splitList と同じ）
function splitList(s) {
  const out = [];
  let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "（" || ch === "(") depth++;
    else if ((ch === "）" || ch === ")") && depth > 0) depth--;
    if (depth === 0 && (ch === "," || ch === "、")) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
const q = v => (v === null || v === undefined || v === "") ? "NULL" : "'" + String(v).replace(/'/g, "''") + "'";

const rows = [];
const uploads = [];
for (const f of gj.features) {
  const p = f.properties || {};
  const [lon, lat] = f.geometry.coordinates;
  const date = String(p.creationDate || "").slice(0, 10);
  const ws = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.replace(/-/g, "") : "legacy";
  const legacy = { id: String(p.id) };
  let phases = splitList(String(p.field_23 || "")).map(s => s.trim()).filter(Boolean);
  if (phases.length && phases.some(x => PHASES.indexOf(x) < 0)) { legacy.group = p.field_23; phases = []; }
  let imageKey = null;
  (p.images || []).forEach((rel, i) => {
    const file = path.join(ROOT, "data", rel);
    if (!fs.existsSync(file)) { console.warn("画像がありません:", rel); return; }
    const key = `legacy_${p.id}_${i + 1}${path.extname(file).toLowerCase() || ".jpg"}`;
    uploads.push({ key, file });
    if (!imageKey) imageKey = key;
  });
  // 画像が見つからない作品（10/7〜10/16 の試しの登録など）は非公開で入れる。管理画面で確かめて、削除か公開に戻す
  if (!imageKey) legacy.no_image = true;
  const status = (p.status === "hidden" || !imageKey) ? "hidden" : "approved";
  rows.push(`INSERT INTO artworks (ws, lat, lon, field_23, field_24, field_25, Message, Body, Mabling, collage, hazard, target, creationDate, image_key, status, created_at, extra) VALUES (` +
    [q(ws), lat, lon, q(phases.join(", ")), q(p.field_24), q(p.field_25), q(p.Message), q(p.Body), q(p.Mabling), q(p.collage),
     q(p.hazard), q(p.target), q(date || null), q(imageKey), q(status), q((date || "2026-01-01") + "T00:00:00.000Z"), q(JSON.stringify({ legacy }))].join(", ") + `);`);
}

const outDir = path.join(WORKER, "migrate");
fs.mkdirSync(outDir, { recursive: true });
const sqlFile = path.join(outDir, "legacy.sql");
fs.writeFileSync(sqlFile, rows.join("\n") + "\n");
console.log(`作品 ${rows.length} 件・画像 ${uploads.length} 枚 → ${path.relative(ROOT, sqlFile)}`);
if (mode === "dry") process.exit(0);

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
function wrangler(args) {
  const r = spawnSync(npx, ["wrangler", ...args], { cwd: WORKER, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", shell: process.platform === "win32" });
  if (r.status !== 0) { console.error(r.stdout, r.stderr); throw new Error("wrangler " + args.join(" ")); }
}
uploads.forEach((u, i) => {
  wrangler(["r2", "object", "put", `${BUCKET}/${u.key}`, "--file", u.file, "--content-type", "image/jpeg", `--${mode}`]);
  process.stdout.write(`\r画像 ${i + 1}/${uploads.length}`);
});
console.log("");
wrangler(["d1", "execute", DB_NAME, `--${mode}`, "--file", sqlFile, ...(mode === "remote" ? ["--yes"] : [])]);
console.log(`D1（${mode}）に ${rows.length} 件を入れました`);
