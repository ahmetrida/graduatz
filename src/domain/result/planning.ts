import { units } from "./config.ts";
import { weightedGpa } from "./evaluate.ts";

// Planning only. Weights are the GPA-bearing credits of the respective semesters.
// Keep hundredths intact, including zero SGPAs, until the final division.
export function cumulativeEstimate(semesters: readonly { sgpa: number; weight: number }[]) {
  let points = 0, total = 0;
  for (const { sgpa, weight } of semesters) {
    if (!(sgpa >= 0 && sgpa <= 10 && weight > 0 && weight <= 10000)
        || units(sgpa) / 100 !== sgpa || units(weight) / 100 !== weight) return null;
    points += units(sgpa) * units(weight);
    total += units(weight);
  }
  return weightedGpa(points, total * 100, { decimals: 2, rounding: "half-up" });
}

// Use only earned credits applicable to the pathway. This cannot certify a degree.
export function creditsRemaining(earned: number, years: 3 | 4, fourYearPathway: boolean) {
  if (!Number.isFinite(earned) || earned < 0 || units(earned) / 100 !== earned ||
      (years === 4 && !fourYearPathway)) return null;
  return Math.max(0, units(years === 3 ? 132 : 176) - units(earned)) / 100;
}
