import { z } from "zod";
import { allowedCapabilities, fields, homepageSchema, type Offering } from "./selection.ts";

const identifier = z.string().regex(/^\S+$/, "Use an identifier without whitespace.");

const academicSelectionSchema = z.strictObject({
  universityId: identifier,
  streamId: identifier,
  creditPatternId: identifier,
  programmeId: identifier,
  semesterId: identifier,
});

const configurationReferenceSchema = z.strictObject({
  configurationId: identifier,
  datasetRevision: identifier,
  regulationRevision: identifier,
  selection: academicSelectionSchema,
  homepage: homepageSchema.optional(),
});

export const catalogueManifestSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    configurations: z.array(configurationReferenceSchema),
  })
  .superRefine(({ configurations }, context) => {
    const identities = new Set<string>();
    const seenIds = new Set<string>();

    for (const [index, configuration] of configurations.entries()) {
      const { configurationId } = configuration;

      if (seenIds.has(configurationId)) {
        context.addIssue({
          code: "custom",
          path: ["configurations", index, "configurationId"],
          message: "Configuration IDs must be unique in the catalogue.",
        });
      }

      seenIds.add(configurationId);
      const key = JSON.stringify(fields.map(field => configuration.selection[field]));
      if (identities.has(key)) {
        context.addIssue({ code: "custom", path: ["configurations", index, "selection"],
          message: "Only one active revision is allowed per academic selection." });
      }
      identities.add(key);
    }
  });

export function readIndex(input: unknown, source: Offering["homepage"]["source"]): Offering[] {
  const { configurations } = catalogueManifestSchema.parse(input);
  return configurations.flatMap(({ homepage, ...reference }) => {
    if (!homepage || homepage.source !== source) return [];
    if (reference.selection.universityId !== "sppu") return [];
    if ((source === "working") !== Boolean(homepage.review)) return [];
    if (!allowedCapabilities(homepage)) return [];
    return [{ ...reference, homepage }];
  });
}
