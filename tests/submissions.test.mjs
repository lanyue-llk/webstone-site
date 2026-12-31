import { reportLinks, reviewPublications } from "../scripts/report-review.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { checkResultChange as checkResultChangeRaw, checkGitChange, validateReleaseChange, validateBrowserCohort } from "../scripts/check-result-change.mjs";

const catalog = JSON.parse(readFileSync(new URL("../benchmarks/catalog.json", import.meta.url), "utf8"));
const original = JSON.parse(readFileSync(new URL("../results/lexbench-webfetch/lexbench-webfetch-v1-report.json", import.meta.url), "utf8"));
// The publication fixture contains one measured version per browser.
original.benchmarks[0].providers = original.benchmarks[0].providers.filter(provider => provider.id !== "moli-1-1-15");
const published = ["results/lexbench-webfetch/lexbench-webfetch-v1-report.json"];
const versionName = version => typeof version === "number" ? `v1.${version - 1}.0` : version;
const report = version => {
  const candidate = { ...structuredClone(original), source: { ...original.source, url: "https://example.com/evaluation" }, id: `lexbench-webfetch-${versionName(version)}`, version: versionName(version), release: { date: "2026-11-16", kind: "results", previous: typeof version === "number" && version > 2 ? `v1.${version - 2}.0` : "v1.0.0", summary: "Publish evaluation results." } };
  return candidate;
};
const addition = version => ({ path: `results/lexbench-webfetch/lexbench-webfetch-${versionName(version)}-report.json`, status: "A", mode: "100644", content: JSON.stringify(report(version)) });
const checkResultChange = (before, after, changes, paths, prior = new Map([[published[0], original]])) => checkResultChangeRaw(before, after, changes, paths, prior);

test("only a previously reviewed exact protocol transition can skip result majors", () => {
  const before = structuredClone(catalog);
  const info = before.benchmarks.find(item => item.id === "lexbench-webfetch");
  info.releaseTransitions = [{ previous: "v1.0.0", version: "v5.0.0", kind: "protocol", reason: "Match the requested dataset edition." }];
  const candidate = report("v5.0.0");
  candidate.release.kind = "protocol";
  const change = { ...addition("v5.0.0"), content: JSON.stringify(candidate) };
  assert.deepEqual(checkResultChange(before, before, [change], published), { reports: 1 });
  const unapproved = structuredClone(before);
  delete unapproved.benchmarks.find(item => item.id === info.id).releaseTransitions;
  assert.throws(() => checkResultChange(unapproved, unapproved, [change], published), /Expected.*v2.0.0/);
  assert.throws(() => checkResultChange(unapproved, before, [change], published), /separate pull request/);
  for (const kind of ["results", "metadata"]) {
    const invalid = structuredClone(candidate);
    invalid.release.kind = kind;
    assert.throws(() => checkResultChange(before, before, [{ ...change, content: JSON.stringify(invalid) }], published), /Expected/);
  }
  for (const previous of ["v2.0.0", "v1.1.0"]) {
    const invalid = structuredClone(before);
    invalid.benchmarks.find(item => item.id === info.id).releaseTransitions[0].previous = previous;
    assert.throws(() => checkResultChange(invalid, invalid, [change], published), /Expected/);
  }
});

test("result submissions add the next version without changing definitions or history", () => {
  assert.deepEqual(checkResultChange(catalog, catalog, [addition(2)], published), { reports: 1 });
  assert.deepEqual(checkResultChange(catalog, catalog, [{ path: "README.md", status: "M" }], published), { reports: 0 });
  for (const status of ["D", "T"]) assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), status }], published), /delete, rename/);
  assert.throws(() => checkResultChange(catalog, catalog, [addition(3)], published), /Expected lexbench-webfetch v1.1.0/);
  assert.throws(() => checkResultChange(catalog, catalog, [addition(2), { path: "web/app/page.tsx", status: "M" }], published), /separately from code/);
  const changed = structuredClone(catalog);
  changed.benchmarks[0].description = "Changed definition";
  assert.throws(() => checkResultChange(catalog, changed, [addition(2)], published), /separate pull request/);
  const previous = report("v10.9.0");
  const paths = ["results/lexbench-webfetch/lexbench-webfetch-v10.9.0-report.json"];
  const changes = ["v10.11.0", "v10.10.0"].map((version, index) => {
    const data = report(version); data.release.previous = index ? "v10.9.0" : "v10.10.0";
    return { ...addition(version), content: JSON.stringify(data) };
  });
  assert.deepEqual(checkResultChange(catalog, catalog, changes, paths, new Map([[paths[0], previous]])), { reports: 2 });
});

