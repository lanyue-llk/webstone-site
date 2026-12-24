import { parse } from "parse5";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export function inlineScriptHashes(html) {
  const stack = [parse(html)];
  const hashes = [];
  while (stack.length) {
    const node = stack.pop();
    if (node.tagName === "script" && node.namespaceURI === "http://www.w3.org/1999/xhtml" && !node.attrs.some(attr => attr.name === "src")) {
      const content = (node.childNodes ?? []).map(child => child.value ?? "").join("");
      if (content.trim()) hashes.push(`'sha256-${createHash("sha256").update(content).digest("base64")}'`);
    }
    stack.push(...(node.childNodes ?? []));
  }
  return hashes;
}

export function assertScriptPolicy(policy, expectedPolicy, html) {
  function directives(value) {
    const result = new Map();
    for (const part of value.split(";").filter(part => part.trim())) {
      const [directive, ...sources] = part.trim().split(/\s+/);
      const name = directive.toLowerCase();
      assert.ok(!result.has(name), "Duplicate CSP directive: " + name);
      result.set(name, sources);
    }
    return result;
  }
  const actual = directives(policy), expected = directives(expectedPolicy);
  const sources = actual.get("script-src") ?? [];
  assert.ok(sources.length > 0, "Missing script-src policy");
  assert.ok(sources.every(source => source === "'self'" || source === "https://cloud.umami.is/script.js" || /^'sha256-[A-Za-z0-9+/]{43}='$/.test(source)), "Unexpected script source");
  assert.ok(!actual.has("script-src-elem") && !actual.has("script-src-attr"), "Unexpected script policy override");
  assert.deepEqual(new Set(sources), new Set(expected.get("script-src")), "Published script sources must match the build policy");
  for (const hash of inlineScriptHashes(html)) assert.ok(sources.includes(hash), "Published policy must authorize every inline script");
}

// Next can hoist blocking stylesheets and async scripts above the layout script.
// Move the existing tag without serializing the document or changing its CSP hash.
function installRecoveryFirst(html) {
  const document = parse(html, {sourceCodeLocationInfo: true});
  const head = document.childNodes.find(n => n.tagName === "html").childNodes.find(n => n.tagName === "head");
  const recovery = head.childNodes.find(n => n.tagName === "script" &&
    n.attrs.some(a => a.name === "id" && a.value === "startup-recovery"));
  assert.ok(recovery, "Missing startup recovery script");
  const {startOffset, endOffset} = recovery.sourceCodeLocation;
  const first = head.childNodes.find(n => n.tagName === "link" || n.tagName === "script");
  const offset = first.sourceCodeLocation.startOffset;
  return html.slice(0, offset) + html.slice(startOffset, endOffset) +
    html.slice(offset, startOffset) + html.slice(endOffset);
}

async function main() {
  const root = new URL("../web/out/", import.meta.url);
  const files = await readdir(root, { recursive: true });
  const hashes = new Set();
  for (const file of files.filter(file => file.endsWith(".html"))) {
    const url = new URL(file, root);
    const html = installRecoveryFirst(await readFile(url, "utf8"));
    await writeFile(url, html);
    for (const hash of inlineScriptHashes(html)) hashes.add(hash);
  }
  const headers = await readFile(new URL("_headers", root), "utf8");
  const secured = headers.replace("script-src 'self'", `script-src 'self' ${[...hashes].join(" ")}`);
  if (!hashes.size || secured === headers) throw new Error("Static export script policy could not be generated");
  if (secured.split("\n").some(line => line.length > 2000)) throw new Error("Pages header exceeds its 2000-character limit");
  await writeFile(new URL("_headers", root), secured);
  console.log(`Secured ${hashes.size} inline scripts in the static export.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
