import { solve } from "../domain/target/solve";
import type { Request } from "../domain/target/plan";

self.onmessage = ({ data }: MessageEvent<{ id: number; request: Request }>) => {
  const start = performance.now();
  const solution = solve(data.request);
  self.postMessage({ id: data.id, solution, duration: performance.now() - start });
};
