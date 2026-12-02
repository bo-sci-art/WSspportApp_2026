// bosai-art-submit：防災アート WS の作品登録 Worker（大人向け WS 版）
//   作品の文章・地点 → Cloudflare D1（テーブル artworks）
//   作品画像         → Cloudflare R2（バケット bosai-artworks）
//   すべての WS の作品を 1 つのテーブルに入れ、ws 列（URL の ?ws= の値）で分ける。
//
// エンドポイント
//   POST   /submit          作品の登録 → { ok:true, id }
//   GET    /artworks        作品一覧（GeoJSON、公開中のみ）。?ws=20261212 でその WS の作品だけ。キャッシュしない
//   GET    /images/:key     R2 の画像
//   GET    /export          全作品（非公開もふくむ）を GeoJSON で（ADMIN_KEY が必要）。?ws= で絞れる
//   DELETE /artworks/:id    作品を1件削除（画像も消す。ADMIN_KEY が必要）
//   PATCH  /artworks/:id    公開・非公開の切り替え（{ "status": "approved" | "hidden" }。ADMIN_KEY が必要）
//   PUT    /artworks/:id    作品の情報を直す（ADMIN_KEY が必要）。送られてきた項目だけを直す。
//                           直せる項目：ws・作者名・タイトル・メッセージ・マーブリング／コラージュで表現したこと・いつの行動か・災害・ピン（lat・lon）
//                           画像・status・created_at は変えない。extra.updated_at に直した日時を残す
//
// シークレット（wrangler secret put で登録）
//   SUBMIT_SECRET  アプリが送る合言葉（アプリのコードに書かれるので、だれでも見られる）
//   ADMIN_KEY      管理用の合言葉（アプリには書かない）。Authorization: Bearer <ADMIN_KEY> で送る
//
// 環境変数（wrangler.toml の [vars]）
//   ALLOWED_ORIGINS    CORS を許可するオリジン（カンマ区切り）。localhost / 127.0.0.1 は常に許可
//   REGISTRATION_OPEN  "false" にすると POST /submit を止める（403 registration closed）。ないときは受け付ける

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;   // 画像の上限（長辺1000px JPEG なら 0.3MB 前後）
const MAX_TEXT = { ws: 40, field_23: 100, field_24: 500, field_25: 100, Message: 300, Body: 2000, Mabling: 3000, collage: 3000, hazard: 500, target: 200, creationDate: 20 };
const TEXT_FIELDS = Object.keys(MAX_TEXT);
// WS の名前：半角の英数字・ハイフン・アンダーバー（例：20261212、20261212-hiyoshi）。workshop/common/config.js の wsIdOk と同じ
const WS_RE = /^[A-Za-z0-9_-]{1,40}$/;
// 綱島・日吉周辺：これより外にはピンを置けない（workshop/common/config.js の AREA と同じ値にする）
const AREA = { south: 35.525, north: 35.565, west: 139.620, east: 139.670 };
// いつの行動か（保存する値）
const PHASES = ["事前", "災害時", "復旧時"];
// 題材にした災害（field_24）。workshop/common/config.js の HAZARDS と同じ値・同じ順にする
const HAZARDS = ["洪水（外水氾濫）", "内水氾濫", "高潮", "津波", "土砂災害（急傾斜地の崩壊）", "液状化危険度", "地震の揺れ（震度）", "地震火災（焼失棟数）"];
const IMAGE_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

