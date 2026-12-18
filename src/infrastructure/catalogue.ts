import { readIndex } from "../domain/catalogue";

import { betaDigest } from "../domain/beta";
export const beta = import.meta.env.MODE === "production";
export const localReview = import.meta.env.MODE === "showcase" || import.meta.env.MODE === "development";
export const regression = import.meta.env.MODE === "regression";
export const reviewMode = regression || import.meta.env.MODE === "showcase" || import.meta.env.DEV;

export async function loadCatalogue(signal: AbortSignal) {
  const response = await fetch("/catalogue.json", {
    signal, cache: "no-cache", mode: "same-origin", credentials: "same-origin",
  });
  if (!response.ok) throw new Error("Catalogue unavailable");
  if (beta) {
    const bytes = await response.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    if (Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("") !== betaDigest) {
      throw new Error("Unexpected beta catalogue");
    }
    return readIndex(JSON.parse(new TextDecoder().decode(bytes)), "working");
  }
  return readIndex(await response.json(), regression ? "fixture" : reviewMode ? "working" : "verified");
}