test("external submissions can add their own public project and evidence URLs", () => {
  const registered = structuredClone(catalog);
  registered.browserProjects["new-method"] = ["https://example.com/product"];
  const next = structuredClone(registered);
  next.providerUrls["new-method"] = "https://example.com/product";
  next.methods.push({id:"new-method",productId:"new-method",name:"External method",providerIds:["new-method"]});
  const data = report(2);
  data.source.url = "https://example.com/evaluation";
  data.source.kind = "report-page";
  data.benchmarks[0].providers[0].id = "new-method";
  const change = { ...addition(2), content: JSON.stringify(data) };
  assert.deepEqual(checkResultChange(registered, next, [change], published), { reports: 1 });
  next.providerUrls.moli = "https://example.com/replacement";
  assert.throws(() => checkResultChange(registered, next, [change], published), /Existing participant URLs/);
  const invalid = report(2);
  invalid.source.url = "http://example.com/report";
  assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), content: JSON.stringify(invalid) }], published), /HTTPS source/);
});

test("untrusted result configuration, notes and translations must have display-safe types", () => {
  for (const mutate of [
    item => { item.benchmarks[0].providers[0].description = { unsafe: "object" }; },
    item => { item.benchmarks[0].notes = "not an array"; },
    item => { item.translations = { zh: { label: { unsafe: true } } }; },
    item => { item.benchmarks[0].providers[0].scores = []; },
  ]) {
    const data = report(2);
    mutate(data);
    assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), content: JSON.stringify(data) }], published), /Invalid|invalid/);
  }
});

test("public submissions reject local evidence, escaped credentials and unused inherited names", () => {
  for (const host of ["localhost", "127.0.0.1", "192.168.1.1", "[::1]", "[fd00::1]", "reports.local"]) {
    const data = report(2);
    data.source.url = `https://${host}/report`;
    assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), content: JSON.stringify(data) }], published), /public HTTPS/);
  }
  const data = report(2);
  data.benchmarks[0].notes.push("ghp_" + "x".repeat(36));
  const escaped = JSON.stringify(data).replace("ghp_", "\\u0067hp_");
  assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), content: escaped }], published), /credential-like/);
  const internal = addition(2).content.replace('"notes":', '"notes":["test.svc.cluster.\\u006cocal"],"notes":');
  assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), content: internal }], published), /internal labels/);
  const duplicate = addition(2).content.replace('"notes":', '"notes":["ghp_' + "x".repeat(36) + '"],"notes":');
  assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), content: duplicate }], published), /credential-like/);
  for (const header of ["-----BEGIN DSA PRIVATE KEY-----", "-----BEGIN ENCRYPTED PRIVATE KEY-----"]) {
    const hidden = addition(2).content.replace('"notes":', '"notes":[' + JSON.stringify(header) + '],"notes":');
    assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), content: hidden }], published), /credential-like/);
  }
  for (const prefix of ["\n", "\t"]) {
    data.benchmarks[0].notes = [prefix + "ghp_" + "x".repeat(36)];
    assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), content: JSON.stringify(data) }], published), /credential-like/);
  }
  data.benchmarks[0].notes = ["token_ghp_" + "x".repeat(36) + "_"];
  assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), content: JSON.stringify(data).replace("ghp_", "\\u0067hp_") }], published), /credential-like/);
  const next = structuredClone(catalog);
  next.providerUrls[data.benchmarks[0].providers[0].id] += "?token=ghp_" + "x".repeat(36);
  assert.throws(() => checkResultChange(next, next, [addition(2)], published), /credential-like/);
  for (const key of ["constructor", "toString"]) {
    const extra = structuredClone(catalog);
    extra.providerUrls[key] = "https://example.com/project";
    extra.methods.push({id:key,productId:key,name:key,providerIds:[key]});
    assert.throws(() => checkResultChange(catalog, extra, [addition(2)], published), /Only add project URLs/);
  }
});

