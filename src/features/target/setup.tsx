import { changeSgpa } from "../../application/cgpa-entry";
import type { Draft } from "../../application/target-entry";
import type { SemesterPlan } from "../../domain/cgpa-plan";
import { cumulativeEstimate } from "../../domain/result/planning";
import { targetValue, type Offering } from "../../domain/selection";
import type { Goal } from "../../domain/target/plan";
import type { Solution } from "../../domain/target/solve";
import { TargetTypes } from "../../ui/academic";
import { Button } from "../../ui/actions";
import { NumericStepper } from "../../ui/fields";
import { Semester } from "../cgpa/semester";

type Props = {
  row: Offering;
  plan: SemesterPlan;
  draft: Draft;
  pending: boolean;
  applied: boolean;
  required: boolean;
  canApply: boolean;
  change: (draft: Draft) => void;
  submit: () => void;
};

export function Setup({ row, plan, draft, pending, applied, required, canApply, change, submit }: Props) {
  const { fields, target } = draft;
  const terms = plan.terms.slice(0, plan.end - 1);
  const scale = row.homepage.capabilities.Target!;
  const value = targetValue(row, target);
  const { type, text } = target;
  return <div className="target-setup">
    <div className="result-line target-top">
      <div className="target-type" role="group" aria-label="Target Type">
        <h2>Target GPA</h2>
        {plan.end === 1 ? <span>SGPA</span> :
          <TargetTypes targetType={type} targetDisabled={false} firstSemester={false}
            onType={type => change({ ...draft, target: { type, text } })} />}
      </div>
      <div className="cgpa-controls">
        <NumericStepper label="Target GPA" variant="field" decimals={2} {...scale}
          draft={value === undefined ? { text, status: text ? "invalid" : "incomplete" } : { text, value, status: "valid" }}
          {...(value === undefined && { error: "Enter " + scale.min.toFixed(2) + "–" + scale.max.toFixed(2) + " with up to two decimal places." })}
          onDraftChange={d => { if (text !== d.text) change({ ...draft, target: { type, text: d.text } }); }} />
        {applied && <Button disabled={!canApply} onClick={submit}>Apply</Button>}
      </div>
    </div>
    {plan.end === 1 && <p>For Semester I, your SGPA and CGPA are equivalent.</p>}
    {pending && <p role="status">Apply your changes to update the marks plan.</p>}
    {type === "CGPA" && <div className="target-previous">
      <h2>Enter your previous SGPAs</h2>
      <div className="cgpa-grid">
        {terms.map((term, i) => <Semester key={term.key} term={term} field={fields[i]!} previous required={required}
          change={value => {
            const entry = { preset: false, fields };
            const next = changeSgpa(terms, entry, i, value);
            if (next !== entry) change({ target, fields: next.fields });
          }} />)}
      </div>
      {terms.some(t => t.basis === "synthetic") && <p>Previous semesters include synthetic planning weights.</p>}
    </div>}
    {!applied && <Button onClick={submit}>{type === "CGPA" ? "Generate My Marks Plan" : "Apply & Generate My Marks Plan"}</Button>}
  </div>;
}

export type Unreachable = Extract<Solution, { kind: "unreachable" }>;
export function UnreachableGoal({ goal, result, suggest }: {
  goal: Goal; result: Unreachable; suggest: (value: number) => void;
}) {
  const { theoretical, constrained, suggestion, blocked } = result;
  const previous = cumulativeEstimate(goal.previous);
  const locked = constrained !== theoretical;
  return <section className="target-limit" aria-label="Goal feasibility" role="region">
    <dl className="floating-overview-metrics">
      {previous !== null && <div className="floating-overview-metric"><dt>Current CGPA</dt><dd>{previous.toFixed(2)}*</dd></div>}
      <div className="floating-overview-metric"><dt>Target {goal.type}</dt><dd>{goal.value.toFixed(2)}</dd></div>
      <div className="floating-overview-metric"><dt>Highest Possible {goal.type}</dt><dd>{theoretical?.toFixed(2) ?? "—"}</dd></div>
    </dl>
    <p role="status">Your target {goal.type} is currently unreachable.{" "}
      {theoretical === null ? "Check the compulsory qualifying requirements." :
        <>The highest possible {goal.type} this semester, before considering locked marks, is {theoretical.toFixed(2)}.</>}
      {locked && (constrained === null ? " Your locked marks prevent a passing plan." :
        " With locked marks, the highest achievable " + goal.type + " is " + constrained.toFixed(2) + ".")}
      {blocked.length > 0 && " Review " + blocked.join(", ") + "."}
    </p>
    {suggestion !== null && <Button onClick={() => suggest(suggestion)}>Set My Goal to {suggestion.toFixed(2)}</Button>}
  </section>;
}
