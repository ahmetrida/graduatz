import { creditsRemaining, cumulativeEstimate } from "./result/planning.ts";
import type { SemesterPlan, Term } from "./cgpa-plan.ts";
import type { Offering } from "./selection.ts";

export type SemesterScore = Term & {
  sgpa: number;
  origin: "default" | "manual" | "result-pass" | "result-fail";
  hypothetical?: boolean;
  source?: "Target";
};
export type Scenario = "estimate" | "improve" | 3 | 4;

export const planningNote = "Your estimated academic performance is calculated for planning purposes. The university may withhold the official SGPA or CGPA under its applicable examination regulations.";
export const disclaimer = "This result is an estimate based on your inputs and applicable university regulations. It assumes all other compulsory academic requirements are satisfied. It is not an official university result.";

// A failed compulsory requirement can carry no GPA weight.
export function semesterStatus(sgpa: number, pass: number, origin: SemesterScore["origin"]) {
  const belowPass = sgpa < pass;
  return { belowPass, failed: belowPass || origin === "result-fail" };
}

// One snapshot for the screen and any future explicit export. It never contains
// locked state, unselected semesters, subject marks or other saved attempts.
export function estimateCgpa(endpoint: Offering, scores: SemesterScore[], mode: Scenario = "estimate") {
  const cgpa = cumulativeEstimate(scores);
  if (cgpa === null) return null;
  const semesters = scores.map(score => ({ ...score, ...semesterStatus(score.sgpa, score.pass, score.origin) }));
  const failures = semesters.filter(s => s.failed).length;
  return {
    selection: endpoint.selection, configurationId: endpoint.configurationId, mode,
    semesters, cgpa, percentage: null, failures, status: failures ? "FAIL" : "PASS",
    provisional: true, planningNote, disclaimer,
  };
}

// These private plans model the *credit allocation*, never earned credits or
// eligibility. An optional fourth year is one projected average, with no papers.
export function forecastTerms(plan: SemesterPlan, years: 3 | 4) {
  const { terms, end, fourYear } = plan;
  const target = creditsRemaining(0, years, fourYear);
  const degree = creditsRemaining(0, 3, false);
  const last = terms.at(-1);
  if (!target || !degree || !last || terms.reduce((sum, t) => sum + Math.round(t.weight * 100), 0) !== degree * 100) return null;
  const projected = terms.slice(end).map(t => ({ ...t, key: "forecast:" + t.key }));
  if (years === 4) {
    projected.push({ label: "Year 4 average", weight: target - degree, pass: last.pass,
      basis: "provisional", projected: true, versions: [], key: "year4:" + last.key });
  }
  return projected.length ? { target, terms: [...terms.slice(0, end), ...projected] } : null;
}