test("the Git boundary rejects symlinks, mixed code changes and invalid paths", t => {
  const environment = ["GIT_CONFIG_NOSYSTEM", "GIT_CONFIG_GLOBAL"].map(key => [key, process.env[key]]);
  process.env.GIT_CONFIG_NOSYSTEM = "1";
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  t.after(() => { for (const [key, value] of environment) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  const directory = mkdtempSync(path.join(tmpdir(), "webstone-submission-git-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init"); git("config", "user.name", "Fixture"); git("config", "user.email", "fixture@example.com");
  mkdirSync(path.join(directory, "benchmarks"));
  mkdirSync(path.join(directory, "results/lexbench-webfetch"), { recursive: true });
  writeFileSync(path.join(directory, "benchmarks/catalog.json"), JSON.stringify(catalog));
  mkdirSync(path.join(directory, "reports"));
  writeFileSync(path.join(directory, "reports/metadata.json"), '{"reports":{}}');
  writeFileSync(path.join(directory, published[0]), JSON.stringify(original));
  git("add", "."); git("commit", "-m", "Base fixture");
  let base = git("rev-parse", "HEAD");
  const file = path.join(directory, addition(2).path);
  writeFileSync(file, addition(2).content);
  git("add", "."); git("commit", "-m", "Valid new report");
  assert.deepEqual(checkGitChangeFrom(directory, base, git("rev-parse", "HEAD")), { reports: 1 });
  const contributor = git("rev-parse", "HEAD");
  const event = path.join(directory, ".git", "event.json");
  const verify = (head, body) => {
    writeFileSync(event, JSON.stringify({pull_request:{body}}));
    return execFileSync(process.execPath, [path.resolve("scripts/check-result-change.mjs"), base, head], {
      cwd:directory, stdio:"pipe",
      env:{...process.env, GITHUB_EVENT_NAME:"pull_request", GITHUB_EVENT_PATH:event}
    });
  };
  verify(base, "");
  assert.throws(() => verify(contributor, "## Comparability\n<!-- prompt -->\n## Verification\nTests passed"), /Comparability/);
  assert.throws(() => verify(contributor, "## Comparability\nSame grader as v1."), /Comparability/);
  for (const note of ["1. Same grader.", "Accuracy was 94%.", "Cases: 94%", "https://example.org/50/50"])
    assert.throws(() => verify(contributor, "## Comparability\n"+note), /Comparability/);
  for (const note of ["50 个任务", "50 tasks", "50 questions out of 50 expected", "Questions: 50", "Cases: 1,387", "450/450", "50 of 50"])
    verify(contributor, "## Comparability\n"+note);
  verify(contributor, "## Comparability\n430/430 across two batches including timeouts.");
  verify(contributor, "## Comparability\n- Cases: 430\nAll cases included, same grader as v1.");
  const id = report(2).id;
  const withReport = report(2);
  withReport.benchmarks[0].reportUrl = "https://example.org/article";
  writeFileSync(file, JSON.stringify(withReport));
  git("add", "."); git("commit", "-m", "Link a report directly");
  const linked = git("rev-parse", "HEAD");
  assert.throws(() => checkGitChangeFrom(directory, base, linked), /result.*publicRequest/);
  const link = {id:"result/"+id, action:"link", publicRequest:"Owner requested a public report on Webstone.", reason:"Link the approved edition.", compared:{}};
  assert.deepEqual(checkGitChangeFrom(directory, base, linked, "Report review: "+JSON.stringify(link)), {reports:1});
  git("checkout", contributor, "--", addition(2).path);
  const listing = {official:true, benchmarkIds:["lexbench-webfetch"], originalLanguage:"en", publishedAt:"2026-11-16",
    title:"New cohort", summary:"A second evaluation.", urls:{en:"https://example.org/s/cohort"}};
  writeFileSync(path.join(directory, "reports/metadata.json"), JSON.stringify({reports:{[id]:listing}}));
  git("add", "."); git("commit", "-m", "List the new report");
  const listed = git("rev-parse", "HEAD");
  const decision = {id,action:"add",reason:"First publication.",compared:{}};
  const review = "Report review: " + JSON.stringify({...decision, publicRequest:"Owner requested publication on Webstone."});
  assert.throws(() => checkGitChangeFrom(directory, contributor, listed, "Report review: " + JSON.stringify(decision)), /publicRequest/);
  assert.throws(() => checkGitChangeFrom(directory, base, listed, review), /register.*after/i);
  assert.throws(() => checkGitChangeFrom(directory, contributor, listed), /Report review/);
  assert.deepEqual(checkGitChangeFrom(directory, contributor, listed, review), { reports: 0 });
  git("checkout", "-b", "advanced-main", base);
  writeFileSync(path.join(directory, "README.md"), "Unrelated upstream code change");
  git("add", "."); git("commit", "-m", "Main advanced independently");
  base = git("rev-parse", "HEAD");
  git("merge", "--no-edit", contributor);
  assert.deepEqual(checkGitChangeFrom(directory, base, git("rev-parse", "HEAD")), { reports: 1 });
  rmSync(file); symlinkSync("../../benchmarks/catalog.json", file);
  git("add", "."); git("commit", "-m", "Unsafe link");
  assert.throws(() => checkGitChangeFrom(directory, base, git("rev-parse", "HEAD")), /symbolic links/);
  for (const scenario of ["invalid-path", "newline-path", "executable", "oversized", "mixed-code", "catalog-duplicate", "catalog-mode"]) {
    git("reset", "--hard", base);
    let relative = addition(2).path;
    if (scenario === "invalid-path") relative = "results/lexbench-webfetch/not-a-report.json";
    if (scenario === "newline-path") relative += "\n";
    writeFileSync(path.join(directory, relative), scenario === "oversized" ? " ".repeat(1024 * 1024 + 1) : addition(2).content);
    if (scenario === "mixed-code") writeFileSync(path.join(directory, "README.md"), "Mixed application change");
    if (scenario === "catalog-duplicate") {
      const content = JSON.stringify(catalog).replace('"providerUrls":', '"discarded":"ghp_' + "x".repeat(36) + '","discarded":null,"providerUrls":');
      writeFileSync(path.join(directory, "benchmarks/catalog.json"), content);
    }
    git("add", ".");
    if (scenario === "executable") git("update-index", "--chmod=+x", relative);
    if (scenario === "catalog-mode") git("update-index", "--chmod=+x", "benchmarks/catalog.json");
    git("commit", "-m", scenario);
    assert.throws(() => checkGitChangeFrom(directory, base, git("rev-parse", "HEAD")), /Invalid result report path|symbolic links or executable|exceeds 1 MiB|separately from code|credential-like|non-executable/);
  }
  for (const scenario of ["modify", "delete", "rename"]) {
    git("reset", "--hard", base);
    const historical = path.join(directory, published[0]);
    if (scenario === "modify") writeFileSync(historical, JSON.stringify(original) + "\n");
    if (scenario === "delete") rmSync(historical);
    if (scenario === "rename") git("mv", published[0], "archived-report.json");
    git("add", "."); git("commit", "-m", scenario + " published history");
    if (scenario === "modify") {
      const result = checkGitChangeFrom(directory, base, git("rev-parse", "HEAD"));
      assert.deepEqual(result.corrections, [{ path: published[0], changedMeasurements: false, changedScores: [] }]);
    } else assert.throws(() => checkGitChangeFrom(directory, base, git("rev-parse", "HEAD")), /delete, rename/);
  }
  git("reset", "--hard", base);
  for (let version = 2; version < 23; version++) {
    writeFileSync(path.join(directory, addition(version).path), version === 2 ? " ".repeat(1024 * 1024 + 1) : addition(version).content);
  }
  git("add", "."); git("commit", "-m", "Too many reports, including an oversized first blob");
  assert.throws(() => checkGitChangeFrom(directory, base, git("rev-parse", "HEAD")), /at most 20/);
});

function checkGitChangeFrom(directory, base, head, body) {
  const previous = process.cwd();
  try { process.chdir(directory); return checkGitChange(base, head, body); }
  finally { process.chdir(previous); }
}

test("semantic releases enforce major/minor/patch changes and edition history", () => {
  const metadata = report("v1.0.1");
  metadata.release.kind = "metadata";
  metadata.benchmarks[0].notes.push("Clarify the published evidence.");
  assert.deepEqual(checkResultChange(catalog, catalog, [{ ...addition("v1.0.1"), content: JSON.stringify(metadata) }], published), { reports: 1 });
  metadata.benchmarks[0].providers[0].scores.passRate = 1;
  assert.throws(() => validateReleaseChange(original, metadata), /cannot change measurements/);
  const results = report(2);
  results.benchmarks[0].taskCount++;
  assert.throws(() => validateReleaseChange(original, results), /protocol release/);
  results.release.kind = "protocol";
  assert.doesNotThrow(() => validateReleaseChange(original, results));
  const mismatch = report(2);
  mismatch.release.previous = "v2.0.0";
  assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), content: JSON.stringify(mismatch) }], published), /latest previous/);
  assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), path: published[0], content: JSON.stringify(original) }], published), /semantic versions/);
});

