import { readSgpa, type SemesterPlan } from "../domain/cgpa-plan";
import type { SemesterResult } from "../domain/result/evaluate";
import type { Offering } from "../domain/selection";
import { fromResult, rememberTrack, type CgpaHistory, type SgpaField } from "./cgpa-entry";
import { type Entry } from "./result-entry";
import type { TargetState } from "./target-entry";

export type TargetStart = { row: Offering; history: CgpaHistory; recovery?: Entry };
export type TargetOutput = {
  feature: "Result" | "CGPA"; row: Offering; result: SemesterResult; plan: SemesterPlan; state: TargetState;
};

export function toResult(entry: Entry): Entry {
  // Only locks chosen by the student travel with the estimate.
  return { ...entry, preset: false, fromTarget: true };
}

// A planning scenario cannot clear a known failure. As with a manual CGPA
// edit, returning to its original SGPA must bring back the failed outcome.
function keepFailure(field: SgpaField, old?: SgpaField, recovery?: number): SgpaField {
  if (field.origin === "result-fail" || field.failedImport !== undefined) return field;
  const failedImport = recovery ?? old?.failedImport ?? (old?.origin === "result-fail" ? old.last : undefined);
  if (failedImport === undefined) return field;
  const failedSource = recovery !== undefined ? "Result" : old?.failedSource ?? old?.source ?? "Result";
  return { ...field, failedImport, failedSource, origin: readSgpa(field.text) === failedImport ? "result-fail" : "manual" };
}

export function toCgpa(rows: Offering[], history: CgpaHistory, output: TargetOutput) {
  const { row, result, state, plan } = output;
  const current = fromResult(history, row, result);
  if (!current || !state.applied) return null;
  const key = row.homepage.resultHash!;
  const { values } = current.history;
  let destination = current.history;
  let confirm = current.confirm;
  values[key] = keepFailure({ ...values[key]!, source: "Target" }, history.values[key], state.recoverySgpa);
  for (const [i, term] of plan.terms.slice(0, plan.end - 1).entries()) {
    const old = values[term.key];
    const field = state.applied.fields[i]!;
    const revision = rows.find(r => r.homepage.planning?.track && r.homepage.resultHash === term.key);
    if (revision) destination = rememberTrack(destination, revision);
    if (field.origin !== "default" && readSgpa(field.text) !== null) {
      if (old && (old.locked || old.origin !== "default") &&
          (old.text !== field.text || old.origin !== field.origin || old.locked !== field.locked)) confirm = true;
      values[term.key] = keepFailure(field, old);
    } else if (!old || old.origin === "default") {
      if (old?.locked) confirm = true;
      values[term.key] = { text: "", last: 0, origin: "default", locked: false, awaiting: true };
    }
  }
  return { confirm, history: destination };
}
