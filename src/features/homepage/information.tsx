import { useId, useRef, useState, type FormEvent } from "react";
import { footerRoutes, type FooterPath } from "../../app/routes";
import { checkFeedback, type Delivery } from "../../application/feedback";
import { issueTypes, wordCount, type Errors, type Feedback } from "../../domain/feedback";
import type { Selection } from "../../domain/selection";
import { localReview } from "../../infrastructure/catalogue";
import { disposableDomains } from "../../infrastructure/disposable";
import { PageHero } from "../../ui/academic";
import { Button } from "../../ui/actions";
import { AttachmentField } from "../../ui/attachment";
import { Dropdown, TextField } from "../../ui/fields";
import type { Accent, Pet } from "../../ui/settings";
import { Privacy } from "./privacy";
import "./information.css";

const descriptions = {
  "/request-programme": "Can't find your programme? Let us know what you'd like us to add.",
  "/report-issue": "Help us make Graduatz more accurate and reliable.",
  "/privacy": "Understand how Graduatz handles your information.",
};
const issueOptions = issueTypes.map(label => ({ label, value: label }));


function LongText({ label, placeholder, value, error, onChange, countWords = false }: {
  label: string; placeholder: string; value: string; error?: string | undefined;
  onChange: (value: string) => void; countWords?: boolean;
}) {
  const id = useId();
  return (
    <div className="ds-field">
      <div className="long-text-heading">
        <label className="ds-field-label" htmlFor={id}>{label}</label>
        {countWords && value && <span>{wordCount(value)} / 500 words</span>}
      </div>
      <textarea className="ds-field-control" id={id} placeholder={placeholder} value={value}
        required={countWords} aria-invalid={error ? true : undefined}
        aria-describedby={error ? id + "-error" : undefined}
        onChange={event => onChange(event.currentTarget.value)} />
      {error && <span className="ds-field-error" id={id + "-error"}>{error}</span>}
    </div>
  );
}

type SubmissionProps = {
  deliver?: Delivery;
  invalid?: (value: boolean) => void;
  onReceipt: (message: string) => void;
};

function FeedbackForm({ initial, accent, invalid, deliver, onReceipt }: SubmissionProps & { initial: Feedback; accent: Accent }) {
  const [details, setDetails] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const action = details.kind === "issue" ? "Report" : "Request";

  function edit(field: keyof Errors, value: string) {
    invalid?.(false);
    setDetails({ ...details, [field]: value });
    const remaining = { ...errors };
    delete remaining[field];
    setErrors(remaining);
    setMessage("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || checking) return;
    setBusy(true);
    setMessage("");
    const result = await checkFeedback(details, attachment, disposableDomains, deliver);
    if (!form.current) return;
    setBusy(false);
    setErrors(result.status === "invalid" ? result.errors : {});
    switch (result.status) {
      case "invalid":
        invalid?.(true);
        requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
        break;
      case "unavailable":
        setMessage("Submission is not available yet. Nothing was sent.");
        break;
      case "failed":
        setMessage("Unable to submit. Please try again.");
        break;
      case "received":
        onReceipt(details.kind === "issue" ? "Thank you! We've received your issue report."
          : "Thank you! We've received your programme request.");
    }
  }

  return (
    <form ref={form} className="preview-card feedback-form" aria-label={action} noValidate
      aria-busy={busy} onSubmit={submit}>
      <fieldset disabled={busy}>
        {details.kind === "programme" ? <>
          <div className="preview-fields">
            <TextField label="University" placeholder="Enter University Name" required value={details.university}
              onChange={text => edit("university", text)} error={errors.university} />
            <TextField label="College (Optional)" placeholder="Enter College Name" value={details.college}
              onChange={text => edit("college", text)} />
            <TextField label="Stream" placeholder="Enter Your Stream" required value={details.stream}
              onChange={text => edit("stream", text)} error={errors.stream} />
            <TextField label="Credit Pattern (Optional)" placeholder="e.g. Credit Pattern 2024" value={details.pattern}
              onChange={text => edit("pattern", text)} />
          </div>
          <TextField label="Programme Name" placeholder="Enter Programme Name" required value={details.programme}
            onChange={text => edit("programme", text)} error={errors.programme} />
          <LongText label="Additional Information (Optional)" value={details.information}
            placeholder="Share your semester, syllabus link or other academic details."
            onChange={text => edit("information", text)} />
          <AttachmentField accent={accent} onChecking={setChecking} onChange={setAttachment} />
        </> : <>
          <Dropdown label="Issue Type" placeholder="Select issue type" options={issueOptions}
            value={details.issue} onChange={text => edit("issue", text)} error={errors.issue} />
          <div className="issue-description">
            <LongText label="Describe the Issue" placeholder="Tell us what went wrong." value={details.description}
              onChange={text => edit("description", text)} error={errors.description} countWords />
            <AttachmentField accent={accent} label="Attach Screenshot" privacyHintId="issue-privacy" onChecking={setChecking} onChange={setAttachment} />
          </div>
          <TextField label="Email (Optional)" placeholder="Enter your email address" inputMode="email"
            value={details.email} onChange={text => edit("email", text)} error={errors.email} />
          <p className="attachment-notice"><span aria-hidden="true" className="attachment-icon attachment-icon--info" />
            <span>Provide your email if you'd like us to follow up.{" "}
              <span id="issue-privacy">Please avoid sharing personal or confidential documents.</span>
            </span></p>
        </>}
      </fieldset>
      {message && <div className="attachment-error">
        <span className="attachment-icon attachment-icon--error" aria-hidden="true" />
        <p role="alert">{message}</p>
        <button type="button" aria-label="Dismiss submission message" onClick={() => setMessage("")}>
          <span className="attachment-icon attachment-icon--remove" aria-hidden="true" />
        </button>
      </div>}
      <Button type="submit" disabled={busy || checking}>{busy ? (deliver ? "Submitting " + action + "…" : "Checking…") : "Submit " + action}</Button>
    </form>
  );
}

export default function InformationPage({ page, pet, accent, prefill, paper, ...submission }: SubmissionProps & {
  page: FooterPath; pet: Pet | null; accent: Accent; prefill: Selection; paper?: string | undefined;
}) {
  const [invalid, setInvalid] = useState(false);
  return (
    <main className="preview-main site-gutters">
      <PageHero focusTitle pet={pet} behaviour={{ pose: invalid ? "error" : "neutral" }} title={page === "/privacy" ? "Privacy and Data" : footerRoutes[page]}
        description={descriptions[page]} />
      {page === "/privacy" ? <Privacy /> : <div className="feedback-content">
        <FeedbackForm {...submission} invalid={setInvalid} accent={accent} initial={page === "/request-programme"
          ? { kind: "programme", university: prefill.universityId ?? "", college: "", stream: prefill.streamId ?? "",
            pattern: prefill.creditPatternId ?? "", programme: prefill.programmeId ?? "", information: "" }
          : { kind: "issue", issue: paper ? "Missing or incorrect question paper" : "",
            description: paper ? "Paper " + paper + " — " : "", email: "" }} />
        {!submission.deliver && !localReview && <p className="feedback-local">Local validation only. Submissions and file uploads are unavailable.</p>}
      </div>}
    </main>
  );
}
