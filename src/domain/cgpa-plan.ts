import { fields, supports, type Offering } from "./selection.ts";

export type Term = {
  key: string;
  label: string;
  weight: number;
  pass: number;
  basis: "provisional" | "synthetic";
  projected: boolean;
  versions: string[];
};

export function programmeKey(row: Offering) {
  return JSON.stringify(fields.slice(0, -1).map(field => row.selection[field]));
}

// Earlier versions may have the same planning rules without having the same
// curriculum. Never choose a named revision or import its marks by default.
export function semesterPlan(rows: Offering[], endpoint: Offering, preferred?: string) {
  const policy = endpoint.homepage.planning;
  if (!policy || !supports(endpoint, "CGPA")) return null;
  const end = endpoint.homepage.semesterId.ordinal;
  const key = programmeKey(endpoint);
  const peers = rows.filter(r => programmeKey(r) === key && r.homepage.planning && supports(r, "CGPA"));
  const track = policy.track ?? peers.find(r => r.homepage.resultHash === preferred)?.homepage.planning?.track;
  const terms: Term[] = [];
  for (let n = 1; n <= peers.length; n++) {
    const versions = peers.filter(r => r.homepage.semesterId.ordinal === n &&
      (!track || !r.homepage.planning?.track || r.homepage.planning.track === track));
    const rule = versions[0]?.homepage.planning;
    if (!rule || !Number.isFinite(rule.weight) || rule.weight <= 0 ||
        versions.some(r => r.homepage.planning?.weight !== rule.weight ||
        r.homepage.planning.pass !== rule.pass || r.homepage.planning.basis !== rule.basis)) break;
    const id = versions.map(r => r.homepage.resultHash!).sort().join("+");
    terms.push({ key: id, label: "Semester " + n, weight: rule.weight, pass: rule.pass,
      basis: rule.basis, projected: n > end, versions: versions.map(r => r.configurationId) });
  }
  if (!terms[end - 1]?.versions.includes(endpoint.configurationId)) return null;
  return { terms, end, fourYear: policy.fourYear };
}

export type SemesterPlan = NonNullable<ReturnType<typeof semesterPlan>>;

export function readSgpa(text: string) {
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(text)) return null;
  const value = Number(text);
  return value <= 10 ? value : null;
}
