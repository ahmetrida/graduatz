import { z } from "zod";

export const tabs = ["All", "Exact", "Relevant"] as const;
export const filtersSchema = z.strictObject({
  search: z.string().max(160), subject: z.string().max(256), session: z.string().max(560), tab: z.enum(tabs),
});
export type Filters = z.infer<typeof filtersSchema>;
export const defaults: Filters = { search: "", subject: "", session: "", tab: "All" };
export const backlog = "@backlog";
export type PaperContext = { key: string; failed: string[]; selected: string[] };
export function hasFilters(f: Filters) {
  return !!(f.search || f.subject || f.session || f.tab !== "All");
}

