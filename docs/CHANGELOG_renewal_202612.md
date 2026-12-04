# 大人向け WS 支援アプリの改修（2026/12、ブランチ `renewal-202612`）

- 改修前の状態：タグ `before-renewal-202612`（`7d9ee22`。作品 41 件）
- 移したもと：箕輪小版 `../WSsupportApp_minowa_2026`（`da45643` まで）、矢上小版 `../WSsupportApp_yagami_2026`（`docs/CHANGELOG_v3.md`）
- 履歴がつながっていないので、cherry-pick ではなく内容を読んで手で移した。コミットメッセージに、もとの箕輪小版のコミット番号を書いてある
- ルビ・子ども向けの言い換え・出席番号（ペンネームの決まり）・決まった地点のボタン・授業の区切り画面は、学校版だけのものなので移していない
- 端末に保存する名前（localStorage・IndexedDB）は、すべて `bosai_` で始める（同じ `bo-sci-art.github.io` の矢上小版と混ざらないように）
- 次の WS：2026/12/12

## コミットの一覧

| コミット | 内容 |
|---|---|
| `0c5ab75` | 工程1：Worker（D1・R2）と過去の作品の移行ツール |
| `7202b07` | 工程2：共通の設定（config.js）・ヘッダー（nav.js）・今いる画面の記録（progress.js） |
| `bb4c98d` | 工程3：スタート画面（新しいデザイン）、導入スライド・ミッション動画・記録画面の削除、トップの「作品制作」の行き先 |
| `53e9898` | 工程4：① 災害と地点の記録（綱島・日吉周辺の枠の中だけ） |
| `b4fe70c` | 工程5：マーブリング・コラージュ（自動保存・マーブリングを直す・タップずれ。言葉は大人向け、パレットの切り替えは戻す） |
| `157b044` | 工程6：④ メッセージ（左に作品・右に記入欄）と確認・登録 |
| `56c92b1` | 工程7：防災行動マップ（Worker から読む・WS ごと・検索・⚙）・作品ページ・管理画面 |
| `258c560` | Worker：ws を切りつめる前に確かめる・書き出しのファイル名（テストで見つかった不具合） |
| `9396af1` | 工程8：テスト一式 |
| （このコミット） | 工程9：QR コードの道具・CHANGELOG・README |

## 変えたこと（何を・なぜ・どのファイルを）

### 1. 作品の保存先を Cloudflare D1・R2 にする

- **なぜ**：10/18 版は Worker `wsapp-submit` が GitHub の `data/artworks.geojson` に直接コミットしていて、作品の取り下げはコードの `HIDDEN_IDS` を書きかえるしかなかった。学校版と同じ D1・R2 にして、管理画面・WS ごとのマップを使えるようにする。
- **何を**
  - Worker `bosai-art-submit`、D1 `bosai-artworks`、R2 `bosai-artworks`。全 WS の作品を 1 つのテーブル `artworks` に入れ、`ws` 列で分ける（index は `(status, id)` と `(ws, id)`）。
  - `POST /submit`：合言葉 `SUBMIT_SECRET`、`ws` の形（半角英数字・`-`・`_`、40 文字まで。**切りつめる前に**確かめる）、範囲内の座標（北緯 35.525〜35.565・東経 139.620〜139.670）、タイトルと作者名が空でないこと、災害・いつの行動かが選択肢の値であること、画像 3MB まで。受付停止（`REGISTRATION_OPEN = "false"`）のときは 403。
  - `GET /artworks?ws=`（公開中だけ）、`GET /images/:key`、`GET /export?ws=`（管理。非公開もふくむ。ファイル名 `artworks_<ws>_<日時>.geojson`）、`PUT`・`PATCH`・`DELETE /artworks/:id`。
  - `PUT` で直せるのは ws・作者名・タイトル・メッセージ・2 つの説明・いつの行動か・災害・ピン（範囲内）。移行した作品にもとからある、今の選択肢にない値（例：「川の水があふれる洪水（外水氾濫）」）はそのまま残せる。
  - カンマ区切りの値は、かっこの外のカンマだけで分ける（`splitList`）。移行した作品に「津波（浸水深、慶長型地震）」のような値があるため。
  - CORS は `https://bo-sci-art.github.io` と localhost だけ。`Content-Disposition` を画面から読めるようにした。
