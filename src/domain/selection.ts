import { z } from "zod";

export const fields = ["universityId", "streamId", "creditPatternId", "programmeId", "semesterId"] as const;
export type Field = typeof fields[number];
export const features = ["Result", "CGPA", "Target", "PYQs"] as const;
export type Feature = typeof features[number];

const label = z.strictObject({
  label: z.string().trim().min(1),
  shortLabel: z.string().trim().min(1).optional(),
  aliases: z.array(z.string().trim().min(1)).optional(),
});

// Private planning and published records are loaded by different build modes.
export const homepageSchema = z.strictObject({
  source: z.enum(["verified", "fixture", "working"]),
  review: z.string().trim().min(1).optional(),
  paperHash: z.hash("sha256").optional(),
  resultHash: z.hash("sha256").optional(),
  planning: z.strictObject({
    weight: z.number().positive().max(10000).refine(n => Math.round(n * 100) / 100 === n),
    pass: z.int().positive().max(10),
    basis: z.enum(["provisional", "synthetic"]),
    track: z.string().nullable(),
    fourYear: z.boolean(),
  }).optional(),
  scope: z.literal("sppu-non-autonomous"),
  universityId: label,
  streamId: label,
  creditPatternId: label,
  programmeId: label,
  semesterId: label.extend({ ordinal: z.number().int().positive() }),
  capabilities: z.strictObject({
    Result: z.boolean(),
    CGPA: z.boolean(),
    PYQs: z.enum(["unavailable", "empty", "available"]),
    Target: z.strictObject({
      min: z.number().nonnegative(),
      max: z.number().positive(),
      step: z.number().positive(),
    }).refine(scale => scale.min < scale.max).nullable(),
  }),
});

export type Offering = {
  configurationId: string;
  datasetRevision: string;
  regulationRevision: string;
  selection: Record<Field, string>;
  homepage: z.infer<typeof homepageSchema>;
};
export type Selection = Partial<Offering["selection"]>;

// Only Result has an academic publication gate. An empty paper library also
// exposes a selectable journey, so it remains a private exercise for now.
export function resultOnly(capabilities: Offering["homepage"]["capabilities"]) {
  return capabilities.Result && !capabilities.CGPA && capabilities.Target === null && capabilities.PYQs === "unavailable";
}

export function allowedCapabilities(home: Offering["homepage"]) {
  if (home.source === "fixture") return !home.planning;
  if (!home.resultHash) return false;
  if (home.source === "verified") return !home.paperHash && !home.planning && resultOnly(home.capabilities);
  const { Result, CGPA, Target, PYQs } = home.capabilities;
  const planningScale = Target === null || (home.planning?.pass === Target.min && Target.min === 4 &&
    Target.max === 10 && Target.step === 0.01);
  return !!home.review && Result && CGPA === !!home.planning && planningScale &&
    (PYQs === "unavailable" ? !home.paperHash : !!home.paperHash && (PYQs === "empty" || home.planning?.basis === "provisional"));
}

export function supports(row: Offering, feature: Feature) {
  if (!allowedCapabilities(row.homepage)) return false;
  const capability = row.homepage.capabilities[feature];
  return Boolean(capability) && capability !== "unavailable";
}

export function optionsFor(rows: Offering[], feature: Feature, selection: Selection, field: Field) {
  const parents = fields.slice(0, fields.indexOf(field));
  const choices = new Map<string, { value: string; label: string; aliases?: string[] }>();
  for (const row of rows) {
    if ((row.homepage.source !== "working" && !supports(row, feature)) || !parents.every(key => row.selection[key] === selection[key])) continue;
    const value = row.selection[field];
    const { label, aliases } = row.homepage[field];
    choices.set(value, { value, label, ...(aliases ? { aliases } : {}) });
  }
  return Array.from(choices.values());
}

// Stop at the first broken dependency. A matching label in a different branch isn't an ID.
export function reconcile(rows: Offering[], feature: Feature, candidate: Selection) {
  const selection: Selection = {};
  for (const field of fields) {
    const value = candidate[field];
    if (!value || !optionsFor(rows, feature, selection, field).some(option => option.value === value)) break;
    selection[field] = value;
  }
  return selection;
}

export function resolve(rows: Offering[], feature: Feature, selection: Selection) {
  return rows.find(row => supports(row, feature) && fields.every(key => row.selection[key] === selection[key]));
}

export function revisionKey(row: Offering) {
  return JSON.stringify([row.configurationId, row.datasetRevision, row.regulationRevision, ...fields.map(field => row.selection[field])]);
}

export function sameSelection(a: Selection, b: Selection) {
  return fields.every(key => a[key] === b[key]);
}

export type Goal = { type: "CGPA" | "SGPA"; text: string };
export function targetValue(row: Offering, goal: Goal) {
  const scale = row.homepage.capabilities.Target;
  if (!scale || (row.homepage.semesterId.ordinal === 1 && goal.type !== "SGPA")) return;
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(goal.text)) return;
  const number = Number(goal.text);
  const steps = (number - scale.min) / scale.step;
  if (number >= scale.min && number <= scale.max && Math.abs(steps - Math.round(steps)) < 1e-8) return number;
}
