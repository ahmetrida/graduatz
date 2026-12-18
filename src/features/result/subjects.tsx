import { alternatives } from "../../domain/result/evaluate";
import { useId } from "react";
import { changeMark, choose, type Entry, type Mark } from "../../application/result-entry";
import type { Assessment, Course, ResultConfig, Slot } from "../../domain/result/config";
import type { SemesterResult } from "../../domain/result/evaluate";
import { Dropdown, LockToggle, NumericStepper, Slider } from "../../ui/fields";

type Editor = { entry: Entry; update: (next: Entry) => void };
type Outcome = SemesterResult["subjects"][number];

function AssessmentField({ course, part, field, shortfall, edit }: {
  course: Course; part: Assessment; field: Mark; shortfall?: number | undefined;
  edit: (change: Parameters<typeof changeMark>[3]) => void;
}) {
  const hint = useId();
  const label = part.label + " for " + course.title;
  const range = { min: 0, max: part.max, step: part.step };
  const valid = field.status === "valid";
  return <div className="result-assessment" data-below={!!shortfall}>
    <NumericStepper {...range} label={part.label} accessibleLabel={label} hintId={hint} disabled={field.locked}
      draft={field.status === "valid" ? { status: "valid", value: field.last, text: field.text }
        : { status: field.status, text: field.text }}
      onDraftChange={edit}
      trailingControl={<LockToggle label={"Lock " + label} locked={field.locked} disabled={!valid}
        onChange={locked => edit({ locked })} />} />
    <Slider {...range} label={label + " slider"} value={field.last} disabled={!valid || field.locked}
      onChange={value => edit({ status: "valid", value, text: String(value) })} />
    <p id={hint}>{shortfall ? <>{shortfall} more {shortfall === 1 ? "mark" : "marks"} needed to pass.</>
      : part.minimum === null ? "No separate minimum" : "Minimum Passing: " + part.minimum}</p>
  </div>;
}

function Note({ subject, parts }: { subject: Outcome; parts: Assessment[] }) {
  if (!subject || subject.passed) return null;
  const names = parts.filter(p => subject.failed.includes(p.id)).map(p => p.label.toLowerCase());
  if (subject.partial) return <p className="result-explanation">Separate passing is required. The subject is not passed
    because the {names.join(" and ")} {names.length > 1 || names[0]?.endsWith("s") ? "are" : "is"} below the minimum.</p>;
  if (!subject.failed.length && subject.unmetGroups.length) return <p className="result-explanation">
    Combined minimum not met for {subject.unmetGroups.join(", ")}.</p>;
  if (!subject.failed.length && subject.aggregateShortfall) return <p className="result-explanation">
    {subject.aggregateShortfall} more marks needed in total to pass.</p>;
  return null;
}

export function Subject({ config, slot, course, outcome, entry, update, allowGeneric }: Editor & {
  config: ResultConfig; slot: Slot; course: Course | undefined; outcome: Outcome;
  allowGeneric?: boolean;
}) {
  const heading = useId();
  const elective = (slot.common || slot.choices.length > 1) && !slot.linkedTo;
  const scheme = course && config.policy.schemes[course.scheme];
  const maximum = scheme?.components.reduce((n, p) => n + p.max, 0);
  const open = course && course.id === slot.common?.id;
  return <section aria-labelledby={heading} className="result-subject">
    <div className="result-line">
      <div className="result-identity">
        <h3 id={heading}>{course && course.code !== "—" && (elective || course.code !== course.title) && !open && <>{course.code}: </>}{elective || !course ? slot.label : course.title}</h3>
        {course && scheme && <p>{course.credits} {course.credits === 1 ? "Credit" : "Credits"} • {maximum} Marks • Passing {scheme.aggregate}</p>}
      </div>
      {course && <div className="result-grade">
        <div>Total marks<strong>{outcome ? outcome.obtained + "/" + outcome.maximum : "—"}</strong></div>
        <span className="result-badge" data-fail={outcome?.passed === false}>Grade <strong>{outcome?.grade ?? "—"}</strong></span>
      </div>}
    </div>
    {elective && <div className="result-elective">
      <Dropdown label={slot.label} placeholder={open ? "Unselected elective" : "Select " + slot.label}
        value={entry.choices[slot.id] ?? ""} options={[
          ...alternatives(config, slot, entry.choices).map(c => ({ value: c.id, label: c.optionLabel ?? c.title, aliases: [c.code] })),
          ...(allowGeneric && !open && slot.common ? [{ value: slot.common.id, label: "Unselected elective" }] : []),
        ]}
        onChange={id => update(choose(config, entry, slot.id, id))} />
    </div>}
    {course && scheme ? <>
      <div className="result-parts">
        {scheme.components.map(part => <AssessmentField key={course.id + "/" + part.id} course={course} part={part}
          field={entry.marks[course.id]![part.id]!} shortfall={outcome?.shortfalls[part.id]}
          edit={change => update(changeMark(entry, course.id, part, change))} />)}
      </div>
      <Note subject={outcome} parts={scheme.components} />
    </> : <p>{slot.linkedTo ? "Select the corresponding elective to load this subject." : "Select this elective to calculate your estimate."}</p>}
  </section>;
}

export function Qualifying({ qualifier, entry, update }: Editor & { qualifier: SemesterResult["qualifiers"][number] }) {
  const heading = useId();
  return <section className="result-subject" aria-labelledby={heading}>
    <div className="result-line">
      <div className="result-identity">
        <h3 id={heading}>{qualifier.label}</h3>
        <p>{qualifier.auditCredits
          ? qualifier.auditCredits + (qualifier.auditCredits === 1 ? " audit credit" : " audit credits")
          : "Non Credit"} • Passing Mandatory</p>
      </div>
      <span className="result-badge" data-fail={qualifier.passed === false}>
        {qualifier.passed === undefined ? "—" : qualifier.passed ? "PASS" : "FAIL"}
      </span>
    </div>
    <div role="radiogroup" aria-labelledby={heading} className="result-qualifier">
      {[true, false].map(pass => <label key={String(pass)}>
        <input type="radio" name={heading} checked={qualifier.passed === pass}
          onChange={() => update({ ...entry, qualifiers: { ...entry.qualifiers, [qualifier.id]: pass } })} />
        <span>{pass ? "Pass" : "Fail"}</span>
      </label>)}
    </div>
    <p>Pass is assumed for the initial simulation. This subject does not contribute towards SGPA.</p>
  </section>;
}