const inArea = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && lat >= AREA.south && lat <= AREA.north && lon >= AREA.west && lon <= AREA.east;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const path = url.pathname.replace(/\/+$/, "") || "/";
      if (request.method === "POST" && (path === "/submit" || path === "/")) return await submit(request, env, cors);
      if (request.method === "GET" && path === "/artworks") return await listArtworks(env, cors, url);
      if (request.method === "GET" && path.startsWith("/images/")) return await getImage(path.slice(8), env, cors);
      if (request.method === "GET" && path === "/export") return await exportAll(request, env, cors, url);
      if (request.method === "DELETE" && path.startsWith("/artworks/")) return await deleteArtwork(request, path.slice(10), env, cors);
      if (request.method === "PATCH" && path.startsWith("/artworks/")) return await setArtworkStatus(request, path.slice(10), env, cors);
      if (request.method === "PUT" && path.startsWith("/artworks/")) return await updateArtwork(request, path.slice(10), env, cors);
      if (request.method === "GET" && path === "/") return json({ ok: true, name: "bosai-art-submit" }, 200, cors);
      return json({ ok: false, error: "not found" }, 404, cors);
    } catch (e) {
      console.error(e && e.stack || e);
      return json({ ok: false, error: "server error" }, 500, cors);
    }
  }
};

// ---------------------------------------------------------------------------
// POST /submit
// ---------------------------------------------------------------------------
async function submit(request, env, cors) {
  if (!registrationOpen(env)) {
    return json({ ok: false, error: "registration closed", message: "作品の登録の受け付けは終わりました" }, 403, cors);
  }
  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: "invalid json" }, 400, cors); }
  if (!body || typeof body !== "object") return json({ ok: false, error: "invalid json" }, 400, cors);

  if (!env.SUBMIT_SECRET || !safeEqual(String(body.secret || ""), env.SUBMIT_SECRET)) {
    return json({ ok: false, error: "secret mismatch" }, 403, cors);
  }

  const lat = Number(body.lat), lon = Number(body.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return json({ ok: false, error: "invalid location" }, 400, cors);
  if (!inArea(lat, lon)) return json({ ok: false, error: "location out of area" }, 400, cors);

  const props = body.properties && typeof body.properties === "object" ? body.properties : {};
  // ws は切りつめる前に形を確かめる（41文字の ws を 40文字に切って、別の WS として登録しないように）
  const rawWs = String(props.ws ?? body.ws ?? "").trim();
  if (!WS_RE.test(rawWs)) return json({ ok: false, error: "invalid ws" }, 400, cors);
  const f = {};
  for (const k of TEXT_FIELDS) {
    const v = k === "ws" ? (props.ws ?? body.ws) : props[k];
    f[k] = (v === null || v === undefined) ? null : String(v).trim().slice(0, MAX_TEXT[k]);
    if (f[k] === "") f[k] = null;
  }
  if (!f.ws || !WS_RE.test(f.ws)) return json({ ok: false, error: "invalid ws" }, 400, cors);
  f.field_25 = oneLine(f.field_25);
  if (!f.field_25) return json({ ok: false, error: "invalid name" }, 400, cors);
  if (!f.Message) return json({ ok: false, error: "title required" }, 400, cors);
  const hz = checkList(props.field_24, HAZARDS);
  if (hz.bad) return json({ ok: false, error: "invalid hazard", values: hz.bad }, 400, cors);
  f.field_24 = hz.value;
  const ph = checkList(props.field_23, PHASES);
  if (ph.bad) return json({ ok: false, error: "invalid phase", values: ph.bad }, 400, cors);
  f.field_23 = ph.value;
  if (!f.creationDate) f.creationDate = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

  const img = decodeImage(body.imageBase64, body.imageExt);
  if (img.error) return json({ ok: false, error: img.error }, 400, cors);

  // 1) 画像を R2 に保存（キーは推測しにくいランダムな値）
  const imageKey = crypto.randomUUID() + "." + img.ext;
  await env.IMAGES.put(imageKey, img.bytes, { httpMetadata: { contentType: img.type } });

  // 2) D1 に1行追加（id は D1 が採番するので、同時に登録しても衝突しない）
  let id;
  try {
    const row = await env.DB.prepare(
      `INSERT INTO artworks (ws, lat, lon, field_23, field_24, field_25, Message, Body, Mabling, collage, creationDate, image_key, status, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 'approved', ?13) RETURNING id`
    ).bind(f.ws, lat, lon, f.field_23, f.field_24, f.field_25, f.Message, f.Body, f.Mabling, f.collage,
           f.creationDate, imageKey, new Date().toISOString()).first();
    id = row && row.id;
  } catch (e) {
    await env.IMAGES.delete(imageKey).catch(() => {});   // 画像だけ残らないように
    throw e;
  }
  return json({ ok: true, id: String(id) }, 200, cors);
}

