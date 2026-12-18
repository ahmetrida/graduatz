import { useId } from "react";
import { isHypothetical, type SgpaField } from "../../application/cgpa-entry";
import { semesterStatus } from "../../domain/cgpa";
import { readSgpa, type Term } from "../../domain/cgpa-plan";
import { LockToggle, NumericStepper } from "../../ui/fields";

type Props = {
  term: Term;
  field: SgpaField;
  previous?: boolean;
  required?: boolean;
  change: (value: string | boolean) => void;
};

export function Semester({ term, field, change, previous, required }: Props) {
  const hint = useId();
  const { text, locked, origin } = field;
  const value = readSgpa(text);
  const status = value === null ? null : semesterStatus(value, term.pass, origin);
  const failureSource = field.failedSource ?? field.source ?? "Result";
  const label = term.label + (term.projected ? " projected" : "") + " SGPA";
  return <div className="cgpa-row" data-failed={status?.failed}>
    <div className="cgpa-details">
      <h3>{term.label}</h3>
      <div id={hint}>
        <p className={previous ? "target-weight" : undefined}>{term.weight} {term.weight === 1 ? "Credit" : "Credits"}</p>
        {term.projected && <p>Projected</p>}
        {origin === "result-pass" && <p>{field.source ?? "Result"} estimate</p>}
        {origin === "result-fail" && <p>{failureSource} estimate · FAIL</p>}
        {isHypothetical(field) && <p>{field.failedSource && field.source && "Target estimate · "}Hypothetical · {failureSource} was FAIL</p>}
        {status?.belowPass && <p className="cgpa-risk">Below {term.pass.toFixed(2)}</p>}
      </div>
    </div>
    <div className="cgpa-controls">
      <NumericStepper label={label} variant="field" hintId={hint} min={0} max={10} step={0.01} decimals={2}
        draft={value === null ? { text, status: text ? "invalid" : "incomplete" } : { text, value, status: "valid" }}
        placeholder="0.00"
        {...(value === null && (!previous || required || text) && { error: "Enter 0–10 with up to two decimal places." })}
        onDraftChange={draft => change(draft.text)} disabled={locked} />
      {(!previous || locked) && <LockToggle label={"Lock " + label} locked={locked} disabled={value === null} onChange={change} />}
    </div>
  </div>;
}
