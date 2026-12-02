// 1枚だけスクリーンショットを撮る（デザインの確認用）
// 使い方: node tools/shot.mjs <URL> <出力ファイル> [幅] [高さ] [待つミリ秒]
import { chromium, webkit } from "playwright";
const [url, out, w = "1180", h = "820", wait = "2600"] = process.argv.slice(2);
const browser = await (process.env.BROWSER === "webkit" ? webkit : chromium).launch();
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(url, { waitUntil: "networkidle" });
await page.waitForTimeout(+wait);
await page.screenshot({ path: out });
const sw = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
console.log(out, "横のはみ出し:", sw, "エラー:", errors.length ? errors : "なし");
await browser.close();
