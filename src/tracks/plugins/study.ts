import { describeEntries, studyEntries } from "../../../supabase/functions/_shared/mcp/tracks-logic";
import { todayTokyo } from "../../time";
import { areaField, dateField, numberField, textField } from "../kit";
import { sameTag, type RecordPlugin } from "./resolve";

/** 学習の入力。記録は科目・分数・内容・振り返りの共通の行になる。 */
export const studyPlugin: RecordPlugin = {
  id: "study",
  name: "学習",
  appliesTo(target) {
    return target.preset === "study" || sameTag(target.tags, "学習") || sameTag(target.tags, "study");
  },
  createState() {
    return {};
  },
  renderInput() {
    return `${dateField("study-date", "日付", todayTokyo())}
      ${textField("study-subject", "科目", "")}
      ${numberField("study-minutes", "分数", "", { min: 1, max: 1000, step: "1" })}
      ${areaField("study-what", "やったこと", "", 2)}
      ${areaField("study-reflection", "振り返り", "", 2)}
      <p class="hint">科目が指標名、分数が数値、単位は分です。振り返りは別の行になります。</p>`;
  },
  toEntries(_state, read) {
    const minutes = Number(read("study-minutes"));
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1000) return { error: "分数を入れてください" };
    return {
      entries: studyEntries({
        date: read("study-date"),
        subject: read("study-subject"),
        minutes,
        what: read("study-what"),
        reflection: read("study-reflection"),
        groupKey: crypto.randomUUID(),
      }),
    };
  },
  summarize(rows) {
    return describeEntries(rows);
  },
};