- **どのファイルを**：`worker/`（`src/index.js`・`schema.sql`・`wrangler.toml`・`package.json`）

### 2. 過去の作品の移行

- **何を**：`tools/migrate_legacy.mjs`（`--dry`／`--local`／`--remote`）。`data/artworks.geojson` の 41 件と `data/images/` の画像 35 枚を入れる。
  - `ws` は制作日の 8 桁（例：2026-10-18 → `20261018`）。もとの id は `extra.legacy.id`。
  - id 60〜65（10/7〜10/16。画像なし）は**非公開**で入れる（`extra.legacy.no_image`）。管理画面で消すか決める。
  - `field_23` の「A班」「B班」「C班」は `field_23` を空にして `extra.legacy.group` に残す。
  - id 59・60・71・72 は範囲の外にあるが、Worker を通さず SQL で入れるのでそのまま入る（管理画面に「範囲外のピン」と出る）。
  - `field_24` の古い書き方（17 種類）はそのまま入れる。マップの災害カテゴリの絞り込み（水害・地盤・地震）は、古い書き方も正しく分かれることを確かめた。
- **注意**：制作日が 1 件だけの日（2025/9/25・10/24、2026/1/4・1/6・9/2）も、それぞれ別の ws になる。まとめたいときは管理画面で ws を直す。

### 3. スタート画面（新規）

- **なぜ**：10/18 版は導入スライドを開くたびに途中のデータが全部消え、再開できなかった。
- **何を**：「はじめる」／「つづきから」（どの画面からかを出す）／「さいしょから」（確認つき）／登録済みなら「さいしょから」と「防災行動マップを見る」／受付停止中はマップだけ。
  - URL の `?ws=` を読み、形が正しければ iPad に覚える（`bosai_ws`）。`?ws` がなければ覚えている WS を使う（トップの「作品制作」から入っても登録できるように）。どちらもない・形がちがうときは「はじめる」を押せず、「運営スタッフに声をかけてください（URL に WS 名がついていません）」と出す。右下に今の WS 名。
  - デザイン：緑のグラデーション＋白いカードをやめた。マーブリングの模様（canvas に決まった形を 1 回だけ描く）の上に、綱島・日吉の線（鶴見川・矢上川・東横線・等高線ふう。飾りの線で正確な地図ではない）を重ね、水位線のようなオレンジの境目で左右（縦向きは上下）に分けた。色は藍・青緑と、ハザードマップの警告色（オレンジ）。文字は Zen Old Mincho（タイトル）と Zen Kaku Gothic New。動きは開いたときの 1 回だけ（墨が広がる・線が引かれる）で、`prefers-reduced-motion` のときは動かさない。
- **どのファイルを**：`workshop/start/`（`index.html`・`start.css`・`start.js`）、`top/top.js`（`CREATE_URL`）

### 4. 画面の流れ

スタート → ① ハザードマップを見る → ① 災害と地点の記録 → ② マーブリング → ③ コラージュ → ④ メッセージ → 確認・登録 → 防災行動マップ

- ヘッダーは共通の `nav.js`（戻る・次へ・4 ステップ表示・保存してから移動・行き先を完全な URL に・`prevLabel`・`returnNotice`・`editNext`）。言葉は「◀ 戻る」「次へ ▶」「保存中…」「✓ 修正完了」。
- 今いる画面を `bosai_wsResumePage` に覚える（`progress.js`）。
- **どのファイルを**：`workshop/common/`（`config.js`・`nav.js`・`progress.js`・`styles.css`）、`workshop/map/app/index.html`

### 5. ① 災害と地点の記録

