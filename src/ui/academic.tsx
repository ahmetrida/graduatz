import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { features, fields, type Feature, type Field, type Selection } from "../domain/selection";
import { Button } from "./actions";
import { Companion, type Behaviour } from "./companion";
import type { mascotPortraits } from "./assets";
import { Dropdown, NumericStepper, type NumericDraft } from "./fields";

const copy = {
  Result: ["Estimate your expected semester result using your marks.", "Enter Subject Marks"],
  CGPA: ["Calculate your cumulative GPA and equivalent percentage.", "Enter Semester SGPAs"],
  Target: ["Find the marks you need to achieve your target GPA.", "Find Required Marks"],
  PYQs: ["Explore previous question papers for your subjects.", "Find Question Papers"],
} as const;
const labels = {
  universityId: "University", streamId: "Stream", creditPatternId: "Credit Pattern",
  programmeId: "Programme", semesterId: "Semester",
};

export function PageHero({ pet, title, description, focusTitle = false, behaviour = {} }: {
  behaviour?: Behaviour;
  focusTitle?: boolean;
  pet: keyof typeof mascotPortraits | null; title: string; description: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (focusTitle) heading.current?.focus({ preventScroll: true });
  }, [focusTitle]);
  return (
    <div className="preview-hero">
      {pet && <Companion key={pet} pet={pet} behaviour={behaviour} />}
      <div className="preview-intro">
        <h1 ref={heading} tabIndex={focusTitle ? -1 : undefined}>{title}</h1>
        <p>{description}</p>
      </div>
    </div>
  );
}

type Props = {
  pet: keyof typeof mascotPortraits | null;
  feature: Feature;
  onFeature: (feature: Feature) => void;
  selection: Selection;
  options: (field: Field) => { value: string; label: string; aliases?: readonly string[] }[];
  onSelect: (field: Field, value: string) => void;
  onRequest: () => void;
  firstSemester: boolean;
  targetType: "CGPA" | "SGPA";
  onType: (type: "CGPA" | "SGPA") => void;
  goal: NumericDraft;
  onGoal: (draft: NumericDraft) => void;
  scale?: { min: number; max: number; step: number } | null | undefined;
  onProceed: () => void;
  busy?: boolean;
  unavailable?: boolean;
  example?: boolean;
  paperDiscovery?: ReactNode;
  children?: ReactNode;
};

export function TargetTypes({ targetDisabled, firstSemester, targetType, onType }:
  Pick<Props, "firstSemester" | "targetType" | "onType"> & { targetDisabled: boolean }) {
  return <div className="preview-target-types" data-disabled={targetDisabled}>
    {(["CGPA", "SGPA"] as const).map(type => (
      <label key={type}>
        <input type="radio" name="target-type" value={type}
          checked={(firstSemester ? "SGPA" : targetType) === type}
          disabled={targetDisabled || (firstSemester && type === "CGPA")}
          onChange={() => onType(type)} />
        <span>{type}</span>
      </label>
    ))}
  </div>;
}

export function AcademicPage({
  pet, feature, onFeature, selection, options, onSelect, onRequest, firstSemester,
  targetType, onType, goal, onGoal, scale, onProceed, busy, unavailable, example, paperDiscovery, children,
}: Props) {
  const [error, setError] = useState<Field | "goal" | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const [description, action] = copy[feature];
  const targetDisabled = !selection.semesterId || !scale;
  const goalError = goal.status === "invalid" && scale
    ? `Enter a GPA between ${scale.min.toFixed(2)} and ${scale.max.toFixed(2)}.`
    : error === "goal" ? "Enter your target GPA." : undefined;

  function validate() {
    if (busy || unavailable) return;
    const missing = fields.find(field => !selection[field]);
    const unresolved = missing ?? (feature === "Target" && goal.status !== "valid" ? "goal" : null);
    setError(unresolved);
    if (!unresolved) onProceed();
    else requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  }

  return (
    <main className={"preview-main site-gutters" + (example ? "" : " academic-home")}>
      <PageHero pet={pet} behaviour={{ home: !example, pose: error ? "error" : "neutral" }} title="Make sense of your grades." description={description} />
      <div className="preview-tabs" role="group" aria-label={example ? "Feature preview" : "Feature"}>
        {features.map(name => (
          <Button key={name} variant="tab" aria-pressed={name === feature} onClick={() => {
            setError(null);
            onFeature(name);
          }}>{name}</Button>
        ))}
      </div>
      {paperDiscovery ?? <form ref={form} className="preview-card preview-selection" aria-label="Academic Details"
        noValidate onSubmit={event => { event.preventDefault(); validate(); }}>
        <div className="preview-fields">
          {fields.map((field, index) => {
            const label = field === "semesterId" && feature === "CGPA" ? "Up to Semester" : labels[field];
            const items = options(field);
            const disabled = !!busy || (index > 0 && !selection[fields[index - 1]!]);
            return (
              <Dropdown key={field} label={label} value={selection[field] ?? ""}
                options={label === "Up to Semester"
                  ? items.map(option => ({ ...option, label: "Up to " + option.label })) : items}
                placeholder={"Select " + labels[field]} searchable={(field === "universityId" && items.length > 0) || items.length > 10}
                searchPlaceholder={"Search a " + labels[field].toLowerCase()}
                disabled={disabled}
                onChange={value => { setError(null); onSelect(field, value); }}
                request={{ label: labels[field] + " not listed?", onClick: onRequest }}
                {...(error === field && !disabled && !selection[field] ? { error: "Select your " + labels[field].toLowerCase() + "." } : {})} />
            );
          })}
          {feature === "Target" && <>
            <div className="ds-field" role="group" aria-label="Target Type">
              <span className="ds-field-label">Target Type</span>
              {firstSemester && !example
                ? <span className="ds-field-control semester-type">SGPA</span>
                : <TargetTypes firstSemester={firstSemester} targetDisabled={targetDisabled} targetType={targetType} onType={onType} />}
              {firstSemester && <span className="semester-note">For Semester I, your SGPA and CGPA are equivalent.</span>}
            </div>
            <NumericStepper key={selection.semesterId} label="Target GPA" draft={goal} variant="field" placeholder="Enter Target GPA"
              min={scale?.min ?? 0} max={scale?.max ?? 0} step={scale?.step ?? 0.01}
              disabled={targetDisabled} showMaximum={false} decimals={2}
              onDraftChange={draft => { setError(null); onGoal(draft); }}
              {...(goalError ? { error: goalError } : {})} />
          </>}
        </div>
        <Button type="submit" disabled={busy || unavailable}>{action}</Button>
        {children}
      </form>}
      <p className="preview-note">No sign-in required. Free to use. Your progress is saved locally when enabled.
        {!example && <small className="coverage-note">{import.meta.env.MODE === "production" ? "SPPU non-autonomous programmes only. Check provisional rules with your university." : "Only verified SPPU non-autonomous programmes are supported."}</small>}
      </p>
    </main>
  );
}
