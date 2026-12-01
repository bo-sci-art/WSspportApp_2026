-- bosai-art-submit：防災アート WS の作品テーブル（Cloudflare D1）
-- すべての WS の作品を 1 つのテーブルに入れ、ws 列で「どの WS の作品か」を分ける。
--   その日の WS の作品だけ見る  → GET /artworks?ws=20261212
--   今までの WS の作品を全部見る → GET /artworks
-- 項目名は、もとの artworks.geojson の properties と同じ（field_23 など）。
CREATE TABLE IF NOT EXISTS artworks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ws           TEXT NOT NULL,   -- WS の名前（URL の ?ws= の値。例：20261212）
  lat          REAL NOT NULL,
  lon          REAL NOT NULL,
  field_23     TEXT,            -- 防災行動のタイミング（事前／災害時／復旧時、カンマ区切り）
  field_24     TEXT,            -- 題材にした災害（カンマ区切り）
  field_25     TEXT,            -- 作者名（ニックネーム可）
  Message      TEXT,            -- 作品タイトル
  Body         TEXT,            -- この作品で伝えたいメッセージ
  Mabling      TEXT,            -- マーブリングで表現したこと
  collage      TEXT,            -- コラージュで表現したこと
  hazard       TEXT,            -- （古いデータとの互換用）
  target       TEXT,            -- （古いデータとの互換用）
  creationDate TEXT,            -- 制作日 YYYY-MM-DD
  image_key    TEXT,            -- R2 の画像キー
  status       TEXT NOT NULL DEFAULT 'approved',   -- approved（公開）／ hidden（非公開）
  created_at   TEXT NOT NULL,   -- 登録日時（UTC, ISO 8601）
  extra        TEXT             -- 予備（JSON）。updated_at（直した日時）、legacy（移行前の id など）
);

CREATE INDEX IF NOT EXISTS idx_artworks_status ON artworks (status, id);
CREATE INDEX IF NOT EXISTS idx_artworks_ws ON artworks (ws, id);
