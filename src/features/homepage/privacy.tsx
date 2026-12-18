import { localReview } from "../../infrastructure/catalogue";
import { useId, useState } from "react";

const topics = [
  ["Your academic data", localReview ? "Calculations stay on this device. If you create a review link, anyone with the link and preview access can copy or forward the estimate. Links expire after 90 days or on restart. A separate deletion key revokes access. Existing copies can remain." : "Academic calculations take place locally in your browser. Your marks and GPA values are not submitted as part of normal calculations."],
  ["Local storage", "Your preferences and academic progress may be stored in your browser. Saving academic progress can be managed through Settings."],
  ["Information you submit", localReview ? "Test submissions, optional email and quarantined attachments remain in preview server memory for up to 24 hours or until restart. Only an authorised administrator can inspect the form text or delete it. No external delivery." : "Programme requests, issue reports and attachments stay in this page while you review them. Submission is currently unavailable."],
  ["External resources", "The official SPPU links take you to the university website. Graduatz adds no marks or academic selections to those links and suppresses the referrer. The university sets its own privacy terms."],
  ["Manage your data", "You can manage or clear your locally saved academic progress through Settings."],
  ["Privacy enquiries", "For privacy questions, email "],
] as const;

function Topic({ number, title, body }: { number: number; title: string; body: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <section className="privacy-topic">
      <h2>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <span aria-hidden="true">{number}</span>{title}<span aria-hidden="true" />
        </button>
      </h2>
      <p id={id} hidden={!open}>{body}{title === "Privacy enquiries" && <a href="mailto:ahmetrida51@gmail.com">ahmetrida51@gmail.com</a>}</p>
    </section>
  );
}

export function Privacy() {
  return (
    <div className="privacy-topics">
      {topics.map(([title, body], index) => <Topic key={title} number={index + 1} title={title} body={body} />)}
    </div>
  );
}
