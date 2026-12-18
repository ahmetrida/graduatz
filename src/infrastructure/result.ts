import { resultSchema, type ResultConfig } from "../domain/result/config";
import { supports, type Offering } from "../domain/selection";

export class UnsupportedResult extends Error {}
const loaded = new Map<string, ResultConfig>();

export async function loadResult(row: Offering, signal: AbortSignal) {
  const digest = row.homepage.resultHash;
  if (!digest || !supports(row, "Result")) throw new UnsupportedResult();
  let config = loaded.get(digest);
  if (!config) {
    const response = await fetch("/academic/" + digest + ".json", {
      signal, mode: "same-origin", credentials: "same-origin",
    });
    if (!response.ok) throw new Error("Could not fetch semester");
    const bytes = await response.arrayBuffer();
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    if (Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("") !== digest) throw new UnsupportedResult();
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      throw new UnsupportedResult();
    }
    const parsed = resultSchema.safeParse(raw);
    if (!parsed.success) throw new UnsupportedResult();
    config = parsed.data;
    if (loaded.size >= 8) loaded.delete(loaded.keys().next().value!);
    loaded.set(digest, config);
  }
  if (config.basis !== row.homepage.planning?.basis || config.source !== row.homepage.source || config.configurationId !== row.configurationId
     || config.datasetRevision !== row.datasetRevision || config.regulationRevision !== row.regulationRevision) {
    throw new UnsupportedResult();
  }
  return config;
}