- 災害 8 種のチェック＋地図にピン＋「この地点に決定する」は残した。ピンを置ける範囲を枠で示し、外側を少し暗くする。枠の外をタップしたら「枠の外には置けません」と出してピンを置かない。初期位置は枠のまん中、`maxBounds` で遠くへ行かない。
- 選ぶたびに `bosai_hazardMapLog` に保存。災害と地点がそろうまで「次へ」で進まない。
- **どのファイルを**：`workshop/map/Log/`

### 6. マーブリング・コラージュ

- 箕輪小版の一式を移した：「次へ」「戻る」で自動保存・戻ったら前の絵を復元・「絵の具を止める」「やり直し」、スタンプを置く・動かす・消すたびに自動保存、タップずれの修正、「◀ マーブリングを直す」、作り直し（`?edit=1`・`?compose=1`）、プライベートモードの data URL 保存。
- 言葉は大人向け（「↶ 1つ戻す」「⇆ 左右反転」「選んだスタンプを削除」「スタンプをすべて削除」「薄く／濃く」など）。
- **パレットの切り替え（基本・パステル・暖色・寒色）は戻した**。2 つの画面で `bosai_paletteName` を共有。
- ヘッダーに「ハザードマップ」ボタン（開いたときに初めて地図を読む）。
- **どのファイルを**：`workshop/marbling/app/`・`workshop/collage/app/` 一式

### 7. ④ メッセージ・確認・登録

- マーブリング・コラージュごとの記録画面をなくし、1 画面にまとめた。iPad 横向きで左半分に作品（タップで拡大）、右半分に記入欄（右側だけスクロール）。縦向きは上に作品・下に記入欄。
- 欄：作品タイトル（必須）・**この作品で伝えたいメッセージ（画面では必須。Worker では任意）**・マーブリングで表現したこと（任意）・コラージュで表現したこと（任意）・いつの行動か（事前／災害時／復旧時、いくつでも。必須）・作者名（ニックネーム可、必須）。入力するたびに `bosai_artworkSubmit` に保存。
- 確認画面：全項目・災害・地点（小さな地図）・WS を出し、各項目の「✏️ 直す」で直しに戻れる（メッセージの欄へは `#f-body` などで移る）。「マーブリング／コラージュを作り直す」。登録したあとに開き直しても二重に登録しない。端末へのダウンロードはしない。
- 作品画像がないときは、IndexedDB → マーブリング画像とスタンプの配置から作り直す（`message/artwork_image.js`）。
- **どのファイルを**：`workshop/message/`（`artwork/`・`lastconfirm/`・`artwork_image.js`・`message.css`）。古い `artwork_submit_styles.css`・`final_submit_styles.css`・`common/log-fit.css` は削除

### 8. 防災行動マップ・作品ページ・管理画面

- マップ：作品を Worker の `/artworks` から読む。`?ws=` があればその WS だけ（ヘッダーに WS 名と「すべての WS を見る」）、なければ全部を出し「WS」で絞れる。検索窓（作者名・タイトル）、絞り込みはいつも表示、ヘッダーに ⚙（管理画面へ）、内水氾濫の説明。`HIDDEN_IDS` はやめた。
- 作品ページ：鑑賞クエスト 3 段階（① マーブリングで表現したこと ② コラージュで表現したこと ③ メッセージ＝タイトル＋伝えたいメッセージ。移行した作品で Body がなければタイトル）、共感した／実践したい、近くの作品のおすすめは残した。防災資源（避難場所など）は同じサイトの `data/` から読む。
- 管理画面（新規）：合言葉（`bosaiAdminKey` にだけ保存。アプリに書かない）、一覧、WS・状態の絞り込み、検索、並び順（登録した順／作者名の順）、削除・非公開・公開に戻す、確認・修正パネル（WS・作者名・タイトル・メッセージ・2 つの説明・いつの行動か・災害・ピン）、書き出し（WS で絞れる）、ログアウト。古い値は「古い値」として出し、チェックしたまま保存すれば残る。
- 利用者が書いた文字は、画面に入れるときにすべてエスケープする。
- **どのファイルを**：`workshop/present/`（`index.html`・`script.js`・`style.css`・`detail.*`・`admin.*`）