test("metadata releases may add or remove note-only sample entries", () => {
  const metadata = report("v1.0.1");
  metadata.release.kind = "metadata";
  metadata.benchmarks[0].metricSamples = { ...metadata.benchmarks[0].metricSamples, passRate: { note: "Clarify the published evidence." } };
  assert.deepEqual(checkResultChange(catalog, catalog, [{ ...addition("v1.0.1"), content: JSON.stringify(metadata) }], published), { reports: 1 });
  const withoutNote = structuredClone(metadata);
  delete withoutNote.benchmarks[0].metricSamples.passRate;
  assert.doesNotThrow(() => validateReleaseChange(metadata, withoutNote));
  const changedPopulation = structuredClone(metadata);
  changedPopulation.benchmarks[0].metricSamples.passRate.sampleCount = 1;
  assert.throws(() => validateReleaseChange(metadata, changedPopulation), /protocol release/);
});

test("metadata may correct pricing wording while preserving all numeric pricing fields", () => {
  const previous = JSON.parse(readFileSync(new URL("../results/lexbench-swde/lexbench-swde-v1-report.json", import.meta.url), "utf8"));
  const metadata = structuredClone(previous);
  metadata.id = "lexbench-swde-v1.0.1";
  metadata.version = "v1.0.1";
  metadata.source.url = "https://example.com/evaluation";
  metadata.release = { date: "2026-11-16", kind: "metadata", previous: "v1.0.0", summary: "Clarify the billing explanation." };
  const pricing = metadata.benchmarks[0].providers[0].pricing;
  pricing.description = "Clarify the billing explanation without changing charges.";
  const previousPath = "results/lexbench-swde/lexbench-swde-v1-report.json";
  const change = { path: "results/lexbench-swde/lexbench-swde-v1.0.1-report.json", status: "A", mode: "100644", content: JSON.stringify(metadata) };
  assert.deepEqual(checkResultChange(catalog, catalog, [change], [previousPath], new Map([[previousPath, previous]])), { reports: 1 });
  pricing.min += 1;
  assert.throws(() => validateReleaseChange(previous, metadata), /cannot change measurements/);
});


