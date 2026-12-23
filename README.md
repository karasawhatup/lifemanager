# LIFEMANAGER

1日を、10分単位で見るためのアプリです。起きた時刻と寝た時刻、予定ができたかどうか、移動にかかる時間、Todo、その場の変更要望を残します。長く続く目標は長期プロジェクトに、くり返す学習・筋トレ・食事・バイトは習慣に、中身ごと残します。実験公開で、メールアドレスがあれば誰でも登録できます。

データは [Supabase](https://supabase.com) に置きます。スマホのアプリと、予定を組むボット（AI）が、同じ表を読み書きします。Supabase をつなぐ前でも、サンプル入りのデモモードで画面を触できます。

時刻の基準は **Asia/Tokyo** です。表示も保存の日付も、日本時間です。

## 最初にやること

1. このプルリクエストを `main` にマージする。マージされると GitHub Actions がページを公開します。
2. GitHub のリポジトリで **Settings → Pages → Build and deployment → Source** を **GitHub Actions** にする。Actions が止まっている場合は **Settings → Actions → General** で Actions を許可する。
3. 公開された `https://karasawhatup.github.io/lifemanager/` を iPhone の Safari で開く。まだ Supabase がなくてもデモの予定が見えます。共有ボタン → **ホーム画面に追加**。
4. 下の「Supabase を作る」をやる。
5. `public/config.js` に Project URL と **anon key** だけを書いて、`main` にコミットする。
6. Actions の Deploy が終わるのを待って、アプリの **設定** からログインする。
7. ボットを動かすときだけ、`service_role` キーと自分のユーザー ID をボットの秘密として渡す。GitHub やこのアプリには置かない。

## 画面

左上のメニューから移動します。習慣、長期プロジェクト、ENGLISHMANAGER も、このメニューの中にあります。日付は左右の矢印か、画面の横スワイプで変わります。

| 画面 | 何をするか |
| --- | --- |
| 今日の予定 | 10分ごとの1日。予定をタップして「できた / 見送った / まだ」。空いている行をタップして、その時刻に起床・就寝、または予定を追加。下の「いま起床」「いま就寝」は、今の10分区切りに記録する |
| 修正の要望 | いまの予定を変えたいことを文章で送る。ボットが返事を書くと、ここに出る |
| Todo | 緊急な順に A / B / C。期限と分数は任意。分数は10分単位 |
| 移動時間 | 場所から場所へ何分かかるか。家→大学は20分、サークルは30分が最初の目安 |
| 設定 | ログインと、ボットが読む内容（余白、準備、英語、食事、風呂、洗濯、1日の長さ。項目の追加・変更・削除） |

「いま 00:28」のような時刻をタップすると、タイムラインの現在時刻の線まで動きます。線は選んでいる日が今日のときだけ出ます。

左のメニューから、別の画面へ移れます。ログインは同じです。

| 画面 | アドレス | 何をするか |
| --- | --- | --- |
| 長期プロジェクト | `/projects/` | 資格や学期の目標。目標と達成期間、合計時間、スキルツリー、記録、振り返り |
| 習慣 | `/habits/` | くり返すこと。内容、日ごとまたは週ごとの時間、1日に掛ける時間、曜日（毎日を含む）、連続日数、合計時間、日付ごとの記録。学習と筋トレは専用の入力。食事とバイトは同じ形の簡単な入力 |
| ENGLISHMANAGER | `/english/` | 会話、発音、表現、教材、質問、英作文、課題 |

ホーム画面に置くのは LIFEMANAGER 一つです。メニューの ENGLISHMANAGER を開いても、同じウィンドウのままです。アドレスは `/english/` のままなので、ブックマークと Supabase の Redirect URLs はそのまま使えます。会話と発音の鍵の入れ方は [docs/english.md](docs/english.md) の「スピーキングを有効にする」です。以前 `/english/` を「英語学習」という別アイコンで追加していた場合だけ、そのアイコンを外してください。

## デモモード

`public/config.js` の URL と鍵が空なら、デモモードです。サンプルの1日（授業、移動、英語、サークル、余白、風呂など）が、そのブラウザの中だけに保存されます。サーバーには送られません。設定の「サンプルに戻す」で最初の状態に戻せます。

## Supabase を作る

ブラウザだけでできます。

1. [https://supabase.com](https://supabase.com) を開き、アカウントを作る（GitHub で入ってよい）。
2. **New project**。
   - Name: `lifemanager`
   - Database password: 自分で決めて、パスワード管理の場所に控える。アプリには入れない。
   - Region: **Northeast Asia (Tokyo)** があればそれ。なければ近い地域。
   - 料金は無料の枠でよい。
3. プロジェクトが開くまで待つ。
4. 左の **SQL Editor** → **New query**。
5. このリポジトリの [`supabase/schema.sql`](supabase/schema.sql) を開き、中身を**全部**貼り付けて **Run**。
6. 成功すれば、**Table Editor** に次の表がある。
   - `schedule_blocks` 予定
   - `todos` Todo
   - `wishes` やりたいこと（画面からは外しました。表と中身は残します）
   - `wake_sleep_logs` 起床・就寝
   - `change_requests` 修正の要望
   - `travel_times` 移動時間
   - `settings` 設定
7. 歯車の **Project Settings → API**（または API Keys）を開く。
   - **Project URL**（`https://xxxx.supabase.co`）をコピーする。
   - 公開してよい鍵をコピーする。名前は `anon` `public`。長い文字列で、`eyJ` で始まることが多い。新しい画面では `publishable` と書いてあることもある。
   - `service_role` や `secret` と書いてある鍵は、ここではコピーしない。
8. **Authentication → Sign In / Providers → Email**。
   - Email をオン。
   - **Allow new users to sign up**（新規ユーザーの登録）をオン。
   - **Confirm email** をオン。登録した人は、届いたリンクを開いてからログインする。
9. **Authentication → URL Configuration**。
   - Site URL: `https://karasawhatup.github.io/lifemanager/`
   - Redirect URLs に次の2つを追加する。
     - `https://karasawhatup.github.io/lifemanager/`
     - `https://karasawhatup.github.io/lifemanager/english/`
     - `https://karasawhatup.github.io/lifemanager/projects/`
     - `https://karasawhatup.github.io/lifemanager/habits/`
10. 最初のアカウントは、公開後の画面の **新規登録** でも、**Authentication → Users → Add user** でも作れる。ダッシュボードで作るときは **Auto Confirm User** をオンにする。
11. SQL Editor で次を実行し、出た `id` を控える。これがボット用の `OWNER_ID`。

```sql
select id, email from auth.users;
```

無料枠のプロジェクトは、しばらく使わないと休止します。開けなくなったらダッシュボードで **Resume** を押すと戻ります。データは消えません。

### Realtime

`schema.sql` の最後で、ボットが予定を書き換えたときアプリが自動で追随するよう、各表を Realtime に載せています。SQL の最後に publication が無いという notice が出たときだけ、**Database → Publications** で上の7つの表を有効にしてください。

## 実験公開にする（一度だけ）

すでにこの Supabase で予定を使っているとき用です。新しいプロジェクトは、上の「Supabase を作る」を済ませてから、同じことをします。`service_role` も Gemini のキーも Azure のキーも、`config.js` やこのリポジトリには書きません。

1. この変更が `main` に入ったあと、GitHub Actions のページ公開が終わるまで待つ。
2. Supabase の **SQL Editor → New query**。[`supabase/public_release.sql`](supabase/public_release.sql) を開き、中身を**全部**貼って **Run**。
   - もう一度 Run しても、入っている予定や英語の記録は消えません。
   - すでに `owner_id` がある行は、その所有者のままです。空の行だけ、運営者のアカウントに付きます。
   - 結果の notice に、運営者として印が付いたメールアドレスが出ます。予定をいちばん多く持っているアカウント、いなければいちばん古いアカウントです。すでに印があるときは、その人のまま変えません。
3. 印が自分でなければ、SQL Editor で直す。`YOUR_USER_ID` は、手順2の `select id, email from auth.users;` で見た自分の `id` に置き換える。他人の id は書きません。

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'lifemanager_owner';

update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"lifemanager_owner": true}'::jsonb
where id = 'YOUR_USER_ID';
```

4. **Authentication → Sign In / Providers → Email** で、新規登録をオン、メール確認をオンにする。Site URL と Redirect URLs は上の手順9のとおり、予定、`/english/`、`/projects/`、`/habits/` です。
5. 一度ログアウトして、自分のメールで入り直す。自分の予定がそのまま見えれば、行の所有者はそのままです。
6. **Actions → Deploy speaking functions → Run workflow**。`conversation-reply`、`speech-token`、`account` の3つが載ります。GitHub の秘密は、いまスピーキングに入っているもので足ります。`service_role` は GitHub に足しません。関数の中の環境変数は Supabase が渡します。
7. 長期プロジェクトと習慣を使うなら、下の「長期プロジェクトと習慣を足す」をやる。
8. MCP を使うなら、[`supabase/mcp_tokens.sql`](supabase/mcp_tokens.sql) をまだなら Run し、**Actions → Deploy MCP function** を実行する。手順は [docs/mcp.md](docs/mcp.md)。長期プロジェクトのツールも、このデプロイに入ります。
9. 会話は、各自が ENGLISHMANAGER のメニュー **Gemini のキー** に、[Google AI Studio](https://aistudio.google.com/apikey) の無料キーを保存します。保存したキーは画面に戻りません。運営者のアカウントだけ、キーが無いあいだ共有キーを使えます（日本時間で1日40回）。自分のキーは1日80回まで、このアプリを通過できます。
10. 発音の採点（Azure の無料枠）は、運営者のアカウントだけ、日本時間で1日20回です。有料の契約には切り替えません。
11. MCP は1分に60回まで、加えて日本時間で1日300回までです。読み書きトークンの直前の1件は、設定の **直前の AI の変更を戻す**、またはツール `undo_last_change` で戻せます。読むだけのトークンでは戻せません。

## 長期プロジェクトと習慣を足す（一度だけ）

新しいプロジェクトでも、すでに予定を使っているプロジェクトでも、同じです。`service_role` も API キーも、このファイルには書きません。

1. Supabase の **SQL Editor → New query**。
2. [`supabase/life_tracks.sql`](supabase/life_tracks.sql) を開き、中身を**全部**貼って **Run**。
3. もう一度 Run しても、予定、英語の記録、小さなやりたいことは消えません。
4. **Table Editor** に次の表が増えます。
   - `long_projects` 長期プロジェクト
   - `project_milestones` 節目とサブタスク
   - `habit_tasks` 習慣
   - `life_logs` 記録。日付、指標名、数値、単位、メモ。学習も筋トレのセットも食事も、この1つの形
5. **Authentication → URL Configuration** の Redirect URLs に、上の `/projects/` と `/habits/` があることを確認する。
6. スキルツリーの深い枝と前提を使うなら、続けて [`supabase/project_skill_tree.sql`](supabase/project_skill_tree.sql) を全部貼って **Run**。もう一度 Run しても記録は消えません。まだ実行していなくても、目標・期間・合計時間と、これまでの2段の節目は使えます。
7. 習慣の内容と、日ごとまたは週ごとの目標時間を保存するなら、続けて [`supabase/habit_schedule.sql`](supabase/habit_schedule.sql) を全部貼って **Run**。もう一度 Run しても記録は消えません。まだ実行していなくても、曜日、連続日数、合計時間、日付ごとの記録は使えます。
8. 習慣の **1日に掛ける時間** を保存するなら、続けて [`supabase/habit_daily_minutes.sql`](supabase/habit_daily_minutes.sql) を全部貼って **Run**。もう一度 Run しても記録は消えません。まだ実行していなくても、目標時間と曜日はそのまま使えます。日ごとの目標がある習慣は、この列が空でも、その目標の分数を1日の長さとして使います。
9. ページを開き直す。メニューの **長期プロジェクト** と **習慣** から入れます。

`wishes`（小さなやりたいこと）の表は残しています。画面の一覧からは外しました。未了の行が残っている人は、**設定** に「習慣にする」「長期プロジェクトにする」が出ます。移すと済んだことになりますが、元の行は削除しません。MCP の wish ツールも残しています。

## ボットが読む項目をアプリから変える（一度だけ）

設定の **BOTが読む内容** で、項目の追加・変更・削除ができます。最初の7つの数字は、これまでの `settings` の列と同じです。ボットの REST はその列を今までどおり読みます。

1. この変更が `main` に入ったあと、GitHub Actions のページ公開が終わるまで待つ。
2. Supabase の **SQL Editor → New query**。[`supabase/bot_read_items.sql`](supabase/bot_read_items.sql) を開き、中身を**全部**貼って **Run**。
3. もう一度 Run しても、予定、設定の数字、英語の記録は消えません。すでに入っている7つの数字は、項目として残ります。
4. MCP を使うなら、**Actions → Deploy MCP function** を実行する。`get_settings` が、アプリで設定した項目も返すようになります。予定を組む AI は `get_schedule_plan` で習慣と長期プロジェクトも読めます。
5. ページを開き直す。設定の **BOTが読む内容** から項目を足せます。`bot_read_items.sql` をもう一度 Run すると、まだ無い人にだけ「予定の組み方」の案内が足されます。すでに保存した項目は上書きしません。

習慣は、任意で1つの長期プロジェクトにつながります。つながった習慣の記録は、プロジェクトの目標（同じ指標名と単位）に合計されます。たとえば目標の指標が「英語」、単位が「分」なら、つながった学習の分数がそこに入ります。

記録の種類は表では分けません。本体の画面は、指標名・数値・単位・メモだけです。学習と筋トレの入力はプラグインで、外すとふつうの記録に戻ります。足し方は [docs/plugins.md](docs/plugins.md) です。新しい種類のために表を増やしません。

## config.js を入れる

GitHub の `public/config.js` を編集します（ウェブの鉛筆ボタンでよい）。

```js
window.LIFEMANAGER_CONFIG = {
  supabaseUrl: "https://xxxx.supabase.co",
  supabaseAnonKey: "eyJ....anon の鍵....",
};
```

`main` にコミットすると、Actions がもう一度ページを公開します。反映後、アプリの **設定** から手順8のメールとパスワードでログインします。

このリポジトリは公開されています。anon key がファイルに入っても、予定そのものは公開されません。読むには、あなたのログインか、ボット用の service_role が必要です（表には Row Level Security がかかっています）。

**service_role / secret は、config.js にも GitHub にもチャットにも置かない。** それが漏れると、ログインなしで全データに触れます。

開発者向けに、ビルド時の環境変数 `VITE_SUPABASE_URL` と `VITE_SUPABASE_ANON_KEY` でも同じ値を渡せます。`config.js` に値があるときは、そちらが優先です。

## GitHub Pages

ワークフローは [`.github/workflows/pages.yml`](.github/workflows/pages.yml) です。`main` への push と、手動実行（workflow_dispatch）で動きます。

1. **Settings → Pages → Source** を **GitHub Actions** にする。
2. **Actions** タブで「Deploy GitHub Pages」が緑になるのを確認する。
3. 公開 URL は `https://karasawhatup.github.io/lifemanager/`。

別のワークフロー [`.github/workflows/ci.yml`](.github/workflows/ci.yml) は、プルリクエストの時点でビルドできるかを確認します。

ページは静的ファイルです。予定のデータは Supabase にあり、ページの中には入りません。

## iPhone に置く

1. Safari で公開 URL を開く。
2. 共有ボタン → **ホーム画面に追加**。
3. ホーム画面の LIFEMANAGER から開くと、全画面になります。予定、長期プロジェクト、習慣、ENGLISHMANAGER は、この同じアプリの中で移れます。

入力欄は拡大しないサイズにしてあります。画面上部と下部の安全領域（ノッチ、ホームバー）にも余白を取っています。

## ボットが予定を組むときのルール

アプリは予定を「組む」場所ではなく、記録する場所です。組むのはボットです。数字の初期値は設定テーブルに入っています。

- 予定は10分単位。日付は東京のカレンダー日。UTC の日付を使わない（朝9時前の日本は、UTC では前日）。
- 起床の記録が付いたら、そこから `day_length_hours`（初期値 16）時間ぶんを基本にする。就寝の記録が付いたら、その日はそこで止める。
- 同じ日の `wake` が複数あるときは、**今以前で一番遅いもの**を起床とする。
- 家を出る前の準備は `prep_minutes`（初期値 40）。カテゴリは `prep`。余白には数えない。
- 移動は `travel_times` の分数。初期の目安は家↔早稲田大学が20分、サークルが30分。カテゴリは `travel`。余白には数えない。
- カテゴリ `buffer` を、移動と準備を除いて1日 `buffer_minutes_per_day`（初期値 120）以上入れる。忙しい日は多めでもよい。
- 英語は1日 `english_minutes_per_day`（初期値 60）。忙しすぎる日と、修正要望で外す日は除く。
- 食事は `meal_minutes`（初期値 40）。朝ごはんはなくてよい。食事と食事の間は4時間以上。
- 風呂は毎日 `bath_minutes`（初期値 30）。乾かす時間を含む。
- 洗濯は `laundry_interval_days`（初期値 3）日に一度。
- Todo は A、次に B、次に C。`estimated_minutes` を予定の長さの目安にする。
- Moodle の課題はカテゴリ `moodle`。
- `wishes` は小さなやりたいこと。画面からは外したが、表は残っている。毎日全部は入れない。
- 長期プロジェクトと習慣は予定のブロックではない。`life_logs` を、日付・指標名・数値・単位・メモの形で読む。
- `change_requests` の `open` を読み、予定を直したあと `bot_response` に文章を書き、`status` を `handled` にする。
- その日のボットの予定を差し替えるときは、`source=bot` のブロックだけ消してから入れ直す。`source=app`（自分で入れた予定）は残す。
- 時刻が重ならないように置く。アプリは重なりを禁止しないが、画面には警告を出す。

## ボット向け API

ベース URL は `$SUPABASE_URL/rest/v1/<テーブル名>` です。ボットは **service_role** を使います。この鍵は RLS を通り抜けるので、毎回 `owner_id` を自分で入れてください。入れ忘れると、アプリから見えません。

アプリからの保存は `source` と `created_by` が `app` です。ボットは両方 `bot` にしてください。`created_at` と `updated_at` は自動です。送らなくてよいです。

```bash
export SUPABASE_URL="https://xxxx.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="service_role の鍵。公開しない"
export OWNER_ID="auth.users の uuid"
```

以降の例は、すべて次の2つのヘッダーを付けます。

```text
apikey: $SUPABASE_SERVICE_ROLE_KEY
Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY
```

書き込みにはさらに `Content-Type: application/json` と、結果を受け取る `Prefer: return=representation` を付けます。

### schedule_blocks（予定）

| 列 | 内容 |
| --- | --- |
| id | uuid。自動 |
| owner_id | 必須（ボット）。アプリは自動 |
| date | `YYYY-MM-DD`。東京の日付 |
| start_time | `HH:MM:SS`。10分単位。`24:00:00` は不可 |
| end_time | `HH:MM:SS`。10分単位。終わりだけ `24:00:00` 可。開始より後 |
| title | 1〜500文字 |
| category | `prep` `class` `club` `travel` `meal` `bath` `laundry` `english` `moodle` `todo` `wish` `free` `buffer` |
| status | `planned` `done` `skipped`。初期値 `planned` |
| notes | 任意 |
| source | `app` または `bot` |
| created_by | 任意の文字。ボットは `bot` |
| created_at / updated_at | 自動 |

予定を1件入れる:

```bash
curl -s "$SUPABASE_URL/rest/v1/schedule_blocks" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "owner_id": "'"$OWNER_ID"'",
    "date": "2026-10-28",
    "start_time": "09:00:00",
    "end_time": "10:30:00",
    "title": "授業",
    "category": "class",
    "status": "planned",
    "notes": "1限",
    "source": "bot",
    "created_by": "bot"
  }'
```

複数件は、`{...}` の代わりに `[{...},{...}]` を送ります。

その日の予定を読む:

```bash
curl -s "$SUPABASE_URL/rest/v1/schedule_blocks?owner_id=eq.$OWNER_ID&date=eq.2026-10-28&order=start_time.asc" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

状態を変える（`id` は挿入の返事に入っている uuid）:

```bash
curl -s -X PATCH "$SUPABASE_URL/rest/v1/schedule_blocks?id=eq.BLOCK_ID" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"status":"done"}'
```

その日のボット予定だけ消して入れ直す:

```bash
curl -s -X DELETE "$SUPABASE_URL/rest/v1/schedule_blocks?owner_id=eq.$OWNER_ID&date=eq.2026-10-28&source=eq.bot" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Prefer: return=representation"
```

`source=eq.app` は付けないでください。自分で入れた予定まで消えます。

今日の予定だけ取る短縮:

```bash
curl -s "$SUPABASE_URL/rest/v1/today_blocks?order=start_time.asc" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

