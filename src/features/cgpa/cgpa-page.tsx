import { Exports } from "../reports/exports";
import { useState } from "react";
import {
  applyPassing, changeSgpa, currentScores, initialise, needsPreset, presetKey, type CgpaHistory, type Entry,
} from "../../application/cgpa-entry";
import { programmeKey, semesterPlan, type SemesterPlan } from "../../domain/cgpa-plan";
import { disclaimer, estimateCgpa, forecastTerms, planningNote, type Scenario } from "../../domain/cgpa";
import { cumulativeEstimate } from "../../domain/result/planning";
import { supports, type Offering } from "../../domain/selection";
import { PageHero } from "../../ui/academic";
import { Button, Toggle } from "../../ui/actions";
import { Portrait } from "../../ui/companion";
import type { mascotPortraits } from "../../ui/assets";
import { Dialog } from "../../ui/layers";
import { Semester } from "./semester";
import "../result/result.css";
import "./cgpa.css";

type Props = {
  row: Offering;
  rows: Offering[];
  history: CgpaHistory;
  outdated: boolean;
  pet: keyof typeof mascotPortraits | null;
  onChange: (history: CgpaHistory) => void;
  onEdit: () => void;
  onTarget: (row: Offering) => void;
};

function feedback({ failures, semesters, mode }: NonNullable<ReturnType<typeof estimateCgpa>>) {
  const count = semesters.length;
  const imported = semesters.filter(s => s.origin === "result-fail");
  if (imported.length) {
    const others = failures - imported.length;
    const message = (imported.some(s => s.source) ? "An estimate" : "Result") +
      " flagged a failure in " + imported.map(s => s.label).join(", ") + ".";
    if (!others) return message + " Check your compulsory requirements.";
    return message + " " + others + (others === 1 ? " other value is" : " other values are") + " below the planning threshold.";
  }
  if (mode === 4) return failures + " of " + count + " values below the planning threshold.";
  if (failures) return count === 1 ? "You're at risk of not clearing this semester."
    : "Oops! You're at risk of not clearing " + failures + " of your " + count + " semesters.";
  if (semesters.some(s => s.hypothetical)) {
    return "This hypothetical estimate meets the SGPA thresholds. The original " +
      (semesters.some(s => s.hypothetical && s.source) ? "estimate" : "Result") + " still shows a failure.";
  }
  if (semesters.every(s => s.origin === "default")) {
    return <>This estimate is based on minimum passing SGPAs.<br />Adjust the values to calculate your expected CGPA.</>;
  }
  return <>You're on track to pass {count === 1 ? "this semester" : "all " + count + " semesters"},<br />
    assuming all passing requirements are met.</>;
}

export default function CgpaPage(props: Props) {
  const { row, rows, history } = props;
  const plan = semesterPlan(rows, row, history.tracks[programmeKey(row)]);
  const [mode, setMode] = useState<Scenario>("estimate");
  if (!plan) return <main className="preview-main site-gutters">
    <PageHero focusTitle pet={props.pet} title="Your Estimated CGPA"
      description="The semester history or applicable credit weights are unavailable. Check your academic details." />
    <Button variant="secondary" onClick={props.onEdit}>Edit Academic Details</Button>
  </main>;
  return <Calculator key={mode} {...props} plan={plan} mode={mode} open={next => {
    window.scrollTo(0, 0);
    setMode(next);
  }} />;
}

