import { z } from "zod";
import { backlog, filtersSchema, type Filters } from "../domain/paper-filters";
import { compatibleHistory, historySchema, type CgpaHistory } from "./cgpa-entry";
import {
  features, fields, reconcile, resolve, revisionKey, sameSelection, supports, targetValue,
  type Feature, type Goal, type Offering, type Selection,
} from "../domain/selection";

export type Progress = {
  selections: Partial<Record<Feature, Selection>>;
  libraries?: Record<string, Filters>;
  goals: Record<string, Goal>;
  results?: Record<string, unknown>;
  targets?: Record<string, unknown> | undefined;
  cgpa?: CgpaHistory | undefined;
};

export function emptyProgress(): Progress {
  return { selections: {}, goals: {} };
}

export function transfer(rows: Offering[], progress: Progress, from: Feature, to: Feature) {
  const source = progress.selections[from] ?? {};
  const previous = progress.selections[to] ?? {};
  const next = reconcile(rows, to, source);
  const lost = !sameSelection(source, next);
  // A partial selection never truncates compatible work in the destination.
  const extendsNext = fields.every(field => !next[field] || next[field] === previous[field]);
  return {
    selection: extendsNext ? previous : next,
    confirm: fields.some(field => previous[field] && next[field] && previous[field] !== next[field]),
    lost,
  };
}

const storedProgress = z.strictObject({
  version: z.literal(1),
  libraries: z.record(z.string(), filtersSchema).optional(),
  results: z.record(z.string(), z.unknown()).optional(),
  targets: z.record(z.string(), z.unknown()).optional(),
  cgpa: historySchema.optional(),
  selections: z.partialRecord(z.enum(features), z.partialRecord(z.enum(fields), z.string().min(1))),
  goals: z.record(z.string(), z.strictObject({ type: z.enum(["CGPA", "SGPA"]), text: z.string().max(64) })),
});

export function resultKey(row: Offering) {
  return revisionKey(row) + "/" + row.homepage.resultHash;
}

export function libraryKey(row: Offering) {
  return resultKey(row) + "/" + row.homepage.paperHash;
}

export function snapshot(rows: Offering[], progress: Progress) {
  const libraries: Record<string, Filters> = {};
  const goals: Progress["goals"] = {};
  const results: Record<string, unknown> = {};
  const targets: Record<string, unknown> = {};
  for (const row of rows) {
    const key = revisionKey(row);
    const filters = progress.libraries?.[libraryKey(row)];
    if (filters && supports(row, "PYQs")) {
      libraries[libraryKey(row)] = { ...filters, subject: filters.subject === backlog ? "" : filters.subject };
    }
    if (row.homepage.resultHash && supports(row, "Result") && progress.results?.[resultKey(row)]) {
      results[resultKey(row)] = progress.results[resultKey(row)];
    }
    const goal = progress.goals[key];
    if (!goal || !supports(row, "Target")) continue;
    if (row.homepage.planning && progress.targets?.[resultKey(row)]) {
      targets[resultKey(row)] = progress.targets[resultKey(row)];
    }
    const type = row.homepage.semesterId.ordinal === 1 ? "SGPA" : goal.type;
    goals[key] = { type, text: targetValue(row, goal) === undefined ? "" : goal.text };
  }
  return { version: 1, selections: progress.selections, goals, results,
    ...(progress.libraries && { libraries }), ...(progress.targets && { targets }), ...(progress.cgpa && { cgpa: compatibleHistory(rows, progress.cgpa) }) };
}

export function restore(rows: Offering[], raw: unknown) {
  const stored = storedProgress.parse(raw);
  const progress = emptyProgress();
  let changed = false;
  for (const feature of features) {
    const previous = stored.selections[feature];
    if (!previous) continue;
    const current = reconcile(rows, feature, previous);
    if (!sameSelection(previous, current)) changed = true;
    progress.selections[feature] = current;
  }
  const checked = snapshot(rows, { ...stored, libraries: stored.libraries ?? {}, results: stored.results ?? {} });
  if (stored.libraries && checked.libraries) {
    progress.libraries = checked.libraries;
    if (Object.keys(stored.libraries).length !== Object.keys(checked.libraries).length) changed = true;
  }
  progress.goals = checked.goals;
  progress.results = checked.results;
  if (checked.targets) {
    progress.targets = checked.targets;
    if (Object.keys(stored.targets ?? {}).length !== Object.keys(checked.targets).length) changed = true;
  }
  if (checked.cgpa && stored.cgpa) {
    progress.cgpa = checked.cgpa;
    for (const section of ["values", "tracks", "presets"] as const) {
      if (Object.keys(stored.cgpa[section]).length !== Object.keys(checked.cgpa[section]).length) changed = true;
    }
  }
  if (Object.keys(stored.results ?? {}).length !== Object.keys(checked.results).length) changed = true;
  if (Object.entries(stored.goals).some(([key, value]) =>
    progress.goals[key]?.text !== value.text || progress.goals[key]?.type !== value.type)) changed = true;
  return { progress, changed };
}

export function handoff(rows: Offering[], feature: Feature, selection: Selection, goal?: Goal) {
  const row = resolve(rows, feature, selection);
  if (!row) return;
  if (feature === "Target") {
    const value = goal && targetValue(row, goal);
    if (!goal || value === undefined) return;
    return { feature, row, target: { type: goal.type, value } };
  }
  return { feature, row };
}