function decodeImage(src, extIn) {
  if (!src || typeof src !== "string") return { error: "image missing" };
  let b64 = src, type = null;
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(src);
  if (m) { type = m[1].toLowerCase(); b64 = m[2]; }
  let ext = String(extIn || "").toLowerCase().replace(/[^a-z]/g, "");
  if (type) ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[type] || ext;
  if (!IMAGE_TYPES[ext]) ext = "jpg";
  if (b64.length > MAX_IMAGE_BYTES * 4 / 3 + 4) return { error: "image too large" };
  let bytes;
  try {
    const bin = atob(b64.replace(/\s/g, ""));
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } catch (e) { return { error: "invalid image" }; }
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return { error: "invalid image size" };
  return { bytes, ext, type: IMAGE_TYPES[ext] };
}

// ---------------------------------------------------------------------------
// GET /artworks（公開中のみ）／ GET /export（管理：全件）
// ---------------------------------------------------------------------------
function wsFilter(url) {
  const ws = (url.searchParams.get("ws") || "").trim();
  return ws && WS_RE.test(ws) ? ws : null;
}

async function listArtworks(env, cors, url) {
  const ws = wsFilter(url);
  const stmt = ws
    ? env.DB.prepare(`SELECT * FROM artworks WHERE status = 'approved' AND ws = ?1 ORDER BY id ASC`).bind(ws)
    : env.DB.prepare(`SELECT * FROM artworks WHERE status = 'approved' ORDER BY id ASC`);
  const { results } = await stmt.all();
  return json(toGeoJSON(results), 200, { ...cors, "Cache-Control": "no-store" });
}

async function exportAll(request, env, cors, url) {
  if (!isAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401, cors);
  const ws = wsFilter(url);
  const stmt = ws
    ? env.DB.prepare(`SELECT * FROM artworks WHERE ws = ?1 ORDER BY id ASC`).bind(ws)
    : env.DB.prepare(`SELECT * FROM artworks ORDER BY id ASC`);
  const { results } = await stmt.all();
  const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, "");
  return new Response(JSON.stringify(toGeoJSON(results, true), null, 2), {
    status: 200,
    headers: {
      ...cors,
      "Content-Type": "application/geo+json; charset=utf-8",
      "Content-Disposition": `attachment; filename="artworks_${ws || "all"}_${stamp}.geojson"`,
      "Cache-Control": "no-store"
    }
  });
}

// もとの artworks.geojson と同じ形・同じ項目名（ws と Body を足した）
function toGeoJSON(rows, includeAdmin) {
  return {
    type: "FeatureCollection",
    features: (rows || []).map(r => {
      const p = {
        id: String(r.id),
        ws: r.ws,
        field_23: r.field_23,
        field_24: r.field_24,
        field_25: r.field_25,
        Message: r.Message,
        Body: r.Body,
        Mabling: r.Mabling,
        collage: r.collage,
        creationDate: r.creationDate,
        images: r.image_key ? ["images/" + r.image_key] : [],
        status: r.status
      };
      if (r.hazard != null) p.hazard = r.hazard;
      if (r.target != null) p.target = r.target;
      if (includeAdmin) {
        p.created_at = r.created_at;
        const ex = parseExtra(r.extra);
        if (ex.updated_at) p.updated_at = ex.updated_at;
        if (ex.legacy) p.legacy = ex.legacy;
      }
      return { type: "Feature", geometry: { type: "Point", coordinates: [r.lon, r.lat] }, properties: p };
    })
  };
}

// ---------------------------------------------------------------------------
// GET /images/:key
// ---------------------------------------------------------------------------
async function getImage(key, env, cors) {
  key = decodeURIComponent(key);
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(key)) return json({ ok: false, error: "bad key" }, 400, cors);
  const obj = await env.IMAGES.get(key);
  if (!obj) return json({ ok: false, error: "not found" }, 404, cors);
  const headers = new Headers(cors);
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return new Response(obj.body, { headers });
}