10分になっていない時刻は、400 と制約名 `schedule_blocks_ten_min` で断られます。終了が開始以前なら `schedule_blocks_order` です。

### todos

| 列 | 内容 |
| --- | --- |
| id / owner_id | 予定と同じ |
| title | 1〜500文字 |
| rank | `A` `B` `C`。A が最も緊急 |
| due_date | `YYYY-MM-DD` か null |
| estimated_minutes | null、または 10〜600 の10の倍数 |
| status | `open` `done` |
| notes / source / created_by / created_at / updated_at | 予定と同じ考え方 |

未完了の A を読む:

```bash
curl -s "$SUPABASE_URL/rest/v1/todos?owner_id=eq.$OWNER_ID&rank=eq.A&status=eq.open&select=*" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

追加する:

```bash
curl -s "$SUPABASE_URL/rest/v1/todos" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "owner_id": "'"$OWNER_ID"'",
    "title": "Moodleの小レポートを出す",
    "rank": "A",
    "due_date": "2026-10-29",
    "estimated_minutes": 90,
    "status": "open",
    "source": "bot",
    "created_by": "bot"
  }'
```

完了にする:

```bash
curl -s -X PATCH "$SUPABASE_URL/rest/v1/todos?id=eq.TODO_ID" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"status":"done"}'
```

未完了だけ: `GET /rest/v1/open_todos?order=rank.asc`

### wishes（小さなやりたいこと）

| 列 | 内容 |
| --- | --- |
| title | 1〜500文字 |
| category | `restaurant` `karaoke` `game` `shopping` `outing` `other` |
| notes | 任意 |
| done | `true` / `false` |
| その他 | owner_id, source, created_by, created_at, updated_at |

まだのものを読む:

```bash
curl -s "$SUPABASE_URL/rest/v1/wishes?owner_id=eq.$OWNER_ID&done=eq.false&select=*" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

