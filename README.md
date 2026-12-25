# LIFEMANAGER

限られた時間で目標を達成したい人のための、AIが管理しやすいライフマネージャー

無料・メール登録だけで始められます。LIFEMANAGER 自体に有料プランはありません。

公開アプリ: [https://karasawhatup.github.io/lifemanager/](https://karasawhatup.github.io/lifemanager/)  
紹介ページ（ログイン不要）: [https://karasawhatup.github.io/lifemanager/about/](https://karasawhatup.github.io/lifemanager/about/)  
AI 接続の案内: [https://karasawhatup.github.io/lifemanager/mcp/](https://karasawhatup.github.io/lifemanager/mcp/)

予定、資格勉強、筋トレが別々のアプリに分かれていると、AI はそれらをまとめて振り返れません。LIFEMANAGER は、10分単位の予定、長期プロジェクト、習慣を1か所に残し、Claude や ChatGPT などの AI が横断して予定を組み、記録し、進捗を見られるようにします。

たとえば、AI にこう頼めます。

- 「仕事終わりの空き時間に資格勉強60分と筋トレ40分を入れて」
- 「今週の勉強と筋トレの進捗を横断して振り返って」
- 「今日の予定を、習慣の残り時間に合わせて組み直して」

## どんな人向けか

- 仕事の合間に資格勉強や筋トレを続けたいが、予定・タスク・記録が別アプリに散らばっている
- 普段使っている Claude や ChatGPT に、予定調整から進捗の振り返りまでまとめて任せたい
- 限られた時間で目標を達成したい社会人・専門職。同じ条件の学生などにも使えます

## できること

### ① 予定・目標・習慣を1つにまとめる

- **予定（Schedule）**: 1日を10分単位で見ます。起床・就寝、予定の完了、移動時間、Todo（A / B / C）、修正の要望を残します。
- **長期プロジェクト（Long Project）**: 資格や学期などの目標、達成期間、合計時間、スキルツリー、節目、記録、振り返りを残します。
- **習慣（Habit Task）**: 資格勉強・筋トレ・仕事・食事などの習慣（バイトや自由な項目にも対応）を残します。内容、曜日、日ごとまたは週ごとの目標時間、1日に掛ける時間、連続日数、合計時間、日付ごとの記録があります。学習と筋トレは専用の入力です。
- **共通の記録形式**: 長期プロジェクトと習慣の記録は、日付・指標名・数値・単位・メモの同じ形です。データ形式を1つに統一しているため、AIが分野をまたいでそのまま集計・振り返りできます。
- **習慣と長期プロジェクトのつながり**: 習慣を1つの長期プロジェクトに付けると、その習慣の記録がプロジェクトの目標（同じ指標名と単位）と合計時間に入ります。
- **拡張できるプラグイン**: 学習と筋トレの入力はプラグインです。外すとふつうの記録に戻ります。足し方は [docs/plugins.md](docs/plugins.md) です。

### ② AI（MCP）に安全に任せる

- Claude、ChatGPT、Cursor など、MCP に対応した AI が、予定・Todo・長期プロジェクト・習慣・共通記録・ENGLISHMANAGER の保存済み記録を読み書きできます。
- ウェブの Claude / ChatGPT は OAuth、Claude Desktop / Claude Code / Cursor は設定画面で作る個人トークン（`lm_` で始まる文字列）です。
- 読み書きの AI 変更は、設定の **直前の AI の変更を戻す**、または MCP の `undo_last_change` で直前の1件を戻せます。一度に複数の予定や記録を追加した場合は、最後の1件だけ元に戻せます。読むだけのトークンでは書き込めません。
- 現在の利用上限は、1分あたり60回・1日あたり300回（日本時間）です。

### ③ 英語学習（ENGLISHMANAGER）

- 同じアプリの中で、会話、発音、表現、教材、質問、英作文、課題を残します。会話は原則として自分の Gemini API キー（BYOK）です。

データは [Supabase](https://supabase.com) に置きます。ログインした本人のデータだけが見えます。公開ページの `config.js` に入る anon key では、他人の予定は読めません。

時刻の基準は **Asia/Tokyo** です。表示も保存の日付も、日本時間です。実験公開です。

## 既存ツールとの違い（Todoist / Habitify / Google Calendar）

比較は、各製品の公開されている主な用途と、2026年12月時点で確認できる公式の AI 接続に基づきます。

| 項目 | LIFEMANAGER | Todoist | Habitify | Google Calendar |
| --- | --- | --- | --- | --- |
| 主な用途 | 10分単位の予定、長期プロジェクト、習慣を1つのアプリで扱う | タスクとプロジェクト | 習慣の記録 | カレンダーの予定 |
| 10分単位の1日の予定 | ある | タスクが中心 | 習慣が中心 | 予定が中心 |
| 長期プロジェクト | 目標、期間、スキルツリー、節目 | プロジェクトとタスク | —（用途が異なるため非対象） | —（用途が異なるため非対象） |
| 習慣 | 資格勉強・筋トレ・仕事・食事など | くり返しタスクで近いことはできる | 習慣トラッカー | くり返し予定で近いことはできる |
| 領域をまたぐ共通の記録形式 | 日付・指標名・数値・単位・メモ | タスクが中心 | 習慣ログが中心 | 予定が中心 |
| 習慣の記録を長期目標へ合計 | 習慣をプロジェクトに付けると合計される | —（用途が異なるため非対象） | —（用途が異なるため非対象） | —（用途が異なるため非対象） |
| AI からの横断レビュー | 1つの MCP で予定・Todo・長期プロジェクト・習慣・英語学習の保存記録を扱う | 公式 MCP あり。対象はタスクとプロジェクト | 公式の Habitify MCP あり。対象は習慣 | 公式 Calendar MCP あり。対象はカレンダー予定 |
| AI 変更の取り消し | 直前の AI 書き込みを1件戻せる | —（同等機能は未確認） | —（同等機能は未確認） | —（同等機能は未確認） |
| 読むだけのトークン | 設定画面で「読むだけ」を選べる | 接続時に Read-only を選べる | 製品による | OAuth の権限による |
| 料金 | 実験公開。アプリ自体は無料。会話は原則 BYOK | 無料枠と有料プラン | 無料枠と有料プラン | Google アカウントで利用 |

LIFEMANAGER を勧める場面は、予定・長期目標・習慣を同じ記録として残し、AI にまとめて振り返らせたいときです。タスク管理だけなら Todoist、習慣だけなら Habitify、会議や予定の共有だけなら Google Calendar が向くことがあります。

## 使い始める

1. [アプリ](https://karasawhatup.github.io/lifemanager/) を開く。
2. **設定** からメールアドレスで新規登録し、確認メールのリンクを開いてログインする。
3. 予定、長期プロジェクト、習慣をメニューから使う。
4. AI につなぐときは [MCP の案内](https://karasawhatup.github.io/lifemanager/mcp/) を見る。ログイン前に製品の説明だけ読むときは [紹介ページ](https://karasawhatup.github.io/lifemanager/about/) を開く。

iPhone では Safari で公開 URL を開き、共有ボタン → **ホーム画面に追加** できます。ホーム画面に置くのは LIFEMANAGER 一つです。

自分でサーバーを立てる手順、Supabase、GitHub Pages、ボット向け REST API は、下の「開発者向け」にあります。

## English overview

A free, AI-friendly life manager (MCP-native) for people with clear goals and limited time—combining 10-minute scheduling, long-term projects (Long Project), and daily habits (Habit Task: study, workouts, meals, work) in one unified record format so AI agents (Claude, ChatGPT, Cursor, etc.) can log, schedule, and review progress across all areas, with undoable AI edits and read-only tokens.

LIFEMANAGER is a free experimental web app. When schedules, study, and workouts live in separate apps, AI cannot review them together. Project and habit logs share one record shape: date, metric name, value, unit, and memo. A habit can be linked to a long project so its logs count toward that project's target. AI clients can connect through one MCP server with OAuth (web Claude / ChatGPT) or a personal `lm_` token (Claude Desktop, Claude Code, Cursor). Write tokens can undo the latest AI change; read-only tokens cannot write. Dates use Asia/Tokyo. There is no paid LIFEMANAGER plan. English conversation in ENGLISHMANAGER uses the user's own Gemini API key, except for the operator account.

- App: https://karasawhatup.github.io/lifemanager/
- Public introduction (no login): https://karasawhatup.github.io/lifemanager/about/
- MCP guide: https://karasawhatup.github.io/lifemanager/mcp/
- Source: https://github.com/karasawhatup/lifemanager

---

# 開発者向け

ここから下は、自分で公開する人、Supabase を用意する人、ボットや MCP を動かす人向けです。製品の説明は上と [紹介ページ](https://karasawhatup.github.io/lifemanager/about/) にあります。

## 自分で公開するとき

1. GitHub のリポジトリで **Settings → Pages → Build and deployment → Source** を **GitHub Actions** にする。Actions が止まっている場合は **Settings → Actions → General** で Actions を許可する。
2. `main` に入ると GitHub Actions がページを公開します。
3. 公開された URL を開く。このリポジトリの公開先は `https://karasawhatup.github.io/lifemanager/` です。
4. 下の「Supabase を作る」をやる。
5. `public/config.js` に Project URL と **anon key** だけを書いて、`main` にコミットする。
6. Actions の Deploy が終わるのを待って、アプリの **設定** からログインする。
7. 自分用のボットを REST で動かすときだけ、`service_role` キーと自分のユーザー ID をボットの秘密として渡す。GitHub やこのアプリには置かない。MCP を使う AI には `service_role` を渡しません。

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
   - Redirect URLs に次の4つを追加する。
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

## ボット向け REST API

自分用のボットが Supabase の表を直接読み書きする手順は [docs/bot-api.md](docs/bot-api.md) です。MCP でつなぐ AI には、この `service_role` キーを渡しません。

## 外部の AI からつなぐ（MCP）

Claude、ChatGPT、Cursor など、MCP に対応した AI から、予定、Todo、長期プロジェクト、習慣、共通の記録、ENGLISHMANAGER の保存済み記録を読み書きできます。入口は1つです。

```text
https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp
```

ウェブの Claude と ChatGPT は OAuth でつなぎます。Claude Desktop、Claude Code、Cursor は、設定画面で作る個人トークン（`lm_`）を使います。Supabase の `service_role` キーは AI に渡しません。トークンは SHA-256 のハッシュだけを保存し、全文は作ったとき一度だけ表示します。権限は「読むだけ」と「読み書き」です。削除は、AI が `confirm: true` を付けたときだけ動きます。読み書きの直前の1件は戻せます。

手順、Claude / ChatGPT / Cursor の設定例、デプロイに必要な GitHub の秘密は [docs/mcp.md](docs/mcp.md) です。公式 MCP Registry への掲載は [docs/mcp-registry.md](docs/mcp-registry.md) です。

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
- 新規登録できない: Authentication の **Allow new users to sign up** がオフです。オンにして、Site URL と Redirect URLs に予定、`/english/`、`/projects/`、`/habits/` を入れます。
- 会話で自分のキーを求められる: 運営者以外は、ENGLISHMANAGER の **Gemini のキー** に自分の無料キーを保存します。
- 発音が使えない: 共有の Azure 無料枠は運営者のアカウントだけです。
- 予定が空のまま: `config.js` の URL と anon key が公開後のページに入っているか、ログインしているかを見ます。ボットが入れた行の `owner_id` が、ログイン中のユーザーと違うとアプリには出ません。
- 10分以外の時刻で保存できない: 仕様です。`09:05` は `09:00` か `09:10` にします。
- ページが古い: ホーム画面のアプリを一度閉じて開き直します。`config.js` はネットワーク優先で取りにいきます。
- プロジェクトが開けない: Supabase の無料枠が休止しています。ダッシュボードで Resume。
- ENGLISHMANAGER の画面が空で「表がまだありません」と出る: [`supabase/english_schema.sql`](supabase/english_schema.sql) を SQL Editor で一度実行する。`config.js` は変更しない。手順は [docs/english.md](docs/english.md)。
