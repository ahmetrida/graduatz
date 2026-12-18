import { units, type Course } from "../result/config.ts";
import { evaluateSubject, selectedCourses, weightedGpa } from "../result/evaluate.ts";
import { ceiling, goalGpa, maxVectors, requiredSgpa, validRequest, verifyPlan, type Request, type Values } from "./plan.ts";

type Candidate = { marks: Record<string, number>; points: number; cost: number };
type Path = { cost: number; previous?: Path; candidate?: Candidate };
type Stats = { vectors: number; states: number; transitions: number; peak: number };
type Bounds = { theoretical: number | null; constrained: number | null; blocked: string[] };
type Answer =
  | { kind: "unknown"; reason: "unsupported" | "limit" | "verification" | "cancelled" }
  | (Bounds & { kind: "unreachable"; suggestion: number | null })
  | (Bounds & { kind: "ready"; marks: Values; totals: number[]; gpa: number });
export type Solution = Answer & { stats: Stats };

function randomSource(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Exhaust every grid point at or above component minima. Result checks all
// aggregate and overlapping group rules. Distributions with the same passing
// points are interchangeable for feasibility. Retain two for variation.
function enumerate(request: Request, course: Course, stats: Stats) {
  const { config, locks } = request;
  const { components } = config.policy.schemes[course.scheme]!;
  const groups = new Map<number, Candidate[]>();
  const marks: Record<string, number> = {};
  function visit(index: number, effort: number) {
    const part = components[index];
    if (part) {
      const lock = locks[course.id]?.[part.id];
      const end = units(lock ?? part.max);
      for (let n = units(lock ?? part.minimum ?? 0); n <= end; n += units(part.step)) {
        marks[part.id] = n / 100;
        // Weight by available marks, so 27/30 and 63/70 cost less than
        // 20/30 and 70/70. Neither assessment needs disproportionate effort.
        visit(index + 1, effort + part.max * (n / units(part.max)) ** 2);
      }
      return;
    }
    stats.vectors++;
    const subject = evaluateSubject(config.policy, course, marks);
    if (!subject) throw new Error("Unsupported grade grid");
    if (!subject.passed) return;
    const { points, obtained, maximum } = subject;
    const cost = (obtained + effort) / maximum;
    const choices = groups.get(points) ?? [];
    if (choices.length === 2 && choices[1]!.cost <= cost) return;
    const item = { points, marks: { ...marks }, cost };
    if (choices[0] && choices[0].cost <= cost) choices[1] = item;
    else choices.unshift(item);
    choices.length = Math.min(choices.length, 2);
    groups.set(points, choices);
  }
  visit(0, 0);
  return [...groups.values()].flat();
}

const limits = { vectors: maxVectors, states: 50_000, transitions: 500_000 };
type Options = Partial<typeof limits> & { cancelled?: () => boolean };

function search(request: Request, stats: Stats, options: Options): Answer {
  if (!validRequest(request)) return { kind: "unknown", reason: "unsupported" };
  const { config, goal, locks, choices, avoid } = request;
  const unrestricted = ceiling(config, goal, { ...request, locks: {} });
  const constrained = ceiling(config, goal, request);
  if (!unrestricted || !constrained) return { kind: "unknown", reason: "verification" };
  const { maximum, blocked } = constrained;
  const bounds = { theoretical: unrestricted.maximum, constrained: maximum, blocked };
  if (maximum === null || maximum < goal.value) {
    if (maximum !== null && maximum >= config.policy.bands[1]!.points) {
      const lower = { ...request, goal: { ...goal, value: maximum } };
      if (!verifyPlan(lower, constrained.marks)) return { kind: "unknown", reason: "verification" };
      return { kind: "unreachable", ...bounds, suggestion: maximum };
    }
    return { kind: "unreachable", ...bounds, suggestion: null };
  }

  const budget = { ...limits, ...options };
  const draw = randomSource(request.seed);
  const guide = Math.min(10, Math.max(config.policy.bands[1]!.points, requiredSgpa(goal)));
  const courses = selectedCourses(config, choices);
  const cache = new Map<string, Candidate[]>();
  // key = twice the exact weighted subtotal + one if this path already
  // differs from the previous distribution. No subsequent subject can depend
  // on the prefix marks in a fixed, additive policy.
  let paths = new Map<number, Path>([[0, { cost: 0 }]]);
  for (const course of courses) {
    if (options.cancelled?.()) return { kind: "unknown", reason: "cancelled" };
    if (!course) return { kind: "unknown", reason: "unsupported" };
    const key = JSON.stringify([course.scheme, locks[course.id] ?? {}]);
    const pool = cache.get(key) ?? enumerate(request, course, stats);
    if (stats.vectors > budget.vectors) return { kind: "unknown", reason: "limit" };
    cache.set(key, pool);
    const next = new Map<number, Path>();
    for (const candidate of pool) {
      const different = avoid && Object.entries(candidate.marks).some(([k, v]) => avoid[course.id]?.[k] !== v);
      const points = units(course.weight) * candidate.points;
      const relative = (candidate.points - guide) ** 2;
      const cost = relative + candidate.cost + draw() * 0.04;
      for (const [prefix, previous] of paths) {
        if (++stats.transitions > budget.transitions) return { kind: "unknown", reason: "limit" };
        const id = prefix + 2 * points + (different && prefix % 2 === 0 ? 1 : 0);
        const score = previous.cost + cost;
        if (score >= (next.get(id)?.cost ?? Infinity)) continue;
        if (!next.has(id) && ++stats.states > budget.states) return { kind: "unknown", reason: "limit" };
        next.set(id, { previous, candidate, cost: score });
      }
    }
    stats.peak = Math.max(stats.peak, next.size);
    paths = next;
  }
  let best: Path | undefined;
  let bestCost = Infinity;
  const totals = new Set<number>();
  for (const [key, path] of paths) {
    const points = Math.floor(key / 2);
    totals.add(points / 100);
    const sgpa = weightedGpa(points, units(goal.weight), config.policy);
    const gpa = sgpa === null ? null : goalGpa(goal, sgpa);
    if (gpa === null) return { kind: "unknown", reason: "verification" };
    if (gpa < goal.value) continue;
    const repeat = avoid && key % 2 === 0;
    const score = path.cost + 10 * (gpa - goal.value) + (repeat ? 0.25 : 0);
    if (score < bestCost) {
      best = path;
      bestCost = score;
    }
  }
  const marks: Values = {};
  for (let i = courses.length - 1; i >= 0; i--) {
    if (!best?.candidate) return { kind: "unknown", reason: "verification" };
    marks[courses[i]!.id] = best.candidate.marks;
    best = best.previous;
  }
  const checked = verifyPlan(request, marks);
  if (!checked) return { kind: "unknown", reason: "verification" };
  return { kind: "ready", ...bounds, marks, totals: [...totals].sort((a, b) => a - b), gpa: checked.gpa };
}

export function solve(request: Request, options: Options = {}): Solution {
  const stats = { vectors: 0, states: 0, transitions: 0, peak: 0 };
  try {
    return { ...search(request, stats, options), stats };
  } catch {
    return { kind: "unknown", reason: "verification", stats };
  }
}