追加する:

```bash
curl -s "$SUPABASE_URL/rest/v1/wishes" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "owner_id": "'"$OWNER_ID"'",
    "title": "一人カラオケ",
    "category": "karaoke",
    "done": false,
    "source": "bot",
    "created_by": "bot"
  }'
```

### wake_sleep_logs（起床・就寝）

| 列 | 内容 |
| --- | --- |
| type | `wake` または `sleep` |
| logged_at | タイムゾーン付きの時刻。例 `2026-10-28T07:10:00+09:00` |
| notes | 任意 |
| その他 | owner_id, source, created_by, created_at, updated_at |

直近を読む:

```bash
curl -s "$SUPABASE_URL/rest/v1/wake_sleep_logs?owner_id=eq.$OWNER_ID&select=id,type,logged_at,notes&order=logged_at.desc&limit=20" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

今日だけ: `GET /rest/v1/today_wake_sleep?order=logged_at.asc`

ある日だけ（URL では `+` を `%2B` にする）:

```bash
curl -s "$SUPABASE_URL/rest/v1/wake_sleep_logs?owner_id=eq.$OWNER_ID&logged_at=gte.2026-10-28T00:00:00%2B09:00&logged_at=lt.2026-10-29T00:00:00%2B09:00&order=logged_at.asc" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

