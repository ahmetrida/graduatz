import type { ResultConfig } from "../domain/result/config";
import type { SemesterResult } from "../domain/result/evaluate";
import { fields, supports, type Feature, type Offering } from "../domain/selection";
import type { Entry } from "./result-entry";

export type RelatedAction = {
  name: string; feature: Exclude<Feature, "Result">; row: Offering;
  intent: "cgpa" | "next" | "backlog" | "target" | "papers";
};

// A tab-local handoff. Reassessment eligibility remains unknown.
export type ResultContext = { action: RelatedAction; result: SemesterResult; entry: Entry; source: Offering };

export function relatedActions(rows: Offering[], row: Offering, config: ResultConfig, result: SemesterResult) {
  const links: RelatedAction[] = [];
  function add(name: string, feature: RelatedAction["feature"], intent: RelatedAction["intent"], destination = row) {
    if (supports(destination, feature)) links.push({ name, feature, row: destination, intent });
  }
  if (result.status !== "incomplete" && result.sgpa !== null &&
      (row.homepage.planning ? result.weight === row.homepage.planning.weight : result.status === "pass")) {
    add("Calculate my CGPA", "CGPA", "cgpa");
  }
  if (result.status === "pass") {
    const next = rows.find(other => other.configurationId === config.next
      && other.homepage.semesterId.ordinal === row.homepage.semesterId.ordinal + 1
      && fields.every(field => field === "semesterId" || other.selection[field] === row.selection[field]));
    if (next) {
      add("Plan my next semester", "Target", "next", next);
      add("Find PYQs for my next semester", "PYQs", "papers", next);
    } else if (row.homepage.planning && !config.next) {
      const versions = rows.filter(r => r.homepage.semesterId.ordinal === row.homepage.semesterId.ordinal + 1 &&
        fields.every(f => f === "semesterId" || r.selection[f] === row.selection[f]));
      if (versions.length > 1) for (const version of versions) {
        add("Plan my next semester · " + version.homepage.semesterId.label, "Target", "next", version);
      }
    }
  } else if (result.status === "fail") {
    add("Plan my backlog recovery", "Target", "backlog");
    add("Plan my target GPA", "Target", "target");
    if (result.failedIds.length) add("Find PYQs for my backlog subjects", "PYQs", "papers");
  }
  return links;
}

export function describeHandoff({ action, result }: ResultContext) {
  if (result.status === "incomplete") return "";
  if (action.intent === "cgpa") return "Estimated SGPA · " + result.sgpa + ". Your CGPA calculation is not available yet.";
  if (action.intent === "next") return "Next semester selected. Your current marks and locks are kept separately.";
  if (action.intent === "target") return "Current semester selected. Estimated marks have not been locked.";
  if (result.status === "pass") return "Next semester selected.";
  const names = result.subjects.filter(s => s && !s.passed).map(s => s?.title)
    .concat(result.qualifiers.filter(q => !q.passed).map(q => q.label));
  return "Subjects at risk · " + names.join(", ") + ". " + (action.intent === "backlog"
    ? "Use ordinary same-semester planning. Official reassessment rules are unavailable."
    : "This selection is based on your estimate.");
}
