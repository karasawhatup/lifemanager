# ボットが予定を組むルールと REST API

自分用のボットが Supabase REST を直接読むとき用です。MCP を使う AI には、この `service_role` の手順は使いません。MCP の手順は [mcp.md](mcp.md) です。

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
