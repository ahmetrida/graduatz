import { z } from "zod";
import { regression, reviewMode } from "./catalogue";

const preferencesSchema = z.strictObject({
  accent: z.enum(["green", "pink", "saffron", "yellow", "purple"]),
  appearance: z.enum(["light", "dark"]),
  pet: z.enum(["soren", "sabriel", "lucan", "elowen", "cassian"]),
  showPet: z.boolean(),
  sound: z.boolean(),
});
export type Preferences = z.infer<typeof preferencesSchema>;
const defaults: Preferences = { accent: "purple", appearance: "light", pet: "cassian", showPet: true, sound: false };
const prefix = regression ? "graduatz-regression" : reviewMode ? "graduatz-review" : "graduatz";
const preferencesKey = prefix + "-preferences-v1";

export function readPreferences() {
  try {
    const json = localStorage.getItem(preferencesKey);
    return { value: json ? preferencesSchema.parse(JSON.parse(json)) : defaults, warning: "" };
  } catch {
    return { value: defaults, warning: "Could not load preferences. You can still change them for this session." };
  }
}

export function savePreferences(value: Preferences) {
  try {
    localStorage.setItem(preferencesKey, JSON.stringify(value));
    return "";
  } catch {
    return "Could not save preferences. Changes apply to this session only.";
  }
}

// A reset must outlive a failed IndexedDB transaction. Only the reset identifier
// and whether to retain opt-in go in localStorage, never academic inputs.
const resetKey = prefix + "-progress-reset-v1";
const recordSchema = z.object({
  generation: z.string().nullable(),
  revision: z.uuid(),
  data: z.unknown(),
});
type Saved = z.infer<typeof recordSchema>;
export class ProgressConflict extends Error {}

type Update = (store: IDBObjectStore, raw: unknown) => Saved;

function transaction(apply: Update) {
  return new Promise<Saved>((resolve, reject) => {
    const request = indexedDB.open(prefix + "-progress", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("homepage");
    let blocked = false;
    request.onerror = request.onblocked = () => {
      blocked = true;
      reject(new Error("Progress storage unavailable"));
    };
    request.onsuccess = () => {
      const db = request.result;
      try {
        if (blocked) return;
        // IndexedDB serialises readwrite transactions across tabs. Compare the
        // revision and replace the snapshot inside that same transaction.
        const tx = db.transaction("homepage", "readwrite");
        const store = tx.objectStore("homepage");
        const read = store.get("current");
        let result: Saved;
        read.onsuccess = () => {
          try {
            result = apply(store, read.result);
          } catch (error) {
            tx.abort();
            reject(error);
          }
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(new Error("Progress update failed"));
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

function unpack(raw: unknown): Saved {
  // Existing v1 snapshots predate the first reset and have no revision.
  if (raw === undefined || (raw && typeof raw === "object" && "version" in raw && raw.version === 1)) {
    return { generation: null, revision: raw === undefined ? "absent" : "legacy", data: raw };
  }
  return recordSchema.parse(raw);
}

function replace(store: IDBObjectStore, generation: string | null, data: unknown): Saved {
  if (data === undefined) {
    store.delete("current");
    return { generation, revision: "absent", data };
  }
  const saved = { generation, revision: crypto.randomUUID(), data };
  store.put(saved, "current");
  return saved;
}

export function createProgressStore() {
  let generation: string | null | undefined;
  let revision: string | undefined;
  let queue = Promise.resolve<unknown>(undefined);

  function enqueue(apply: Update) {
    const run = async () => {
      const saved = await transaction(apply);
      generation = saved.generation;
      revision = saved.revision;
      return saved.data;
    };
    queue = queue.then(run, run);
    return queue;
  }

  return {
    read(empty: () => unknown) {
      return enqueue((store, raw) => {
        const marker = localStorage.getItem(resetKey);
        const saved = unpack(raw);
        if (raw === undefined) return { ...saved, generation: marker };
        if (saved.generation === marker) return saved;
        // Retry an interrupted reset before exposing anything to restore().
        return replace(store, marker, marker?.startsWith("clear:") ? empty() : undefined);
      });
    },
    write(data: unknown) {
      return enqueue((store, raw) => {
        const saved = unpack(raw);
        if (generation === undefined) throw new Error("Progress storage unavailable");
        if (generation !== localStorage.getItem(resetKey)
          || revision !== saved.revision || (raw !== undefined && saved.generation !== generation)) {
          throw new ProgressConflict();
        }
        return replace(store, generation, data);
      });
    },
    reset(empty?: unknown) {
      let marker: string | undefined;
      try {
        const current = localStorage.getItem(resetKey);
        if (current !== generation && empty !== undefined) return Promise.reject(new ProgressConflict());
        const next = (empty === undefined ? "off:" : "clear:") + crypto.randomUUID();
        localStorage.setItem(resetKey, next);
        marker = next;
      } catch {
        // Still attempt physical removal when the browser blocks localStorage.
      }
      return enqueue((store, raw) => {
        // Another tab can recover this reset and save again before our open
        // request completes. A record under the new marker belongs to that tab.
        if (marker !== undefined && (marker !== localStorage.getItem(resetKey)
          || recordSchema.safeParse(raw).data?.generation === marker)) throw new ProgressConflict();
        return replace(store, marker ?? generation ?? null, empty);
      });
    },
    onReset(notify: () => void) {
      const change = (event: StorageEvent) => {
        if ((event.key === resetKey || event.key === null) && event.newValue !== generation) notify();
      };
      window.addEventListener("storage", change);
      return () => window.removeEventListener("storage", change);
    },
  };
}
