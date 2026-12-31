import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import path from "node:path";

export async function fingerprint(sourceRoot, files, extraPaths) {
  const hash = createHash("sha256");
  async function add(relative) {
    hash.update(relative).update("\0").update(await readFile(path.join(sourceRoot, relative))).update("\0");
  }
  async function visit(relative) {
    for (const name of (await readdir(path.join(sourceRoot, relative))).sort()) {
      if (name === "release.generated.ts" || /\.test\./.test(name)) continue;
      if (relative === "web/public" && ["benchmarks", "results", "bundles", "release.json"].includes(name)) continue;
      const child = path.join(relative, name);
      if ((await lstat(path.join(sourceRoot, child))).isDirectory()) await visit(child);
      else await add(child);
    }
  }
  for (const folder of ["web/app", "web/components", "web/lib", "web/shared", "web/public"]) await visit(folder);
  for (const file of ["benchmarks/catalog.json", "benchmarks/dataset-profiles.json", "reports/metadata.json", "web/next.config.ts", "web/package.json", "package-lock.json"]) await add(file);
  for (const file of extraPaths) await add(file);
  hash.update(JSON.stringify(files));
  return hash.digest("hex");
}
