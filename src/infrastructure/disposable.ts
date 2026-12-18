// CC0 snapshot from disposable-email-domains/disposable-email-domains.
// Only load this list for a report with a supplied email. Never look up the address remotely.
let cached: Set<string> | undefined;
export async function disposableDomains() {
  if (!cached) {
    const { default: data } = await import("./disposable-domains.txt?raw");
    cached = new Set(data.trim().split("\n"));
  }
  return cached;
}
