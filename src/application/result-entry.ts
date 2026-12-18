import { z } from "zod";
import { courses, validMark, type Assessment, type ResultConfig } from "../domain/result/config";
import { alternatives, evaluateSemester, selectedCourses, type SemesterInput } from "../domain/result/evaluate";

const numericText = /^(?:\d+|\d*\.\d+)$/;
const identifier = z.string().regex(/^[a-z0-9][a-z0-9._-]*$/i);
const markSchema = z.strictObject({
  last: z.number(), locked: z.boolean(), text: z.string().max(64), status: z.enum(["valid", "incomplete", "invalid"]),
});
const entrySchema = z.strictObject({
  fromTarget: z.literal(true).optional(),
  preset: z.boolean(), choices: z.record(identifier, identifier), qualifiers: z.record(identifier, z.boolean()),
  marks: z.record(identifier, z.record(identifier, markSchema)),
});
export type Mark = z.infer<typeof markSchema>;
export type Entry = z.infer<typeof entrySchema>;

export function passing(part: Assessment): Mark {
  return { text: String(part.preset), status: "valid", last: part.preset, locked: false };
}

export function initialEntry(config: ResultConfig): Entry {
  const marks: Entry["marks"] = {};
  for (const course of courses(config)) {
    marks[course.id] = Object.fromEntries(config.policy.schemes[course.scheme]!.components.map(c => [c.id, passing(c)]));
  }
  const qualifiers = Object.fromEntries(config.qualifiers.map(q => [q.id, true]));
  return { marks, choices: {}, qualifiers, preset: true };
}

export function restoreEntry(config: ResultConfig, raw: unknown) {
  const fresh = initialEntry(config);
  const reject = { entry: fresh, outdated: raw !== undefined };
  if (raw === undefined) return reject;
  const parsed = entrySchema.safeParse(raw);
  if (!parsed.success) return reject;
  const { choices, qualifiers, marks } = parsed.data;
  if (Object.keys(choices).some(id => !config.slots.some(s => s.id === id && !s.linkedTo &&
      (s.common || s.choices.length > 1) && alternatives(config, s, choices).some(c => c.id === choices[id]))) ||
      Object.keys(qualifiers).some(id => !config.qualifiers.some(q => q.id === id))) return reject;
  if (Object.keys(marks).length !== Object.keys(fresh.marks).length) return reject;
  for (const course of courses(config)) {
    const fields = marks[course.id];
    const parts = config.policy.schemes[course.scheme]!.components;
    if (!fields || Object.keys(fields).length !== parts.length) return reject;
    for (const part of parts) {
      const mark = fields[part.id];
      if (!mark || !validMark(part, mark.last)) return reject;
      if (mark.status === "valid") {
        if (!numericText.test(mark.text) || Number(mark.text) !== mark.last) return reject;
      } else {
        if (mark.locked) return reject;
        // A native bad input may serialise as "". Never reinstate the last valid value.
        mark.text = "";
        mark.status = "incomplete";
      }
    }
  }
  const entry = parsed.data;
  entry.preset = entry.preset && !needsPreset(config, entry);
  // Older saves could have the passing preset on but no qualifying answer.
  if (entry.preset) entry.qualifiers = { ...fresh.qualifiers, ...entry.qualifiers };
  return { entry, outdated: false };
}

export function changeMark(entry: Entry, id: string, part: Assessment, change:
  | { status: "valid"; text: string; value: number }
  | { status: "invalid" | "incomplete"; text: string }
  | { locked: boolean }): Entry {
  const previous = entry.marks[id]?.[part.id];
  if (!previous) return entry;
  let next: Mark;
  if ("locked" in change) {
    if (previous.status !== "valid") return entry;
    next = { ...previous, locked: change.locked };
  } else {
    if (previous.locked) return entry;
    const valid = change.status === "valid" && numericText.test(change.text) && validMark(part, change.value) && Number(change.text) === change.value;
    next = { ...previous, status: valid ? "valid" : change.status === "incomplete" ? "incomplete" : "invalid",
      last: valid ? change.value : previous.last, text: change.text };
  }
  if (next.status === previous.status && next.text === previous.text && next.last === previous.last &&
      next.locked === previous.locked) return entry;
  const preset = entry.preset && (next.locked || (next.status === "valid" && next.last === part.preset));
  return { ...entry, preset, marks: { ...entry.marks, [id]: { ...entry.marks[id], [part.id]: next } } };
}

export function needsPreset(config: ResultConfig, entry: Entry) {
  return selectedCourses(config, entry.choices).some(c => c &&
    config.policy.schemes[c.scheme]!.components.some(part => {
      const field = entry.marks[c.id]![part.id]!;
      return !field.locked && (field.status !== "valid" || field.last !== part.preset);
    }));
}

export function applyPreset(config: ResultConfig, entry: Entry): Entry {
  const marks = { ...entry.marks };
  for (const course of selectedCourses(config, entry.choices)) {
    if (!course) continue;
    const fields = { ...marks[course.id] };
    for (const part of config.policy.schemes[course.scheme]!.components) {
      if (!fields[part.id]?.locked) fields[part.id] = passing(part);
    }
    marks[course.id] = fields;
  }
  return { ...entry, marks, preset: true };
}

export function choose(config: ResultConfig, entry: Entry, slotId: string, choice: string) {
  const slot = config.slots.find(s => s.id === slotId);
  if (slot?.common?.id === choice && !slot.linkedTo) {
    const choices = { ...entry.choices };
    delete choices[slotId];
    const next = { ...entry, choices };
    return { ...next, preset: entry.preset && !needsPreset(config, next) };
  }
  if (!slot || slot.linkedTo || (!slot.common && slot.choices.length === 1) ||
      !alternatives(config, slot, entry.choices).some(c => c.id === choice)) return entry;
  const next = { ...entry, choices: { ...entry.choices, [slotId]: choice } };
  next.preset = next.preset && !needsPreset(config, next);
  return next;
}

export function estimate(config: ResultConfig, entry: Entry) {
  const marks: SemesterInput["marks"] = {};
  for (const course of selectedCourses(config, entry.choices)) {
    if (!course) continue;
    marks[course.id] = Object.fromEntries(Object.entries(entry.marks[course.id]!).map(([key, mark]) =>
      [key, mark.status === "valid" ? mark.last : null]));
  }
  return evaluateSemester(config, { choices: entry.choices, qualifiers: entry.qualifiers, marks });
}