test("new browser comparisons reject multiple configurations of one project", () => {
  const candidate = report(2);
  const first = candidate.benchmarks[0].providers.find(provider => provider.id === "moli-1-1-17");
  assert.ok(first);
  candidate.benchmarks[0].providers.push({ ...structuredClone(first), id: "moli-1-1-15", name: "Moli other build" });
  assert.throws(() => checkResultChange(catalog, catalog, [{ ...addition(2), content: JSON.stringify(candidate) }], published), /one configuration per browser/i);
});


test("cohort policy keeps real service tiers and explicit Headless build comparisons", () => {
  for (const [id, version] of [["lexbench-headless-372", "v2.0.0"], ["lexbench-websearch", "v2"]]) {
    const snapshot = JSON.parse(readFileSync(new URL(`../results/${id}/${id}-${version}-report.json`, import.meta.url)));
    assert.doesNotThrow(() => validateBrowserCohort(catalog, snapshot.benchmarks[0]));
  }
});

test("unchanged historical cohorts still allow metadata-only corrections", () => {
  const legacy = JSON.parse(readFileSync(new URL('../results/lexbench-webfetch/lexbench-webfetch-v2.0.0-report.json', import.meta.url)));
  assert.equal(legacy.benchmarks[0].providers.filter(provider => provider.name.startsWith('Moli')).length, 2);
  const candidate = structuredClone(legacy);
  candidate.id = 'lexbench-webfetch-v2.0.1';
  candidate.version = 'v2.0.1';
  candidate.release = { date: legacy.release.date, kind: 'metadata', previous: 'v2.0.0', summary: 'Clarify the existing task scope.' };
  candidate.benchmarks[0].notes.push('Task populations remain unchanged.');
  const change = { path: 'results/lexbench-webfetch/lexbench-webfetch-v2.0.1-report.json', status: 'A', mode: '100644', content: JSON.stringify(candidate) };
  const paths = ['results/lexbench-webfetch/lexbench-webfetch-v2.0.0-report.json'];
  assert.deepEqual(checkResultChange(catalog, catalog, [change], paths, new Map([[paths[0], legacy]])), { reports: 1 });
});

test("GitHub repository URL aliases cannot publish duplicate browser builds", () => {
  for (const url of ['https://github.com/lexmount/moli.git', 'https://github.com/LEXMOUNT/Moli/', 'https://www.github.com/lexmount/moli/tree/main', 'https://github.com/lexmount/%6doli', 'https://github.com./lexmount/moli', 'https://www.github.com./lexmount/moli']) {
    const updatedCatalog = structuredClone(catalog);
    updatedCatalog.providerUrls['another-moli-build'] = url;
  updatedCatalog.methods.push({id:"another-moli-build",productId:"another-moli-build",name:"External method",providerIds:["another-moli-build"]});
    const candidate = report(2);
    const first = candidate.benchmarks[0].providers.find(provider => provider.id === 'moli-1-1-17');
    candidate.benchmarks[0].providers.push({ ...structuredClone(first), id: 'another-moli-build', name: 'Moli another build' });
    assert.throws(() => checkResultChange(catalog, updatedCatalog, [{ ...addition(2), content: JSON.stringify(candidate) }], published), /one configuration per browser/i);
  }
});


test("official-site paths cannot establish a separate browser project", () => {
  const updated = structuredClone(catalog);
  updated.providerUrls['kitesurf-another-build'] = 'https://kitesurf.dev/build-2';
  updated.methods.push({id:"kitesurf-another-build",productId:"kitesurf-another-build",name:"External method",providerIds:["kitesurf-another-build"]});
  const candidate = report(2);
  const first = candidate.benchmarks[0].providers.find(provider => provider.id === 'kitesurf');
  candidate.benchmarks[0].providers.push({ ...structuredClone(first), id: 'kitesurf-another-build', name: 'Kitesurf another build' });
  assert.throws(() => checkResultChange(catalog, updated, [{ ...addition(2), content: JSON.stringify(candidate) }], published), /one configuration per browser/i);
});

test("browser cohorts reuse the registered self-hosted Kitesurf identity", () => {
  const candidate = report(2).benchmarks[0];
  candidate.providers = candidate.providers.map(provider => provider.id === 'kitesurf'
    ? { ...provider, id: 'kitesurf-self-hosted', mode: 'Local' } : provider);
  assert.doesNotThrow(() => validateBrowserCohort(catalog, candidate));
  candidate.providers.push({ ...candidate.providers.find(provider => provider.id === 'kitesurf-self-hosted') });
  assert.throws(() => validateBrowserCohort(catalog, candidate), /one configuration per browser/);
});