// ---------------------------------------------------------------------------
// DELETE /artworks/:id
// ---------------------------------------------------------------------------
async function deleteArtwork(request, idStr, env, cors) {
  if (!isAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401, cors);
  const id = Number(idStr);
  if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "bad id" }, 400, cors);
  const row = await env.DB.prepare(`SELECT image_key FROM artworks WHERE id = ?1`).bind(id).first();
  if (!row) return json({ ok: false, error: "not found" }, 404, cors);
  await env.DB.prepare(`DELETE FROM artworks WHERE id = ?1`).bind(id).run();
  if (row.image_key) await env.IMAGES.delete(row.image_key).catch(() => {});
  return json({ ok: true, id: String(id), deleted: true }, 200, cors);
}

// ---------------------------------------------------------------------------
// PATCH /artworks/:id（公開・非公開）
// ---------------------------------------------------------------------------
const STATUSES = ["approved", "hidden"];
async function setArtworkStatus(request, idStr, env, cors) {
  if (!isAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401, cors);
  const id = Number(idStr);
  if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "bad id" }, 400, cors);
  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: "invalid json" }, 400, cors); }
  const status = body && typeof body === "object" ? body.status : undefined;
  if (typeof status !== "string" || STATUSES.indexOf(status) < 0) return json({ ok: false, error: "invalid status" }, 400, cors);
  const row = await env.DB.prepare(`SELECT id FROM artworks WHERE id = ?1`).bind(id).first();
  if (!row) return json({ ok: false, error: "not found" }, 404, cors);
  await env.DB.prepare(`UPDATE artworks SET status = ?1 WHERE id = ?2`).bind(status, id).run();
  return json({ ok: true, id: String(id), status }, 200, cors);
}

// ---------------------------------------------------------------------------
// PUT /artworks/:id（作品の情報を直す。管理画面から使う）
// ---------------------------------------------------------------------------
const EDITABLE = ["ws", "field_23", "field_24", "field_25", "Message", "Body", "Mabling", "collage"];
async function updateArtwork(request, idStr, env, cors) {
  if (!isAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401, cors);
  const id = Number(idStr);
  if (!Number.isInteger(id) || id <= 0) return json({ ok: false, error: "bad id" }, 400, cors);
  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: "invalid json" }, 400, cors); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false, error: "invalid json" }, 400, cors);

  const row = await env.DB.prepare(`SELECT * FROM artworks WHERE id = ?1`).bind(id).first();
  if (!row) return json({ ok: false, error: "not found" }, 404, cors);

  const set = {};
  for (const k of EDITABLE) {
    if (!(k in body)) continue;
    const v = body[k];
    if (k === "field_23" || k === "field_24") {
      // 移行した古い作品には、今の選択肢にない値（例：「C班」「川の水があふれる洪水（外水氾濫）」）がある。
      // その作品にもとからある値はそのまま残せるようにする
      const allowed = (k === "field_23" ? PHASES : HAZARDS).concat(listOf(row[k]));
      const r = checkList(v, allowed);
      if (r.bad) return json({ ok: false, error: k === "field_23" ? "invalid phase" : "invalid hazard", field: k, values: r.bad }, 400, cors);
      if (r.value && r.value.length > MAX_TEXT[k]) return json({ ok: false, error: "too long", field: k, max: MAX_TEXT[k] }, 400, cors);
      set[k] = r.value;
      continue;
    }
    if (v !== null && typeof v !== "string" && typeof v !== "number") return json({ ok: false, error: "invalid value", field: k }, 400, cors);
    let str = v === null ? null : String(v).trim();
    if (k === "ws") {
      if (!str || !WS_RE.test(str)) return json({ ok: false, error: "invalid ws", field: k }, 400, cors);
    } else if (k === "field_25") {
      str = oneLine(str);
      if (!str) return json({ ok: false, error: "invalid name", field: k }, 400, cors);
    } else if (k === "Message") {
      if (!str) return json({ ok: false, error: "title required", field: k }, 400, cors);
    }
    if (str !== null && str.length > MAX_TEXT[k]) return json({ ok: false, error: "too long", field: k, max: MAX_TEXT[k] }, 400, cors);
    set[k] = str === "" ? null : str;
  }
  // ピンの位置
  if (("lat" in body) || ("lon" in body)) {
    const lat = Number(body.lat), lon = Number(body.lon);
    if (!inArea(lat, lon)) return json({ ok: false, error: "location out of area", field: "lat" }, 400, cors);
    set.lat = lat; set.lon = lon;
  }
  if (!Object.keys(set).length) return json({ ok: false, error: "nothing to update" }, 400, cors);

  const extra = parseExtra(row.extra);
  extra.updated_at = new Date().toISOString();
  set.extra = JSON.stringify(extra);

  // 列名は EDITABLE と lat/lon/extra だけ（利用者の文字は bind で渡す）
  const cols = Object.keys(set);
  const sql = `UPDATE artworks SET ${cols.map((c, i) => c + " = ?" + (i + 1)).join(", ")} WHERE id = ?${cols.length + 1}`;
  await env.DB.prepare(sql).bind(...cols.map(c => set[c]), id).run();

  const after = await env.DB.prepare(`SELECT * FROM artworks WHERE id = ?1`).bind(id).first();
  const feature = toGeoJSON([after], true).features[0];
  return json({ ok: true, id: String(id), feature, properties: feature.properties }, 200, cors);
}

