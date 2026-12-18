import { z } from "zod";

export const resultEngine = "result-1";
const id = z.string().regex(/^[a-z0-9][a-z0-9._-]*$/i).refine(key => !Object.hasOwn(Object.prototype, key));
const name = z.string().trim().min(1).max(240);
const amount = z.number().min(0).max(10000).refine(n => Math.round(n * 100) / 100 === n);
const positive = amount.refine(n => n > 0);
export const units = (amount: number) => Math.round(amount * 100);
export const assessmentSchema = z.strictObject({
  id, label: name, max: positive, step: positive, minimum: amount.nullable(), preset: amount,
  failure: name.optional(),
});
export type Assessment = z.infer<typeof assessmentSchema>;

export const schemeSchema = z.strictObject({
  components: z.array(assessmentSchema).min(1).max(20),
  aggregate: amount,
  groups: z.array(z.strictObject({ id, members: z.array(id).min(2), minimum: positive })),
});
const course = z.strictObject({
  id, code: name, title: name, optionLabel: name.optional(), credits: positive, weight: amount, scheme: id, pairedWith: id.optional(),
});
const slot = z.strictObject({
  id, label: name, choices: z.array(course).min(1),
  // The generic course keeps its own marks and locks even after a choice is made.
  common: course.optional(),
  linkedTo: id.optional(), distinctGroup: id.optional(),
});
const percent = amount.max(100);
const band = z.strictObject({ from: percent, through: percent,
  grade: name, points: z.int().min(0).max(100) });
export const policySchema = z.strictObject({
  // Legacy tables are limited to whole percentages. Fractional scales need explicit authority.
  percentage: z.enum(["exact-inclusive", "upper-exclusive"]).optional(),
  bands: z.array(band).min(2), failure: name, decimals: z.int().min(0).max(4),
  rounding: z.enum(["nearest", "half-up", "half-even", "truncate"]),
  failedCredits: z.enum(["include", "exclude"]),
  onFailure: z.enum(["available", "provisional", "withhold"]),
  absence: z.enum(["unsupported", "zero"]), attempt: z.literal("regular"),
  schemes: z.record(id, schemeSchema),
});
export type Policy = z.infer<typeof policySchema>;
export type Course = z.infer<typeof course>;
export type Slot = z.infer<typeof slot>;

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

// Every attainable total is a multiple of the common step. Reject even a
// potential gap on this grid rather than rounding a percentage into a band.
function coversGrid(policy: Policy, maximum: number, step: number) {
  if (!maximum || !step) return false;
  if (!policy.percentage) return step * 100 % maximum === 0;
  if (policy.percentage === "upper-exclusive") return true; // Adjacent bands meet exactly.
  const stride = step * 10000;
  return policy.bands.every((b, i) => {
    const previous = policy.bands[i - 1];
    if (!previous) return true;
    const firstAbove = Math.floor(units(previous.through) * maximum / stride) + 1;
    return firstAbove * stride >= units(b.from) * maximum;
  });
}

export function validMark(component: Assessment, value: number) {
  return Number.isFinite(value) && value >= 0 && value <= component.max
    && units(value) / 100 === value && units(value) % units(component.step) === 0;
}

const definition = z.strictObject({
  schemaVersion: z.literal(1), engine: z.literal(resultEngine),
  configurationId: id, datasetRevision: id, regulationRevision: id,
  source: z.enum(["fixture", "verified", "candidate", "working"]),
  basis: z.enum(["provisional", "synthetic"]).optional(),
  policy: policySchema, slots: z.array(slot).min(1).max(100),
  qualifiers: z.array(z.strictObject({ id, label: name, code: name, auditCredits: positive.optional() })),
  registered: positive, maximum: positive, next: id.nullable(),
});
export type ResultConfig = z.infer<typeof definition>;

export function courses(config: ResultConfig) {
  return config.slots.flatMap(s => s.common ? [...s.choices, s.common] : s.choices);
}