ボットが記録を足すとき:

```bash
curl -s "$SUPABASE_URL/rest/v1/wake_sleep_logs" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "owner_id": "'"$OWNER_ID"'",
    "type": "wake",
    "logged_at": "2026-10-28T07:10:00+09:00",
    "source": "bot",
    "created_by": "bot"
  }'
```

消さずに足していきます。同じ日に何件あっても、今以前で一番遅い `wake` を起床、一番遅い `sleep` を就寝として扱ってください。

### change_requests（修正の要望）

| 列 | 内容 |
| --- | --- |
| body | 本人が書いた文章。1〜4000文字 |
| status | `open` または `handled` |
| bot_response | ボットの返事。未対応のあいだは null |
| その他 | owner_id, source, created_by, created_at, updated_at |

未対応を読む:

```bash
curl -s "$SUPABASE_URL/rest/v1/change_requests?owner_id=eq.$OWNER_ID&status=eq.open&order=created_at.asc" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

短縮: `GET /rest/v1/open_change_requests?order=created_at.asc`

対応済みにする:

```bash
curl -s -X PATCH "$SUPABASE_URL/rest/v1/change_requests?id=eq.REQUEST_ID" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"status":"handled","bot_response":"英語を21:10に移し、昼に余白を入れました。"}'
```

### travel_times（移動）

| 列 | 内容 |
| --- | --- |
| from_place | 出発。1〜80文字 |
| to_place | 到着。出発と同じは不可 |
| minutes | 1〜1440。10分単位でなくてよい |
| notes | 任意 |
| その他 | owner_id, source, created_by, created_at, updated_at |

`(owner_id, from_place, to_place)` は1組だけです。同じ区間は upsert できます。

```bash
curl -s "$SUPABASE_URL/rest/v1/travel_times?owner_id=eq.$OWNER_ID&select=*" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

