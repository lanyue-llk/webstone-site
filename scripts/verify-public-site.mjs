import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { assertScriptPolicy } from "./secure-export.mjs";
import { siteRequest, verifyEntries, waitForRelease } from "../web/shared/release/verify.mjs";

const origin = process.env.SITE_ORIGIN;
assert.ok(origin && /^https?:\/\//.test(origin), "SITE_ORIGIN must identify the deployed site");
const expected = JSON.parse(await readFile(new URL("../web/public/release.json", import.meta.url), "utf8"));
const request = siteRequest(origin);
const localCatalog = JSON.parse(await readFile(new URL("../web/public/benchmarks/catalog.json", import.meta.url), "utf8"));
const trackIds = localCatalog.tracks.filter(track=>track.overview).map(track=>track.id);
// Recheck the scoped deep link throughout the rollout. It can serve a
// different build from the unscoped URL, even within the same edge location.
const scopePath = "/?track=webfetch&scope=main";
await waitForRelease(trackIds.length, async attempt => {
  const track = trackIds[attempt % trackIds.length];
  const [bundle] = await Promise.all([
    request("/bundles/" + expected.release + "/" + track + ".json"),
    verifyEntries(request, expected, ["/", "/?track=" + track, scopePath]),
  ]);
  assert.equal(bundle.status, 200, track);
  assert.match(bundle.headers.get("cache-control") ?? "", /immutable/);
  assert.equal((await bundle.json()).release, expected.release);
});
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