function Calculator({ row, rows, pet, history, outdated, onChange, onEdit, onTarget, plan, mode, open }: Props & {
  plan: SemesterPlan; mode: Scenario; open: (next: Scenario) => void;
}) {
  const [dialog, setDialog] = useState<"preset" | "edit" | "path" | null>(null);
  const forecast = typeof mode === "number" ? forecastTerms(plan, mode) : null;
  const terms = forecast?.terms ?? plan.terms.slice(0, plan.end);
  const id = presetKey(row.homepage.resultHash!, mode);
  const [entry, setEntry] = useState(() => initialise(terms, history, id));
  const scores = currentScores(terms, entry.fields);
  const result = scores && estimateCgpa(row, scores, mode);
  const awaiting = entry.fields.some(field => field.awaiting);
  const last = !scores && !awaiting ? cumulativeEstimate(terms.map((term, i) =>
    ({ weight: term.weight, sgpa: entry.fields[i]!.last }))) : null;
  const cgpa = result?.cgpa ?? last;
  const synthetic = terms.filter(t => t.basis === "synthetic");
  const common = terms.some(t => t.versions.length > 1);
  const { universityId, creditPatternId, programmeId, semesterId } = row.homepage;
  const affected = entry.fields.some(f => f.locked || f.origin !== "default");
  const edit = dialog === "edit";
  const three = forecastTerms(plan, 3);
  const four = forecastTerms(plan, 4);
  const destinations = rows.filter(r => plan.terms[plan.end]?.versions.includes(r.configurationId) && supports(r, "Target"));

  function update(next: Entry) {
    if (next === entry) return;
    setEntry(next);
    // What-if changes never edit the original semester history. Projections
    // have their own keys and are never promoted to completed results.
    if (mode === "improve") return;
    const values = { ...history.values };
    terms.forEach((term, i) => {
      if (!forecast || term.projected) values[term.key] = next.fields[i]!;
    });
    const presets = { ...history.presets, [id]: next.preset };
    onChange({ ...history, values, presets });
  }

  return <main className="preview-main site-gutters result-main cgpa-main">
    <PageHero focusTitle pet={pet} behaviour={{ pose: result?.failures ? "concerned" : "neutral" }} title={forecast ? "Your Graduation Forecast" : "Your Estimated CGPA"} description={<>
      {universityId.shortLabel ?? universityId.label} • Credit Pattern {creditPatternId.shortLabel ?? creditPatternId.label} • {programmeId.shortLabel ?? programmeId.label} •{" "}
      {forecast ? "Forecast through " + (mode === 4 ? "Year 4" : terms.at(-1)!.label) : "Up to " + semesterId.label}{" "}
      {mode === "estimate" ? <button type="button" className="result-edit" aria-label="Edit Academic Details"
        onClick={() => affected ? setDialog("edit") : onEdit()}>(Edit)</button> :
        <button type="button" className="result-edit" onClick={() => open("estimate")}>(Back to my estimate)</button>}
    </>} />
    <div className="result-body">
      <section className="preview-card result-card" aria-labelledby="sgpas">
        <div className="result-line">
          <h2 id="sgpas">Enter your Semester SGPAs</h2>
          <Toggle label="Set to Passing SGPAs" checked={entry.preset}
            icon={<span className={entry.preset ? "site-icon site-icon--check" : "layer-close-icon"} />}
            onChange={enabled => {
              if (enabled && needsPreset(terms, entry.fields)) setDialog("preset");
              else update({ ...entry, preset: enabled });
            }} />
        </div>
        {outdated && <p role="status" className="cgpa-guidance">Some saved details are no longer compatible. Check the current entries.</p>}
        {forecast && <p className="cgpa-guidance">{mode}-year forecast · {forecast.target} planning credits.
          Enter projected values after {semesterId.label}. Passing defaults are hypothetical.
          {mode === 4 && " Use a single projected average for the optional fourth year."}
          {" "}Edits to earlier semesters stay in this scenario. This does not establish graduation eligibility.</p>}
        {mode === "improve" && <p className="cgpa-guidance">Hypothetical changes only. Review any below-pass SGPAs and try different values.
          Your original estimate is preserved. This does not establish reassessment eligibility.</p>}
        <div className="cgpa-grid">
          {terms.map((term, i) => <Semester key={term.key} term={term} field={entry.fields[i]!}
            change={change => update(changeSgpa(terms, entry, i, change))} />)}
        </div>
        <section className="result-summary" aria-label="Estimated CGPA">
          <div aria-live="polite" aria-atomic="true">
            {!result && <p className="cgpa-guidance">{awaiting ? "Enter your missing semester SGPAs to calculate your CGPA." : last === null ? "No applicable credit weights." :
              "Last valid estimate shown. Correct the highlighted inputs to update it."}</p>}
            <dl className="floating-overview-metrics">
              <div className="floating-overview-metric">
                <dt>{last === null ? "Estimated CGPA" : "Last valid CGPA"}</dt>
                <dd>{cgpa === null ? "—" : cgpa.toFixed(2) + "*"}</dd>
              </div>
              <div className="floating-overview-metric"><dt>Equivalent Percentage</dt><dd>{result?.percentage ?? "—"}</dd></div>
              <div className="floating-overview-metric"><dt>Result Status</dt>
                <dd data-tone={result && (result.failures ? "error" : "success")}>{result?.status ?? "Pending"}</dd>
              </div>
            </dl>
          </div>
          {result && <div className="result-feedback">
            {pet && <Portrait pet={pet} pose={result.failures ? "concerned" : "neutral"} />}
            <p>{feedback(result)}</p>
          </div>}
          <div className="result-notes">
            <p>No verified percentage conversion is available for this pattern.</p>
            <p>{row.homepage.review} Provisional GPA weights and passing rules.
              {synthetic.length > 0 && " Synthetic data for " + synthetic.map(t => t.label).join(", ") + "."}
              {common && " Earlier versions use common weights and passing rules only."}</p>
            <p>{disclaimer}</p>
            <p>*{planningNote}</p>
          </div>
          <div className="result-exports">
            <Exports label="Download My Estimated CGPA" source={result ? { kind: "CGPA", row, result } : null} />
          </div>
        </section>
      </section>
      <nav className="result-related" aria-label="Related actions">
        {mode !== "estimate" ? <Button variant="secondary" onClick={() => open("estimate")}>Back to my estimate</Button> :
          <>
            <Button disabled={!result} variant="secondary" onClick={() => open("improve")}>
              Improve my CGPA<span className="ds-field-icon ds-field-chevron" aria-hidden="true" />
            </Button>
            {destinations.map(next => <Button key={next.configurationId} disabled={!result} variant="secondary" onClick={() => onTarget(next)}>
              Plan my target CGPA{destinations.length > 1 && " · " + next.homepage.semesterId.label}
              <span className="ds-field-icon ds-field-chevron" aria-hidden="true" />
            </Button>)}
            {(three || four) && <Button disabled={!result} variant="secondary"
              onClick={() => three && four ? setDialog("path") : open(three ? 3 : 4)}>
              {three ? "Calculate my graduation forecast" : "Forecast an optional fourth year"}
              <span className="ds-field-icon ds-field-chevron" aria-hidden="true" />
            </Button>}
          </>}
      </nav>
    </div>
    <p className="preview-note">No sign-in required. Free to use. Your progress is saved locally when enabled.</p>
    <Dialog open={dialog === "preset" || edit} onClose={() => setDialog(null)}
      title={edit ? "Change academic details?" : "Set to Passing SGPAs?"}
      description={edit ? "Changing your programme, credit pattern or semester may affect your SGPAs. Compatible entries will be kept."
        : "Your unlocked SGPAs will be set to the minimum passing values. Your locked semester values will remain unchanged."}
      actions={<>
        <Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button>
        <Button onClick={() => {
          setDialog(null);
          if (edit) onEdit();
          else update(applyPassing(terms, entry));
        }}>{edit ? "Continue" : "Set to Passing"}</Button>
      </>} />
    <Dialog open={dialog === "path"} onClose={() => setDialog(null)} title="Choose a graduation pathway"
      description="Select a planning scenario. Fourth-year entry depends on your programme and eligibility."
      actions={<>
        <Button variant="secondary" onClick={() => open(3)}>3 years · {three?.target} credits</Button>
        <Button variant="secondary" onClick={() => open(4)}>4 years · {four?.target} credits</Button>
      </>} />
  </main>;
}