```bash
curl -s -X POST "$SUPABASE_URL/rest/v1/travel_times?on_conflict=owner_id,from_place,to_place" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: resolution=merge-duplicates,return=representation" \
  -d '{
    "owner_id": "'"$OWNER_ID"'",
    "from_place": "家",
    "to_place": "早稲田大学",
    "minutes": 20,
    "source": "bot",
    "created_by": "bot"
  }'
```

### settings

1人につき1行です。主キーは `owner_id`。ボットが読む数字の本体です。アプリの設定画面では、同じ数字を **BOTが読む内容** の項目としても扱います。項目を変えると、この列も揃います。ボットがこの列を直接書き換えたときも、項目の内容が揃います。

| 列 | 初期値 | 意味 |
| --- | --- | --- |
| display_name | あなた | 画面の名前。新規の行の初期値。すでに入っている名前は変わらない |
| timezone | Asia/Tokyo | 固定で使ってよい |
| buffer_minutes_per_day | 120 | 余白の最低分数。移動と準備は含めない |
| prep_minutes | 40 | 家を出る前の準備 |
| english_minutes_per_day | 60 | 英語 |
| meal_minutes | 40 | 食事1回 |
| bath_minutes | 30 | 風呂 |
| laundry_interval_days | 3 | 洗濯の間隔 |
| day_length_hours | 16 | 起床から予定を組む長さ |

