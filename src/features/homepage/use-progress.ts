import { useEffect, useRef, useState } from "react";
import { emptyProgress, restore, snapshot, type Progress } from "../../application/progress";
import type { Offering } from "../../domain/selection";
import { loadCatalogue } from "../../infrastructure/catalogue";
import { createProgressStore, ProgressConflict } from "../../infrastructure/storage";

type Catalogue = { status: "loading" | "failed" } | { status: "ready"; rows: Offering[] };

export function useProgress() {
  const [catalogue, setCatalogue] = useState<Catalogue>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState(emptyProgress);
  const [remember, setRemember] = useState(false);
  const [storageWarning, setStorageWarning] = useState("");
  const [outdated, setOutdated] = useState(false);
  const latest = useRef(0);
  const [store] = useState(createProgressStore);

  function conflict() {
    ++latest.current;
    setRemember(false);
    setStorageWarning("Saved progress changed in another tab. Your changes stay in this tab only. Reload to use the latest copy.");
  }

  useEffect(() => store.onReset(conflict), [store]);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    let active = true;
    loadCatalogue(controller.signal).then(async rows => {
      clearTimeout(timeout);
      if (!active) return;
      try {
        const token = latest.current;
        const raw = await store.read(() => snapshot(rows, emptyProgress()));
        if (!active) return;
        if (token === latest.current && raw !== undefined) {
          const saved = restore(rows, raw);
          setProgress(saved.progress);
          setOutdated(saved.changed);
          setRemember(true);
        }
      } catch {
        if (active) setStorageWarning("Saved progress could not be read. You can continue in this session.");
      }
      if (active) setCatalogue({ status: "ready", rows });
    }).catch(() => {
      if (active) setCatalogue({ status: "failed" });
    });
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt, store]);

  function persist(next: Progress, action: "save" | "clear" | "disable") {
    if (catalogue.status !== "ready") return;
    const token = ++latest.current;
    const enabled = action === "save" || (action === "clear" && remember);
    setRemember(enabled);
    const data = enabled ? snapshot(catalogue.rows, next) : undefined;
    const task = action === "save" ? store.write(data) : store.reset(data);
    task.then(() => {
      if (token === latest.current) setStorageWarning("");
    }).catch(error => {
      if (token !== latest.current) return;
      if (error instanceof ProgressConflict) return conflict();
      setRemember(false);
      setStorageWarning(action === "save"
        ? "Could not save progress. An older copy may remain on this device."
        : "Could not remove saved progress. Use Clear Academic Progress to retry.");
    });
  }

  return {
    catalogue, progress, remember, storageWarning, outdated,
    retry() { setCatalogue({ status: "loading" }); setAttempt(n => n + 1); },
    update(next: Progress) {
      setProgress(next);
      setOutdated(false);
      if (remember) persist(next, "save");
    },
    setRemember(enabled: boolean) { persist(progress, enabled ? "save" : "disable"); },
    clear() {
      const empty = emptyProgress();
      setProgress(empty);
      setOutdated(false);
      persist(empty, "clear");
    },
  };
}
