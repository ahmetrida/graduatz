import { units, validMark, type Course, type Policy, type ResultConfig, type Slot } from "./config.ts";

export type Marks = Record<string, number | "absent" | null>;
export type SemesterInput = {
  choices: Record<string, string>;
  marks: Record<string, Marks>;
  qualifiers: Record<string, boolean>;
};

// Two first-year baskets may offer the same paper. It can be registered only once.
export function alternatives(config: ResultConfig, slot: Slot, choices: SemesterInput["choices"]) {
  if (!slot.distinctGroup) return slot.choices;
  const taken = new Set(config.slots
    .filter(s => s.id !== slot.id && s.distinctGroup === slot.distinctGroup)
    .map(s => s.choices.find(c => c.id === choices[s.id])?.title));
  return slot.choices.filter(c => !taken.has(c.title));
}

export function selectedCourses(config: ResultConfig, choices: SemesterInput["choices"]) {
  return config.slots.map(slot => {
    if (slot.linkedTo) {
      const parent = choices[slot.linkedTo];
      return parent === undefined ? slot.common : slot.choices.find(c => c.pairedWith === parent);
    }
    if (slot.choices.length === 1 && !slot.common) return slot.choices[0];
    if (choices[slot.id] === undefined) return slot.common;
    return alternatives(config, slot, choices).find(c => c.id === choices[slot.id]);
  });
}

// Use integer hundredths for marks and credits, with one final prescribed rounding.
export function weightedGpa(points: number, weight: number, policy: Pick<Policy, "decimals" | "rounding">) {
  if (!weight) return null;
  const scale = 10 ** policy.decimals;
  const n = points * scale;
  const quotient = Math.floor(n / weight);
  const twice = (n % weight) * 2;
  if (twice === weight && policy.rounding === "nearest") return null; // No tie rule supplied.
  const up = policy.rounding !== "truncate" && (twice > weight ||
    (twice === weight && (policy.rounding === "half-up" || quotient % 2 === 1)));
  return (quotient + Number(up)) / scale;
}

export function evaluateSubject(policy: Policy, course: Course, marks: Marks) {
  const { components, aggregate, groups } = policy.schemes[course.scheme]!;
  let obtained = 0, maximum = 0;
  const failed: string[] = [];
  const values: Record<string, number> = {};
  const shortfalls: Record<string, number> = {};
  let failure = policy.failure;
  for (const part of components) {
    const raw = marks[part.id];
    const value = raw === "absent" && policy.absence === "zero" ? 0 : raw;
    if (typeof value !== "number" || !validMark(part, value)) return null;
    values[part.id] = value;
    obtained += units(value);
    maximum += units(part.max);
    if (part.minimum !== null && value < part.minimum) {
      failed.push(part.id);
      shortfalls[part.id] = (units(part.minimum) - units(value)) / 100;
      if (part.failure) failure = part.failure;
    }
  }
  const unmetGroups = groups.filter(g => g.members.reduce((sum, k) => sum + units(values[k]!), 0) < units(g.minimum));
  if (!policy.percentage && obtained * 100 % maximum !== 0) return null;
  const scaled = obtained * 10000;
  const band = policy.percentage === "upper-exclusive"
    ? policy.bands.find(b => scaled < units(b.through) * maximum) ?? policy.bands.at(-1)
    : policy.bands.find(b => scaled >= units(b.from) * maximum && scaled <= units(b.through) * maximum);
  if (!band) return null;
  const aggregateShortfall = Math.max(0, units(aggregate) - obtained) / 100;
  const passed = !failed.length && !unmetGroups.length && !aggregateShortfall && band.grade !== policy.failure;
  return {
    id: course.id, code: course.code, title: course.title, values, passed, shortfalls, aggregateShortfall,
    partial: failed.length > 0 && failed.length < components.filter(c => c.minimum !== null).length,
    failed, unmetGroups: unmetGroups.map(g => g.id),
    obtained: obtained / 100, maximum: maximum / 100,
    grade: passed ? band.grade : failure, points: passed ? band.points : 0,
    registered: course.credits, earned: passed ? course.credits : 0,
    weight: course.weight,
  };
}

export function evaluateSemester(config: ResultConfig, input: SemesterInput) {
  const { configurationId, datasetRevision, regulationRevision, engine, policy } = config;
  const ref = { configurationId, datasetRevision, regulationRevision, engine, outputVersion: 1 };
  const courses = selectedCourses(config, input.choices);
  const subjects = courses.map((course, index) => {
    if (!course) return null;
    const result = evaluateSubject(policy, course, input.marks[course.id] ?? {});
    return result && { ...result, unselected: config.slots[index]?.common?.id === course.id };
  });
  const qualifiers = config.qualifiers.map(q => ({ ...q, passed: input.qualifiers[q.id] }));
  const summary = { ref, subjects, qualifiers, maximum: config.maximum, registered: config.registered };
  if (subjects.some(s => !s) || qualifiers.some(q => typeof q.passed !== "boolean")) {
    const requiredElectives = config.slots.flatMap((slot, i) =>
      !courses[i] && !slot.linkedTo ? [slot.label] : []);
    return { ...summary, status: "incomplete" as const, requiredElectives };
  }
  let obtained = 0, earned = 0, weight = 0, points = 0;
  const failedIds: string[] = [];
  for (const subject of subjects) {
    if (!subject) continue;
    obtained += units(subject.obtained);
    earned += units(subject.earned);
    weight += units(subject.weight);
    points += units(subject.weight) * subject.points;
    if (!subject.passed) failedIds.push(subject.id);
  }
  const failedQualifiers = qualifiers.filter(q => !q.passed).map(q => q.id);
  const fail = failedIds.length + failedQualifiers.length > 0;
  // An examination board may withhold the official grade or exclude failures.
  // The planner always retains registered GPA-bearing credits in the denominator.
  const sgpa = weightedGpa(points, weight, policy);
  return {
    ...summary, status: fail ? "fail" as const : "pass" as const, failedIds, failedQualifiers,
    obtained: obtained / 100, earned: earned / 100, weight: weight / 100, creditPoints: points / 100,
    sgpa, provisional: config.source === "working" || (fail && (policy.onFailure !== "available" || policy.failedCredits === "exclude")),
    unavailable: !weight ? "no-weight" : sgpa === null ? "rounding" : null,
  };
}
export type SemesterResult = ReturnType<typeof evaluateSemester>;
