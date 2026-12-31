import { fileURLToPath } from "node:url";
import { secureExport } from "../web/shared/release/export.mjs";
export { inlineScriptHashes, assertScriptPolicy } from "../web/shared/release/export.mjs";

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await secureExport(new URL("../web/out/", import.meta.url));
}
