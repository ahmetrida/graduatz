import { z } from "zod";

export const issueTypes = [
  "Incorrect academic details",
  "Incorrect calculation",
  "Missing or incorrect question paper",
  "Technical issue",
] as const;

export type RequestDetails = {
  kind: "programme";
  university: string;
  college: string;
  stream: string;
  pattern: string;
  programme: string;
  information: string;
};
export type IssueDetails = { kind: "issue"; issue: string; description: string; email: string };
export type Feedback = RequestDetails | IssueDetails;
export type Errors = Partial<Record<keyof RequestDetails | keyof IssueDetails, string>>;

export function wordCount(text: string) {
  return text.match(/\S+/gu)?.length ?? 0;
}

export function validateFeedback(details: Feedback, domains: ReadonlySet<string>): Errors {
  const errors: Errors = {};
  if (details.kind === "programme") {
    if (!details.university.trim()) errors.university = "Enter your university name.";
    if (!details.stream.trim()) errors.stream = "Enter your stream.";
    if (!details.programme.trim()) errors.programme = "Enter your programme name.";
  } else {
    if (!issueTypes.some(type => type === details.issue)) errors.issue = "Select an issue type.";
    const words = wordCount(details.description);
    if (words < 5 || words > 500) errors.description = "Please describe the issue in 5–500 words.";
    const email = details.email.trim();
    if (email && !z.email().safeParse(email).success) {
      errors.email = "Enter a valid email address.";
    } else if (email) {
      const parts = email.slice(email.lastIndexOf("@") + 1).toLowerCase().split(".");
      while (parts.length > 1) {
        if (domains.has(parts.join("."))) {
          errors.email = "Please enter a non-temporary email address.";
          break;
        }
        parts.shift();
      }
    }
  }
  return errors;
}