### 9. 道具

- `tools/make_ws_qr.mjs <ws>`：スタート画面とその WS のマップの QR コード（PNG）と、印刷用のページを `tools/out/qr/` に作る。
- `tools/serve.mjs`（手元で配る）、`tools/shot.mjs`（1 枚だけスクリーンショット）、テスト一式（下）。

## 消したもの

`workshop/intro/`、`workshop/{map,marbling,collage}/Mission/`（動画をふくむ）、`workshop/{marbling,collage}/Log/`、`workshop/map/app/detail/_backup_arcgis/`、`workshop/common/log-fit.css`、`workshop/message/artwork/artwork_submit_styles.css`、`workshop/message/lastconfirm/final_submit_styles.css`

- バックアップ：タグ `before-renewal-202612`（`git checkout before-renewal-202612 -- <パス>` で戻せる）と、`C:\Users\kazuk\WSsupportApp_2026_backup\removed_20261201\`（ファイルそのもの・一覧は `README.txt`）
- `data/artworks.geojson`・`data/images/` は、移行ツールが読むのと控えのため **12/12 が終わるまで残す**。12/12 のあとに別のコミットで消す。

## 手元での確認の結果（2026/12/02、手元の Worker・`tools/serve.mjs`）

| テスト | Chromium | WebKit（Safari と同じ。プライベートモードと同じ状態） |
|---|---|---|
| `tools/e2e_flow.mjs`（横 1180×820・縦 820×1180、`?ws=test-e2e`） | 問題なし | 問題なし |
| `tools/test_collage_tap.mjs` | — | すべて OK |
| `tools/test_marbling_redo.mjs`（2 往復） | — | すべて OK |
| `tools/test_edit_api.mjs`（登録と修正の入力チェック・古い値） | すべて OK | — |
| `tools/test_admin_edit.mjs`（PC と iPad 縦） | すべて OK | — |
| `tools/test_registration_switch.mjs --worker open`／`--worker closed` | すべて OK | — |
| `tools/load_test_30.mjs`（30 件同時） | 結果: OK | — |

- WS なしでスタート画面を開くと「はじめる」を押せないこと、範囲外のピンが画面（枠の外は置けない）でも Worker（`400 location out of area`）でもはじかれることを確かめた。
- テストで登録した作品は、どれも最後に消している。移行した作品は 41 件（公開 35 件）のまま。
- テストで見つけて直した不具合：41 文字の ws が 40 文字に切られて登録された／書き出しのファイル名に日時が入らなかった（`258c560`）。
- **実機の iPad（Safari）では、まだ確かめていない。**

## 本番に出す手順（まだしていない。実行は確認のあと）

**Worker が先、画面があと**（画面だけが先に新しくなると、作品を読めない・登録できないため）。`worker` フォルダで行う。

1. D1 と R2 を作り、`wrangler.toml` の `database_id` を書きかえる
   ```bash
   npx wrangler d1 create bosai-artworks
   npx wrangler r2 bucket create bosai-artworks
   ```
2. テーブルを作り、合言葉を入れる（`SUBMIT_SECRET` は `workshop/common/config.js` と同じ `bosai-ws-2026`。`ADMIN_KEY` は新しく決めて、アプリには書かない）
   ```bash
   npm run db:init:remote
   npx wrangler secret put SUBMIT_SECRET
   npx wrangler secret put ADMIN_KEY
   ```
3. デプロイして、動いているか確かめる（`{"ok":true,"name":"bosai-art-submit"}` が返れば OK）。表示された URL が `config.js` の `DEFAULT_WORKER`（`https://bosai-art-submit.kazuki131214.workers.dev`）とちがうときは、`config.js` を直す
   ```bash
   npx wrangler deploy
   curl https://bosai-art-submit.kazuki131214.workers.dev/
   ```
4. 過去の作品を入れる（**1 回だけ**。2 回動かすと同じ作品が 2 つになる）。リポジトリのルートで
   ```bash
   node tools/migrate_legacy.mjs --remote
   ```