```bash
curl -s "$SUPABASE_URL/rest/v1/settings?owner_id=eq.$OWNER_ID&select=*" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

行が無いときは、アプリに一度ログインすると初期値で作られます。

### bot_read_items

ボットが読む項目です。1行が設定画面の1項目です。`builtin_key` がある行は、上の `settings` の列と揃えます。自分で足した項目は `builtin_key` が空です。

| 列 | 内容 |
| --- | --- |
| title | 名前。1〜80文字 |
| value | 内容。1〜500文字。最初の7項目は整数 |
| unit | 単位。任意。20文字まで |
| notes | メモ。任意 |
| builtin_key | `buffer_minutes_per_day` など。自分で足した項目は null |
| sort_order | 並び |
| その他 | owner_id, source, created_by, created_at, updated_at |

```bash
curl -s "$SUPABASE_URL/rest/v1/bot_read_items?owner_id=eq.$OWNER_ID&select=*&order=sort_order.asc" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

### 便利なビュー

どれも元の表の RLS を継承します。service_role なら全所有者分が見えるので、運用が1人でも `owner_id` で絞ると安全です。

| ビュー | 中身 |
| --- | --- |
| `today_blocks` | 東京の今日の予定 |
| `today_wake_sleep` | 東京の今日の起床・就寝 |
| `open_change_requests` | `status=open` |
| `open_todos` | `status=open` |

