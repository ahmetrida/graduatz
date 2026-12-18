import { units, validMark, type ResultConfig } from "../result/config.ts";
import { evaluateSemester, selectedCourses, type SemesterResult } from "../result/evaluate.ts";
import { cumulativeEstimate } from "../result/planning.ts";
import { semesterStatus, type SemesterScore } from "../cgpa.ts";

export type Goal = {
  type: "SGPA" | "CGPA";
  value: number;
  semester: number;
  weight: number;
  previous: SemesterScore[];
};
export type Values = Record<string, Record<string, number>>;
export type Constraints = {
  choices: Record<string, string>;
  qualifiers: Record<string, boolean>;
  locks: Values;
};
export type Request = Constraints & {
  config: ResultConfig;
  goal: Goal;
  seed: number;
  avoid?: Values;
};

export const disclaimer = "This marks plan is an estimate based on the inputs, GPA goal and university regulations. It does not guarantee an official result.";

// Only the monotone, additive working policy. Bound the worst grid, including
// alternative schemes, before advertising a private capability.
export const maxVectors = 250_000;
export function targetScale(config: ResultConfig) {
  const { policy } = config;
  if (config.source !== "working" || policy.percentage !== "upper-exclusive" ||
      policy.rounding !== "half-up" || policy.decimals !== 2 || policy.failedCredits !== "include" ||
      policy.bands.at(-1)?.points !== 10 || policy.bands[1]?.points !== 4) return null;
  let size = 0;
  for (const slot of config.slots) {
    const base = slot.common ?? slot.choices[0]!;
    let largest = 0;
    for (const c of [base, ...slot.choices]) {
      if (c.weight !== base.weight) return null;
      const { components } = policy.schemes[c.scheme]!;
      largest = Math.max(largest, components.reduce((n, p) =>
        n * (1 + (units(p.max) - units(p.minimum ?? 0)) / units(p.step)), 1));
    }
    size += largest;
  }
  return size <= maxVectors ? { min: policy.bands[1].points, max: 10, step: 0.01 } : null;
}

export function validRequest({ config, goal, choices, qualifiers, locks, seed }: Request) {
  const scale = targetScale(config);
  const { type, value, previous, semester, weight } = goal;
  if (!scale || !Number.isSafeInteger(seed) || !Number.isInteger(semester) || semester < 1 || semester > 6 ||
      !(value >= scale.min && value <= scale.max) || units(value) / 100 !== value ||
      (type === "SGPA" ? previous.length !== 0 : type !== "CGPA" || previous.length !== semester - 1 ||
        !previous.length || cumulativeEstimate(previous) === null || previous.some(t => t.projected || t.origin === "default") ||
        new Set(previous.map(t => t.key)).size !== previous.length)) return false;
  if (Object.keys(choices).some(id => !config.slots.some(s => s.id === id && !s.linkedTo &&
      (s.common || s.choices.length > 1) && s.choices.some(c => c.id === choices[id]))) ||
      config.qualifiers.some(q => typeof qualifiers[q.id] !== "boolean")) return false;
  const courses = selectedCourses(config, choices);
  if (Object.keys(locks).some(id => !courses.some(c => c?.id === id))) return false;
  let total = 0;
  for (const c of courses) {
    if (!c) return false;
    const parts = config.policy.schemes[c.scheme]!.components;
    if (Object.entries(locks[c.id] ?? {}).some(([id, v]) =>
      !parts.some(p => p.id === id && validMark(p, v)))) return false;
    total += units(c.weight);
  }
  return total > 0 && total / 100 === weight;
}

// Guidance for ranking only. The rounded forward calculation decides feasibility.
export function requiredSgpa({ previous, weight, value }: Goal) {
  const target = units(value);
  const gap = previous.reduce((sum, t) => sum + (target - units(t.sgpa)) * units(t.weight), 0);
  return (target * units(weight) + gap) / (units(weight) * 100);
}

export function goalGpa(goal: Goal, sgpa: number) {
  return goal.type === "SGPA" ? sgpa : cumulativeEstimate([...goal.previous, { sgpa, weight: goal.weight }]);
}

export function snapshot(goal: Goal, result: SemesterResult) {
  if (result.status === "incomplete" || result.sgpa === null || result.weight !== goal.weight) return null;
  const gpa = goalGpa(goal, result.sgpa);
  if (gpa === null) return null;
  const previousFailures = goal.previous.filter(s => semesterStatus(s.sgpa, s.pass, s.origin).failed);
  const enough = gpa >= goal.value;
  return { goal, result, gpa, enough, previousFailures, met: enough && result.status === "pass",
    disclaimer, provisional: result.provisional || goal.previous.length > 0 };
}

export function verifyPlan(request: Request, marks: Values) {
  const { config, goal, choices, qualifiers, locks } = request;
  if (!validRequest(request) || Object.keys(marks).length !== config.slots.length) return null;
  for (const c of selectedCourses(config, choices)) {
    if (!c || !marks[c.id]) return null;
    const parts = config.policy.schemes[c.scheme]!.components;
    if (Object.keys(marks[c.id]!).length !== parts.length) return null;
    for (const part of parts) {
      const v = marks[c.id]![part.id];
      const lock = locks[c.id]?.[part.id];
      if (v === undefined || !validMark(part, v) || (lock !== undefined && v !== lock)) return null;
    }
  }
  const checked = snapshot(goal, evaluateSemester(config, { choices, qualifiers, marks }));
  return checked?.met ? checked : null;
}

// Every pass test is a lower bound and grades are monotone. Maximise each free
// component to prove an upper bound that is itself attainable, or no pass.
export function ceiling(config: ResultConfig, goal: Goal, constraints: Constraints) {
  const { choices, qualifiers, locks } = constraints;
  const marks: Values = {};
  const blocked: string[] = [];
  for (const course of selectedCourses(config, choices)) {
    if (!course) return null;
    marks[course.id] = Object.fromEntries(config.policy.schemes[course.scheme]!.components
      .map(p => [p.id, locks[course.id]?.[p.id] ?? p.max]));
  }
  const result = evaluateSemester(config, { choices, marks, qualifiers });
  if (result.status === "incomplete" || result.sgpa === null || result.weight !== goal.weight) return null;
  for (const s of result.subjects) if (s && !s.passed) blocked.push(s.title);
  for (const q of result.qualifiers) if (!q.passed) blocked.push(q.label);
  const maximum = result.status === "pass" ? goalGpa(goal, result.sgpa) : null;
  return { maximum, marks, blocked };
}