test("a result submission cannot register its own browser project identity", () => {
  const updated = structuredClone(catalog);
  updated.providerUrls['unreviewed-browser'] = 'https://example.com/browser';
  updated.methods.push({id:"unreviewed-browser",productId:"unreviewed-browser",name:"External method",providerIds:["unreviewed-browser"]});
  const candidate = report(2);
  candidate.benchmarks[0].providers[0].id = 'unreviewed-browser';
  const change = { ...addition(2), content: JSON.stringify(candidate) };
  assert.throws(() => checkResultChange(catalog, updated, [change], published), /registered browser project.*lexmount\/webstone.*maintainer/i);
  updated.browserProjects = { ...updated.browserProjects, unreviewed: ['https://example.com/browser'] };
  assert.throws(() => checkResultChange(catalog, updated, [change], published), /separate pull request/i);
});

test("result-only methods cannot use browserProjectId to impersonate registered browsers", () => {
  const updated = structuredClone(catalog);
  const id = 'kitesurf-turbo';
  updated.providerUrls[id] = 'https://kitesurf.dev/turbo';
  updated.methods.push({ id, productId: id, name: 'Kitesurf Turbo', providerIds: [id], browserProjectId: 'kitesurf' });
  const candidate = report(2);
  candidate.benchmarks[0].providers = candidate.benchmarks[0].providers.map(provider =>
    provider.id === 'kitesurf' ? { ...provider, id, name: 'Kitesurf Turbo' } : provider);
  assert.throws(() => checkResultChange(catalog, updated, [
    { ...addition(2), content: JSON.stringify(candidate) },
    { path: 'benchmarks/catalog.json', status: 'M' },
  ], published), /Browser product identity must match/i);
});


test('result submissions register new identities without rewriting historical method mappings',()=>{
  const modified=structuredClone(catalog);
  modified.methods[0].name='Renamed method';
  assert.throws(()=>checkResultChange(catalog,modified,[addition(2)],published),/Existing method identities/);
  const alias=structuredClone(catalog);
  alias.methods.push({id:'alias-method',productId:'moli',name:'Alias',providerIds:['moli']});
  assert.throws(()=>checkResultChange(catalog,alias,[addition(2)],published),/New method identities/);
});


test('malformed global registries produce catalog errors instead of runtime TypeErrors',()=>{
  for(const methods of [{},null,[...structuredClone(catalog.methods),null],[...structuredClone(catalog.methods),[]]]){
    const invalid={...structuredClone(catalog),methods};
    assert.throws(()=>checkResultChange(catalog,invalid,[addition(2)],published),error=>!(error instanceof TypeError)&&/Invalid|Missing/.test(error.message));
  }
});

test('submissions cannot attach an unrelated service or register a version as a separate product',()=>{
  for(const [id,productId,url] of [
    ['fixture-remote','moli','https://example.org/unrelated'],
    ['fixture-build','fixture-build',catalog.providerUrls.moli],
  ]){
    const next=structuredClone(catalog);
    next.providerUrls[id]=url;
    next.methods.push({id,productId,name:'Fixture tool',providerIds:[id]});
    const data=report(2);
    data.benchmarks[0].providers[0].id=id;
    assert.throws(()=>checkResultChange(catalog,next,[{...addition(2),content:JSON.stringify(data)}],published),/identity|variant|project/i);
  }
});

test('another service on an existing project needs catalog review even outside browser comparisons',()=>{
  const data=JSON.parse(readFileSync(new URL('../results/lexbench-swde/lexbench-swde-v1-report.json',import.meta.url)));
  data.id='lexbench-swde-v1.0.0';
  data.version='v1.0.0';
  data.source.url='https://example.org/evidence';
  data.release={date:'2026-11-16',kind:'results',previous:null,summary:'Publish measured results.'};
  const next=structuredClone(catalog);
  const provider=data.benchmarks[0].providers[0];
  const id='fixture-new-operation';
  next.providerUrls[id]=catalog.providerUrls[provider.id];
  next.methods.push({id,productId:id,name:'Independent operation',providerIds:[id]});
  provider.id=id;
  const change={...addition(2),path:'results/lexbench-swde/'+data.id+'-report.json',content:JSON.stringify(data)};
  assert.throws(()=>checkResultChangeRaw(catalog,next,[change],[]),/separate catalog PR/);
  next.providerUrls[id]='https://independent.example.org/';
  assert.deepEqual(checkResultChangeRaw(catalog,next,[change],[]),{reports:1});
});

