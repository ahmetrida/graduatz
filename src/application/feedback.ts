import { validateFeedback, type Errors, type Feedback } from "../domain/feedback";

export type Delivery = (fields: Feedback, attachment: File | null) => Promise<{ received: boolean }>;
export type FeedbackResult =
  | { status: "invalid"; errors: Errors }
  | { status: "unavailable" | "failed" | "received" };

// A locally valid form alone is never a receipt.
export async function checkFeedback(
  fields: Feedback, attachment: File | null,
  loadDomains: () => Promise<ReadonlySet<string>>, deliver?: Delivery,
): Promise<FeedbackResult> {
  try {
    const email = fields.kind === "issue" ? fields.email.trim() : "";
    const errors = validateFeedback(fields, email ? await loadDomains() : new Set());
    if (Object.keys(errors).length) return { status: "invalid", errors };
    if (!deliver) return { status: "unavailable" };
    const receipt = await deliver(fields.kind === "issue" ? { ...fields, email } : fields, attachment);
    return { status: receipt.received === true ? "received" : "failed" };
  } catch {
    return { status: "failed" };
  }
}
