import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { headers, staticFiles } from "./security.ts";
import { betaDigest } from "./src/domain/beta.ts";

function checked(path: string, digest: string) {
  const text = readFileSync("beta/" + path, "utf8");
  if (createHash("sha256").update(text).digest("hex") !== digest) throw new Error("Unexpected beta file " + path);
  return text;
}

export default defineConfig(({ mode }) => {
  if (mode !== "production") {
    throw new Error("Use npm run build and npm run preview.");
  }
  const files = staticFiles();
  const index = checked("catalogue.json", betaDigest);
  files.set("catalogue.json", index);
  for (const row of JSON.parse(index).configurations) {
    const name = "academic/" + row.homepage.resultHash + ".json";
    files.set(name, checked(name, row.homepage.resultHash));
  }
  return {
    publicDir: false, preview: { headers },
    plugins: [react(), {
      name: "beta-files",
      generateBundle() {
        for (const [fileName, source] of files) this.emitFile({ type: "asset", fileName, source });
      },
    }],
  };
});
