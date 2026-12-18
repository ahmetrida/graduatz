import { Exports } from "../reports/exports";
import { useEffect, useRef, useState } from "react";
import { planningNote } from "../../domain/cgpa";
import { disclaimer, type snapshot } from "../../domain/target/plan";
import { Portrait, targetReaction } from "../../ui/companion";
import type { mascotPortraits } from "../../ui/assets";
import { FloatingOverview } from "../../ui/layers";
import { Button } from "../../ui/actions";

type Props = {
  source: import("../../application/report").Source | null;
  current: ReturnType<typeof snapshot>;
  goal: NonNullable<ReturnType<typeof snapshot>>["goal"];
  review: string;
  pet: keyof typeof mascotPortraits | null;
  hidden: boolean;
  blocked: string | null;
  regenerate: () => void;
  disabled: boolean;
};

export function Summary({ source, current, goal, review, pet, hidden, blocked, regenerate, disabled }: Props) {
  const summary = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    const subjects = document.querySelectorAll(".target-main .result-subject");
    if (!("IntersectionObserver" in window)) return;
    const visible = new Set<Element>();
    const observer = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (e.isIntersecting) visible.add(e.target);
        else visible.delete(e.target);
      }
      setEditing(visible.size > 0);
    });
    subjects.forEach(s => observer.observe(s));
    return () => observer.disconnect();
  }, []);
  const items = [
    { label: "Target " + goal.type, value: goal.value.toFixed(2) },
    { label: "Estimated " + goal.type, value: current ? current.gpa.toFixed(2) + (current.provisional ? "*" : "") : "—" },
    { label: "Estimated Marks", value: current ? current.result.obtained + "/" + current.result.maximum : "—" },
    { label: "Goal Status", value: !current ? "Pending" : current.met ? "MET" : "NOT MET",
      ...(current && { tone: current.met ? "success" as const : "error" as const }) },
  ];
  return <>
    <section ref={summary} className="result-summary" aria-label="Marks plan summary">
      <dl className="floating-overview-metrics" aria-live="polite" aria-atomic="true">
        {items.map(item => <div className="floating-overview-metric" key={item.label}>
          <dt>{item.label}</dt><dd data-tone={item.tone}>{item.value}</dd>
        </div>)}
      </dl>
      <div className="result-feedback">
        {pet && <Portrait pet={pet} pose={targetReaction(current)} />}
        <div>
          {!current ? <p>Complete the highlighted marks to update your estimate.</p> : <>
            {current.met && <p>Great! This marks plan meets your {goal.type} goal.</p>}
            {!current.enough && <p>Your current marks fall short of your {goal.type} goal.</p>}
            {current.result.status === "fail" && <p>Some compulsory passing requirements are unmet.</p>}
            {blocked && <p>{blocked}</p>}
            {!current.met && !blocked && <p>Review your marks and locked values.</p>}
          </>}
        </div>
      </div>
      <div className="result-notes">
        {current && current.previousFailures.length > 0 && <p>Previous failure or risk in {current.previousFailures.map(t => t.label).join(", ")}.
          This plan cannot clear earlier academic requirements.</p>}
        {goal.previous.some(s => s.hypothetical) && <p>Hypothetical SGPAs do not clear the original failures.</p>}
        <p>{review}</p>
        {current?.result.subjects.some(s => s?.unselected) && <p>Unselected electives use provisional slot values.</p>}
        <p>{disclaimer}</p>
        <p>*{planningNote}</p>
      </div>
      <div className="result-exports">
        <Exports label="Download My Marks Plan" source={source} />
        <Button variant="secondary" disabled={disabled} onClick={regenerate}>Regenerate Marks Plan</Button>
      </div>
    </section>
    <FloatingOverview beforeTargetOnly targetRef={summary} items={items} hidden={hidden || !editing} />
  </>;
}
