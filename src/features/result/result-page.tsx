import { Exports } from "../reports/exports";
import { useEffect, useMemo, useRef, useState } from "react";
import { applyPreset, estimate, needsPreset, restoreEntry, type Entry } from "../../application/result-entry";
import { relatedActions, type ResultContext } from "../../application/result-navigation";
import type { ResultConfig } from "../../domain/result/config";
import { selectedCourses, type SemesterResult } from "../../domain/result/evaluate";
import type { Offering } from "../../domain/selection";
import { loadResult, UnsupportedResult } from "../../infrastructure/result";
import { PageHero } from "../../ui/academic";
import { Button, Toggle } from "../../ui/actions";
import { Portrait, reaction } from "../../ui/companion";
import type { mascotPortraits } from "../../ui/assets";
import { Dialog, FloatingOverview } from "../../ui/layers";
import { Qualifying, Subject } from "./subjects";
import "./result.css";

type Props = {
  row: Offering;
  rows: Offering[];
  pet: keyof typeof mascotPortraits | null;
  saved: unknown;
  settingsOpen: boolean;
  onChange: (entry: Entry) => void;
  onEdit: () => void;
  onNavigate: (context: ResultContext) => void;
};

function metrics(result: SemesterResult, decimals: number) {
  const complete = result.status !== "incomplete";
  return [
    { label: "Estimated SGPA", value: complete && result.sgpa !== null
      ? result.sgpa.toFixed(decimals) + (result.provisional ? "*" : "") : "—" },
    { label: "Total Marks", value: complete ? result.obtained + "/" + result.maximum : "—" },
    { label: "Estimated Credits", value: complete ? result.earned + "/" + result.registered : "—" },
    { label: "Result Status", value: complete ? result.status.toUpperCase() : "Pending",
      ...(complete && { tone: result.status === "pass" ? "success" as const : "error" as const }) },
  ];
}

