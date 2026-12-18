import type { Request } from "../domain/target/plan";
import type { Solution } from "../domain/target/solve";

type Reply = { id: number; solution: Solution };
const newWorker = () => new Worker(new URL("./target.worker.ts", import.meta.url), { type: "module" });

// Lazy, one worker per open planner. Cancellation interrupts even a synchronous
// grid search. Ignore any queued replies from abandoned or completed requests.
export function targetJob(create = newWorker) {
  let serial = 0;
  let worker: Worker | undefined;
  let active: number | undefined;
  let timeout: ReturnType<typeof setTimeout>;
  function cancel() {
    active = undefined;
    clearTimeout(timeout);
    worker?.terminate();
    worker = undefined;
  }
  function run(request: Request, done: (solution: Solution | null) => void) {
    if (active !== undefined) return;
    const id = ++serial;
    active = id;
    function finish(result: Solution | null) {
      if (active !== id) return;
      clearTimeout(timeout);
      active = undefined;
      if (!result) cancel();
      if (worker) worker.onmessage = worker.onerror = worker.onmessageerror = null;
      done(result);
    }
    try {
      worker ??= create();
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data.id === id) finish(data.solution);
      };
      worker.onerror = worker.onmessageerror = () => finish(null);
      timeout = setTimeout(() => finish(null), 10000);
      worker.postMessage({ id, request });
    } catch {
      finish(null);
    }
  }
  return { run, cancel };
}