test("reviewed corrections report score changes and retain the published edition", () => {
  const entry = addition(2);
  const source = report(2);
  const check = change => {
    const candidate = structuredClone(source);
    change(candidate, candidate.benchmarks[0]);
    return checkResultChange(catalog, catalog,
      [{ ...entry, status: "M", content: JSON.stringify(candidate) }],
      [entry.path], new Map([[entry.path, source]]));
  };
  const copy = check((_, bench) => bench.notes.push("Correct the published wording."));
  assert.deepEqual(copy.corrections, [{ path: entry.path, changedMeasurements: false, changedScores: [] }]);
  const scores = check((_, bench) => { bench.providers[0].scores.totalMean += 1; });
  assert.deepEqual(scores.corrections[0].changedScores, [source.benchmarks[0].providers[0].id]);
  assert.equal(scores.corrections[0].changedMeasurements, true);
  assert.throws(() => check(r => { r.release.date = "2026-11-01"; }), /new edition/);
  assert.throws(() => check((_, b) => { b.taskCount++; }), /population|sample|task|count/i);
  assert.throws(() => check((_, b) => { b.providers[0].scores.passRate = 1000; }));
  assert.throws(() => check((_, b) => b.notes.push("demo.svc.cluster.local")), /internal labels/);
  assert.throws(() => check(r => { r.source.url = "http://localhost"; }), /public HTTPS/);
});

test("the trusted PR check requires a comparison before listing a report and preserves the archive", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "webstone-archive-"));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const git = (...args) => execFileSync("git", args, {cwd:dir, encoding:"utf8"}).trim();
  git("init","-q");
  const write = (file, data) => {
    mkdirSync(path.dirname(path.join(dir,file)), {recursive:true});
    writeFileSync(path.join(dir,file), JSON.stringify(data));
  };
  const commit = () => {
    git("add",".");
    git("-c","user.name=Test","-c","user.email=test@example.org","commit","-qm","fixture");
    return git("rev-parse","HEAD");
  };
  write("benchmarks/catalog.json", catalog);
  const ids = ["lexbench-webfetch-v5.0.0","lexbench-webfetch-v6.0.0","lexbench-webfetch-v7.0.0",
    "lexbench-websearch-v1","lexbench-websearch-answers-v1","lexbench-swde-v1","lexbench-webfetch-v8.0.0"];
  const [joint, full, main, search, answers, extract, another] = ids;
  const archive = JSON.parse(readFileSync(new URL("../reports/metadata.json", import.meta.url))).reports;
  for(const id of ids) {
    const file = `results/${id.replace(/-v[.0-9]+$/, "")}/${id}-report.json`;
    write(file, JSON.parse(readFileSync(new URL("../"+file,import.meta.url))));
  }
  const file = "reports/metadata.json";
  const before = {[joint]:archive[joint], [search]:archive[search], [main]:archive[main]};
  write(file,{reports:before});
  const base = commit();
  for (const id of ids) if (archive[id] && !before[id]) archive[id].official = true;
  const check = (reports, ...reviews) => {
    if (reports) write(file,{reports});
    else rmSync(path.join(dir,file));
    const head = commit();
    const cwd = process.cwd();
    try {
      process.chdir(dir);
      return checkGitChange(base,head,reviews.map(r=>"Report review: "+JSON.stringify(r)).join("\n"));
    } finally {process.chdir(cwd);}
  };
  const add = (id, compared = {}) => ({id,action:"add",publicRequest:"Owner requested a public Webstone report.",reason:"This edition measures a different cohort.",compared});
  const blog = {...archive[joint],official:true,blog:true,versionReport:false,urls:{zh:"https://example.org/blog"},originalLanguage:"zh"};
  const entry = {...before,editorial:blog};
  assert.throws(()=>check(entry),/Report review/);
  assert.doesNotThrow(()=>check({...before,editorial:{...blog,title:"New article"}},add("editorial",{[joint]:"Earlier comparison.",[main]:"Different version."})));
  const reference = {publisher:"Lab",origin:"repository",links:[{label:"Evidence",url:"https://example.org/record"}]};
  write(file,{reports:before,evaluations:{[main]:{moli:reference}}});
  const candidate = commit();
  const cwd = process.cwd();
  try {
    process.chdir(dir);
    assert.throws(()=>checkGitChange(base,candidate),/reference.*moli/);
    const review = {...add("reference/"+main+"/moli"),action:"link"};
    assert.doesNotThrow(()=>checkGitChange(base,candidate,"Report review: "+JSON.stringify(review)));
  } finally {process.chdir(cwd);}
  const next = {...before,[full]:archive[full]};
  assert.throws(()=>check(next),/Report review.*lexbench-webfetch-v5/);
  const comparison = {[joint]:"Diting alone, not the five-browser joint report.",[main]:"Diting only versus six methods."};
  const extra = {...archive[full],versionReport:false,resultId:main,providerIds:["moli"]};
  const extraDecision = add("analysis",comparison);
  assert.doesNotThrow(()=>check({...before,analysis:extra},extraDecision));
  for (const providerIds of [[],["not-measured"],["moli","moli"],undefined])
    assert.throws(()=>check({...before,analysis:{...extra,providerIds}},extraDecision),/providers/);
  assert.throws(()=>check({...before,analysis:{...extra,blog:true}},extraDecision),/providers/);
  assert.throws(()=>check({...before,analysis:extra}),/Report review/);
  const decision = add(full,comparison);
  assert.throws(()=>check({...next,[full]:{...archive[full],official:false}},decision),/official/i);
  assert.throws(()=>check(next,{...decision,publicRequest:" "}),/publicRequest/);
  assert.doesNotThrow(()=>check({...next,[extract]:archive[extract]}, decision,add(extract)));
  assert.throws(()=>check({...next,[another]:archive[another]},decision,add(another,comparison)),/Report review.*lexbench-webfetch-v8/);
  assert.doesNotThrow(()=>check({...next,[another]:archive[another],[extract]:archive[extract]},
    add(full,{...comparison,[another]:"Earlier single-method measurement."}),
    add(another,{...comparison,[full]:"Adds five browsers to Diting."}),add(extract)));
  const expanded = {...archive[main], benchmarkIds:["lexbench-webfetch","webmainbench"]};
  assert.throws(()=>check({...next,[main]:expanded},decision,{...add(main),action:"update"}),/lexbench-webfetch-v6/);
  assert.throws(()=>check({...next,[extract]:archive[extract]}, {...decision,compared:{...comparison,[joint]:" "}},add(extract)),/Report review/);
  const sibling = {...archive[extract],benchmarkIds:["lexbench-swde"],urls:{en:"https://example.org/s/solo"},originalLanguage:"en"};
  assert.throws(()=>check({...before,[extract]:sibling},add(extract),add(extract)),/one Report review/);
  const update = {...before,[joint]:{...archive[joint],summary:"Five browsers on two benchmarks."}};
  assert.throws(()=>check(update,add(joint)),/update/);
  assert.doesNotThrow(()=>check({...update,[extract]:archive[extract]}, {...add(joint),action:"update"},add(extract)));
  assert.throws(()=>check({[search]:archive[search]}),/preserve/i);
  assert.throws(()=>check(null),/preserve/i);
  for (const change of [{benchmarkIds:["lexbench-webfetch"]},{urls:{en:"https://example.org/s/replacement"}},{publishedAt:"2030-01-01"}]) {
    assert.throws(()=>check({...before,[joint]:{...archive[joint],...change}}),/preserve/i);
  }
  assert.throws(()=>check({...before,[full]:{...archive[full],benchmarkIds:["webmainbench"]}},decision),/binding/);
  assert.throws(()=>check({...before,[full]:{...archive[full],urls:{zh:archive[search].urls.en},versionReport:false}},decision),/destination/);
  const layer = {...archive[search],official:true,benchmarkIds:["lexbench-websearch-answers"],urls:{zh:"https://example.org/s/answers"}};
  assert.throws(()=>check({...before,[answers]:layer},add(answers)),/lexbench-websearch-v1/);
  write(file,{reports:before});
  const resultPath = `results/lexbench-webfetch/${main}-report.json`;
  const edited = JSON.parse(readFileSync(path.join(dir,resultPath)));
  edited.benchmarks[0].reportUrl = null;
  write(resultPath,edited);
  assert.throws(()=>checkGitChangeFrom(dir,base,commit()),/binding/);
});