export const resultSchema = definition.superRefine((config, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  const unique = (keys: string[]) => {
    if (new Set(keys).size !== keys.length) issue("Duplicate identity");
  };
  const { policy, slots } = config;
  const working = config.source === "working";
  const exclusive = policy.percentage === "upper-exclusive";
  if (working !== Boolean(config.basis)) issue("Missing or misplaced private planning basis");
  if (exclusive !== working) issue("Private percentage policy outside working data");
  if (working && (policy.decimals !== 2 || policy.rounding !== "half-up" || policy.failedCredits !== "include")) {
    issue("Invalid planning policy");
  }
  if (policy.bands.length < 2 || slots.some(s => !s.choices.length)) return issue("Missing courses or grades");
  unique([...slots, ...config.qualifiers, ...courses(config)].map(item => item.id));
  unique(policy.bands.map(b => b.grade));
  if (policy.bands[0]!.from !== 0 || policy.bands.at(-1)!.through !== 100 ||
      policy.bands[0]!.grade !== policy.failure || policy.bands[0]!.points !== 0) issue("Missing failure or scale limits");
  policy.bands.forEach((b, i) => {
    const prev = policy.bands[i - 1];
    if ((exclusive ? b.from >= b.through : b.from > b.through) ||
        (prev && ((exclusive ? prev.through !== b.from : prev.through >= b.from) || prev.points >= b.points)) ||
        (!policy.percentage && (!Number.isInteger(b.from) || !Number.isInteger(b.through) ||
          (prev && prev.through + 1 !== b.from)))) {
      issue("Overlapping, unordered or missing grade boundaries");
    }
  });
  for (const [key, rule] of Object.entries(policy.schemes)) {
    const { components, groups } = rule;
    unique([...components, ...groups].map(c => c.id));
    if (new Set(components.flatMap(c => c.failure ? [c.failure] : [])).size > 1 ||
        components.some(c => c.failure && (c.minimum === null || policy.bands.some(b => b.grade === c.failure && b.points > 0)))) {
      issue("Unresolved failure precedence in " + key);
    }
    const maximum = components.reduce((sum, c) => sum + units(c.max), 0);
    const preset = components.reduce((sum, c) => sum + units(c.preset), 0);
    for (const c of components) {
      if (!validMark(c, c.max) || !validMark(c, c.preset) ||
          (c.minimum !== null && (!validMark(c, c.minimum) || c.preset < c.minimum))) issue("Invalid component limits in " + key);
    }
    const step = components.reduce((common, part) => gcd(common, units(part.step)), 0);
    if (!coversGrid(policy, maximum, step)) issue("Unsupported fractional grade boundary in " + key);
    for (const group of groups) {
      unique(group.members);
      const members = components.filter(c => group.members.includes(c.id));
      if (members.length !== group.members.length ||
          members.reduce((sum, c) => sum + units(c.preset), 0) < units(group.minimum)) issue("Invalid passing group in " + key);
    }
    if (preset < units(rule.aggregate) || units(rule.aggregate) * 10000 < maximum * units(policy.bands[1]!.from)) {
      issue("Inconsistent aggregate, passing defaults or grade scale in " + key);
    }
  }
  let registered = 0, maximum = 0;
  for (const [index, slot] of slots.entries()) {
    const first = slot.choices[0]!;
    const parent = slots.slice(0, index).find(s => s.id === slot.linkedTo);
    if (slot.linkedTo && (!parent || parent.linkedTo || parent.choices.length !== slot.choices.length
      || Boolean(parent.common) !== Boolean(slot.common) || parent.choices.some(c => !slot.choices.some(d => d.pairedWith === c.id)))) issue("Invalid linked elective");
    if (!slot.linkedTo && slot.choices.some(c => c.pairedWith)) issue("Missing elective parent");
    if (config.basis === "synthetic" && (slot.common || slot.choices.some(c => c.code !== "—"))) issue("Named synthetic curriculum");
    if (working && (slot.linkedTo || slot.choices.length > 1) && !slot.common) issue("Missing planning slot");
    if (slot.common && ((!working && (slot.linkedTo || slot.choices.length < 2)) || slot.common.pairedWith)) issue("Invalid common elective");
    const total = (c: Course) => policy.schemes[c.scheme]?.components.reduce((sum, a) => sum + units(a.max), 0);
    for (const c of slot.common ? [...slot.choices, slot.common] : slot.choices) {
      if (!total(c) || c.credits !== first.credits || total(c) !== total(first)) issue("Unresolved or inconsistent slot " + slot.id);
      if (slot.common && ((!working && first.scheme !== c.scheme) || first.weight !== c.weight)) issue("Common elective rules differ");
    }
    registered += units(first.credits);
    maximum += total(first) ?? 0;
  }
  if (registered !== units(config.registered) || maximum !== units(config.maximum)) issue("Semester totals do not reconcile");
  if (!slots.some(s => s.choices.every(c => c.weight > 0))) issue("No applicable GPA weight");
  if (config.next === config.configurationId) issue("Circular semester path");
});
