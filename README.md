# 防災アート WS 支援アプリ（大人向け・綱島・日吉）

公開 URL：https://bo-sci-art.github.io/WSspportApp_2026/

ハザードマップでまちを読み、マーブリングとコラージュで防災のメッセージを作品にして、防災行動マップに登録するワークショップのアプリです。画面は GitHub Pages の静的ファイル（ビルド不要）、作品の保存は Cloudflare Worker（D1：文章・地点、R2：画像）です。

2026/12 の改修の内容と本番に出す手順は [docs/CHANGELOG_renewal_202612.md](docs/CHANGELOG_renewal_202612.md) にあります。

## 画面の流れ

| 画面 | ファイル |
|---|---|
| スタート（はじめる／つづきから／さいしょから） | `workshop/start/` |
| ① ハザードマップを見る | `workshop/map/app/` |
| ① 災害と地点の記録（綱島・日吉周辺の枠の中にピン） | `workshop/map/Log/` |
| ② マーブリング | `workshop/marbling/app/` |
| ③ コラージュ | `workshop/collage/app/` |
| ④ メッセージ（左に作品・右に記入欄） | `workshop/message/artwork/` |
| 確認して登録 | `workshop/message/lastconfirm/` |
| 防災行動マップ・作品ページ | `workshop/present/index.html`・`detail.html` |
| 管理画面（運営用。マップの ⚙ から） | `workshop/present/admin.html` |

サイトのトップ（`index.html`・`top/`）の「作品制作」はスタート画面に行きます。`taiken/`・`gp/`・`guide/`・`map/` はトップから使うページです。

## WS の指定（ws）

- スタート画面を **`/workshop/start/index.html?ws=<WSの名前>`** で開きます（例：`?ws=20261212`）。名前は半角の英数字・`-`・`_`（40 文字まで）。その iPad に覚えられ、登録する作品につきます。
- 一度開いた iPad は、`?ws` なしで開いても覚えた WS を使います（右下に WS 名が出ます）。WS をまだ覚えていない iPad では「はじめる」を押せません。
- 防災行動マップは `?ws=20261212` でその WS の作品だけ、`?ws` なしで今までの WS の作品を全部出します。
- 画面に出す WS の名前は `workshop/common/config.js` の `WS_NAMES` に書きます。
- 当日に配る QR コード：`node tools/make_ws_qr.mjs 20261212`（`tools/out/qr/` に PNG と印刷用のページ）

## 設定（`workshop/common/config.js`）

| 項目 | 内容 |
|---|---|
| `REGISTRATION_OPEN` | `false` で作品の登録を止める（スタート画面はマップだけ）。Worker の `wrangler.toml` の `[vars] REGISTRATION_OPEN` も同じ値にする |
| `DEFAULT_WORKER` | Worker の URL |
| `SUBMIT_SECRET` | Worker の `SUBMIT_SECRET` と同じ値（ページから見える。管理用の `ADMIN_KEY` は書かない） |
| `WS_NAMES` | ws の値 → 画面に出す名前 |
| `AREA` | ピンを置ける範囲（Worker の `AREA` と同じ値にする） |
| `HAZARDS` | 災害の選択肢（Worker の `HAZARDS` と同じ値・同じ順にする） |

端末に保存する名前（localStorage・IndexedDB）は、すべて `bosai_` で始めます（同じサイトの矢上小版と混ざらないように）。

## Worker（`worker/`）

Worker `bosai-art-submit`、D1 `bosai-artworks`（テーブル `artworks`）、R2 `bosai-artworks`。

| エンドポイント | 内容 |
|---|---|
| `POST /submit` | 作品の登録（合言葉・ws・範囲内の座標・必須項目・選択肢・画像 3MB まで を確かめる） |
| `GET /artworks?ws=` | 公開中の作品（GeoJSON） |
| `GET /images/:key` | 作品の画像 |
| `GET /export?ws=` | 全作品（非公開もふくむ。`ADMIN_KEY` が必要） |
| `PUT` / `PATCH` / `DELETE /artworks/:id` | 修正／公開・非公開／削除（`ADMIN_KEY` が必要） |

## 手元で動かす・テストする

```bash
npm install                      # テスト用（Playwright・qrcode）
cd worker && npm install
# worker/.dev.vars に SUBMIT_SECRET=bosai-ws-2026 と ADMIN_KEY=local-admin-key-for-test を書く
npm run db:init:local            # 手元の D1 にテーブルを作る
cd .. && node tools/migrate_legacy.mjs --local   # 過去の作品を手元に入れる（1回だけ）
cd worker && npx wrangler dev --local --port 8787   # 手元の Worker
node tools/serve.mjs 5500        # 別のターミナルで、アプリを http://127.0.0.1:5500 で配る
```

ページの URL に `?worker=http://127.0.0.1:8787` をつけると、そのブラウザは手元の Worker を使います（`?worker=default` で戻す）。

| テスト | 内容 |
|---|---|
| `node tools/e2e_flow.mjs`（`BROWSER=webkit` で Safari と同じエンジン） | スタートから登録・マップ・作品ページまでの通し。iPad 横・縦。スクリーンショットは `tools/out/screens/` |
| `node tools/test_collage_tap.mjs` | コラージュのタップ位置とスタンプのずれ |
| `node tools/test_marbling_redo.mjs` | コラージュの途中でマーブリングを直す |
| `node tools/test_edit_api.mjs` | 登録・修正 API の入力チェック |
| `node tools/test_admin_edit.mjs` | 管理画面 |
| `node tools/test_registration_switch.mjs ... --worker open／closed` | 受付の停止 |
| `node tools/load_test_30.mjs <Worker> <ADMIN_KEY> 30` | 30 件同時の登録 |

テストで登録した作品は、どれも最後に消します。本番の Worker では `e2e_flow`・`load_test_30` 以外は使わないでください（作品を直すテストがあるため）。

## 過去の作品

`data/artworks.geojson` と `data/images/` は、2026/12 に D1・R2 へ移した過去の作品（41 件）です。移行ツール（`tools/migrate_legacy.mjs`）が読むのと控えのため、12/12 の WS が終わるまで残します。今のアプリはこのファイルを読みません。