test("a catalog edit cannot silently withdraw a report or recording", () => {
  const url = "https://example.org/report";
  const original = {id:"test",reportUrl:url,example:{recording:{reportUrl:url}}};
  const before = {benchmarks:[original]};
  for (const benchmarks of [[], [{...original,reportUrl:null}], [{...original,example:{}}]])
    assert.throws(() => reportLinks(before, {benchmarks}), /Preserve/);
  assert.deepEqual(reportLinks(before,{benchmarks:[{...original,reportUrl:url+"2"}]}),["benchmark/test"]);
  assert.throws(() => reportLinks(before,{benchmarks:[null]}), /Invalid catalog/);
});

test("an editorial correction cannot promote an old article to official status", () => {
  const before = {study:{benchmarkIds:["test"],urls:{en:"https://example.org/study"}}};
  const after = {study:{...before.study,official:true}};
  const decision = action => "Report review: " + JSON.stringify({id:"study", action,
    publicRequest:"Owner requested official publication of the study.",reason:"Reviewed edition.",compared:{}});
  assert.throws(() => reviewPublications(before, after, decision("update")), /promote/);
  reviewPublications(before, after, decision("promote"));
  assert.throws(() => reviewPublications(after, before, decision("update")), /Preserve/);
  assert.throws(() => reviewPublications(before, {study:null}, ""), /Invalid publication/);
});
