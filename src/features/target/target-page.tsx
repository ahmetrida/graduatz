import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CgpaHistory } from "../../application/cgpa-entry";
import { estimate, type Entry } from "../../application/result-entry";
import {
  applyVerified, constraints, makeRequest, pending, readGoal, startTarget, targetTerms, type Draft, type TargetState,
} from "../../application/target-entry";
import type { TargetOutput, TargetStart } from "../../application/target-navigation";
import type { SemesterPlan } from "../../domain/cgpa-plan";
import { courses, type ResultConfig } from "../../domain/result/config";
import { selectedCourses } from "../../domain/result/evaluate";
import { supports, type Goal, type Offering } from "../../domain/selection";
import { ceiling, snapshot, targetScale } from "../../domain/target/plan";
import { targetJob } from "../../infrastructure/target-job";
import { targetReaction } from "../../ui/companion";
import { PageHero } from "../../ui/academic";
import { Button } from "../../ui/actions";
import type { mascotPortraits } from "../../ui/assets";
import { Dialog } from "../../ui/layers";
import { SemesterLoader } from "../result/result-page";
import { Qualifying, Subject } from "../result/subjects";
import { Setup, UnreachableGoal, type Unreachable } from "./setup";
import { Summary } from "./summary";
import "../cgpa/cgpa.css";
import "./target.css";

type Props = {
  row: Offering; rows: Offering[]; start: Goal; saved: unknown;
  incoming: TargetStart | null; history: CgpaHistory;
  pet: keyof typeof mascotPortraits | null; settingsOpen: boolean;
  onEdit: () => void; onChange: (state: TargetState) => void;
  onPapers: (selected: string[]) => void;
  onNavigate: (output: TargetOutput) => void;
};
type Generation = "idle" | "working" | "unknown" | "cancelled" | Unreachable;

export default function TargetPage(props: Props) {
  return <SemesterLoader row={props.row} onEdit={props.onEdit}>{config =>
    <Session {...props} config={config} />}</SemesterLoader>;
}

function Session(props: Props & { config: ResultConfig }) {
  const { row, rows, incoming, config } = props;
  const [history] = useState(incoming?.history ?? props.history);
  const [plan] = useState(() => targetTerms(rows, row, history, incoming ? undefined : props.saved));
  if (!plan || !targetScale(config)) return <main className="preview-main site-gutters">
    <p role="status">Planning rules or preceding semester weights are unavailable for this selection.</p>
    <Button variant="secondary" onClick={props.onEdit}>Edit Academic Details</Button>
  </main>;
  return <Planner {...props} plan={plan} history={history} />;
}

