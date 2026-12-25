# 外部の AI からつなぐ

Claude、ChatGPT、Cursor、そのほか MCP に対応した AI から、LIFEMANAGER の予定、Todo、長期プロジェクト、習慣、共通の記録、ENGLISHMANAGER の保存済み記録を読み書きします。サーバーは1つです。会話の生成と発音の採点はしません。保存してある会話と発音だけ読めます。

時刻の基準は **Asia/Tokyo** です。

接続先:

```text
https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp
```

AI に渡す秘密は、設定画面で作る個人トークンだけです。Supabase の `service_role` キーは、AI にも GitHub にも置きません。関数の中だけで使います。

公式 MCP Registry への掲載文面と手順は [mcp-registry.md](mcp-registry.md) です。

## マージしたあとにやること

1. この変更を `main` にマージする。GitHub Pages が許可画面を公開します。MCP の公開は別のワークフローです。両方終わるまで、OAuth のログインは使えません。
2. [Supabase](https://supabase.com) で、いま使っているプロジェクトを開く。
3. **SQL Editor** → **New query**。
4. [`supabase/mcp_tokens.sql`](../supabase/mcp_tokens.sql) を開き、中身を**全部**貼り付けて **Run**。
5. もう一度 Run しても、作ったトークンは消えません。予定や英語の表も変わりません。
6. GitHub のリポジトリで **Settings → Secrets and variables → Actions → New repository secret**。

| 名前 | 中身 | 必須 |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | [アクセストークン](https://supabase.com/dashboard/account/tokens) で作ったもの | 必須 |
| `SUPABASE_PROJECT_REF` | Project Settings → General の Reference ID。`oynfsgxgpsotvbqbpksl` | 空ならこの ID を使います |

スピーキング用に同じ秘密がすでにあるなら、作り直さなくてよいです。`service_role` は入れません。

7. **Actions** → **Deploy MCP function** → **Run workflow** → `main`。緑ならデプロイできています。秘密が空だと、デプロイせずに終わります。秘密を入れてから、もう一度実行します。`main` に関数の変更が入ったときも、秘密があれば同じワークフローが動きます。
8. ブラウザで次を開く。GitHub Pages の日本語の説明へ移れば、関数は届いています。説明ページは `https://karasawhatup.github.io/lifemanager/mcp/` です。

```text
https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp
```

9. アプリの **設定** にログインする。**トークンを作る**。名前（例: Claude）と、権限（読むだけ / 読み書き）を選ぶ。
10. 出た `lm_` で始まる文字列を、その AI の設定に貼る。この画面を離れると、全文はもう出ません。漏れたと思ったら **取り消す**。

ワークフローは [`.github/workflows/mcp-function.yml`](../.github/workflows/mcp-function.yml) です。Supabase CLI は 3 系で、`--yes` と `--remote=` を付けます。ページ公開のワークフローとは別です。

## トークン

- 設定画面が乱数を作り、SHA-256 の16進だけを Supabase に保存します。生のトークンはデータベースに残りません。
- **読むだけ** は参照だけです。追加・更新・削除は拒否します。
- **読み書き** は追加と更新と削除ができます。削除は `confirm` が `true` のときだけです。
- 1分に60回を超えると、少し待ちます。
- Claude や ChatGPT のログイン画面（OAuth）からつなぐと、同じ表に「外部接続」として残ります。設定画面から取り消せます。
- 追加した予定や Todo は `source=app`、`created_by=mcp` です。朝の組み直しで、自分で入れた予定と同じく残ります。

## Claude Desktop

リモート接続が簡単です。`service_role` は不要です。

設定ファイル（macOS は `~/Library/Application Support/Claude/claude_desktop_config.json`）:

```json
{
  "mcpServers": {
    "lifemanager": {
      "url": "https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp",
      "headers": {
        "Authorization": "Bearer lm_ここにトークン"
      }
    }
  }
}
```

Claude を開き直して、コネクタに LIFEMANAGER が出ることを確認します。

このリポジトリを手元で動かす場合だけ、stdio も使えます。Node.js 22 が必要です。リモートの方が安全です。手元のファイルに `service_role` を置くと、その PC の AI がファイルを読めることがあります。

`lifemanager/.env.mcp`（Git には入りません）:

```text
SUPABASE_URL=https://oynfsgxgpsotvbqbpksl.supabase.co
SUPABASE_SERVICE_ROLE_KEY=サービスロールの鍵。AIのチャットには貼らない
LIFEMANAGER_MCP_TOKEN=lm_設定画面のトークン
```

```json
{
  "mcpServers": {
    "lifemanager": {
      "command": "npm",
      "args": ["run", "mcp"],
      "cwd": "/手元の/lifemanager"
    }
  }
}
```

## claude.ai（ブラウザ）

**Customize → Connectors → Add custom connector**。名前は LIFEMANAGER。URL は上の接続先です。

1. **Request headers** が見える場合: Authentication は **No sign in**。ヘッダー名 `Authorization`、値は `Bearer lm_トークン`。
2. ヘッダー欄が無い場合: **OAuth** のまま進む。ブラウザが `https://karasawhatup.github.io/lifemanager/mcp/authorize/` の許可画面を開く。LIFEMANAGER と同じメールアドレスとパスワードで入り、権限を選ぶ。作られたトークンは、アプリの設定に「外部接続」と出ます。

組織のプランでヘッダー欄が無いことがあります。そのときは OAuth です。

## ChatGPT

ウェブの ChatGPT で、開発者モード（Developer mode）をオンにします。**Plugins → Add custom MCP server**（表示は「カスタム MCP」のことがあります）。

- 名前: LIFEMANAGER
- Server URL: 上の接続先
- 認証: **OAuth**

作成したあと、会話で接続すると `https://karasawhatup.github.io/lifemanager/mcp/authorize/` のログイン画面が開きます。LIFEMANAGER と同じメールアドレスとパスワードです。権限は「読むだけ」か「読み書き」を選びます。ChatGPT は固定の Bearer ヘッダーを付けられないので、このログインを使います。

取り消すときは、アプリの設定でその行の **取り消す** を押します。

## Cursor

Cursor の MCP 設定（`~/.cursor/mcp.json` か、Settings → MCP）:

```json
{
  "mcpServers": {
    "lifemanager": {
      "url": "https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp",
      "headers": {
        "Authorization": "Bearer lm_ここにトークン"
      }
    }
  }
}
```

## ツール

名前は英語、説明は日本語と英語です。日付は東京の `YYYY-MM-DD` です。

予定・Todo・やりたいこと・起床就寝・移動は、一覧、1件、追加、更新、完了（あるものだけ）、削除です。削除には `confirm: true` が必要です。

長期プロジェクトと習慣の記録は、ドメインごとのツールに分けません。どの種類も `life_logs` の同じ形です。1行は `date`、`metric_name`、`value`、`unit`、`memo` です。学習は科目と分数、筋トレの1セットは回数と重量の2行、食事は食べたものと kcal、バイトは内容と分、です。振り返りは `metric_name` が「振り返り」で、数値は空です。チェックインは「チェックイン」、`value` が 1、`unit` が「回」です。`list_life_entries` は、期間を指定すると種類をまたいでこの形で返します。

習慣の `preset` は画面の初期値だけです。`project_id` を付けると、その習慣の記録が長期プロジェクトの目標に合計されます。記録の行には `habit_id` か `project_id` のどちらか一方を付けます。複数行を一度に足したときは、`undo_last_change` が末尾の1行だけ戻します。読むだけのトークンでは、追加も更新も削除も戻せません。

このツールを使う前に、[`supabase/life_tracks.sql`](../supabase/life_tracks.sql) を SQL Editor で一度 Run します。表が無いと、ツールは「表がまだありません」と返します。スキルツリーの深い枝と前提には、続けて [`supabase/project_skill_tree.sql`](../supabase/project_skill_tree.sql) を Run します。習慣の内容と目標時間には、続けて [`supabase/habit_schedule.sql`](../supabase/habit_schedule.sql) を Run します。1日に掛ける時間には、続けて [`supabase/habit_daily_minutes.sql`](../supabase/habit_daily_minutes.sql) を Run します。`get_long_project` は目標、達成期間、合計時間、スキルツリーも返します。`get_habit` は内容、曜日、毎日かどうか、日ごとまたは週ごとの目標時間、1日に掛ける時間、連続日数、合計時間、日付ごとの時間も返します。時間は `log_project_time` か `log_habit_time` で時間と分を渡すか、`log_life_entries` で `metric_name` を「作業時間」、`unit` を「分」にします。

予定を組むときは、先に `get_schedule_plan` を呼びます。日付か、最大7日の期間を渡します。その日の習慣（内容、1日に掛ける時間、目標、今日と今週の記録、残り）、長期プロジェクト（目標、期限、合計時間、進行中と解放の節目）、既存の予定、Todo、起床就寝、移動、BOTが読む内容、空き時間がまとまって返ります。プロンプト `plan_schedule` も同じ案内です。列がまだ無いときは、日ごとの目標があればその分数を1日の長さとして使います。

設定の項目を `get_settings` で返すには、[`supabase/bot_read_items.sql`](../supabase/bot_read_items.sql) も一度 Run します。表がまだ無いときは、`settings` の数字だけを返します。項目の追加・変更・削除はアプリの設定から行います。`get_settings` では変えません。

学習や筋トレの入力は画面のプラグインです。MCP の記録は、プラグインがあっても同じ形のままです。`list_life_entries` の1行は `date`、`metric_name`、`value`、`unit`、`memo` です。習慣とプロジェクトの `view_id` は、どの入力画面を開くかだけで、記録の列ではありません。空ならふつうの記録です。

| グループ | ツール |
| --- | --- |
| Todo | `list_todos` `get_todo` `create_todo` `update_todo` `complete_todo` `delete_todo` |
| 予定 | `list_schedule_blocks`（日付が必須）`get_schedule_block` `create_schedule_block` `update_schedule_block` `complete_schedule_block` `delete_schedule_block` `get_schedule_plan`（習慣と長期プロジェクトを含む見取り図） |
| やりたいこと | `list_wishes` `get_wish` `create_wish` `update_wish` `complete_wish` `delete_wish` |
| 長期プロジェクト | `list_long_projects` `get_long_project` `create_long_project` `update_long_project` `delete_long_project` |
| 節目 | `list_milestones` `create_milestone` `update_milestone` `delete_milestone` `log_project_time` |
| 習慣 | `list_habits` `get_habit` `create_habit` `update_habit` `delete_habit` `log_habit_time`（`daily_minutes` は1日に掛ける時間） |
| 記録 | `list_life_entries` `log_life_entries` `update_life_entry` `delete_life_entry` |
| 起床・就寝 | `list_wake_sleep` `get_wake_sleep` `log_wake_sleep` `update_wake_sleep` `delete_wake_sleep` |
| 変更要望 | `list_change_requests` `get_change_request` `reply_change_request` |
| 移動 | `list_travel_times` `get_travel_time` `create_travel_time` `update_travel_time` `delete_travel_time` |
| 設定 | `get_settings`（読むだけ。`settings` の数字と、アプリで設定した `bot_read_items`） |
| 表現 | `add_expression` `search_expressions` `get_expression` `delete_expression` |
| 教材 | `log_study_resource` `list_study_resources` `get_study_resource` `delete_study_resource` |
| 質問 | `log_grammar_question` `list_grammar_questions` `get_grammar_question` `answer_grammar_question` |
| 作文 | `submit_composition` `list_compositions` `get_composition` `correct_composition` |
| 課題 | `create_assignment` `list_assignments` `get_assignment` `submit_assignment` `review_assignment` |
| まとめ | `study_log_summary` |
| 会話・発音 | `list_speaking_sessions` `get_speaking_session` `list_pronunciation_attempts` `get_pronunciation_attempt` |

英語の役割は、アプリの仕様と同じです。`app` は本人、`tutor` はチューター、`writer` はライター、`researcher` はリサーチャーです。質問の回答は `status` と `answer` と `answered_by` を一度に書きます。作文の添削は `corrected_text` と `explanation`（日本語）と `corrected_by` を一度に書きます。課題のフィードバックも同じです。

予定の時刻は10分単位です。終了だけ `24:00` を使えます。

## 動作確認

手元のデータベースにはつなぎません。トークンの照合、ツール一覧、削除の確認フラグ、読み取り専用、英語の回答と添削、OAuth の PKCE、大きすぎる本文を、メモリ上の表で試しています。

```bash
npm test
```

`npm test` は、`initialize`、`tools/list`、`tools/call`、`confirm` が無い削除、読むだけのトークン、認可コードをトークンに交換したあと生のトークンも service_role も残らないこと、直前の書き込みを戻すこと、一日の回数の上限、長期プロジェクトと習慣の共通の記録、を見ます。

OAuth の発見用 URL は次です。

```text
https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp/.well-known/openid-configuration
```

認可の入口は MCP の `/oauth/authorize` のままです。ブラウザで開くと、GitHub Pages の許可画面へ移ります。Supabase の Edge Function は `*.supabase.co` で HTML を `text/plain` に書き換えるので、ログイン画面は関数から直接返しません。メールとパスワードは、許可画面から `/oauth/authorize` へ送ります。成功すると、Claude や ChatGPT の `redirect_uri` へ認可コードが戻ります。

## 回数と、直前の変更を戻す

実験公開の SQL [`supabase/public_release.sql`](../supabase/public_release.sql) を Run したあと、MCP は1分に60回まで、加えて日本時間で1日300回までです。読むだけも読み書きも、同じ一日の回数です。超えると、日付が変わってからもう一度呼ぶように返します。

読み書きトークンの追加・更新・削除は、1件ずつ記録します。直前の1件は `undo_last_change` で戻します。引数はありません。読むだけのトークンでは呼べません。アプリの設定にある **直前の AI の変更を戻す** も、同じ記録を1件戻します。

## 困ったとき

- 設定に「表がまだありません」と出る: `mcp_tokens.sql` がまだです。
- AI が 401 になる: トークンの先頭が `lm_` か、取り消していないか。`service_role` や anon key では入れません。
- 読むだけなのに書けない: 仕様です。読み書きのトークンを別に作ります。
- 削除されない: `confirm` が `true` でないと消しません。
- デプロイがスキップされた: `SUPABASE_ACCESS_TOKEN` が Actions の秘密にありません。入れてから **Run workflow**。
- ページが古い: MCP はページの中には入りません。アプリの設定を開き直します。
- OAuth の画面が文字化けする、または HTML のソースが見える: GitHub Pages と MCP 関数の両方を、同じ変更のあとで公開し直します。許可画面は `https://karasawhatup.github.io/lifemanager/mcp/authorize/` です。
- 許可画面が 404: `main` の GitHub Pages の Deploy がまだです。