function Feedback({ result, pet, pose }: { pose: ReturnType<typeof reaction>; result: SemesterResult; pet: Props["pet"] }) {
  if (result.status === "incomplete") return <p className="result-feedback">
    {result.requiredElectives.length
      ? "Select " + result.requiredElectives.join(" and ") + " to include all required subjects in your estimate."
      : "Complete the required marks and selections to see your estimate."}
  </p>;
  const count = result.subjects.length;
  const failed = result.failedIds.length;
  return <div className="result-feedback">
    {pet && <Portrait pet={pet} pose={pose} />}
    <div>
      {result.status === "pass" && <p>Congrats! You're on track to pass all {count} subjects.</p>}
      {failed > 0 && <p>Oops! You're at risk of backlogs in {failed} of your {count} subjects.</p>}
      {result.qualifiers.filter(q => !q.passed).map(q => <p key={q.id}>{q.label} must also be passed.</p>)}
    </div>
  </div>;
}

function Planner({ config, row, rows, pet, saved, settingsOpen, onEdit, onChange, onNavigate }: Props & { config: ResultConfig }) {
  const [restored] = useState(() => restoreEntry(config, saved));
  const [entry, setEntry] = useState(restored.entry);
  const [dialog, setDialog] = useState<"preset" | "edit" | null>(null);
  const summary = useRef<HTMLElement>(null);
  const result = useMemo(() => estimate(config, entry), [config, entry]);
  const pose = reaction(result, config.source);
  const subjects = selectedCourses(config, entry.choices);
  const items = metrics(result, config.policy.decimals);
  const actions = relatedActions(rows, row, config, result);
  const { universityId, creditPatternId, programmeId, semesterId } = row.homepage;
  const edit = dialog === "edit";
  const affected = Object.keys(entry.choices).length > 0 || config.qualifiers.some(q => entry.qualifiers[q.id] !== true) ||
    config.slots.some(slot => [...slot.choices, slot.common].some(course => course &&
      config.policy.schemes[course.scheme]!.components.some(part => {
        const mark = entry.marks[course.id]![part.id]!;
        return mark.locked || mark.status !== "valid" || mark.last !== part.preset;
      })));
  function update(next: Entry) {
    if (next === entry) return;
    setEntry(next);
    onChange(next);
  }

  return <main className="preview-main site-gutters result-main">
    <PageHero focusTitle pet={pet} behaviour={{ pose }} title="Your Estimated Semester Result" description={<>
      {universityId.shortLabel ?? universityId.label} • Credit Pattern {creditPatternId.label} • {programmeId.shortLabel ?? programmeId.label} • {semesterId.label}{" "}
      <button type="button" className="result-edit" aria-label="Edit Academic Details"
        onClick={() => affected ? setDialog("edit") : onEdit()}>(Edit)</button>
    </>} />
    <div className="result-body">
      <section className="preview-card result-card" aria-labelledby="marks">
        <div className="result-line">
          <h2 id="marks">Enter your marks</h2>
          <Toggle label="Set to Passing Marks" checked={entry.preset}
            icon={<span className={entry.preset ? "site-icon site-icon--check" : "layer-close-icon"} />}
            onChange={enabled => {
              if (enabled && needsPreset(config, entry)) setDialog("preset");
              else update({ ...entry, preset: enabled });
            }} />
        </div>
        {restored.outdated && entry === restored.entry && <p role="status">Saved marks no longer match these subjects. Review the passing defaults.</p>}
        {entry.fromTarget && <p className="result-notes">Started from a Target marks plan. These marks are estimates.</p>}
        {result.status === "incomplete" && result.requiredElectives.length > 0 &&
          <p className="result-notes" role="status">Select {result.requiredElectives.join(" and ")} to calculate your estimate.</p>}
        {config.slots.map((slot, i) => <Subject key={slot.id} slot={slot} course={subjects[i]} outcome={result.subjects[i] ?? null}
          config={config} entry={entry} update={update} />)}
        {result.qualifiers.map(q => <Qualifying key={q.id} qualifier={q} entry={entry} update={update} />)}
        <section ref={summary} className="result-summary" aria-label="Estimated result">
          <dl className="floating-overview-metrics" aria-live="polite" aria-atomic="true">
            {items.map(item => <div key={item.label} className="floating-overview-metric">
              <dt>{item.label}</dt><dd data-tone={item.tone}>{item.value}</dd>
            </div>)}
          </dl>
          <Feedback result={result} pet={pet} pose={pose} />
          <div className="result-notes">
            {config.source === "fixture" && <p><strong>Development preview.</strong> Simulated results only. Academic rules and course combinations are unverified.</p>}
            {config.source === "working" && <p>{row.homepage.review}</p>}
            {result.subjects.some(s => s?.unselected) && <p>Unselected electives use provisional slot values.</p>}
            {result.status !== "incomplete" && result.provisional
              ? <p>*Your estimated academic performance is calculated for planning purposes. The university may withhold the official SGPA or CGPA under its applicable examination regulations.</p>
              : <p>Note: This result is an estimate based on your inputs. It is not an official university result.</p>}
            {result.status !== "incomplete" && result.unavailable && <p>{result.unavailable === "rounding"
                ? "SGPA is unavailable because the rounding rule for this value is unconfirmed." : "No applicable credits for SGPA."}</p>}
          </div>
          <div className="result-exports">
            <Exports label="Download My Estimated Result" source={result.status !== "incomplete" && result.sgpa !== null ? { kind: "Result", row, config, result } : null} />
          </div>
        </section>
      </section>
      {actions.length > 0 && <nav className="result-related" aria-label="Related actions">
        {actions.map(action => <Button key={action.name} variant="secondary"
          onClick={() => onNavigate({ action, result, entry, source: row })}>
          {action.name}<span className="ds-field-icon ds-field-chevron" aria-hidden="true" />
        </Button>)}
      </nav>}
    </div>
    <p className="preview-note">No sign-in required. Free to use. Your progress is saved locally when enabled.</p>
    <FloatingOverview beforeTargetOnly targetRef={summary} items={items} hidden={settingsOpen || !!dialog} />
    <Dialog open={!!dialog} onClose={() => setDialog(null)}
      title={edit ? "Change academic details?" : "Set to Passing Marks?"}
      description={edit ? "Changing your programme, credit pattern or semester may remove marks that no longer match your selected subjects."
        : "Your unlocked marks will be set to the minimum passing marks. Your locked marks will remain unchanged."}
      actions={<>
        <Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button>
        <Button onClick={() => {
          setDialog(null);
          if (edit) onEdit();
          else update(applyPreset(config, entry));
        }}>{edit ? "Continue" : "Set to Passing"}</Button>
      </>} />
  </main>;
}

export default function ResultPage(props: Props) {
  return <SemesterLoader row={props.row} onEdit={props.onEdit}>{config => <Planner {...props} config={config} />}</SemesterLoader>;
}

export function SemesterLoader({ row, onEdit, children }: Pick<Props, "row" | "onEdit"> & {
  children: (config: ResultConfig) => React.ReactNode;
}) {
  const [state, setState] = useState<ResultConfig | "loading" | "unavailable" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 15000);
    loadResult(row, controller.signal).then(config => {
      if (active) setState(config);
    }).catch(error => {
      if (active) setState(error instanceof UnsupportedResult ? "unavailable" : "error");
    }).finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [row, attempt]);
  if (typeof state !== "string") return children(state);
  return <main className="preview-main site-gutters">
    <p className="home-status" role="status">
      {state === "loading" ? "Loading semester subjects…" : state === "unavailable"
        ? "This semester could not be verified. Estimates are unavailable."
        : <>Could not load subjects. <button type="button" onClick={() => {
          setState("loading");
          setAttempt(n => n + 1);
        }}>Retry</button></>}
    </p>
    <Button variant="secondary" onClick={onEdit}>Edit Academic Details</Button>
  </main>;
}