function Planner({ config, plan, row, pet, settingsOpen, incoming, history, saved, start, onEdit, onChange, onNavigate, onPapers }:
  Props & { config: ResultConfig; plan: SemesterPlan }) {
  const [initial] = useState(() => startTarget(config, row, plan, start, history,
    incoming ? undefined : saved, incoming?.recovery));
  const [state, setState] = useState(initial.state);
  const [dialog, setDialog] = useState<"update" | "edit" | null>(null);
  const [generation, setGeneration] = useState<Generation>("idle");
  const [required, setRequired] = useState(false);
  const [job] = useState(targetJob);
  const save = useRef(onChange);
  useLayoutEffect(() => { save.current = onChange; }, [onChange]);
  const { draft, applied, entry } = state;
  const { universityId, creditPatternId, programmeId, semesterId } = row.homepage;
  const busy = generation === "working";
  const changed = pending(state);
  const goal = readGoal(row, plan, draft);
  const active = useMemo(() => applied && readGoal(row, plan, applied), [row, plan, applied]);
  const result = useMemo(() => estimate(config, entry), [entry, config]);
  const current = active && snapshot(active, result);
  const valid = result.status !== "incomplete";
  const limit = active && !current?.met && ceiling(config, active, constraints(config, entry));
  const blocked = limit && limit.maximum === null ? "Review locked marks and requirements for " + limit.blocked.join(", ") + "."
    : limit && active && limit.maximum !== null && limit.maximum < active.value
      ? "With your locked marks the highest achievable " + active.type + " is " + limit.maximum.toFixed(2) + "." : null;

  function update(next: TargetState) {
    if (state === next) return;
    setGeneration("idle");
    setState(next);
    save.current(next);
  }

  function generate(next: TargetState) {
    if (busy) return;
    const requestGoal = readGoal(row, plan, next.draft);
    if (!requestGoal || !valid) {
      setRequired(true);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.target-main [aria-invalid="true"]')?.focus());
      return;
    }
    setRequired(false);
    setGeneration("working");
    const request = makeRequest(config, requestGoal, next, crypto.getRandomValues(new Uint32Array(1))[0]!);
    job.run(request, response => {
      if (response?.kind === "unreachable") {
        setGeneration(response);
        return;
      }
      const verified = response?.kind === "ready" && applyVerified(next, request, response.marks);
      if (verified) update(verified);
      else setGeneration("unknown");
    });
  }

  useEffect(() => {
    // Only a fresh SGPA entry starts automatically. Restoring a saved plan,
    // changing themes and editing fields must never spend another seed.
    if (incoming) save.current(initial.state);
    if (!initial.outdated && !initial.state.applied && start.type === "SGPA" && (!saved || incoming)) {
      generate(initial.state);
    }
    return job.cancel;
  }, []);

  function submit() {
    if (applied) setDialog("update");
    else generate(state);
  }

  function editDraft(draft: Draft) {
    if (busy) job.cancel();
    update({ ...state, draft });
  }

  function editMarks(next: Entry) {
    if (next === entry) return;
    if (busy) job.cancel();
    update({ ...state, entry: next });
  }

  const unreachable = typeof generation === "object";
  const edit = dialog === "edit";
  const showSubjects = !!applied || (state.recovery.length > 0 && !busy);
  const canTransfer = !!current && !busy && !changed;
  // A draft or dialog change shouldn't revalidate every native mark input.
  // Keep edits connected to the latest draft and in-flight request.
  const editor = useRef(editMarks);
  useLayoutEffect(() => { editor.current = editMarks; });
  const markFields = useMemo(() => {
    if (!showSubjects) return null;
    const subjects = selectedCourses(config, entry.choices);
    const change = (next: Entry) => editor.current(next);
    return <>
      {config.slots.map((slot, i) => <Subject key={slot.id} slot={slot} allowGeneric course={subjects[i]} outcome={result.subjects[i] ?? null}
        config={config} entry={entry} update={change} />)}
      {result.qualifiers.map(q => <Qualifying key={q.id} qualifier={q} entry={entry} update={change} />)}
    </>;
  }, [showSubjects, config, entry, result]);

  return <main className="preview-main site-gutters result-main target-main">
    <PageHero focusTitle pet={pet} behaviour={{ thinking: busy,
      pose: required && (!goal || !valid) ? "error" : targetReaction(current) }} title="Your Marks Plan" description={<>
      {universityId.shortLabel ?? universityId.label} • Credit Pattern {creditPatternId.shortLabel ?? creditPatternId.label} • {programmeId.shortLabel ?? programmeId.label} • {semesterId.label}{" "}
      <button type="button" className="result-edit" aria-label="Edit Academic Details" onClick={() => setDialog("edit")}>(Edit)</button>
    </>} />
    <div className="result-body">
      <section className="preview-card result-card" aria-label="Your marks plan" aria-busy={busy}>
        <div inert={busy}>
          <Setup row={row} plan={plan} draft={draft} change={editDraft} required={required}
            applied={!!applied} pending={changed || (!applied && draft.target.type !== start.type)}
            canApply={!!goal && valid && changed && !busy} submit={submit} />
        </div>
        {initial.outdated && !applied && <p className="result-notes" role="status">
          Saved inputs no longer match the selected curriculum. Check your history and generate a new plan.</p>}
        {busy && <div className="result-line"><p role="status">Checking your marks plan…</p>
          <Button variant="secondary" onClick={() => { job.cancel(); setGeneration("cancelled"); }}>Cancel</Button></div>}
        {(generation === "unknown" || generation === "cancelled") && <div className="result-line">
          <p role="status">{generation === "cancelled" ? "Generation cancelled." :
            "Unable to verify a plan. Feasibility remains unknown."} Your changes have been kept.</p>
          <Button variant="secondary" disabled={!goal || !valid} onClick={submit}>Retry</Button>
        </div>}
        {unreachable && goal && <UnreachableGoal goal={goal} result={generation} suggest={value => {
          const next = { ...state, draft: { ...draft, target: { type: goal.type, text: value.toFixed(2) } } };
          update(next);
          if (!applied) generate(next);
          else if (pending(next)) setDialog("update");
        }} />}
        {state.recovery.length > 0 && <p className="result-notes">Hypothetical same-semester planning.
          Official reassessment rules are unavailable. <strong>At risk in Result · {[
            ...courses(config).filter(c => state.recovery.includes(c.id)).map(c => c.title),
            ...config.qualifiers.filter(q => state.recovery.includes(q.id)).map(q => q.label),
          ].join(", ")}</strong></p>}
        {showSubjects && !active && result.status !== "incomplete" && result.sgpa !== null &&
          <p className="result-notes">Current marks estimate · SGPA {result.sgpa.toFixed(2)}* · {result.status.toUpperCase()}.
            No new plan has been generated.</p>}
        {markFields}
        {active && <Summary source={canTransfer && current ? { kind: "Target", row, config, result: current } : null}
          current={current} goal={active} pet={pet} review={row.homepage.review!}
          hidden={settingsOpen || !!dialog || busy} blocked={blocked} disabled={!canTransfer} regenerate={submit} />}
      </section>
      {applied && <nav className="result-related" aria-label="Related actions">
        {(["Result", "CGPA"] as const).map(feature => <Button variant="secondary" key={feature}
          disabled={!canTransfer} onClick={() => onNavigate({ row, feature, state, plan, result })}>
          {feature === "Result" ? "Calculate my semester result" : "Calculate my CGPA"}
          <span className="ds-field-icon ds-field-chevron" aria-hidden="true" />
        </Button>)}
        {supports(row, "PYQs") && <Button variant="secondary" disabled={!canTransfer}
          onClick={() => onPapers(selectedCourses(config, entry.choices).flatMap(course => course ? [course.id] : []))}>
          Find PYQs for my subjects<span className="ds-field-icon ds-field-chevron" aria-hidden="true" />
        </Button>}
      </nav>}
    </div>
    <div className="preview-note">
      <p>No sign-in required. Free to use. Your progress is saved locally when enabled.</p>
      {!applied && <p className="result-notes">{row.homepage.review}</p>}
    </div>
    <Dialog open={!!dialog} onClose={() => setDialog(null)}
      title={edit ? "Change academic details?" : "Update your marks plan?"}
      description={edit ? "Changing your programme, credit pattern or semester may affect your marks plan. Compatible entries will be kept."
        : "Your unlocked marks may change to meet your target GPA. Your locked marks will remain unchanged."}
      actions={<>
        <Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button>
        <Button onClick={() => {
          setDialog(null);
          if (edit) onEdit();
          else generate(state);
        }}>{edit ? "Continue" : "Update Marks Plan"}</Button>
      </>} />
  </main>;
}