## 外部の AI からつなぐ（MCP）

Claude、ChatGPT、Cursor など、こちらのボット以外の AI から、予定と ENGLISHMANAGER を読み書きできます。入口は1つです。

```text
https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp
```

AI に渡すのは、設定画面で作る個人トークンだけです。Supabase の `service_role` キーは渡しません。トークンは SHA-256 のハッシュだけを保存し、全文は作ったとき一度だけ表示します。権限は「読むだけ」と「読み書き」です。削除は、AI が `confirm: true` を付けたときだけ動きます。

手順、Claude / ChatGPT / Cursor の設定例、デプロイに必要な GitHub の秘密は [docs/mcp.md](docs/mcp.md) です。

## ローカルで動かす

Node.js 20 以降。

```bash
npm install
npm run dev
```

ブラウザで `http://127.0.0.1:5173` を開きます。鍵が空ならデモです。

```bash
npm run build
npm run preview
```

`dist/` が GitHub Pages に載る中身です。

## 困ったとき

- ログインできない: 確認メールのリンクをまだ開いていないか、パスワードが違います。ダッシュボードで作ったユーザーは Auto Confirm がオフだと失敗します。Authentication → Users で確認済みにするか、確認メールを開きます。
- 「メールが未確認」と出る: 届いたリンクを開いてから、もう一度ログインします。
- 新規登録できない: Authentication の **Allow new users to sign up** がオフです。オンにして、Site URL と Redirect URLs に予定と `/english/` の両方を入れます。
- 会話で自分のキーを求められる: 運営者以外は、ENGLISHMANAGER の **Gemini のキー** に自分の無料キーを保存します。
- 発音が使えない: 共有の Azure 無料枠は運営者のアカウントだけです。
- 予定が空のまま: `config.js` の URL と anon key が公開後のページに入っているか、ログインしているかを見ます。ボットが入れた行の `owner_id` が、ログイン中のユーザーと違うとアプリには出ません。
- 10分以外の時刻で保存できない: 仕様です。`09:05` は `09:00` か `09:10` にします。
- ページが古い: ホーム画面のアプリを一度閉じて開き直します。`config.js` はネットワーク優先で取りにいきます。
- プロジェクトが開けない: Supabase の無料枠が休止しています。ダッシュボードで Resume。
- ENGLISHMANAGER の画面が空で「表がまだありません」と出る: [`supabase/english_schema.sql`](supabase/english_schema.sql) を SQL Editor で一度実行する。`config.js` は変更しない。手順は [docs/english.md](docs/english.md)。
