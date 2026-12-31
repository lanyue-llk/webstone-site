import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateDatasetProfiles, releaseFingerprint, prepareData, discoverResults, parseReportFile, validateSnapshot, validateCatalog, validateEvaluationSources } from "../scripts/prepare-data.mjs";

const catalog = JSON.parse(readFileSync(new URL("../benchmarks/catalog.json", import.meta.url), "utf8"));
const files = await discoverResults(fileURLToPath(new URL("../results/", import.meta.url)), catalog);
const snapshot = files.find(item => item.file === "lexbench-webfetch/lexbench-webfetch-v1-report.json").report;
const entry = { benchmarkId: "lexbench-webfetch", version: "v1" };

test("approved protocol transitions reject minor changes, regressions and duplicate destinations", () => {
  for (const transition of [
    { previous: "v2.1.0", version: "v5.0.1", kind: "protocol", reason: "Dataset edition." },
    { previous: "v5.0.0", version: "v2.0.0", kind: "protocol", reason: "Dataset edition." },
    { previous: "v2.1.0", version: "v5.0.0", kind: "results", reason: "Dataset edition." },
    { previous: "v2.1.0", version: "v5.0.0", kind: "protocol", reason: "" },
  ]) {
    const invalid = structuredClone(catalog);
    invalid.benchmarks[0].releaseTransitions = [transition];
    assert.throws(() => validateCatalog(invalid), /release transition/);
  }
  const invalid = structuredClone(catalog);
  const transition = { previous: "v2.1.0", version: "v5.0.0", kind: "protocol", reason: "Dataset edition." };
  invalid.benchmarks[0].releaseTransitions = [transition, transition];
  assert.throws(() => validateCatalog(invalid), /release transitions/);
});

test("result records are versioned files without a hand-maintained index or format version", () => {
  assert.equal(existsSync(new URL("../results/index.json", import.meta.url)), false);
  assert.equal(Object.hasOwn(snapshot, "schemaVersion"), false);
  assert.equal(Object.hasOwn(snapshot, "snapshotDate"), false);
  assert.equal(Object.hasOwn(snapshot, "dateKind"), false);
  assert.equal(snapshot.version, "v1");
  for (const { file, report } of files) {
    const parsed = parseReportFile(path.dirname(file), path.basename(file));
    assert.equal(report.version, parsed.version);
    assert.equal(report.id, `${parsed.benchmarkId}-${parsed.version}`);
    assert.equal(Object.hasOwn(report, "measuredAt"), false);
    assert.equal(Object.hasOwn(report.source, "versionId"), false);
  }
});

test("report directories are discovered and their declared provenance is validated", async () => {
  const summary = await prepareData({ write: false });
  assert.equal(summary.files, files.length);
  assert.equal(summary.benchmarks, new Set(files.flatMap(item => item.report.benchmarks.map(benchmark => benchmark.id))).size);
  assert.ok(summary.benchmarks <= catalog.benchmarks.length);
});

test("external tracks use safe HTTPS links and cannot own local benchmark tables", () => {
  for (const track of catalog.tracks.filter(track => track.url)) {
    const destination = new URL(track.url);
    assert.equal(destination.protocol, "https:");
    assert.equal(destination.username + destination.password, "");
  }
  for (const url of ["javascript:alert(1)", "http://example.com", "https://user:password@example.com", ""]) {
    const invalid = structuredClone(catalog);
    invalid.tracks.find(track => track.id === "browserarena").url = url;
    assert.throws(() => validateCatalog(invalid), /external track URL/);
  }
  const mixed = structuredClone(catalog);
  mixed.tracks[0].url = "https://example.com/";
  assert.throws(() => validateCatalog(mixed), /either local benchmarks or an external URL/);
  const empty = structuredClone(catalog);
  delete empty.tracks.find(track => track.id === "browserarena").url;
  assert.throws(() => validateCatalog(empty), /either local benchmarks or an external URL/);
});

test("every participant has a reusable HTTPS project link outside the result files", () => {
  const ids = new Set(files.flatMap(({ report }) => report.benchmarks.flatMap(benchmark => benchmark.providers.map(provider => provider.id))));
  for (const id of ids) {
    assert.ok(catalog.providerUrls?.[id], `Missing project link for ${id}`);
    assert.equal(new URL(catalog.providerUrls[id]).protocol, "https:");
  }
  const missing = structuredClone(catalog);
  delete missing.providerUrls?.[snapshot.benchmarks[0].providers[0].id];
  assert.throws(() => validateSnapshot(snapshot, entry, missing), /provider project URL/);
  for (const url of ["javascript:alert(1)", "http://example.com", "https://user:password@example.com"]) {
    const unsafe = structuredClone(catalog);
    unsafe.providerUrls = { ...unsafe.providerUrls, moli: url };
    assert.throws(() => validateCatalog(unsafe), /provider project URL/);
  }
});