5. main に入れて push する（GitHub Pages が新しくなる）
6. 本番で確かめる：`/workshop/start/index.html?ws=test` で 1 件登録 → `/workshop/present/index.html?ws=test` と管理画面（⚙）で見る → 管理画面で削除。そのあと、iPad の Safari でも同じ流れを通す
7. 12/12 の QR を作り（`node tools/make_ws_qr.mjs 20261212`）、各 iPad で `/workshop/start/index.html?ws=20261212` を開いて WS を覚えさせる（ホーム画面に追加）

- 10/18 版の Worker `wsapp-submit` には触っていない。止めるかどうかは本番に出したあとに決める。
- WS が終わったら、受付を止めるときは `config.js` と `wrangler.toml` の `REGISTRATION_OPEN` を両方 `false` にして、3 → 5 の順で出す。

## 気づいたこと（今回は直していない）

- 防災行動マップの使い方の写真（`tutorial_0N.png`・`tutorial_d_0N.png`）は 10/18 版の画面のまま（検索窓・⚙・WS の表示がない）。12/12 の作品で撮り直すとよい。
- マップの一覧は、地図に映っている範囲の作品だけを出す（10/18 版と同じ）。範囲外にある移行作品（id 59・60・71・72）は、地図を動かすと出る。
- `workshop/collage/app/detail/` にある「コラージュ」という名前のファイル（中身不明）は、10/18 版から残っている。

## 本番に出した記録（2026/12/02）

1. `npx wrangler d1 create bosai-artworks`（APAC、`database_id = 3063c397-103e-4e0e-8eee-093857a18429`）、`npx wrangler r2 bucket create bosai-artworks`。`wrangler.toml` に記入（`90d459e`）
2. `npm run db:init:remote`（テーブル `artworks`・index 2 つ）
3. `npx wrangler deploy`：`https://bosai-art-submit.kazuki131214.workers.dev`（バージョン `98f4c002`、`REGISTRATION_OPEN = "true"`）。`config.js` の `DEFAULT_WORKER` と同じ URL
4. `wrangler secret put SUBMIT_SECRET`（`bosai-ws-2026`）。`GET /` → `{"ok":true}`、`/export` は合言葉なしで 401
5. `node tools/migrate_legacy.mjs --remote`：作品 41 件（公開 35・非公開 6）・画像 35 枚。`/images/legacy_30_1.jpg` が 200
6. main に push（`7d9ee22..90d459e`）。GitHub Pages が約 60 秒で新しくなった（`/workshop/start/` 200、`/workshop/intro/` 404）
8. `wrangler secret put ADMIN_KEY`（運営が決めた合言葉。ここには書かない）。`/export` が合言葉なしで 401・ありで 42 件を返すことを確かめた
7. 本番での確認：`node tools/e2e_flow.mjs <本番Worker> --app https://bo-sci-art.github.io/WSspportApp_2026 --ws test --only landscape --keep`（Chromium・iPad 横）→ 問題なし。
   本番の Worker が範囲外の地点（`location out of area`）と WS なし（`invalid ws`）をはじくことも確かめた

**まだしていないこと**
- 本番に試しの作品が 1 件ある（id 42、WS `test`、タイトル「E2Eテスト 鶴見川があふれる前に（直した）」）。管理画面で確かめて削除する
- 実機の iPad（Safari）での確認、12/12 の iPad に URL（`?ws=20261212`）を覚えさせること

## スタート画面の見た目を 10/18 版にもどした（2026/12/02）

- **なぜ**：マーブリングの模様と地図の線を重ねたデザインは見にくい、という意見があったため。
- **何を**：見た目を 10/18 版の導入ページと同じ「緑のグラデーション＋白いカード」にもどした（色・文字は導入ページと同じ）。
  はじめる／つづきから／さいしょから・WS 名がないときは押せない・右下の WS 名・受付停止などの仕組みは、そのまま。
  背景を描くコード（マーブリング・綱島と日吉の線）と Google Fonts の読み込みは消した。
