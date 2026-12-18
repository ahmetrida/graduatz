import { z } from "zod";
import { programmeKey, readSgpa, type Term } from "../domain/cgpa-plan";
import type { Scenario, SemesterScore } from "../domain/cgpa";
import type { SemesterResult } from "../domain/result/evaluate";
import type { Offering } from "../domain/selection";

const sgpaSchema = z.number().min(0).max(10).refine(n => readSgpa(String(n)) === n);
export const fieldSchema = z.strictObject({
  text: z.string().max(64),
  last: sgpaSchema,
  failedImport: sgpaSchema.optional(),
  failedSource: z.enum(["Result", "Target"]).optional(),
  source: z.literal("Target").optional(),
  awaiting: z.boolean().optional(),
  locked: z.boolean(),
  origin: z.enum(["default", "manual", "result-pass", "result-fail"]),
}).refine(field => !field.locked || readSgpa(field.text) !== null);
export type SgpaField = z.infer<typeof fieldSchema>;

export const historySchema = z.strictObject({
  values: z.record(z.string(), fieldSchema),
  presets: z.record(z.string(), z.boolean()),
  tracks: z.record(z.string(), z.string()),
});
export type CgpaHistory = z.infer<typeof historySchema>;
export const emptyHistory: CgpaHistory = { values: {}, presets: {}, tracks: {} };

// A result hash covers the configuration, curriculum, rules and complete course list.
export function presetKey(hash: string, mode: Scenario) {
  return typeof mode === "number" ? "forecast:" + mode + ":" + hash : hash;
}

export function compatibleHistory(rows: Offering[], saved: CgpaHistory = emptyHistory) {
  const keys = new Set<string>();
  const groups = new Map<string, string[]>();
  const history: CgpaHistory = { values: {}, presets: {}, tracks: {} };
  for (const row of rows) {
    const hash = row.homepage.resultHash;
    if (!hash || !row.homepage.planning) continue;
    keys.add(hash);
    const key = programmeKey(row);
    const ordinal = key + "/" + row.homepage.semesterId.ordinal;
    const group = groups.get(ordinal) ?? [];
    group.push(hash);
    groups.set(ordinal, group);
    if (saved.tracks[key] === hash && row.homepage.planning.track) history.tracks[key] = hash;
    for (const mode of ["estimate", 3, 4] as const) {
      if (mode === 4 && !row.homepage.planning.fourYear) continue;
      const id = presetKey(hash, mode);
      if (saved.presets[id] !== undefined) history.presets[id] = saved.presets[id];
    }
  }
  for (const group of groups.values()) if (group.length > 1) keys.add(group.sort().join("+"));
  for (const [id, value] of Object.entries(saved.values)) {
    const key = id.replace(/^(forecast|year4):/, "");
    if (keys.has(key)) history.values[id] = value;
  }
  return history;
}

export function rememberTrack(history: CgpaHistory, row: Offering) {
  const hash = row.homepage.resultHash;
  if (!hash || !row.homepage.planning?.track) return history;
  return { ...history, tracks: { ...history.tracks, [programmeKey(row)]: hash } };
}

export function fromResult(history: CgpaHistory, row: Offering, result: SemesterResult) {
  const id = row.homepage.resultHash;
  const policy = row.homepage.planning;
  if (!id || !policy || result.status === "incomplete" || result.sgpa === null ||
      result.ref.configurationId !== row.configurationId || result.ref.datasetRevision !== row.datasetRevision ||
      result.ref.regulationRevision !== row.regulationRevision || result.weight !== policy.weight ||
      readSgpa(String(result.sgpa)) === null) return null;
  const value: SgpaField = { text: result.sgpa.toFixed(2), last: result.sgpa,
    origin: result.status === "pass" ? "result-pass" : "result-fail", locked: false };
  const previous = history.values[id];
  return {
    confirm: !!previous && (previous.locked || previous.origin !== "default" || readSgpa(previous.text) !== policy.pass),
    history: {
      ...rememberTrack(history, row),
      values: { ...history.values, [id]: value },
      presets: { ...history.presets, [id]: false },
    },
  };
}

export function passing(term: Term): SgpaField {
  return { text: term.pass.toFixed(2), last: term.pass, origin: "default", locked: false };
}

export type Entry = { fields: SgpaField[]; preset: boolean };

export function needsPreset(terms: Term[], fields: SgpaField[]) {
  return fields.some((field, i) => !field.locked && readSgpa(field.text) !== terms[i]!.pass);
}

// Only advance the previous estimate when the entire active history is valid.
function rememberValid(fields: SgpaField[]) {
  if (fields.some(field => readSgpa(field.text) === null)) return fields;
  return fields.map(field => ({ ...field, ...(field.awaiting && { awaiting: false }), last: Number(field.text) }));
}

export function initialise(terms: Term[], history: CgpaHistory, id: string): Entry {
  const fields = terms.map(term => history.values[term.key] ?? passing(term));
  return { fields: rememberValid(fields), preset: (history.presets[id] ?? true) && !needsPreset(terms, fields) };
}

// An edited estimate is hypothetical. Keep the imported value locally so
// retyping it, including after a blank draft, restores the known outcome.
function replaceValue(field: SgpaField, text: string, origin: "manual" | "default"): SgpaField {
  const value = readSgpa(text);
  if (value === readSgpa(field.text)) return { ...field, text };
  const failedImport = field.failedImport ?? (field.origin === "result-fail" ? field.last : undefined);
  if (failedImport === undefined) return { ...field, text, origin };
  return { ...field, text, failedImport, origin: value === failedImport ? "result-fail" : "manual" };
}

export function isHypothetical(field: SgpaField) {
  return field.origin === "manual" && field.failedImport !== undefined;
}

export function applyPassing(terms: Term[], entry: Entry): Entry {
  const fields = entry.fields.map((field, i) => field.locked ? field :
    replaceValue(field, terms[i]!.pass.toFixed(2), "default"));
  return { preset: true, fields: rememberValid(fields) };
}

export function changeSgpa(terms: Term[], entry: Entry, index: number, change: string | boolean): Entry {
  const previous = entry.fields[index]!;
  const fields = [...entry.fields];
  if (typeof change === "boolean") {
    if (readSgpa(previous.text) === null) return entry;
    fields[index] = { ...previous, locked: change };
  } else {
    if (previous.locked || change === previous.text) return entry;
    const text = change.length <= 64 ? change : "";
    fields[index] = replaceValue(previous, text, "manual");
  }
  return {
    fields: rememberValid(fields),
    preset: entry.preset && !needsPreset(terms, fields),
  };
}

export function currentScores(terms: Term[], fields: SgpaField[]): SemesterScore[] | null {
  const scores: SemesterScore[] = [];
  for (const [i, term] of terms.entries()) {
    const field = fields[i]!;
    const sgpa = readSgpa(field.text);
    if (sgpa === null) return null;
    scores.push({ ...term, sgpa, origin: field.origin, hypothetical: isHypothetical(field),
      ...(field.source && { source: field.source }) });
  }
  return scores;
}
