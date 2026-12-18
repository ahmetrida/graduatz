import type { Offering } from "../domain/selection.ts";
import type { ResultConfig } from "../domain/result/config.ts";
import type { SemesterResult } from "../domain/result/evaluate.ts";
import type { snapshot } from "../domain/target/plan.ts";
import { type estimateCgpa } from "../domain/cgpa.ts";

export type Complete = Exclude<SemesterResult, { status: "incomplete" }>;
export type Source = { row: Offering } & (
  | { kind: "Result"; config: ResultConfig; result: Complete }
  | { kind: "CGPA"; result: NonNullable<ReturnType<typeof estimateCgpa>> }
  | { kind: "Target"; config: ResultConfig; result: NonNullable<ReturnType<typeof snapshot>> }
);

