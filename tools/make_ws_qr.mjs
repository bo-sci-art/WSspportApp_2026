// WS 当日に iPad で開く URL の QR コードを作る
//
// 使い方:
//   node tools/make_ws_qr.mjs <WSの名前> [--base https://bo-sci-art.github.io/WSspportApp_2026]
//   例）node tools/make_ws_qr.mjs 20261212
//
// できるもの（tools/out/qr/）
//   qr_<ws>_start.png  … スタート画面（/workshop/start/index.html?ws=<ws>）。参加者の iPad で読む
//   qr_<ws>_map.png    … その WS の防災行動マップ（/workshop/present/index.html?ws=<ws>）。会場の掲示・発表用
//   qr_<ws>.html       … 2つの QR と URL・手順を1枚にした印刷用のページ
//
// WS の名前は半角の英数字・-・_（40文字まで）。config.js の WS_NAMES にあれば、その名前を印刷用のページに出す
import QRCode from "qrcode";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const ws = args.find(a => !a.startsWith("--"));
const base = (args.includes("--base") ? args[args.indexOf("--base") + 1] : "https://bo-sci-art.github.io/WSspportApp_2026").replace(/\/+$/, "");
if (!ws || !/^[A-Za-z0-9_-]{1,40}$/.test(ws)) {
  console.error("使い方: node tools/make_ws_qr.mjs <WSの名前（半角英数字・-・_、40文字まで）> [--base URL]");
  process.exit(1);
}
// config.js の WS_NAMES から表示名を読む（なければ ws の値）
const cfg = fs.readFileSync(path.resolve("workshop/common/config.js"), "utf8");
const m = new RegExp("'" + ws + "'\\s*:\\s*'([^']*)'").exec(cfg);
const wsName = m ? m[1] : ws;

const OUT = path.resolve("tools/out/qr");
fs.mkdirSync(OUT, { recursive: true });
const urls = {
  start: `${base}/workshop/start/index.html?ws=${encodeURIComponent(ws)}`,
  map: `${base}/workshop/present/index.html?ws=${encodeURIComponent(ws)}`
};
const opt = { errorCorrectionLevel: "M", margin: 2, width: 720, color: { dark: "#17375e", light: "#ffffff" } };
const files = {};
for (const k of Object.keys(urls)) {
  files[k] = `qr_${ws}_${k}.png`;
  await QRCode.toFile(path.join(OUT, files[k]), urls[k], opt);
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><title>${esc(wsName)}：iPad で開く URL</title>
<style>
  body{font-family:"Hiragino Sans","Noto Sans JP",sans-serif;color:#17375e;margin:24px}
  h1{font-size:22px;margin:0 0 4px} .sub{color:#555;margin:0 0 18px}
  .row{display:flex;gap:32px;flex-wrap:wrap}
  .card{border:2px solid #17375e;border-radius:14px;padding:16px;width:330px}
  .card h2{font-size:18px;margin:0 0 8px} .card img{width:100%;height:auto}
  .url{font-size:11px;word-break:break-all;color:#333} ol{line-height:1.9}
  @media print{body{margin:10mm}}
</style></head><body>
<h1>防災アート WS：${esc(wsName)}</h1>
<p class="sub">WS の名前（ws）：<b>${esc(ws)}</b></p>
<div class="row">
  <div class="card"><h2>① 参加者の iPad で開く（スタート画面）</h2><img src="${files.start}" alt="スタート画面の QR"><p class="url">${esc(urls.start)}</p></div>
  <div class="card"><h2>② この WS の防災行動マップ</h2><img src="${files.map}" alt="防災行動マップの QR"><p class="url">${esc(urls.map)}</p></div>
</div>
<h2>当日の前に（スタッフ）</h2>
<ol>
  <li>各 iPad のカメラで ① を読み、Safari で開く（右下に「WS：${esc(wsName)}」と出ることを確かめる）</li>
  <li>共有ボタン →「ホーム画面に追加」（次からはホーム画面のアイコンで開ける）</li>
  <li>前の WS のデータが残っている iPad は、スタート画面の「さいしょから」を押して消しておく</li>
  <li>一度開いた iPad は WS を覚えるので、トップページの「作品制作」から入っても ${esc(wsName)} の作品として登録される</li>
</ol>
</body></html>`;
fs.writeFileSync(path.join(OUT, `qr_${ws}.html`), html);
console.log(`スタート画面: ${urls.start}`);
console.log(`防災行動マップ: ${urls.map}`);
console.log(`→ ${path.relative(process.cwd(), OUT)}\\qr_${ws}.html（印刷用）・${files.start}・${files.map}`);