- **どのファイルを**：`workshop/start/index.html`・`start.css`・`start.js`
- **確認**：手元の Worker で `tools/e2e_flow.mjs`（Chromium・横と縦）→ 問題なし。横 1180×820・縦 820×1180 で横のはみ出しなし

## 運営からの修正（2026/12/04）

| # | 何を | なぜ | どのファイルを |
|---|---|---|---|
| 1 | スタート画面から「（綱島・日吉）」と説明の文章を外した | 要らないため | `workshop/start/index.html`・`start.css` |
| 2 | ① 災害と地点の地図を、オレンジの枠にぴったり合わせて固定した（ずらす・拡大・縮小はできない。向きを変えたら枠に合わせ直す） | 縮尺を変えると使いにくいため | `workshop/map/Log/log_hazard_map_script.js`・`.html` |
| 3 | ④ メッセージ：「この作品で伝えたいメッセージ」の欄をなくし、「マーブリングで表現したこと」「コラージュで表現したこと」を必須にした。「いつの行動か」は1つだけ選ぶ（ラジオボタン）。「作者名」を「ペンネーム」にし、説明は「防災行動マップにて、作品と一緒に公開されます。」だけにした | 運営の判断。「本名でなくてかまいません」は本名でもよいように読めるため | `workshop/message/artwork/`・`workshop/message/lastconfirm/final_submit_script.js` |

- オレンジの枠の定義：`config.js` の `AREA`（北緯 35.525〜35.565・東経 139.620〜139.670。南北 約4.4km × 東西 約4.5km、綱島駅と日吉駅のあいだが中心）。Worker の `AREA` と同じで、枠の外は Worker でも受け付けない
- 確認画面の項目は 8 つ（メッセージの行をなくした）。登録で `Body` は送らない。作品ページの ③ の手紙は、`Body` がない作品ではタイトルを出す（移行した作品と同じ）
- Worker・データベースは変えていない（`Body` は任意のまま、`Mabling`・`collage` は画面で必須）
- 確認：手元の Worker で `tools/e2e_flow.mjs`（Chromium・横と縦）→ 問題なし（いつの行動かは1つだけ・ペンネームの欄・確認画面 8 項目もテストに足した）
- 追加（同じ日）：防災行動マップ・作品ページ・管理画面の「作者」「作者名」の表示も「ペンネーム」にそろえた（一覧のカード「ペンネーム：」、検索窓「ペンネームかタイトルで探す」、作品ページ「ペンネーム:」、管理画面の列・並び順・検索・確認と修正パネル・エラーの文）。「作者の想い」「作者が見つけた災害リスク」など、人を指す言葉はそのまま。`tools/e2e_flow.mjs` は `--only` の値を合言葉として読んでいたのを直した

## 防災行動マップの絞り込みを開け閉めできる形にもどした（2026/12/04）

- **なぜ**：絞り込みをいつも出していると、作品の一覧（スクロールする部分）が狭かったため（iPad 横向きで高さ 271px）。
  前はハザードマップを重ねる機能に気づかれないことを心配していつも出していたので、ボタンだけを外に出した。
- **何を**
  - 「🗺️ ハザードマップを重ねる」を検索窓のすぐ下に移し、いつも見えるようにした
  - 「絞り込み」（WS・災害の種類・防災行動のタイミング・お気に入り）は、見出しを押すと開け閉めできる。はじめは閉じている
    （開け閉めはその端末に `bosai_mapFilterOpen` で覚える）
  - 絞り込んでいるときは、閉じていても見出しに「絞り込み中」と出す（作品が少なく見える理由がわかるように）
  - 作品の一覧の高さ：iPad 横 271px → 597px、縦 631px → 957px（絞り込みを閉じているとき）
- **どのファイルを**：`workshop/present/index.html`・`script.js`・`style.css`、`tools/e2e_flow.mjs`（開け閉めと「絞り込み中」を確かめる）
- **確認**：手元の Worker で `tools/e2e_flow.mjs`（Chromium・横と縦）→ 問題なし
