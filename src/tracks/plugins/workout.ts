import { describeEntries, workoutEntries } from "../../../supabase/functions/_shared/mcp/tracks-logic";
import { todayTokyo } from "../../time";
import { areaField, dateField, numberField, textField } from "../kit";
import { sameTag, type PluginRead, type RecordPlugin } from "./resolve";

type SetDraft = { reps: string; weight: string };
type ExerciseDraft = { name: string; sets: SetDraft[] };
type WorkoutState = { date: string; note: string; exercises: ExerciseDraft[] };

function blank(): WorkoutState {
  return { date: todayTokyo(), note: "", exercises: [{ name: "", sets: [{ reps: "", weight: "" }] }] };
}

function capture(state: WorkoutState, read: PluginRead): WorkoutState {
  return {
    date: read("workout-date") || state.date,
    note: read("workout-note"),
    exercises: state.exercises.map((exercise, index) => ({
      name: read(`ex-${index}-name`),
      sets: exercise.sets.map((set, setIndex) => ({
        reps: read(`ex-${index}-set-${setIndex}-reps`) || set.reps,
        weight: read(`ex-${index}-set-${setIndex}-weight`),
      })),
    })),
  };
}

function render(state: WorkoutState): string {
  const exercises = state.exercises
    .map((exercise, index) => {
      const sets = exercise.sets
        .map(
          (set, setIndex) => `<div class="row-2">
            ${numberField(`ex-${index}-set-${setIndex}-reps`, `セット${setIndex + 1} 回数`, set.reps, { min: 1, max: 999, step: "1" })}
            ${numberField(`ex-${index}-set-${setIndex}-weight`, "重量 kg", set.weight, { min: 0, max: 500, step: "0.5" })}
          </div>`,
        )
        .join("");
      return `<div class="set-card">
        ${textField(`ex-${index}-name`, "種目", exercise.name)}
        ${sets}
        <button type="button" class="btn" data-action="add-set" data-index="${index}">セットを追加</button>
      </div>`;
    })
    .join("");
  return `${dateField("workout-date", "日付", state.date)}
    ${exercises}
    <button type="button" class="btn" data-action="add-exercise">種目を追加</button>
    ${areaField("workout-note", "メモ", state.note, 2)}
    <p class="hint">1セットが、回数と重量の2行になります。種目名が指標です。</p>`;
}

/** 筋トレの入力。セットは共通の行を複数返す。 */
export const workoutPlugin: RecordPlugin = {
  id: "workout",
  name: "筋トレ",
  appliesTo(target) {
    return target.preset === "workout" || sameTag(target.tags, "筋トレ") || sameTag(target.tags, "workout");
  },
  createState: blank,
  renderInput(state) {
    return render(state as WorkoutState);
  },
  onAction(action, dataset, state, read) {
    const current = capture(state as WorkoutState, read);
    if (action === "add-set") {
      const index = Number(dataset.index ?? "0");
      current.exercises[index]?.sets.push({ reps: "", weight: "" });
      return current;
    }
    if (action === "add-exercise") {
      current.exercises.push({ name: "", sets: [{ reps: "", weight: "" }] });
      return current;
    }
    return null;
  },
  toEntries(state, read) {
    const current = capture(state as WorkoutState, read);
    const exercises = current.exercises.map((exercise) => ({
      name: exercise.name,
      sets: exercise.sets
        .filter((set) => set.reps.trim() !== "")
        .map((set) => ({ reps: Number(set.reps), weight: set.weight.trim() === "" ? null : Number(set.weight) })),
    }));
    for (const exercise of exercises) {
      if (!exercise.name.trim()) continue;
      for (const set of exercise.sets) {
        if (!Number.isInteger(set.reps) || set.reps < 1) return { error: "回数は1以上の整数にしてください" };
        if (set.weight != null && (!Number.isFinite(set.weight) || set.weight < 0)) return { error: "重量を確認してください" };
      }
    }
    const entries = workoutEntries({ date: current.date, note: current.note, groupKey: crypto.randomUUID(), exercises });
    if (entries.length === 0) return { error: "種目と回数を入れてください" };
    return { entries };
  },
  summarize(rows) {
    return describeEntries(rows);
  },
};
