# 記録のプラグイン

長期プロジェクトと習慣の本体は、日付・指標名・数値・単位・メモだけを扱います。学習や筋トレのような専用の入力は、プラグインです。プラグインが無いとき、または選んだプラグインが対象外のときは、ふつうの記録に戻ります。

プラグインは表を足しません。返す行は、本体が `life_logs` に書くのと同じ形です。MCP の `list_life_entries` も、この形のままです。

## 登録は1か所

[`src/tracks/plugins/registry.ts`](../src/tracks/plugins/registry.ts) の配列だけに足します。本体の `src/habits/ui.ts` と `src/projects/ui.ts` は触りません。

```ts
import { examPlugin } from "./exam";

export const recordPlugins: readonly RecordPlugin[] = [studyPlugin, workoutPlugin, examPlugin];
```

## プラグインがやること

型は [`src/tracks/plugins/resolve.ts`](../src/tracks/plugins/resolve.ts) の `RecordPlugin` です。

| 項目 | 意味 |
| --- | --- |
| `id` | 英小文字、数字、ハイフン。習慣やプロジェクトの `view_id` に保存される |
| `name` | 画面に出る名前 |
| `appliesTo` | その習慣やプロジェクトに出せるか。`preset` か `tags` で決める |
| `createState` | 入力を開いたときの手元の状態 |
| `renderInput` | 入力欄の HTML |
| `onAction` | セットを足すなど、入力の中のボタン。扱わない操作は `null` |
| `toEntries` | フォームを共通の行に変換する。ここ以外で保存しない |
| `summarize` | 記録のまとめ。`null` なら本体のふつうの表示 |

利用者は、習慣かプロジェクトの「記録の画面」でプラグインか「ふつうの記録」を選びます。ふつうの記録は常に選べます。

`view_id` が空、登録に無い、`appliesTo` が偽なら、本体はふつうの記録を出します。

## 最小の例

試験勉強用の入力です。タグが「試験」の習慣かプロジェクトにだけ出ます。点数を1行として残します。

`src/tracks/plugins/exam.ts`:

```ts
import { todayTokyo } from "../../time";
import { dateField, numberField, textField } from "../kit";
import { sameTag, type RecordPlugin } from "./resolve";

export const examPlugin: RecordPlugin = {
  id: "exam",
  name: "試験",
  appliesTo(target) {
    return sameTag(target.tags, "試験");
  },
  createState() {
    return {};
  },
  renderInput() {
    return `${dateField("exam-date", "日付", todayTokyo())}
      ${textField("exam-name", "科目", "")}
      ${numberField("exam-score", "点数", "", { min: 0, max: 100 })}`;
  },
  toEntries(_state, read) {
    const name = read("exam-name").trim();
    const score = Number(read("exam-score"));
    if (!name) return { error: "科目を入れてください" };
    if (!Number.isFinite(score)) return { error: "点数を入れてください" };
    return {
      entries: [
        {
          logged_on: read("exam-date"),
          metric_name: name,
          value: score,
          unit: "点",
          memo: null,
          group_key: null,
        },
      ],
    };
  },
};
```

登録したあと、習慣のタグに「試験」と書き、記録の画面で「試験」を選びます。選ばなければ、ふつうの記録のままです。

食事やバイトも、同じ手順で足せます。本体に種類ごとの分岐は書きません。
