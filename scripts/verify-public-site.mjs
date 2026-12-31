import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { assertScriptPolicy } from "./secure-export.mjs";
import { setTimeout } from "node:timers/promises";

const origin = process.env.SITE_ORIGIN;
assert.ok(origin && /^https?:\/\//.test(origin), "SITE_ORIGIN must identify the deployed site");
const expected = JSON.parse(await readFile(new URL("../web/public/release.json", import.meta.url), "utf8"));
async function request(path, options = {}) {
  return fetch(new URL(path, origin), { cache: "no-store", signal: AbortSignal.timeout(20000), ...options });
}
const localCatalog = JSON.parse(await readFile(new URL("../web/public/benchmarks/catalog.json", import.meta.url), "utf8"));
const trackIds = localCatalog.tracks.filter(track=>track.overview).map(track=>track.id);
// Recheck the scoped deep link throughout the rollout. It can serve a
// different build from the unscoped URL, even within the same edge location.
const scopePath = "/?track=webfetch&scope=main";
async function checkEntry(path) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  const html = await response.text();
  assert.ok(html.includes(`data-build="${expected.builtAt}"`), `Stale page at ${path}`);
}
let matches = 0;
let lastFailure = "release identifier differs";
for (let attempt = 0; attempt < 36; attempt++) {
  try {
    const response = await request(`/release.json?check=${Date.now()}`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).release, expected.release);
    // A single matching manifest can arrive before the HTML or track data.
    const track = trackIds[attempt % trackIds.length];
    const [bundle] = await Promise.all([
      request("/bundles/" + expected.release + "/" + track + ".json"),
      checkEntry("/?track=" + track),
      checkEntry(scopePath),
    ]);
    assert.match(bundle.headers.get("cache-control") ?? "", /immutable/);
    assert.equal((await bundle.json()).release, expected.release);
    matches++;
    if (matches === trackIds.length) break;
  } catch (error) {
    matches = 0;
    lastFailure = error.message;
  }
  await setTimeout(5000);
}
assert.ok(matches === trackIds.length, `Public release does not match the built source: ${lastFailure}`);
const entry = await request("/");
assert.equal(entry.status, 200);
assert.match(entry.headers.get("cache-control") ?? "", /no-store/);
assert.equal(entry.headers.get("x-content-type-options"), "nosniff");
assert.equal(entry.headers.get("x-frame-options"), "DENY");
const policy = entry.headers.get("content-security-policy") ?? "";
assert.match(policy, /script-src 'self' 'sha256-/);
assert.doesNotMatch(policy.split(";").find(part => part.includes("script-src")) ?? "", /unsafe-inline|unsafe-eval/);
assert.match(policy, /frame-ancestors 'none'/);
const html = await entry.text();
assert.match(html, /Webstone/);
const builtHeaders = await readFile(new URL("../web/out/_headers", import.meta.url), "utf8");
const builtPolicy = builtHeaders.match(/^\s*Content-Security-Policy:\s*(.+)$/mi)?.[1];
assert.ok(builtPolicy, "Build must include its security policy");
assertScriptPolicy(policy, builtPolicy, html);
const stylesheet = /href="([^"?]+\.css)(?:\?[^"]*)?"/.exec(html)?.[1];
assert.ok(stylesheet);
const asset = await request(stylesheet);
assert.equal(asset.status, 200);
assert.match(asset.headers.get("cache-control") ?? "", /immutable/);
const catalog = await (await request("/benchmarks/catalog.json")).json();
assert.deepEqual(catalog, localCatalog);
const reportsResponse = await request("/results/reports.json");
assert.equal(reportsResponse.status, 200);
assert.match(reportsResponse.headers.get("cache-control") ?? "", /no-store/);
const reports = await reportsResponse.json();
const localReports = JSON.parse(await readFile(new URL("../web/public/results/reports.json", import.meta.url), "utf8"));
assert.deepEqual(reports, localReports, "Published result index must match the built index");
await Promise.all(localReports.map(async ({ file, report }) => {
  const response = await request(`/results/${file}`);
  assert.equal(response.status, 200, file);
  assert.deepEqual(await response.json(), report, file);
}));
const redirect = await request("/submit", { redirect: "manual" });
assert.equal(redirect.status, 302);
const redirects = await readFile(new URL("../web/public/_redirects", import.meta.url), "utf8");
assert.equal(redirect.headers.get("location"), redirects.split("\n").find(line => line.startsWith("/submit ")).trim().split(/\s+/)[1]);
console.log(`Verified ${reports.length} downloadable result editions, public navigation, cache headers and release ${expected.release}.`);