test("adding and removing a version file needs no index update", async t => {
  const folder = await mkdtemp(path.join(tmpdir(), "webstone-reports-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const benchmarkFolder = path.join(folder, "lexbench-webfetch");
  await mkdir(benchmarkFolder);
  const firstFile = path.join(benchmarkFolder, "lexbench-webfetch-v1-report.json");
  const nextFile = path.join(benchmarkFolder, "lexbench-webfetch-v1.1.0-report.json");
  const next = { ...snapshot, id: "lexbench-webfetch-v1.1.0", version: "v1.1.0", release: { date: "2026-11-16", kind: "results", previous: "v1.0.0", summary: "Publish updated measurements." } };
  await writeFile(firstFile, JSON.stringify(snapshot));
  assert.deepEqual((await discoverResults(folder, catalog)).map(item => item.report.version), ["v1"]);
  await writeFile(nextFile, JSON.stringify(next));
  const discovered = await discoverResults(folder, catalog);
  assert.deepEqual(discovered.map(item => item.report.version), ["v1", "v1.1.0"]);
  for (const { file, report } of discovered) {
    const parsed = parseReportFile(path.dirname(file), path.basename(file));
    assert.equal(report.version, parsed.version);
    assert.equal(report.id, `${parsed.benchmarkId}-${parsed.version}`);
  }
  await rm(nextFile);
  assert.equal((await discoverResults(folder, catalog)).length, 1);
  const nested = path.join(benchmarkFolder, "nested");
  await mkdir(nested);
  await assert.rejects(discoverResults(folder, catalog), /nested directories/);
  await rm(nested, { recursive: true });
  await symlink(firstFile, nextFile);
  await assert.rejects(discoverResults(folder, catalog), /symbolic links/);
});

test("filenames must match their benchmark and contain a positive version", () => {
  assert.deepEqual(parseReportFile("lexbench-webfetch", "lexbench-webfetch-v12-report.json"), { benchmarkId: "lexbench-webfetch", version: "v12" });
  assert.deepEqual(parseReportFile("lexbench-webfetch", "lexbench-webfetch-v1-report.json"), { benchmarkId: "lexbench-webfetch", version: "v1" });
  assert.throws(() => parseReportFile("lexbench-webfetch", "lexbench-webfetch-v0-report.json"), /Expected/);
  assert.throws(() => parseReportFile("lexbench-webfetch", "lexbench-webfetch-v01-report.json"), /Expected/);
  assert.throws(() => parseReportFile("lexbench-webfetch", "lexbench-webfetch-20261112-report.json"), /Expected/);
  assert.throws(() => parseReportFile("webmainbench", "lexbench-webfetch-v2-report.json"), /Expected/);
  assert.throws(() => parseReportFile("webmainbench", "../webmainbench-v2-report.json"), /Expected/);
  assert.throws(() => parseReportFile("webmainbench", "v2-report.json"), /Expected/);
  assert.throws(() => validateSnapshot({ ...snapshot, schemaVersion: 2 }, entry, catalog), /format or source version/);
  assert.throws(() => validateSnapshot({ ...snapshot, measuredAt: "2026-11-10T00:00:00Z" }, entry, catalog), /format or source version/);
  assert.throws(() => validateSnapshot({ ...snapshot, source: { ...snapshot.source, versionId: "1" } }, entry, catalog), /format or source version/);
});

test("version and identity must match the filename and dataset difference must be English", () => {
  assert.throws(() => validateSnapshot({ ...snapshot, id: "lexbench-webfetch-v2", version: "v1" }, { ...entry, version: "v2" }, catalog), /version does not match/);
  assert.throws(() => validateSnapshot({ ...snapshot, id: "lexbench-webfetch-v2" }, entry, catalog), /identity does not match/);
  assert.throws(() => validateSnapshot({ ...snapshot, datasetDifference: "" }, entry, catalog), /dataset difference/);
  assert.throws(() => validateSnapshot({ ...snapshot, datasetDifference: "   " }, entry, catalog), /dataset difference/);
  assert.throws(() => validateSnapshot({ ...snapshot, datasetDifference: "仅包含中文说明" }, entry, catalog), /dataset difference/);
  assert.doesNotThrow(() => validateSnapshot(snapshot, entry, catalog));
});

test("result files contain measurements and references, not benchmark or page definitions", () => {
  for (const item of files) {
    const record = item.report;
    for (const benchmark of record.benchmarks) {
      for (const key of ["name", "datasetName", "description", "eyebrow", "datasetUrl", "providerLabel", "primaryMetric", "metrics", "categories", "providerCount"]) {
        assert.equal(Object.hasOwn(benchmark, key), false, `${item.file}: ${key} belongs in the benchmark catalog`);
      }
      assert.equal(typeof benchmark.definitionId, "string");
      for (const provider of benchmark.providers) assert.equal(Object.hasOwn(provider, "color"), false);
    }
    assert.equal(record.benchmarks.length, 1);
    assert.doesNotMatch(item.file, /\/\d{4}-\d{2}-\d{2}\//);
  }
});

test("published page labels, descriptions and dataset differences use English", () => {
  const labels = [...catalog.tracks.flatMap(track => [track.name, track.description]),
    ...catalog.benchmarks.flatMap(benchmark => [benchmark.name, benchmark.datasetName, benchmark.description, benchmark.providerLabel,
      ...benchmark.definitions.flatMap(definition => [
        ...definition.metrics.flatMap(metric => [metric.label, metric.description]),
        ...(definition.categories ?? []).flatMap(category => [category.name, category.criterion]),
      ]),
    ]),
  ].filter(Boolean).join("\n");
  assert.doesNotMatch(labels, /\p{Script=Han}/u);
  for (const item of files) {
    const record = item.report;
    assert.match(record.datasetDifference, /[A-Za-z]/);
    assert.doesNotMatch(record.datasetDifference, /\p{Script=Han}/u, `${item.file} has untranslated dataset difference`);
    for (const benchmark of record.benchmarks) {
      const text = benchmark.providers.flatMap(provider => [provider.name, provider.passedDerivation]).filter(Boolean).join("\n");
      assert.doesNotMatch(text, /\p{Script=Han}/u, `${benchmark.id} has untranslated page text`);
    }
  }
});

test("benchmarks require separate dataset and report HTTPS links with matching dataset names", () => {
  const missing = structuredClone(catalog);
  delete missing.benchmarks[0].datasetUrl;
  assert.throws(() => validateCatalog(missing), /benchmark resource URL/);
  const unsafe = structuredClone(catalog);
  unsafe.benchmarks[0].reportUrl = "javascript:alert(1)";
  assert.throws(() => validateCatalog(unsafe), /benchmark resource URL/);
  const duplicate = structuredClone(catalog);
  duplicate.benchmarks[0].datasetUrl = "https://example.com/dataset";
  duplicate.benchmarks[0].reportUrl = duplicate.benchmarks[0].datasetUrl;
  assert.throws(() => validateCatalog(duplicate), /separate URLs/);
  const mismatched = structuredClone(catalog);
  mismatched.benchmarks[0].datasetName = "Another-Name";
  assert.throws(() => validateCatalog(mismatched), /Dataset name/);
  const unsafeRun = structuredClone(snapshot);
  unsafeRun.benchmarks[0].reportUrl = "javascript:alert(1)";
  assert.throws(() => validateSnapshot(unsafeRun, entry, catalog), /evaluation report URL/);
});

test("unknown definitions and duplicate catalog IDs fail validation", () => {
  const unknown = structuredClone(snapshot);
  unknown.benchmarks[0].definitionId = "missing";
  assert.throws(() => validateSnapshot(unknown, entry, catalog), /definition/);
  const stale = structuredClone(snapshot);
  stale.benchmarks[0].definitionId = "combined-media";
  assert.throws(() => validateSnapshot(stale, entry, catalog), /Category totals/);
  const duplicate = structuredClone(catalog);
  duplicate.benchmarks[0].definitions.push(duplicate.benchmarks[0].definitions[0]);
  assert.throws(() => validateCatalog(duplicate), /Duplicate definition/);
  const unknownTrack = structuredClone(catalog);
  unknownTrack.benchmarks[0].trackId = "missing";
  assert.throws(() => validateCatalog(unknownTrack), /track/);
  const invalidPrecision = structuredClone(catalog);
  invalidPrecision.benchmarks[0].definitions[0].metrics[0].decimals = 101;
  assert.throws(() => validateCatalog(invalidPrecision), /precision/);
  const unknownMetric = structuredClone(snapshot);
  unknownMetric.benchmarks[0].providers[0].scores.invented = 50;
  assert.throws(() => validateSnapshot(unknownMetric, entry, catalog), /metric score reference/);
  const unknownSamples = structuredClone(snapshot);
  unknownSamples.benchmarks[0].metricSamples = { invented: { sampleCount: 10 } };
  assert.throws(() => validateSnapshot(unknownSamples, entry, catalog), /metric sample reference/);
});

const arena = files.find(item => item.file === "webarena-verified/webarena-verified-v1-report.json").report;
const arenaEntry = { benchmarkId: "webarena-verified", version: "v1" };

test("WebArena pass counts agree with the published success rates and need provenance", () => {
  const benchmark = arena.benchmarks[0];
  assert.equal(benchmark.taskCount, 812);
  for (const provider of benchmark.providers) {
    assert.equal(Number((provider.passed / benchmark.taskCount * 100).toFixed(1)), provider.scores.successRate);
  }
  assert.doesNotThrow(() => validateSnapshot(arena, arenaEntry, catalog));
  const unprovenanced = structuredClone(arena);
  unprovenanced.source.scope = "";
  assert.throws(() => validateSnapshot(unprovenanced, arenaEntry, catalog), /provenance/);
});

test("invalid scores, mismatched versions and misplaced page fields are rejected", () => {
  const invalidScore = structuredClone(snapshot);
  invalidScore.benchmarks[0].providers[0].scores.passRate = 101;
  assert.throws(() => validateSnapshot(invalidScore, entry, catalog), /metric/);
  assert.throws(() => validateSnapshot({ ...snapshot, id: "lexbench-webfetch-v2" }, { ...entry, version: "v2" }, catalog), /version does not match/);
  const pageInfo = structuredClone(snapshot);
  pageInfo.benchmarks[0].description = "Misplaced introduction";
  assert.throws(() => validateSnapshot(pageInfo, entry, catalog), /result field/);
  const color = structuredClone(snapshot);
  color.benchmarks[0].providers[0].color = "#16876b";
  assert.throws(() => validateSnapshot(color, entry, catalog), /presentation field/);
});

test("category pass counts stay within their totals and the totals match the task count", () => {
  const overflow = structuredClone(snapshot);
  overflow.benchmarks[0].providers[0].categoryPassed.static = 101;
  assert.throws(() => validateSnapshot(overflow, entry, catalog), /category pass count/);
  const unknown = structuredClone(snapshot);
  unknown.benchmarks[0].providers[0].categoryPassed.video = 1;
  assert.throws(() => validateSnapshot(unknown, entry, catalog), /category pass count/);
  const drift = structuredClone(snapshot);
  drift.benchmarks[0].categoryTotals.static = 90;
  assert.throws(() => validateSnapshot(drift, entry, catalog), /Category totals/);
});

test("image provenance, monetary values, latency and ratio limits are validated", () => {
  const search = files.find(item => item.file === "lexbench-websearch/lexbench-websearch-v1-report.json").report;
  const qa = files.find(item => item.file === "simpleqa-verified/simpleqa-verified-v1-report.json").report;
  const searchEntry = { benchmarkId: "lexbench-websearch", version: "v1" };
  const qaEntry = { benchmarkId: "simpleqa-verified", version: "v1" };
  const longRequest = structuredClone(search);
  longRequest.benchmarks[0].providers[0].scores.responseTime = 146.41;
  assert.doesNotThrow(() => validateSnapshot(longRequest, searchEntry, catalog));
  const badImage = structuredClone(search);
  badImage.source.sha256 = "unknown";
  assert.throws(() => validateSnapshot(badImage, searchEntry, catalog), /image source/);
  const badRatio = structuredClone(qa);
  badRatio.benchmarks[0].providers[0].scores.mrr5 = 1.01;
  assert.throws(() => validateSnapshot(badRatio, qaEntry, catalog), /metric/);
  const negativePrice = structuredClone(search);
  negativePrice.benchmarks[0].providers[0].scores.pricePerThousand = -1;
  assert.throws(() => validateSnapshot(negativePrice, searchEntry, catalog), /metric/);
  assert.equal(search.benchmarks[0].metricSamples.responseTime.sampleCount, 980);
  assert.equal(qa.benchmarks[0].metricSamples.responseTime.sampleCount, 980);
});

test("SWDE preserves all supplied quality, timing, count and pricing measurements", () => {
  const report = files.find(item => item.report.id === "lexbench-swde-v1")?.report;
  assert.ok(report, "SWDE v1 must be discoverable");
  const benchmark = report.benchmarks[0];
  assert.equal(benchmark.taskCount, 800);
  assert.equal(benchmark.providers.length, 10);
  assert.equal(benchmark.metricSamples.pageExact.sampleCount, 740);
  assert.equal(benchmark.metricSamples.nullAccuracy.sampleCount, 25);
  // Values are transcribed from the two user-supplied tables in their original order.
  const expected = [
    [800, .807, .705, 68.18, 226, 30.54, 0, 0, 3.184, 2.899, 4.870, 1.502, 5.069],
    [800, .783, .697, 68.76, 208, 28.11, 19, 76, 2.666, 2.416, 4.259, 2.995, 19],
    [798, .824, .745, 73.54, 257, 34.73, 17, 68, 5.014, 4.049, 9.590, 2.833, 10],
    [791, .840, .758, 73.57, 279, 37.70, 14, 56, 5.120, 4.747, 8.087, 3.75, 4],
    [750, .756, .677, 65.96, 206, 27.84, 17, 68, 9.043, 5.198, 62.136, .865, 5.73],
    [789, .817, .733, 72.48, 242, 32.70, 20, 80, 2.064, 1.894, 2.689, 4, 4],
    [799, .805, .741, 73.47, 251, 33.92, 20, 80, 23.645, 19.827, 47.326, null, null],
    [800, .810, .737, 73.89, 243, 32.84, 21, 84, 13.728, 9.268, 34.662, null, null],
    [799, .845, .771, 75.29, 271, 36.62, 13, 52, 10.719, 8.786, 20.974, null, null],
    [800, .827, .752, 74.84, 263, 35.54, 18, 72, 5.629, 3.830, 14.745, null, null],
  ];
  benchmark.providers.forEach((provider, i) => {
    assert.deepEqual([provider.scores.pagesWithFields, provider.scores.pageMacroF1, provider.scores.valueMicroF1,
      provider.scores.fieldSetExact, provider.counts.pageExact.count, provider.scores.pageExact,
      provider.counts.nullAccuracy.count, provider.scores.nullAccuracy,
      provider.scores.meanTime, provider.scores.p50Time, provider.scores.p95Time,
      provider.pricing.min, provider.pricing.max], expected[i]);
    assert.deepEqual(provider.counts.executedPages, { count: 800, total: 800 });
    assert.equal(provider.counts.pageExact.total, 740);
    assert.equal(provider.counts.nullAccuracy.total, 25);
    assert.equal(provider.scores.timedPages, 800);
    assert.equal(provider.scores.untimedPages, 0);
    assert.equal(provider.passed, null, "740 eligible pages must not use the 800-task pass denominator");
  });
  assert.deepEqual(benchmark.providers.map(p => p.pricing.approximate), [true, false, false, false, true, false, false, false, false, false]);
  assert.match(report.datasetDifference, /60 pages/);
});

test("count breakdowns and price ranges reject inconsistent or fabricated values", () => {
  const invalid = structuredClone(snapshot);
  invalid.benchmarks[0].providers[0].counts = { passRate: { count: 431, total: 430 } };
  assert.throws(() => validateSnapshot(invalid, entry, catalog), /count breakdown/);
  invalid.benchmarks[0].providers[0].counts = { passRate: { count: 1, total: 430 } };
  assert.throws(() => validateSnapshot(invalid, entry, catalog), /count breakdown/);
  delete invalid.benchmarks[0].providers[0].counts;
  for (const [min, max] of [[5, 1], [-1, 1], [0, null], [0, Infinity]]) {
    invalid.benchmarks[0].providers[0].pricing = { min, max, description: "Published price range." };
    assert.throws(() => validateSnapshot(invalid, entry, catalog), /pricing/);
  }
});

test("version-specific sample notes must be nonempty English", () => {
  const record = structuredClone(snapshot);
  record.benchmarks[0].metricSamples = { passRate: { sampleCount: 430, note: "430 evaluated cases." } };
  assert.doesNotThrow(() => validateSnapshot(record, entry, catalog));
  for (const note of ["", "   ", "有值 134 / 空 6", 140]) {
    record.benchmarks[0].metricSamples.passRate.note = note;
    assert.throws(() => validateSnapshot(record, entry, catalog), /sample note/);
  }
});


test("benchmarks with a shared summary link to their track report", () => {
  const reportMetadata = JSON.parse(readFileSync(new URL("../reports/metadata.json", import.meta.url), "utf8"));
  const browserUseIds = new Set(catalog.benchmarks.filter(item => item.trackId === "browser-use").map(item => item.id));
  const browserUseReport = Object.values(reportMetadata.reports).find(report =>
    report.benchmarkIds?.some(id => browserUseIds.has(id)));
  assert.ok(browserUseReport, "browser-use track must reference published report metadata");
  const browserUseUrl = browserUseReport.urls?.[browserUseReport.originalLanguage ?? "zh"];
  assert.ok(browserUseUrl, "browser-use report metadata must provide a primary-language URL");
  const reports = {
    webfetch: "https://yours.lexmount.cn/artifact-site/s/sBygxmqjB5wc",
    websearch: "https://yours.lexmount.cn/artifact-site/s/-FtUMQm-NmQa",
    "browser-use": browserUseUrl,
  };
  for (const [trackId, url] of Object.entries(reports)) {
    const benchmarks = catalog.benchmarks.filter(item => item.trackId === trackId);
    assert.ok(benchmarks.length >= 2);
    for (const benchmark of benchmarks) assert.equal(benchmark.reportUrl, url, benchmark.id);
  }
});

test("extraction reports distinguish live queries from the two page datasets", () => {
  const expected = {
    "lexbench-web-extract": "fkqXF3TIH4dt",
    "lexbench-swde": "-eNSiFI3n7XX",
    "lexbench-zyte-product-extraction": "-eNSiFI3n7XX",
  };
  for (const [id, slug] of Object.entries(expected)) {
    assert.equal(catalog.benchmarks.find(item => item.id === id)?.reportUrl,
      "https://yours.lexmount.cn/artifact-site/s/" + slug, id);
  }
});

test("updated search layers preserve published scores and independent populations", () => {
  const get = id => files.find(item => item.report.id === id).report;
  const scenarios = get("lexbench-websearch-v2").benchmarks[0];
  const facts = get("simpleqa-verified-v2").benchmarks[0];
  assert.equal(scenarios.taskCount, 149);
  assert.equal(facts.taskCount, 773);
  assert.deepEqual(scenarios.providers.map(p => [p.id, p.scores.ndcg5, p.scores.precision5, p.scores.success5]), [
    ["yuanbao-standard", 56, 64.4, 63.8], ["yuanbao-lite", 55.5, 63.1, 63.1], ["serper", 51.8, 69.9, 50.3],
    ["lexmount", 49.7, 58.4, 59.7], ["deepseek-content", 48.3, 62.6, 51.7], ["browserbase", 39.9, 57, 14.1],
    ["bocha-ai", 29.3, 44.7, 17.4], ["brightdata", 21.8, 26.4, 20.8], ["bocha-summary", 17.7, 20.9, 12.8],
  ]);
  assert.deepEqual(facts.providers.map(p => [p.id, p.scores.mrr5, p.scores.hit5, p.scores.answerMatch5]), [
    ["serper", .723, 80.5, 68.8], ["lexmount", .658, 79.3, 71.4], ["browserbase", .547, 80.1, 20.4],
    ["brightdata", .268, 30.1, 27.7], ["yuanbao-lite", .180, 26, 64.6], ["deepseek-content", .173, 27.3, 73.1],
    ["yuanbao-standard", .151, 24.5, 64.6], ["bocha-ai", .117, 19.5, 15.7], ["bocha-summary", .004, .5, 3.6],
  ]);
  assert.equal(facts.metricSamples.mrr5.sampleCount, 773);
  assert.equal(facts.metricSamples.meanTime.sampleCount, 831);
  assert.match(get("simpleqa-verified-v2").datasetDifference, /58 questions with defective reference/);
  assert.deepEqual(facts.sourceMatches.lexmount, { original: 603, equivalent: 9, replica: 1, missing: 160 });
  assert.deepEqual(scenarios.providers[0].confidenceIntervals.ndcg5, { lower: 50.3, upper: 61.5, level: .95 });
  assert.equal(scenarios.providers[0].scores.meanChars, 3742.75);
  assert.equal(scenarios.providers[0].scores.meanTime, 702.91);
  assert.equal(scenarios.providers[0].scores.p95Time, 1049.71);
  assert.deepEqual(get("lexbench-websearch-excerpts-v1").benchmarks[0].providers.map(p => p.scores.ndcg5), [61.4, 58.5, 52.3, 24.4]);
  assert.deepEqual(get("simpleqa-verified-excerpts-v1").benchmarks[0].providers.map(p => p.scores.excerptMatch5), [73.4, 69.9, 51.2, 11.3]);
  assert.equal(get("lexbench-websearch-answers-v1").benchmarks[0].providers[0].scores.usefulness, 2.62);
  assert.equal(get("simpleqa-verified-answers-v1").benchmarks[0].providers[0].scores.answerAccuracy, 49.4);
  assert.equal(get("simpleqa-verified-answers-v1").benchmarks[0].metricSamples.citationSupport.sampleCount, undefined);
  assert.match(scenarios.providers[0].billingDescription, /successful searches/);
  assert.match(scenarios.providers.find(p => p.id === "lexmount").billingDescription, /requests/);
});

test("confidence intervals and source coverage reject invented or inconsistent values", () => {
  const report = files.find(item => item.report.id === "simpleqa-verified-v2").report;
  const entry = { benchmarkId: "simpleqa-verified", version: "v2" };
  for (const interval of [{ lower: .8, upper: .9, level: .95 }, { lower: 0, upper: 1.1, level: .95 }, { lower: 0, upper: 1, level: 1 }]) {
    const invalid = structuredClone(report);
    invalid.benchmarks[0].providers[0].confidenceIntervals.mrr5 = interval;
    assert.throws(() => validateSnapshot(invalid, entry, catalog), /confidence interval/);
  }
  const invalid = structuredClone(report);
  invalid.benchmarks[0].sourceMatches.lexmount.missing++;
  assert.throws(() => validateSnapshot(invalid, entry, catalog), /source match population/);
});

test("semantic result versions require an honest release date and summary", () => {
  const semantic = { ...structuredClone(snapshot), id: "lexbench-webfetch-v1.1.0", version: "v1.1.0", release: { date: "2026-11-16", kind: "results", previous: "v1.0.0", summary: "Publish updated measurements." } };
  const nextEntry = parseReportFile("lexbench-webfetch", "lexbench-webfetch-v1.1.0-report.json");
  assert.doesNotThrow(() => validateSnapshot(semantic, nextEntry, catalog));
  for (const date of ["2026-02-30", "2026-13-01", "2099-01-01", "2026-1-1", ""]) assert.throws(() => validateSnapshot({ ...semantic, release: { ...semantic.release, date } }, nextEntry, catalog), /release date/);
  assert.throws(() => validateSnapshot({ ...semantic, release: undefined }, nextEntry, catalog), /release summary/);
  for (const version of ["v1.01.0", "v0.1.0", "v1.0", "v1.0.0-beta", "v1.0.0\n"]) assert.throws(() => parseReportFile("lexbench-webfetch", `lexbench-webfetch-${version}-report.json`), /Expected/);
});

test("explicit metric ranges bound scores and confidence intervals", () => {
  const bounded = structuredClone(catalog);
  const metric = bounded.benchmarks[0].definitions.find(item => item.id === snapshot.benchmarks[0].definitionId).metrics.find(item => item.id === "passRate");
  metric.chartRange = [0, 95];
  const report = structuredClone(snapshot);
  report.benchmarks[0].providers[0].scores.passRate = 96;
  assert.throws(() => validateSnapshot(report, entry, bounded), /Invalid or fabricated metric/);
  report.benchmarks[0].providers[0].scores.passRate = 90;
  report.benchmarks[0].providers[0].confidenceIntervals = { passRate: { lower: 85, upper: 96, level: .95 } };
  assert.throws(() => validateSnapshot(report, entry, bounded), /Invalid confidence interval/);
});


test("navigation groups reject orphaned or duplicate placements and premature published tracks", () => {
  const invalid = structuredClone(catalog);
  invalid.tracks[0].groupId = "missing";
  assert.throws(() => validateCatalog(invalid), /Unknown track navigation group/);
  const duplicate = structuredClone(catalog);
  duplicate.navigationGroups[1].id = duplicate.navigationGroups[0].id;
  assert.throws(() => validateCatalog(duplicate), /Duplicate navigation group/);
  const malformed = structuredClone(catalog);
  malformed.navigationGroups[0].upcoming = [null];
  assert.throws(() => validateCatalog(malformed), /upcoming track/);
  const premature = structuredClone(catalog);
  premature.navigationGroups[0].upcoming = [{ id: premature.tracks[0].id, name: "Published track", description: "Already available" }];
  assert.throws(() => validateCatalog(premature), /separate from published tracks/);
});


test("static brand changes update the release while generated delivery files do not", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "webstone-assets-"));
  try {
    for (const file of ["scripts/prepare-data.mjs", "web/app/page.tsx", "web/components/card.tsx", "web/shared/site.css", "web/lib/labels.ts", "web/public/brand/webstone.png", "benchmarks/catalog.json", "benchmarks/dataset-profiles.json", "reports/metadata.json", "web/next.config.ts", "web/package.json", "package-lock.json"]) {
      await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
      await writeFile(path.join(folder, file), "initial content");
    }
    const first = await releaseFingerprint([], folder);
    await writeFile(path.join(folder, "web/public/brand/webstone.png"), "updated brand image");
    const second = await releaseFingerprint([], folder);
    assert.notEqual(second, first);
    await writeFile(path.join(folder, "web/shared/site.css"), "updated card styles");
    const third = await releaseFingerprint([], folder);
    assert.notEqual(third, second);
    await writeFile(path.join(folder, "scripts/prepare-data.mjs"), "new public projection");
    const fourth = await releaseFingerprint([], folder);
    assert.notEqual(fourth, third);
    await mkdir(path.join(folder, "web/public/results"), { recursive: true });
    await writeFile(path.join(folder, "web/public/results/reports.json"), "generated data");
    await mkdir(path.join(folder, "web/public/bundles"));
    await writeFile(path.join(folder, "web/public/bundles/example.json"), "generated bundle");
    await writeFile(path.join(folder, "web/public/release.json"), "generated release");
    assert.equal(await releaseFingerprint([], folder), fourth);
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test("official pricing links reject executable URLs, credentials, internal hosts and unknown methods", () => {
  for (const url of ["javascript:alert(1)", "http://example.com/pricing", "https://user:secret@example.com/pricing", "https://pricing.internal/", "https://127.0.0.1/pricing"]) {
    const invalid=structuredClone(catalog);
    invalid.pricingSources={"zyte-custom":[{label:"Pricing",url}]};
    assert.throws(()=>validateCatalog(invalid),/pricing sources/);
  }
  const invalid=structuredClone(catalog);
  invalid.pricingSources={unknown:[{label:"Pricing",url:"https://example.com/pricing"}]};
  assert.throws(()=>validateCatalog(invalid),/pricing sources/);
});

test("browser and touch icons are square at their declared sizes", () => {
  for (const size of [32,64,180,192]) {
    const png=readFileSync(new URL(`../web/public/brand/icon-${size}.png`,import.meta.url));
    assert.equal(png.subarray(1,4).toString(),'PNG');
    assert.equal(png.readUInt32BE(16),size);
    assert.equal(png.readUInt32BE(20),size);
  }
});

test("example references must be public HTTPS and the task flow must be complete", () => {
  const invalidExamples = [
    { sourceUrl: 'javascript:alert(1)' }, { sourceUrl: 'https://localhost/task' },
    { referenceUrl: 'https://internal/task' }, { steps: [] }, { steps: [''] },
    { outputLabel: '' }, { input: '' }, { output: '' }, { check: '' },
  ];
  for (const patch of invalidExamples) {
    const invalid = structuredClone(catalog);
    Object.assign(invalid.benchmarks[0].example, patch);
    assert.throws(() => validateCatalog(invalid), /Invalid benchmark example/);
  }
});

test("recorded examples require a provider and safe, traceable response provenance", () => {
  const recording = { provider: 'Search provider', reportUrl: 'https://example.com/evaluation', file: 'calls/response.json', sha256: 'a'.repeat(64) };
  const valid = structuredClone(catalog);
  valid.benchmarks[0].example.recording = recording;
  assert.doesNotThrow(() => validateCatalog(valid));
  for (const patch of [{provider: ''}, {reportUrl: 'javascript:alert(1)'}, {reportUrl: 'https://user:secret@example.com/'}, {file: '../credentials.json'}, {sha256: ''}]) {
    const invalid = structuredClone(valid);
    Object.assign(invalid.benchmarks[0].example.recording, patch);
    assert.throws(() => validateCatalog(invalid), /Invalid recorded example provenance/);
  }
});

test("key metrics name existing columns once and keep the ranking metric first", () => {
  for (const value of [[], ['unknown'], ['passRate', 'passRate'], ['requestRate', 'passRate']]) {
    const invalid = structuredClone(catalog);
    invalid.benchmarks.find(item => item.id === 'lexbench-webfetch').definitions[0].keyMetricIds = value;
    assert.throws(() => validateCatalog(invalid), /Invalid key metric presentation/);
  }
});


test("reported percentages can omit an undisclosed task population without inventing counts", () => {
  const report = structuredClone(snapshot);
  const b = report.benchmarks[0];
  const c = structuredClone(catalog);
  b.taskCount = null;
  b.categoryTotals = {};
  const definition = c.benchmarks.find(item => item.id === b.id).definitions.find(item => item.id === b.definitionId);
  definition.categories = [];
  for (const provider of b.providers) {
    provider.passed = null;
    delete provider.categoryPassed;
  }
  assert.doesNotThrow(() => validateSnapshot(report, entry, c));
  for (const count of [undefined, 0, -1, 2.5, "100"]) {
    b.taskCount = count;
    assert.throws(() => validateSnapshot(report, entry, c), /task count/);
  }
  b.taskCount = null;
  for (const passed of [0, 1]) {
    b.providers[0].passed = passed;
    assert.throws(() => validateSnapshot(report, entry, c), /passed count/);
  }
  b.providers[0].passed = null;
  b.providers[0].counts = {passRate: {count: 1, total: 2}};
  assert.throws(() => validateSnapshot(report, entry, c), /count breakdown/);
});

test('global method identities reject unknown or ambiguous participant aliases', () => {
  const invalid=structuredClone(catalog);
  invalid.methods.push({id:'duplicate',productId:'chromium',name:'Duplicate browser',providerIds:['chromium']});
  assert.throws(()=>validateCatalog(invalid),/Ambiguous global method identity/);
  invalid.methods.at(-1).providerIds=['unregistered-project'];
  assert.throws(()=>validateCatalog(invalid),/Invalid global method identity/);
});

test('global participant IDs cannot use coercible non-string values',()=>{
  for(const ids of [[['chromium']],[['chromium'],'chromium']]){
    const invalid=structuredClone(catalog);
    invalid.methods[0].providerIds=ids;
    assert.throws(()=>validateCatalog(invalid),/Invalid global method identity/);
  }
});

test('global method IDs cannot collide with an unrelated registered participant',()=>{
  const invalid=structuredClone(catalog);
  invalid.methods=invalid.methods.filter(method=>method.id!=='serper');
  invalid.methods[0].id='serper';
  assert.throws(()=>validateCatalog(invalid),/collides/);
});

test('every registered participant has exactly one global identity and model variants stay distinct',()=>{
  validateCatalog(catalog);
  for(const id of Object.keys(catalog.providerUrls))assert.equal(catalog.methods.filter(method=>method.providerIds.includes(id)).length,1,id);
  const identity=id=>catalog.methods.find(method=>method.providerIds.includes(id));
  assert.equal(identity('moli-1-1-17').id,identity('moli-content-fixed').id);
  assert.notEqual(identity('browser-use-cloud').id,identity('browser-use-oss-claude-fable-5').id);
  assert.notEqual(identity('yuanbao-lite').id,identity('yuanbao-standard').id);
  const incomplete=structuredClone(catalog);incomplete.methods.shift();
  assert.throws(()=>validateCatalog(incomplete),/Missing global method identity/);
});


test('catalog identity validation handles malformed registry members',()=>{
  for(const member of [null,undefined,[],false]){
    const invalid=structuredClone(catalog);invalid.methods.push(member);
    assert.throws(()=>validateCatalog(invalid),error=>!(error instanceof TypeError)&&/Invalid/.test(error.message));
  }
});

test('source-reported comparisons are distinct from diagnostic editions', () => {
  const candidate=structuredClone(catalog);
  const definition=candidate.benchmarks[0].definitions[0];
  definition.comparisonMode='reported';
  assert.doesNotThrow(()=>validateCatalog(candidate));
  definition.rankable=false;
  assert.throws(()=>validateCatalog(candidate),/Invalid reported-value comparison/);
  delete definition.rankable;
  definition.comparisonMode='temporary';
  assert.throws(()=>validateCatalog(candidate),/Invalid reported-value comparison/);
});

test('reported metric comparisons preserve descriptive exclusions', () => {
  const candidate=structuredClone(catalog),metric=candidate.benchmarks[0].definitions[0].metrics[0];
  metric.comparisonMode='reported';
  assert.doesNotThrow(()=>validateCatalog(candidate));
  metric.highlightBest=false;
  assert.throws(()=>validateCatalog(candidate),/Invalid reported metric comparison/);
  delete metric.highlightBest;metric.comparisonMode='temporary';
  assert.throws(()=>validateCatalog(candidate),/Invalid reported metric comparison/);
});


test('evaluation source annotations bind to an exact published result and method', () => {
  const metadata=JSON.parse(readFileSync(new URL('../reports/metadata.json',import.meta.url)));
  assert.doesNotThrow(()=>validateEvaluationSources(metadata.evaluations,files));
  for(const id of ['bu-bench-v1','online-mind2web','webvoyager','osworld']) {
    const report=files.find(file=>file.report.id===id+'-v1.0.0').report;
    assert.deepEqual(Object.keys(metadata.evaluations[report.id]).sort(),report.benchmarks[0].providers.map(provider=>provider.id).sort());
  }
  const invalid=structuredClone(metadata.evaluations);
  invalid['missing-result']={};
  assert.throws(()=>validateEvaluationSources(invalid,files),/Unknown evaluation result/);
  const provider=Object.values(invalid['online-mind2web-v1.0.0'])[0];
  delete invalid['missing-result'];provider.links=[{label:'Source',url:'http://invalid.example.org'}];
  assert.throws(()=>validateEvaluationSources(invalid,files),/Invalid evaluation source/);
  for(const label of [123,{},null]) {
    provider.links=[{label,url:'https://example.org/report'}];
    assert.throws(()=>validateEvaluationSources(invalid,files),/Invalid evaluation source/);
  }
});

test('catalog product labels refer to registered products and cannot be blank',()=>{
  for(const change of [{moli:'  '},{'unknown-product':'Unknown'}]){
    assert.throws(()=>validateCatalog({...catalog,productNames:{...catalog.productNames,...change}}),/product display name/);
  }
});


test('instance IDs distinguish editions and cannot collide at the separator',async()=>{
  const {instanceId}=await import('../web/lib/methods.ts');
  assert.notEqual(instanceId('run-v1','same'),instanceId('run-v2','same'));
  assert.notEqual(instanceId('a/b','c'),instanceId('a','b/c'));
});

test('one project can ship independent services, but deployment types cannot share a product',async()=>{
  const {validateDeployments,validateInstances}=await import('../scripts/prepare-data.mjs');
  const methods=[{id:'engine',productId:'a',providerIds:['one','two']},{id:'service',productId:'b',providerIds:['three']}];
  const run=(id,mode)=>({benchmarks:[{providers:[{id,mode}]}]});
  const local=run('one','Local'),api=run('three','Hosted API');
  assert.doesNotThrow(()=>validateDeployments([local,api],{methods}));
  for(const mode of ['Hosted API',' hosted   API ','Hosted API/standard','HOSTED-API · standard','远程']){
    assert.throws(()=>validateDeployments([local,run('two',mode)],{methods}),/deployment/i);
  }
  for(const order of [['Open source','Hosted API'],['Hosted API','Open source']]){
    const hosted=run('two',order.join(' / '));
    assert.throws(()=>validateDeployments([run('one','Open source'),hosted],{methods}),/deployment/i);
    assert.doesNotThrow(()=>validateDeployments([run('one','Hosted API'),hosted],{methods}));
    assert.throws(()=>validateDeployments([run('one',order.join(' / ')+' / Local')],{methods}),/deployment/i);
  }
  assert.doesNotThrow(()=>validateDeployments([local,run('two','Layout on')],{methods}));
  assert.throws(()=>validateInstances({providers:[{id:'one'},{id:'two'}]},{methods}),/duplicate/i);
});

test('new benchmarks distinguish version aliases, configuration variants and independent products',()=>{
  const build=()=>{
    const next=structuredClone(catalog);
    next.providerUrls['fixture-engine']='https://example.org/engine';
    next.providerUrls['fixture-engine-v2']='https://example.org/engine';
    next.productNames['fixture-engine']='Fixture Engine';
    next.methods.push({id:'fixture-engine',productId:'fixture-engine',name:'Fixture Engine',providerIds:['fixture-engine','fixture-engine-v2']});
    return next;
  };
  assert.doesNotThrow(()=>validateCatalog(build()));
  const split=build();
  split.methods.at(-1).providerIds.pop();
  split.productNames['fixture-engine-v2']='Fixture Engine v2.0';
  split.methods.push({id:'fixture-engine-v2',name:'Fixture Engine v2.0',productId:'fixture-engine-v2',providerIds:['fixture-engine-v2']});
  assert.throws(()=>validateCatalog(split),/version|product identity/i);
  const merged=build();
  merged.providerUrls['fixture-local']='https://example.org/local';
  merged.methods.push({id:'fixture-local',productId:'fixture-engine',name:'Fixture Local',providerIds:['fixture-local']});
  assert.throws(()=>validateCatalog(merged),/product identity|variant/i);
  merged.methods.at(-1).variantOf='fixture-engine';
  assert.throws(()=>validateCatalog(merged),/project/i);
  merged.providerUrls['fixture-local']='https://example.org/engine';
  assert.doesNotThrow(()=>validateCatalog(merged));
  merged.methods.at(-1).variantOf='missing';
  assert.throws(()=>validateCatalog(merged),/variantOf/i);
  delete merged.methods.at(-1).variantOf;
  merged.methods.at(-1).productId='fixture-local';
  merged.productNames['fixture-local']='Fixture Local';
  assert.doesNotThrow(()=>validateCatalog(merged));
  const alias=build();
  alias.providerUrls['fixture-engine-v2']='https://unrelated.example.org/tool';
  assert.throws(()=>validateCatalog(alias),/project|identity/i);
});

test("a new definition cannot relegate average time or cost to More metrics", () => {
  for (const [label,unit] of [["Average duration","ms"], ["Mean elapsed time","seconds"], ["Spend per run","usd"]]) {
    const draft=structuredClone(catalog);
    const def=draft.benchmarks[0].definitions[0];
    def.metrics=[def.metrics.find(m=>m.id===def.primaryMetric),
      {id:"duration95",label:"P95",unit:"ms",direction:"asc"},
      {id:"measurement",label,unit,direction:"asc"}];
    def.keyMetricIds=[def.primaryMetric,"duration95"];
    delete def.leadingMetricIds;
    assert.throws(()=>validateCatalog(draft),/Key metrics/);
    def.keyMetricIds=[def.primaryMetric,"measurement"];
    assert.doesNotThrow(()=>validateCatalog(draft));
  }
});

test("dataset statistics reject mismatched editions, unsafe sources and inconsistent counts", () => {
  const profiles = JSON.parse(readFileSync(new URL("../benchmarks/dataset-profiles.json", import.meta.url)));
  const [edition,profile] = Object.entries(profiles)[0];
  const group = profile.groups[0];
  const check = changes => validateDatasetProfiles({[edition]: {...profile,...changes}}, files);
  assert.throws(() => validateDatasetProfiles({[edition]:null}, files), /edition/);
  assert.throws(() => check({groups:[null]}), /group/);
  for (const row of [null, {}, "A1", ["A"], ["A",group.total,1]]) {
    assert.throws(() => check({groups:[{...group, rows:[row]}]}), /count/);
  }
  assert.throws(() => check({benchmark:"unrelated"}), /edition/);
  assert.throws(() => check({taskCount:profile.taskCount+1}), /edition/);
  assert.throws(() => check({groups:[{...group, source:"javascript:void(0)"}]}), /group/);
  assert.throws(() => check({groups:[{...group, total:group.total+1}]}), /total/);
  assert.throws(() => check({groups:[{...group, rows:[["A",-1]]}]}), /count/);
});

test('method tags support independent dimensions and reject invalid or contradictory assignments',async()=>{
  const {tagsForMethod}=await import('../web/lib/method-tags.mjs');
  assert.deepEqual(tagsForMethod('L2 · Search API'),['api']);
  assert.deepEqual(tagsForMethod('Self-hosted'),['local']);
  assert.deepEqual(tagsForMethod('agent',['local']),['local','agent']);
  assert.deepEqual(tagsForMethod('agent'),['agent']);
  assert.deepEqual(tagsForMethod('Native agent'),['agent']);
  assert.deepEqual(tagsForMethod('Subagent'),[]);
  assert.deepEqual(tagsForMethod('Subagent',['local']),['local']);
  assert.deepEqual(tagsForMethod('Subagent',['api']),['api']);
  assert.throws(()=>tagsForMethod('Hosted API',['local']),/deployment/);
  for(const tags of [['invented'],['local','api'],['api','api'],'local']){
    const invalid=structuredClone(catalog);
    invalid.methods[0].tags=tags;
    assert.throws(()=>validateCatalog(invalid),/tag/);
  }
});

const displayRules = JSON.parse(readFileSync(new URL("../reports/metadata.json", import.meta.url))).publicDisplay;

test("public exports preserve every measured row and isolate deployment details", async () => {
  const { publicResults } = await import("../scripts/prepare-data.mjs");
  const projected = structuredClone(files);
  const registry = structuredClone(catalog);
  publicResults(registry, projected, displayRules);
  const serialized = JSON.stringify([registry, projected]);
  publicResults(registry, projected, displayRules);
  assert.equal(JSON.stringify([registry, projected]), serialized);
  const edited = structuredClone(projected);
  const report = edited.find(item => item.report.id === "lexbench-web-extract-v1.0.0").report;
  const row = report.benchmarks[0].providers.find(item => item.id === "lexmount-extract");
  row.description = "Hosted structured extraction.";
  report.translations.zh[row.description] = "托管结构化提取。";
  publicResults(registry, edited, displayRules);
  assert.equal(row.description, "Hosted structured extraction.");
  for (const [index, {report}] of files.entries()) {
    const before = report.benchmarks[0];
    const after = projected[index].report.benchmarks[0];
    const metrics = ({ id, name, description, ...values }) => values;
    assert.deepEqual(after.providers.map(metrics), before.providers.map(metrics));
    assert.deepEqual(after.metricSamples, before.metricSamples);
    assert.equal(after.taskCount, before.taskCount);
    assert.deepEqual(projected[index].report.source, report.source);
    for (const [i, row] of before.providers.entries()) {
      const current = after.providers[i];
      if (row.id !== current.id) {
        assert.equal(current.id, "lexmount-extract");
        assert.equal(current.name, "Lexmount Web Extract");
        assert(!serialized.includes(row.id));
        assert(!serialized.includes(row.name));
      }
      if (row.description !== current.description) assert(!serialized.includes(row.description));
    }
  }
  assert.equal(registry.productNames["lexmount-extract"], "Lexmount Web Extract");
  assert.deepEqual(registry.methods.find(m=>m.id==="lexmount-extract").providerIds, ["lexmount-extract"]);
});

test("display rules are edition-specific, preserve method tags and reject stale mappings", async () => {
  const { publicResults } = await import("../scripts/prepare-data.mjs");
  const source = structuredClone(files);
  const next = structuredClone(source.find(item => item.report.id === "lexbench-web-extract-v1.0.0"));
  next.report.id = "lexbench-web-extract-v1.1.0";
  next.file = "lexbench-web-extract/" + next.report.id + "-report.json";
  next.report.version = "v1.1.0";
  Object.assign(next.report.release, {previous: "v1.0.0", kind: "results"});
  const provider = next.report.benchmarks[0].providers.find(item => item.name.startsWith("Lexmount "));
  const registry = structuredClone(catalog);
  const method = registry.methods.find(item => item.id === provider.id);
  method.tags = ["api"];
  const description = "Hosted extraction at concurrency 8.";
  provider.description = description;
  next.report.translations.zh[description] = "托管提取，并发 8。";
  next.report.benchmarks[0].notes = ["This edition changed concurrency."];
  source.push(next);
  publicResults(registry, source, displayRules);
  assert.equal(provider.description, description);
  assert.equal(next.report.translations.zh[description], "托管提取，并发 8。");
  assert.deepEqual(next.report.benchmarks[0].notes, ["This edition changed concurrency."]);
  assert.deepEqual(method.tags, ["api"]);
  assert.equal(method.id, "lexmount-extract");
  const fields = ["edition", "provider"];
  if (!catalog.productNames["lexmount-extract"]) fields.push("description", "note");
  for (const field of fields) {
    const rules = structuredClone(displayRules);
    const changes = rules.editions["lexbench-web-extract-v1.0.0"];
    if (field === "edition") rules.editions.missing = changes;
    if (field === "provider") changes.missing = changes["lexmount-extract"];
    const inputs = structuredClone(files);
    const bench = inputs.find(item => item.report.id === "lexbench-web-extract-v1.0.0").report.benchmarks[0];
    if (field === "description") bench.providers.find(item => item.name.startsWith("Lexmount ")).description = "wrong";
    if (field === "note") bench.notes = ["wrong"];
    assert.throws(() => publicResults(structuredClone(catalog), inputs, rules),
      /Unknown public display edition|source mismatch/);
  }
});

test("a stale edge resets the entire release window and persistent failures are bounded", async () => {
  const { waitForRelease } = await import("../web/shared/release/verify.mjs");
  const pause = async () => {};
  let checks = 0;
  await waitForRelease(3, async () => {
    if (++checks === 3) throw new Error("stale HTML");
  }, pause);
  assert.equal(checks, 6);
  await assert.rejects(waitForRelease(3, async () => { throw new Error("offline"); }, pause), /did not stabilize/);
});