// ---------------------------------------------------------------------------
// 共通
// ---------------------------------------------------------------------------
function listOf(v) {
  if (v === null || v === undefined) return [];
  const arr = Array.isArray(v) ? v : splitList(String(v));
  return arr.map(x => String(x).trim()).filter(Boolean);
}
// カンマ区切りを分ける。かっこの中の「、」「,」では分けない
//   （移行した作品に「津波（浸水深、慶長型地震）」のような値があるため。tools/migrate_legacy.mjs・present/script.js と同じ）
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
// 選択肢の中の値かを確かめ、選択肢の順にならべてカンマ区切りにする。ちがう値があれば { bad:[…] }
function checkList(v, options) {
  const list = Array.from(new Set(listOf(v)));
  const bad = list.filter(x => options.indexOf(x) < 0);
  if (bad.length) return { bad };
  const ordered = options.filter((h, i) => list.indexOf(h) >= 0 && options.indexOf(h) === i);
  return { value: ordered.join(", ") || null };
}
// 1行の名前：空白は1つにまとめ、前後の空白はとる。改行や制御文字は入れない
function oneLine(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[\s　]+/g, " ").trim();
  if (!s || /[\u0000-\u001F\u007F]/.test(s)) return null;
  return s.slice(0, MAX_TEXT.field_25);
}
function parseExtra(t) {
  if (!t) return {};
  try { const o = JSON.parse(t); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}
function registrationOpen(env) {
  return String(env.REGISTRATION_OPEN == null ? "true" : env.REGISTRATION_OPEN).trim().toLowerCase() !== "false";
}
function isAdmin(request, env) {
  if (!env.ADMIN_KEY) return false;
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get("Authorization") || "");
  return !!m && safeEqual(m[1].trim(), env.ADMIN_KEY);
}
function safeEqual(a, b) {
  const enc = new TextEncoder();
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}
function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const h = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    // 管理画面の書き出しで、Worker がつけたファイル名（artworks_<ws>_<日時>.geojson）を読めるように
    "Access-Control-Expose-Headers": "Content-Disposition",
    "Vary": "Origin"
  };
  if (origin && (isLocal || allowed.includes(origin))) h["Access-Control-Allow-Origin"] = origin;
  return h;
}
function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { ...(headers || {}), "Content-Type": "application/json; charset=utf-8" }
  });
}
