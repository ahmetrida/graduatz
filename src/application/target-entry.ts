import { z } from "zod";
import { targetValue, type Goal as Target, type Offering } from "../domain/selection";
import { type ResultConfig } from "../domain/result/config";
import { selectedCourses } from "../domain/result/evaluate";
import { programmeKey, readSgpa, semesterPlan, type SemesterPlan } from "../domain/cgpa-plan";
import { verifyPlan, type Goal, type Request, type Values } from "../domain/target/plan";
import { currentScores, fieldSchema, passing, type CgpaHistory } from "./cgpa-entry";
import { estimate, initialEntry, restoreEntry, type Entry } from "./result-entry";

const target = z.strictObject({ type: z.enum(["SGPA", "CGPA"]), text: z.string().max(64) });
const draftSchema = z.strictObject({ target, fields: z.array(fieldSchema).max(5) });
const id = z.string().regex(/^[a-z0-9][a-z0-9._-]*$/i);
const appliedSchema = draftSchema.extend({
  seed: z.int().min(0).max(0xffffffff),
  generated: z.record(id, z.record(id, z.number())),
  choices: z.record(id, id),
});
const savedSchema = z.strictObject({
  version: z.literal(1), keys: z.array(z.string()).max(6), start: target, draft: draftSchema,
  applied: appliedSchema.nullable(), entry: z.unknown(),
  recovery: z.array(z.string()).max(100),
  recoverySgpa: z.number().refine(value => readSgpa(String(value)) === value).optional(),
});
export type Draft = z.infer<typeof draftSchema>;
export type TargetState = Omit<z.infer<typeof savedSchema>, "entry"> & { entry: Entry };

export function targetTerms(rows: Offering[], row: Offering, history: CgpaHistory, saved: unknown) {
  const preferred = history.tracks[programmeKey(row)];
  // A Result transfer can identify an earlier revision without writing to CGPA.
  // On reload only a still-current hash can recover that choice.
  const keys = z.object({ keys: z.array(z.string()).max(6) }).safeParse(saved);
  const previous = keys.success && rows.find(r => r.homepage.planning?.track &&
    programmeKey(r) === programmeKey(row) && r.homepage.resultHash === keys.data.keys[r.homepage.semesterId.ordinal - 1]);
  return semesterPlan(rows, row, preferred ?? (previous ? previous.homepage.resultHash : undefined));
}

export function readGoal(row: Offering, plan: SemesterPlan, draft: Draft): Goal | null {
  const { type } = draft.target;
  const value = targetValue(row, draft.target);
  const terms = plan.terms.slice(0, plan.end - 1);
  if (draft.fields.length !== terms.length || value === undefined) return null;
  const previous = type === "SGPA" ? [] : currentScores(terms, draft.fields);
  if (!previous || previous.some(t => t.projected || t.origin === "default")) return null;
  return { type, value, previous, semester: plan.end, weight: plan.terms[plan.end - 1]!.weight };
}

function sameTarget(a: Target, b: Target) {
  return a.type === b.type && readSgpa(a.text) === readSgpa(b.text);
}

export function pending({ applied, draft }: TargetState) {
  return !!applied && (!sameTarget(applied.target, draft.target) || draft.fields.some((field, i) =>
    readSgpa(field.text) !== readSgpa(applied.fields[i]!.text)));
}

// A saved plan may have since been edited or switched to another elective.
// Validate the original generation separately from today's editable marks.
function validGeneration(config: ResultConfig, row: Offering, plan: SemesterPlan, applied: z.infer<typeof appliedSchema>) {
  const goal = readGoal(row, plan, applied);
  const qualifiers = Object.fromEntries(config.qualifiers.map(q => [q.id, true]));
  return goal && verifyPlan({ config, goal, seed: applied.seed, choices: applied.choices, qualifiers, locks: {} }, applied.generated);
}

export function startTarget(config: ResultConfig, row: Offering, plan: SemesterPlan, start: Target,
  history: CgpaHistory, raw?: unknown, recovery?: Entry) {
  const keys = plan.terms.slice(0, plan.end).map(t => t.key);
  const parsed = savedSchema.safeParse(raw);
  if (parsed.success) {
    const saved = parsed.data;
    const { entry, outdated } = restoreEntry(config, saved.entry);
    const matches = (d: Draft) => d.fields.length === plan.end - 1 &&
      (plan.end > 1 || d.target.type === "SGPA") &&
      d.fields.every(f => f.origin !== "default" || (!f.locked && f.text === ""));
    if (!outdated && saved.entry && config.qualifiers.every(q => typeof entry.qualifiers[q.id] === "boolean") &&
        keys.length === saved.keys.length && keys.every((key, i) => saved.keys[i] === key) &&
        matches(saved.draft) && (!saved.applied || (matches(saved.applied) && validGeneration(config, row, plan, saved.applied)))) {
      const draft = sameTarget(start, saved.start) ? saved.draft : { ...saved.draft, target: start };
      return { state: { ...saved, start, entry, draft }, outdated: false };
    }
  }
  const fields = plan.terms.slice(0, plan.end - 1).map(t => {
    const field = history.values[t.key];
    // An untouched CGPA preset is not evidence of a completed semester.
    if (!field || field.origin === "default") return { ...passing(t), text: "" };
    const value = readSgpa(field.text);
    return value === null ? field : { ...field, text: value.toFixed(2) };
  });
  const entry = recovery ?? initialEntry(config);
  const original = recovery && estimate(config, recovery);
  const state: TargetState = {
    version: 1, keys, start, draft: { target: start, fields }, entry,
    recovery: original?.status === "fail" ? [...original.failedIds, ...original.failedQualifiers] : [], applied: null,
    ...(original?.status === "fail" && original.sgpa !== null && { recoverySgpa: original.sgpa }),
  };
  return { state, outdated: raw !== undefined };
}

export function constraints(config: ResultConfig, entry: Entry) {
  const { choices, qualifiers } = entry;
  const locks: Values = {};
  for (const c of selectedCourses(config, choices)) {
    if (!c) continue;
    for (const [id, field] of Object.entries(entry.marks[c.id]!)) {
      if (field.locked) (locks[c.id] ??= {})[id] = field.last;
    }
  }
  return { choices, qualifiers, locks };
}

export function makeRequest(config: ResultConfig, goal: Goal, state: TargetState, seed: number): Request {
  const { entry, applied } = state;
  const avoid: Values = {};
  if (applied) for (const c of selectedCourses(config, entry.choices)) {
    if (c) avoid[c.id] = Object.fromEntries(Object.entries(entry.marks[c.id]!).map(([id, field]) => [id, field.last]));
  }
  return { config, goal, ...constraints(config, entry), seed, ...(applied && { avoid }) };
}

// Recheck the response against the original request on this side of the
// worker boundary. Do not replace inactive alternatives or any locked field.
export function applyVerified(state: TargetState, request: Request, values: Values): TargetState | null {
  if (!verifyPlan(request, values)) return null;
  const marks = { ...state.entry.marks };
  for (const [id, parts] of Object.entries(values)) {
    const fields = { ...marks[id] };
    for (const [part, value] of Object.entries(parts)) {
      if (!fields[part]?.locked) fields[part] = { text: String(value), last: value, status: "valid", locked: false };
    }
    marks[id] = fields;
  }
  return { ...state, start: state.draft.target,
    applied: { ...state.draft, seed: request.seed, generated: values, choices: request.choices },
    entry: { ...state.entry, preset: false, marks } };
}
