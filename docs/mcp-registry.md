# MCP Registry と Smithery への掲載

公式の Model Context Protocol Registry に、LIFEMANAGER のリモート MCP を載せるための文面と手順です。接続の仕方は [mcp.md](mcp.md) です。

名前は `io.github.karasawhatup/lifemanager` です。GitHub の `karasawhatup` でログインしたときだけ、この名前で公開できます。

接続先:

```text
https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp
```

ウェブの Claude / ChatGPT は OAuth、Claude Desktop / Claude Code / Cursor は設定画面の個人トークン（`lm_`）です。`server.json` の `Authorization` ヘッダーは任意です。OAuth のクライアントは、ヘッダーを付けずにログインできます。

## 公式 MCP Registry に貼る文面

Registry の `description` は **100文字まで** です。リポジトリ直下の [`server.json`](../server.json) が、この制限に合わせた公式メタデータです。

| 項目 | 値 |
| --- | --- |
| Title | `LIFEMANAGER` |
| Short description（Registry の description） | `Plan schedules, tasks, long-term projects, and daily habits with AI.` |
| Name | `io.github.karasawhatup/lifemanager` |
| Version | `1.0.0` |
| Website | `https://karasawhatup.github.io/lifemanager/mcp/` |
| Transport | `streamable-http` |

### Short description（英語・Registry 用、100文字以内）

```text
Plan schedules, tasks, long-term projects, and daily habits with AI.
```

### Short description（日本語）

```text
予定、タスク、長期プロジェクト、毎日の習慣を、AI がまとめて扱うライフマネージャー。
```

### Long description（英語）

```text
LIFEMANAGER is a free, AI-friendly life manager for people with clear goals and limited time. One remote MCP server lets Claude, ChatGPT, Cursor, and other MCP clients plan a 10-minute daily schedule, manage todos, track long-term projects, and log daily habits such as study, workouts, meals, and work.

Call get_schedule_plan to plan a day, list_todos for tasks, list_long_projects for long-term goals, list_habits for repeating habits, log_life_entries to record study/workouts/meals/work, and list_life_entries to review progress across areas. undo_last_change reverts the latest AI edit. ENGLISHMANAGER tools are only for English study records; they do not start a conversation or score pronunciation.

Auth: OAuth for web Claude and ChatGPT, or a personal Bearer token (lm_...) from the app settings. Read-only and read-write tokens are available. Dates use Asia/Tokyo.
```

### Long description（日本語）

```text
LIFEMANAGER は、限られた時間で目標を達成したい人のための、AI が管理しやすいライフマネージャーです。1つのリモート MCP で、Claude、ChatGPT、Cursor などが、10分単位の予定、Todo、長期プロジェクト、習慣（学習、筋トレ、食事、バイト）を読み書きできます。

予定を組むときは get_schedule_plan、タスクは list_todos、長期目標は list_long_projects、くり返す習慣は list_habits、学習・筋トレ・食事・仕事の記録は log_life_entries、領域をまたぐ振り返りは list_life_entries、直前の AI 編集の取り消しは undo_last_change を使います。ENGLISHMANAGER のツールは英語学習の記録専用で、会話の開始や発音採点はしません。

認証は、ウェブの Claude / ChatGPT が OAuth、それ以外はアプリ設定の個人トークン（lm_...）です。読むだけと読み書きを選べます。日付は Asia/Tokyo です。
```

### Tags / categories

Registry 本体にタグ欄はありません。Smithery や GitHub に同じ語を使います。

```text
productivity, schedule, calendar, tasks, todos, habits, goals, projects, life-manager, mcp, ai, oauth
```

GitHub の Topics には、上に加えて次を足します。

```text
mcp-server, claude, chatgpt, cursor
```

## Smithery に貼る文面

Smithery（https://smithery.ai/）は 2026年10月31日に接続サービス、アカウント、CLI、公開ページを止めました。いまは Arcade 配下の公開ディレクトリで、確認できた範囲では新しいサーバーを自分で登録する画面も CLI もありません（`https://smithery.ai/new` と旧ドキュメントは 404）。掲載を頼む場合は、次の文面をそのまま渡します。接続は Smithery の旧 URL ではなく、上の公式 MCP URL を使います。

| 項目 | 値 |
| --- | --- |
| Title | `LIFEMANAGER` |
| Short description | `Plan schedules, tasks, long-term projects, and daily habits with AI.` |
| MCP URL | `https://oynfsgxgpsotvbqbpksl.supabase.co/functions/v1/mcp` |
| Homepage | `https://karasawhatup.github.io/lifemanager/` |
| Source | `https://github.com/karasawhatup/lifemanager` |
| Auth | OAuth または Bearer `lm_` トークン |
| Categories | Productivity, Calendar, Tasks, Habits |

Long description は、上の英語・日本語を使います。

## GitHub リポジトリ

いま GitHub の Description と Topics は空です。掲載の前に、リポジトリの **About** で次を設定します。

**Description**

```text
AI-friendly life manager for 10-minute schedules, long-term projects, and daily habits. Remote MCP for Claude, ChatGPT, and Cursor.
```

**Website**

```text
https://karasawhatup.github.io/lifemanager/
```

**Topics**

```text
mcp
mcp-server
productivity
schedule
tasks
habits
life-manager
claude
chatgpt
cursor
oauth
```

## XOLDA がマージ後にやること

ツール説明の変更は、Supabase の MCP 関数を再デプロイしないと AI からは見えません。`main` に `supabase/functions/_shared/mcp/` の変更が入ると、秘密があれば [Deploy MCP function](../.github/workflows/mcp-function.yml) が動きます。動かない、または秘密が空でスキップされたときは、**Actions → Deploy MCP function → Run workflow** を `main` で実行します。手順の詳細は [mcp.md](mcp.md) です。

Registry への公開は、関数の再デプロイが終わってからにします。古い説明のまま載せないためです。

### 1. GitHub の About を更新する

上の Description、Website、Topics を入れる。

### 2. 公式 MCP Registry に公開する

手元のターミナルで、このリポジトリのルートに移動してから:

```bash
# mcp-publisher を入れる（Linux の例。macOS は同じ配布物か brew install mcp-publisher）
curl -L "https://github.com/modelcontextprotocol/registry/releases/latest/download/mcp-publisher_$(uname -s | tr '[:upper:]' '[:lower:]')_$(uname -m | sed 's/x86_64/amd64/;s/aarch64/arm64/').tar.gz" | tar xz mcp-publisher
sudo mv mcp-publisher /usr/local/bin/

mcp-publisher validate
mcp-publisher login github
```

`login github` は https://github.com/login/device を開き、表示されたコードを入れて、GitHub アカウント `karasawhatup` で許可します。個人アカウントなので、対話ログインで `io.github.karasawhatup/lifemanager` を公開できます。

```bash
mcp-publisher publish
```

確認:

```bash
curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.karasawhatup/lifemanager"
```

`server.json` の `description` を変えたら、`version` を上げてからもう一度 `publish` します。同じ version の再公開はできません。

### 3. Smithery

新しい掲載の公式手順は、2026年12月時点ではありません。必要なら Smithery / Arcade に、このファイルの Smithery 用文面と公式 MCP URL を送って、ディレクトリへの追加を依頼します。自分で CLI から公開する手順は使いません。

### 4. 動作の目安

Claude か ChatGPT で「今日の予定を組んで」「今週の勉強と筋トレを振り返って」「さっきの変更を戻して」と頼み、`get_schedule_plan`、`list_life_entries`、`undo_last_change` が選ばれるかを見ます。英語の課題を一般の Todo と取り違えていないかも見ます。
