import { resultVersionLabel, taskSetLink } from "./result-copy.ts";
import { radarAxes } from "./radar.ts";
import { datasetProfile } from "./dataset-profile.ts";
import test from "node:test";
import { initialLanguage, translator } from "./i18n.ts";
import { clearLegacyCache, LEGACY_CACHE_RESET_KEY, shouldReloadRelease } from "./release.ts";
import { categoryRate, costBounds, decisionMetrics, quotedCost, qualityScale } from "./comparisons.ts";
import assert from "node:assert/strict";
import { tableComparison } from './table-comparison.ts';
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { benchmarkEntries, bestValue, compareVersions, isBestValue, latestEntry, selectEntry, reportEntries, formatMetric, formatPricing, sumCategoryPasses, resolveBenchmark, sortProviders, type Catalog, type Provider, type Snapshot } from "./results.ts";

function resultFiles(id: string) {
  const directory = new URL(`../../results/${id}/`, import.meta.url);
  return existsSync(directory) ? readdirSync(directory) : [];
}

const catalog: Catalog = JSON.parse(readFileSync(new URL("../../benchmarks/catalog.json", import.meta.url), "utf8"));

test("English is the default and explicit Chinese selection translates reusable content", () => {
  assert.equal(initialLanguage(null), "en");
  assert.equal(initialLanguage("fr"), "en");
  assert.equal(initialLanguage("zh"), "zh");
  assert.equal(translator("en", catalog)("Download Report"), "Download Report");
  assert.equal(translator("zh", catalog)("Download Report"), "下载报告");
  assert.equal(translator("zh", catalog)("Web Fetch"), "Web Fetch");
  assert.equal(translator("zh", catalog)("Page-hit macro F1"), "页面命中宏平均 F1");
  assert.equal(translator("zh", catalog)("LexBench SWDE"), "LexBench SWDE");
  assert.equal(translator("zh")("Unable to load results. Please try again."), "加载结果失败，请重试。");
  for (const info of catalog.benchmarks) {
    assert.notEqual(translator("zh", catalog)(info.providerLabel), info.providerLabel, info.id);
  }
  for (const benchmark of catalog.benchmarks) {
    assert.ok(catalog.translations?.zh[benchmark.description], benchmark.id);
    for (const definition of benchmark.definitions) {
      for (const metric of definition.metrics) assert.ok(catalog.translations?.zh[metric.description!], metric.id);
    }
  }
});

test("release checks reject invalid manifests and prevent repeated reload loops", () => {
  const current = "a".repeat(64), next = "b".repeat(64);
  assert.equal(shouldReloadRelease(current, next, null), true);
  assert.equal(shouldReloadRelease(current, current, null), false);
  assert.equal(shouldReloadRelease(current, next, next), false);
  for (const invalid of [null, undefined, "<html>", "", 42, {}, "b".repeat(63)]) assert.equal(shouldReloadRelease(current, invalid, null), false);
});

test("legacy HTTP cache is cleared once without removing stored preferences", async () => {
  const values = new Map([["webstone-language", "zh"]]);
  const storage = () => ({ getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } });
  let calls = 0;
  const request = async () => { calls++; return { status: 204, headers: { get: () => '"cache"' } }; };
  assert.equal(await clearLegacyCache(storage, request), true);
  assert.equal(await clearLegacyCache(storage, request), true);
  assert.equal(calls, 1);
  assert.equal(values.get(LEGACY_CACHE_RESET_KEY), "done");
  assert.equal(values.get("webstone-language"), "zh");
});

test("static hosting can clear legacy cache with a successful response and the cache-only header", async () => {
  const values = new Map<string, string>();
  assert.equal(await clearLegacyCache(() => ({ getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); } }),
    async () => ({ status: 200, headers: { get: () => '"cache"' } })), true);
});

test("failed or unsupported cache resets remain retryable and do not break release checks", async () => {
  const values = new Map<string, string>();
  const storage = () => ({ getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } });
  for (const response of [{ status: 404, header: null }, { status: 200, header: null }, { status: 204, header: null }]) {
    assert.equal(await clearLegacyCache(storage, async () => ({ status: response.status, headers: { get: () => response.header } })), false);
    assert.equal(values.has(LEGACY_CACHE_RESET_KEY), false);
  }
  assert.equal(await clearLegacyCache(storage, async () => { throw new Error("Offline"); }), false);
  let requests = 0;
  assert.equal(await clearLegacyCache(() => { throw new Error("Storage denied"); }, async () => { requests++; return { status: 204, headers: { get: () => '"cache"' } }; }), false);
  assert.equal(requests, 0);
  assert.equal(shouldReloadRelease("a".repeat(64), "b".repeat(64), null), true);
});

test("English method details and notes never expose untranslated historical source text", () => {
  for (const benchmark of catalog.benchmarks) {
    const directory = new URL(`../../results/${benchmark.id}/`, import.meta.url);
    if (!existsSync(directory)) continue;
    for (const name of readdirSync(directory)) {
      const report: Snapshot = JSON.parse(readFileSync(new URL(name, directory), "utf8"));
      const t = translator("en", catalog, report);
      const result = report.benchmarks[0];
      const text = [report.datasetDifference, ...result.notes,
        ...result.providers.flatMap(provider => [provider.mode, provider.description])].map(t).join("\n");
      assert.doesNotMatch(text, /\p{Script=Han}/u, `${benchmark.id}/${name}`);
    }
  }
});
function readSnapshot(file: string) {
  const record: Snapshot = JSON.parse(readFileSync(new URL(`../../results/${file}`, import.meta.url), "utf8"));
  return { ...record, benchmarks: record.benchmarks.map(result => resolveBenchmark(catalog, result)) };
}
const fetchSnapshot = readSnapshot("lexbench-webfetch/lexbench-webfetch-v1-report.json");
const snapshot = { ...fetchSnapshot, benchmarks: [...fetchSnapshot.benchmarks, ...readSnapshot("webmainbench/webmainbench-v1-report.json").benchmarks] };
const providers = snapshot.benchmarks[0].providers;
const searchSnapshot = readSnapshot("lexbench-websearch/lexbench-websearch-v1-report.json");
const search = { ...searchSnapshot, benchmarks: [...searchSnapshot.benchmarks, ...readSnapshot("simpleqa-verified/simpleqa-verified-v1-report.json").benchmarks] };

test("Web Fetch browser and API tables use the dataset family order and labels", () => {
  const families = [
    ["Static", "静态"],
    ["Dynamic", "动态"],
    ["Popular", "热门"],
    ["Access-restricted", "访问受限"],
    ["Articles", "文章"],
    ["Documents", "文档"],
    ["Embedded media", "嵌入媒体"],
    ["Direct media", "直链媒体"],
  ];
  const translate = translator("zh", catalog);
  for (const id of ["lexbench-webfetch", "lexbench-webfetch-api"]) {
    for (const file of resultFiles(id)) {
      const { categories, taskCount } = readSnapshot(`${id}/${file}`).benchmarks[0];
      const expected = taskCount === 430 ? families.filter(([name]) => name !== "Articles") : families;
      assert.deepEqual(categories.map(({ name }) => [name, translate(name)]), expected, file);
    }
  }
});

test("Web Fetch v5 preserves the five local source rows and final-call timings", t => {
  const file = "lexbench-webfetch/lexbench-webfetch-v5.0.0-report.json";
  if (!existsSync(new URL(`../../results/${file}`, import.meta.url))) {
    t.skip("The v5 result is submitted separately after its definition prerequisite.");
    return;
  }
  const report = readSnapshot(file), result = report.benchmarks[0];
  assert.equal(report.release?.date, "2026-12-17");
  assert.equal(report.release?.previous, "v2.1.0");
  assert.equal(result.definitionId, "main-content-v5");
  assert.equal(result.taskCount, 532);
  assert.deepEqual(result.categories.map(category => category.total), [102,100,100,100,100,10,17,3]);
  const corrected = report.evidence.some(item => item.id === "direct-text-sections");
  const expected = corrected ? [
    ["moli",75.8,97.4,403,11385,9797,30989,[91,80,53,72,90,1,13,3]],
    ["chromium",58.8,97.4,313,5113,3916,10077,[89,71,57,15,69,1,10,1]],
    ["lightpanda",58.1,95.1,309,15621,5946,40537,[83,57,55,24,77,1,9,3]],
    ["obscura",56.8,94.9,302,11322,7844,36379,[87,44,56,16,84,1,11,3]],
    ["kitesurf-self-hosted",43.4,96.1,231,12829,10399,30394,[71,30,22,18,77,1,11,1]],
  ] : [
    ["moli",75.6,97.4,402,11385,9797,30989,[91,80,53,72,90,0,13,3]],
    ["chromium",58.6,97.4,312,5113,3916,10077,[89,71,57,15,69,0,10,1]],
    ["lightpanda",57.9,95.1,308,15621,5946,40537,[83,57,55,24,77,0,9,3]],
    ["obscura",56.6,94.9,301,11322,7844,36379,[87,44,56,16,84,0,11,3]],
    ["kitesurf-self-hosted",43.4,96.1,231,12829,10399,30394,[71,30,22,18,77,1,11,1]],
  ];
  assert.deepEqual(result.providers.map(provider => [provider.id,provider.scores.passRate,provider.scores.requestRate,provider.passed,
    provider.scores.totalMean,provider.scores.totalP50,provider.scores.totalP95,
    result.categories.map(category => provider.categoryPassed?.[category.id])]), expected);
  assert.ok(result.providers.every(provider => provider.mode === "Local"));
  assert.equal(result.providers.length, 5);
});

test("Web Fetch API v1.2 keeps the timing samples aligned with document passes", () => {
  const report = readSnapshot("lexbench-webfetch-api/lexbench-webfetch-api-v1.2.0-report.json");
  const corrected = report.evidence.some(item => item.id === "direct-text-sections");
  const expected = corrected ? [
    ["moli-fetch",386,1,8095,6031,25081],
    ["cloudflare-markdown",313,1,7062,5572,18180],
    ["lexmount-fetch-dom-stable",294,1,7245,6436,14456],
    ["brightdata-unlocker",210,1,9725,6082,26669],
    ["kimi-fetch",16,2,5380,5643,8695],
  ] : [
    ["moli-fetch",385,0,8113,6049,25081],
    ["cloudflare-markdown",312,0,7080,5606,18180],
    ["lexmount-fetch-dom-stable",293,0,7255,6485,14456],
    ["brightdata-unlocker",209,0,9700,6052,26669],
    ["kimi-fetch",15,1,5271,5621,8695],
  ];
  for (const [id, passed, documents, ...timing] of expected) {
    const row = report.benchmarks[0].providers.find(provider => provider.id === id)!;
    const metrics = ["passedMean", "passedP50", "passedP95"];
    assert.equal(row.passed, passed);
    assert.equal(row.categoryPassed?.document, documents);
    assert.deepEqual(metrics.map(key => row.scores[key]), timing);
    assert.ok(metrics.every(key => row.samples?.[key] === passed));
  }
});

test("compact tables keep the ranking metric and charts preserve natural scales and missing data", () => {
  for (const info of catalog.benchmarks) for (const name of resultFiles(info.id)) {
    const benchmark = readSnapshot(`${info.id}/${name}`).benchmarks[0];
    const visible = decisionMetrics(benchmark, false, benchmark.primaryMetric);
    assert.ok(visible.some(metric => metric.id === benchmark.primaryMetric));
    const disclosed = benchmark.metrics.filter(metric => metric.id === benchmark.primaryMetric || benchmark.providers.some(provider => typeof provider.scores[metric.id] === "number"));
    assert.deepEqual(visible.map(metric => metric.id), benchmark.keyMetricIds!.filter(id => disclosed.some(metric => metric.id === id)));
    assert.deepEqual(new Set(decisionMetrics(benchmark, true, benchmark.primaryMetric).map(metric => metric.id)), new Set(disclosed.map(metric => metric.id)));
  }
  const usefulness = catalog.benchmarks.flatMap(info => info.definitions.flatMap(definition => definition.metrics)).find(metric => metric.id === "usefulness")!;
  assert.equal(qualityScale(usefulness), 3);
  assert.equal(qualityScale({ ...usefulness, unit: "ratio", chartRange: undefined }), 1);
  const fixture = { ...providers[0], categoryPassed: { disclosed: 0 } };
  assert.equal(categoryRate(fixture, "disclosed", 10), 0);
  assert.equal(categoryRate(fixture, "missing", 10), null);
  assert.equal(categoryRate(fixture, "disclosed", 0), null);
  assert.equal(quotedCost({ ...providers[0], pricing: undefined }), null);
  assert.equal(quotedCost({ ...providers[0], pricing: { min: null, max: null, softwareCost: 0, description: "Model billed separately" } }), null);
  assert.deepEqual(quotedCost({ ...providers[0], pricing: { min: 2, max: 7, description: "Per 1,000 calls" } }), [2, 7]);
  assert.deepEqual(quotedCost({ ...providers[0], pricing: { min: 0, max: 0, description: "No charge" } }), [0, 0]);
});

test("cost values preserve zero and keep quoted ranges separate from numeric price metrics", () => {
  const mixed = readSnapshot("lexbench-websearch/lexbench-websearch-v2-report.json").benchmarks[0];
  const metric = mixed.metrics.find(item => item.unit === "usd")!;
  assert.ok(mixed.providers.some(provider => costBounds(provider, metric) !== null));

  const reference = { ...providers[0], pricing: { min: 0, max: 0, description: "No charge" } };
  assert.equal(costBounds(reference, metric), null);
  assert.deepEqual(costBounds(reference), [0, 0]);
});

test("SWDE keeps eligible denominators, precision and independent quality/latency rankings", () => {
  const benchmark = readSnapshot("lexbench-swde/lexbench-swde-v1-report.json").benchmarks[0];
  assert.equal(benchmark.trackId, "webextract");
  assert.equal(benchmark.primaryMetric, "pageMacroF1");
  assert.equal(sortProviders(benchmark.providers, "pageMacroF1", "desc")[0].id, "stagehand-deepseek");
  assert.equal(sortProviders(benchmark.providers, "pageExact", "desc")[0].id, "oxylabs-json");
  assert.equal(sortProviders(benchmark.providers, "meanTime", "asc")[0].id, "browserbase-json");
  assert.equal(formatMetric(.807, "ratio", 3), "80.7%");
  assert.equal(formatMetric(800, "count", 0, false, { count: 800, total: 800 }), "800 / 800");
  assert.equal(formatMetric(30.54, "percent", 2, false, { count: 226, total: 740 }), "30.54%");
  assert.equal(formatMetric(0, "percent", 2, false, { count: 0, total: 25 }), "0.00%");
  assert.equal(formatMetric(4.87, "seconds", 3), "4.870 s");
  assert.equal(formatPricing(benchmark.providers[0].pricing!), "≈ $1.502–5.069");
  assert.equal(formatPricing(benchmark.providers[5].pricing!), "$4");
  assert.equal(formatPricing(benchmark.providers[6].pricing!), "Software $0 + model");
  assert.equal(formatPricing({ min: null, max: null, description: "Not disclosed." }), "—");
  assert.equal(bestValue(benchmark.providers.map(p => p.scores.executedPages), "desc"), null);
});

test("published sample notes reach metric explanations without moving them into the catalog", () => {
  const raw: Snapshot = JSON.parse(readFileSync(new URL("../../results/lexbench-webfetch/lexbench-webfetch-v1-report.json", import.meta.url), "utf8"));
  raw.benchmarks[0].metricSamples = { passRate: { sampleCount: 430, note: "430 evaluated cases." } };
  const resolved = resolveBenchmark(catalog, raw.benchmarks[0]);
  assert.match(resolved.metrics.find(metric => metric.id === "passRate")!.description!, /430 evaluated cases\./);
});

test("Zyte Product Extraction preserves all supplied field quality, counts, timing and prices", () => {
  const raw: Snapshot = JSON.parse(readFileSync(new URL("../../results/lexbench-zyte-product-extraction/lexbench-zyte-product-extraction-v1-report.json", import.meta.url), "utf8"));
  const benchmark = resolveBenchmark(catalog, raw.benchmarks[0]);
  assert.equal(raw.version, "v1");
  assert.equal(benchmark.trackId, "webextract");
  assert.equal(benchmark.taskCount, 140);
  assert.equal(benchmark.providerCount, 12);
  assert.equal(benchmark.primaryMetric, "pageExact");
  const expected: Record<string, (number | null)[]> = {
    "cloudflare-json": [138, .843, .631, .904, .640, 68, 48.57, 6, 100, 11.401, 9.485, 25.605, 1.405, 7.205],
    "firecrawl-json": [140, .798, .840, .917, .545, 100, 71.43, 6, 100, 9.882, 8.221, 19.004, 3.745, 19],
    "scrapegraph-extract": [140, .880, .838, .896, .667, 97, 69.29, 6, 100, 17.646, 11.976, 48.551, 3.333, 10],
    "scrapfly-product": [140, .812, .684, .869, .143, 79, 56.43, 1, 16.67, 10.151, 8.355, 21.191, .807, 1.211],
    "oxylabs-json": [140, .886, .870, .661, .516, 64, 45.71, 6, 100, 7.114, 6.179, 13.052, 3.75, 4],
    "zyte-product": [140, .824, .853, .750, .667, 76, 54.29, 6, 100, 3.572, 3.030, 6.548, .27, 1.07],
    "diffbot-product": [140, .878, .714, .943, .636, 86, 61.43, 4, 66.67, 10.697, 7.983, 24.471, .899, 1.196],
    "browserbase-json": [140, .878, .881, .904, .640, 107, 76.43, 6, 100, 2.770, 2.334, 4.622, 4, 4],
    "firecrawl-deepseek": [140, .899, .916, .859, .533, 109, 77.86, 6, 100, 5.790, 5.298, 9.280, null, null],
    "crawl4ai-deepseek": [140, .914, .916, .848, .571, 106, 75.71, 6, 100, 17.905, 16.929, 23.628, null, null],
    "stagehand-deepseek": [140, .879, .827, .792, .762, 79, 56.43, 6, 100, 8.534, 8.243, 10.958, null, null],
    "scrapegraphai-deepseek": [140, .906, .912, .852, .593, 105, 75.00, 6, 100, 14.021, 13.179, 19.245, null, null],
  };
  for (const provider of benchmark.providers) {
    assert.deepEqual([provider.scores.returnedObjects, provider.scores.priceF1, provider.scores.skuF1, provider.scores.stockF1,
      provider.scores.outOfStockF1, provider.counts!.pageExact.count, provider.scores.pageExact,
      provider.counts!.nullAccuracy.count, provider.scores.nullAccuracy,
      provider.scores.meanTime, provider.scores.p50Time, provider.scores.p95Time,
      provider.pricing!.min, provider.pricing!.max], expected[provider.id]);
    assert.deepEqual(provider.counts!.executedPages, { count: 140, total: 140 });
    assert.equal(provider.counts!.pageExact.total, 140);
    assert.equal(provider.counts!.nullAccuracy.total, 6);
    assert.equal(provider.scores.timedPages, 140);
    assert.equal(provider.scores.untimedPages, 0);
    assert.equal(provider.pricing!.approximate, provider.id === "cloudflare-json");
    if (provider.mode === "Open source / DeepSeek") assert.equal(provider.pricing!.softwareCost, 0);
  }
  for (const [id, population] of Object.entries({
    priceF1: "134 nonempty / 6 empty", skuF1: "135 nonempty / 5 empty",
    stockF1: "131 in stock / 9 out of stock", outOfStockF1: "9 out of stock / 131 other",
  })) {
    assert.equal(benchmark.metricSamples![id].sampleCount, 140);
    assert.ok(benchmark.metrics.find(metric => metric.id === id)!.description!.includes(population));
  }
  assert.equal(sortProviders(benchmark.providers, "pageExact", "desc")[0].id, "firecrawl-deepseek");
  assert.equal(sortProviders(benchmark.providers, "priceF1", "desc")[0].id, "crawl4ai-deepseek");
  assert.equal(sortProviders(benchmark.providers, "stockF1", "desc")[0].id, "diffbot-product");
  assert.equal(sortProviders(benchmark.providers, "meanTime", "asc")[0].id, "browserbase-json");
});

test("each result resolves its exact definition without changing raw measurements", () => {
  const only = snapshot.benchmarks[0];
  assert.equal(only.definitionId, "split-media");
  assert.deepEqual(only.categories!.map(category => category.id), ["static", "dynamic", "popular", "antibot", "document", "embeddedMedia", "directMedia"]);
  assert.deepEqual(only.categories!.slice(-2).map(category => [category.id, category.total]), [["embeddedMedia", 17], ["directMedia", 3]]);
  const raw: Snapshot = JSON.parse(readFileSync(new URL("../../results/lexbench-webfetch/lexbench-webfetch-v1-report.json", import.meta.url), "utf8"));
  const unchanged = structuredClone(raw);
  const renamed = structuredClone(catalog);
  renamed.benchmarks[0].description = "Updated benchmark introduction";
  assert.equal(resolveBenchmark(renamed, raw.benchmarks[0]).description, "Updated benchmark introduction");
  const runReport = "https://example.com/reports/this-run";
  assert.equal(resolveBenchmark(catalog, { ...raw.benchmarks[0], reportUrl: runReport }).reportUrl, runReport);
  assert.equal(resolveBenchmark(catalog, raw.benchmarks[0]).reportUrl, catalog.benchmarks[0].reportUrl);
  assert.deepEqual(raw, unchanged);
  assert.throws(() => resolveBenchmark(catalog, { ...raw.benchmarks[0], definitionId: "missing" }), /definition/);
  assert.equal(search.benchmarks[0].metricSamples?.responseTime.sampleCount, 980);
  assert.equal(search.benchmarks[1].metricSamples?.responseTime.scope, "all-search-calls");
});

test("the v1 WebFetch table preserves every supplied result", () => {
  const record = readSnapshot("lexbench-webfetch/lexbench-webfetch-v1-report.json");
  const benchmark = record.benchmarks[0];
  assert.equal(record.version, "v1");
  assert.equal(record.source.kind, "user-provided-text");
  assert.match(record.datasetDifference, /430-task/);
  assert.equal(benchmark.providerCount, 6);
  assert.deepEqual(benchmark.metrics.map(item => item.id), ["passRate", "requestRate", "totalMean", "totalP50", "totalP95"]);
  assert.deepEqual(benchmark.categories!.map(item => item.total), [100, 100, 100, 100, 10, 17, 3]);
  const expected: Record<string, number[]> = {
    "moli-1-1-17": [96.3, 89.5, 97, 89, 90, 89, 1, 16, 3, 14174, 9868, 40656],
    "moli-1-1-15": [97.4, 85.3, 96, 84, 84, 85, 1, 14, 3, 12666, 9159, 40608],
    chromium: [96.7, 54.2, 99, 57, 58, 5, 1, 12, 1, 8211, 4367, 25054],
    lightpanda: [87.4, 52.8, 92, 44, 37, 37, 1, 13, 3, 6477, 6722, 8131],
    obscura: [89.3, 51.6, 94, 42, 53, 16, 1, 13, 3, 13873, 9599, 36418],
    kitesurf: [84.2, 45.1, 90, 44, 40, 10, 1, 9, 0, 13408, 6004, 77304],
  };
  for (const provider of benchmark.providers) {
    assert.deepEqual([provider.scores.requestRate, provider.scores.passRate,
      ...benchmark.categories!.map(category => provider.categoryPassed![category.id]),
      provider.scores.totalMean, provider.scores.totalP50, provider.scores.totalP95,
    ], expected[provider.id]);
    assert.equal(provider.passed, sumCategoryPasses(provider, benchmark.categories!));
    assert.equal(Number((provider.passed! / 430 * 100).toFixed(1)), provider.scores.passRate);
    assert.ok(provider.passedDerivation);
  }
  assert.deepEqual(benchmark.providers.map(item => item.passed), [385, 367, 233, 227, 222, 194]);
  assert.equal(benchmark.providers.find(item => item.id === "kitesurf")?.name, "Kitesurf Beta");
  assert.equal(benchmark.providers.find(item => item.id === "kitesurf")?.description, "Kitesurf Beta");
  assert.equal(formatMetric(14174, "ms", 0), "14.174 s");
  assert.equal(sortProviders(benchmark.providers, "totalP95", "asc")[0].id, "lightpanda");
});

test("the published Web Fetch version is discovered without an index", () => {
  const files = ["lexbench-webfetch/lexbench-webfetch-v1-report.json", "webmainbench/webmainbench-v1-report.json"];
  const entries = reportEntries(files.map(file => ({ file, report: JSON.parse(readFileSync(new URL(`../../results/${file}`, import.meta.url), "utf8")) })));
  assert.equal(selectEntry(entries, "v1", "lexbench-webfetch")?.id, "lexbench-webfetch-v1");
  assert.equal(selectEntry(entries, "v2", "lexbench-webfetch"), null);
  assert.equal(selectEntry(entries, "v1", "webmainbench")?.id, "webmainbench-v1");
  assert.deepEqual(benchmarkEntries(entries, "lexbench-webfetch").map(entry => entry.version), ["v1"]);
  assert.equal(latestEntry(entries, "lexbench-webfetch")?.version, "v1");
});

test("versions compare numerically and are independent per benchmark", () => {
  const entries = [
    { id: "a-v10", version: "v10", file: "a-v10.json", benchmarks: ["a"] },
    { id: "a-v2", version: "v2", file: "a-v2.json", benchmarks: ["a"] },
    { id: "a-v1", version: "v1", file: "a-v1.json", benchmarks: ["a"] },
    { id: "b-v1", version: "v1", file: "b-v1.json", benchmarks: ["b"] },
  ];
  assert.deepEqual(benchmarkEntries(entries, "a").map(entry => entry.version), ["v1", "v2", "v10"]);
  assert.equal(latestEntry(entries, "a")?.version, "v10");
  assert.equal(latestEntry(entries, "b")?.version, "v1");
  assert.equal(selectEntry(entries, "v9", "a"), null);
  assert.ok(compareVersions("v10", "v2") > 0);
  assert.throws(() => compareVersions("1", "v2"), /version/);
});

test("unpublished scores stay last in either sort direction", () => {
  const sample: Provider[] = [
    { ...providers[0], id: "high", scores: { requestRate: 90 } },
    { ...providers[0], id: "unpublished", scores: { requestRate: null } },
    { ...providers[0], id: "low", scores: { requestRate: 40 } },
  ];
  assert.deepEqual(sortProviders(sample, "requestRate", "desc").map(p => p.id), ["high", "low", "unpublished"]);
  assert.deepEqual(sortProviders(sample, "requestRate", "asc").map(p => p.id), ["low", "high", "unpublished"]);
});

test("a missing version never falls back to another version", () => {
  const entries = [{ id: "one", version: "v1", file: "one.json", benchmarks: ["lexbench-webfetch"] }];
  assert.equal(selectEntry(entries, "v2", "lexbench-webfetch"), null);
  assert.equal(selectEntry(entries, "v1", "webmainbench"), null);
  assert.equal(selectEntry(entries, "v1", "lexbench-webfetch")?.id, "one");
});

test("seed totals and percentages match the report, without invented cells", () => {
  const moli = providers.find(p => p.id === "moli-1-1-17");
  assert.ok(moli && moli.passed !== null);
  assert.equal(Number((moli.passed / 430 * 100).toFixed(1)), moli.scores.passRate);
  assert.equal(snapshot.version, "v1");
  assert.equal(formatMetric(null, "percent"), "—");
  assert.equal(formatMetric(39.27, "score"), "39.27");
});

test("search measurements retain seconds, dollar pricing and MRR precision", () => {
  assert.equal(formatMetric(1.46, "seconds"), "1.460 s");
  assert.equal(formatMetric(0.75, "usd"), "$0.75");
  assert.equal(formatMetric(0.720, "ratio", 3), "72.0%");
});

test("category pass counts are published per provider against a 430-case split", () => {
  const benchmark = snapshot.benchmarks[0];
  const categories = benchmark.categories!;
  assert.equal(categories.reduce((total, category) => total + category.total, 0), benchmark.taskCount);
  assert.equal(categories.find(category => category.id === "document")?.total, 10);
  assert.deepEqual(benchmark.providers.map(provider => sumCategoryPasses(provider, categories)), [385, 367, 233, 227, 222, 194]);
});

test("signed deltas and memory or millisecond units format with direction", () => {
  assert.equal(formatMetric(4.3, "percent", 2, true), "+4.30%");
  assert.equal(formatMetric(-0.15, "percent", 2, true), "-0.15%");
  assert.equal(formatMetric(0, "points", 2, true), "0.00 pp");
  assert.equal(formatMetric(80.54, "mib", 2), "80.54 MiB");
  assert.equal(formatMetric(21.41, "ms", 2), "0.02141 s");
  assert.equal(formatMetric(1, "percent"), "1.0%");
});

test("task success precedes request success in the Web Fetch table", () => {
  assert.deepEqual(snapshot.benchmarks[0].metrics.map(metric => metric.id), ["passRate", "requestRate", "totalMean", "totalP50", "totalP95"]);
});

test("each benchmark lists its default ranking metric first", () => {
  for (const benchmark of catalog.benchmarks) {
    for (const definition of benchmark.definitions) {
      assert.equal(definition.metrics[0].id, definition.primaryMetric, `${benchmark.id}/${definition.id}`);
    }
  }
});

test("best values follow each column direction and ignore missing cells", () => {
  assert.equal(bestValue([80, 90, 90, null], "desc"), 90);
  assert.equal(isBestValue(90, 90), true);
  assert.equal(isBestValue(80, 90), false);
  assert.equal(isBestValue(null, 90), false);
  assert.equal(bestValue([10, 4, 7], "asc"), 4);
  assert.equal(bestValue([5, 5], "desc"), null);
  assert.equal(bestValue([5], "desc"), null);
  assert.equal(bestValue([null, null], "desc"), null);
  assert.equal(bestValue([0, 1], "asc"), 0);
  assert.equal(bestValue([-2, -5, 1], "asc"), -5);
  assert.equal(bestValue([-2, -5, 1], "desc"), 1);
});

test("benchmark titles, dataset names and links follow the public dataset catalog", () => {
  const expected: Record<string, { name: string; datasetName: string; datasetUrl?: string }> = {
    "lexbench-webfetch-api": { name: "LexBench Web Fetch", datasetName: "LexBench-Web-Fetch" },
    "lexbench-webfetch": { name: "LexBench Web Fetch", datasetName: "LexBench-Web-Fetch" },
    webmainbench: { name: "LexBench WebMainBench", datasetName: "LexBench-WebMainBench" },
    "lexbench-websearch": { name: "LexBench Web Search", datasetName: "LexBench-Web-Search" },
    "simpleqa-verified": { name: "LexBench SimpleQA Verified", datasetName: "LexBench-SimpleQA-Verified" },
    "lexbench-websearch-excerpts": { name: "LexBench Web Search", datasetName: "LexBench-Web-Search" },
    "simpleqa-verified-excerpts": { name: "LexBench SimpleQA Verified", datasetName: "LexBench-SimpleQA-Verified" },
    "lexbench-websearch-answers": { name: "LexBench Web Search", datasetName: "LexBench-Web-Search" },
    "simpleqa-verified-answers": { name: "LexBench SimpleQA Verified", datasetName: "LexBench-SimpleQA-Verified" },
    "lexbench-headless-372": { name: "LexBench Headless Browser", datasetName: "LexBench-Headless-Browser" },
    "webarena-verified": { name: "LexBench WebArena Replay", datasetName: "LexBench-WebArena-Replay" },
    "lexbench-swde": { name: "LexBench SWDE", datasetName: "LexBench-SWDE" },
    "lexbench-zyte-product-extraction": { name: "LexBench Zyte Product Extraction", datasetName: "LexBench-Zyte-Product-Extraction" },
    "lexbench-web-extract": { name: "LexBench Web Extract", datasetName: "LexBench-Web-Extract" },
    "bu-bench-v1": { name: "BU Bench v1", datasetName: "benchmark", datasetUrl: "https://github.com/browser-use/benchmark" },
    "online-mind2web": { name: "Online-Mind2Web", datasetName: "Online-Mind2Web", datasetUrl: "https://huggingface.co/datasets/osunlp/Online-Mind2Web" },
    webvoyager: { name: "WebVoyager", datasetName: "WebVoyager", datasetUrl: "https://github.com/MinorJerry/WebVoyager" },
    osworld: { name: "OSWorld", datasetName: "OSWorld", datasetUrl: "https://github.com/xlang-ai/OSWorld" },
    "bu-bench-v2-1": { name: "BU Bench v2.1", datasetName: "benchmark", datasetUrl: "https://github.com/browser-use/benchmark" },
    "odysseys-v1": { name: "Odysseys V1", datasetName: "Odysseys", datasetUrl: "https://github.com/ljang0/Odysseys" },
    "lexbench-captcha-services": { name: "CAPTCHA Services", datasetName: "captcha", datasetUrl: "https://github.com/lexmount/browserarena/tree/main/src/benchmarks/captcha" },
    "lexbench-captcha-risk": { name: "CAPTCHA Risk", datasetName: "captcha", datasetUrl: "https://github.com/lexmount/browserarena/tree/main/src/benchmarks/captcha" },
    "lexbench-captcha-access": { name: "Protected Page Access", datasetName: "captcha", datasetUrl: "https://github.com/lexmount/browserarena/tree/main/src/benchmarks/captcha" },
    "lexbench-captcha-text": { name: "CAPTCHA Text Demo", datasetName: "captcha", datasetUrl: "https://github.com/lexmount/browserarena/tree/main/src/benchmarks/captcha" },
  };
  assert.deepEqual(catalog.tracks.map(track => track.name), ["Local Web Fetch", "Web Fetch", "Web Extract", "Web Search", "Trajectory Replay", "BrowserArena", "Browser Use", "CAPTCHA"]);
  for (const benchmark of catalog.benchmarks) {
    assert.equal(benchmark.name, expected[benchmark.id].name);
    assert.equal(benchmark.datasetName, expected[benchmark.id].datasetName);
    assert.equal(benchmark.datasetUrl, expected[benchmark.id].datasetUrl ?? `https://huggingface.co/datasets/Lexmount/${benchmark.datasetName}`);
  }
});

test("all five chart dimensions match the supplied image at its displayed precision", () => {
  const benchmark = snapshot.benchmarks.find(item => item.id === "webmainbench")!;
  assert.deepEqual(benchmark.metricSamples, {
    fullText: { sampleCount: 545 }, code: { sampleCount: 110 }, formula: { sampleCount: 257 },
    tableContent: { sampleCount: 179 }, tableStructure: { sampleCount: 179 },
  });
  const dimensions = ["fullText", "code", "formula", "tableContent", "tableStructure"];
  assert.deepEqual(benchmark.metrics.map(metric => metric.id), ["overall", ...dimensions]);
  const expected: Record<string, number[]> = {
    moli: [40.7, 91.1, 28.2, 22.6, 13.8],
    lightpanda: [41.5, 84.7, 13.0, 21.8, 14.0],
    kitesurf: [37.0, 80.7, 19.3, 18.3, 11.9],
    obscura: [41.9, 81.8, 31.4, 0.0, 0.0],
    chromium: [39.4, 35.9, 21.1, 25.0, 13.7],
  };
  for (const provider of benchmark.providers) {
    for (const [index, id] of dimensions.entries()) {
      assert.equal(formatMetric(provider.scores[id], "score", 1), expected[provider.id][index].toFixed(1));
    }
  }
});

test("task rates, overall scores and both rankings match the supplied comparison image", () => {
  const fetchRates: Record<string, number> = {
    "moli-1-1-17": 89.5,
    "moli-1-1-15": 85.3,
    chromium: 54.2,
    lightpanda: 52.8,
    obscura: 51.6,
    kitesurf: 45.1,
  };
  const overall: Record<string, number> = {
    moli: 39.27,
    chromium: 27.02,
    lightpanda: 35.00,
    obscura: 31.03,
    kitesurf: 33.43,
  };
  const extraction = snapshot.benchmarks.find(item => item.id === "webmainbench")!;
  for (const provider of providers) assert.equal(provider.scores.passRate, fetchRates[provider.id]);
  for (const provider of extraction.providers) assert.equal(provider.scores.overall, overall[provider.id]);
  assert.deepEqual(sortProviders(providers, "passRate", "desc").map(item => item.id), ["moli-1-1-17", "moli-1-1-15", "chromium", "lightpanda", "obscura", "kitesurf"]);
  assert.deepEqual(sortProviders(extraction.providers, "overall", "desc").map(item => item.id), ["moli", "lightpanda", "kitesurf", "obscura", "chromium"]);
  assert.equal(providers.find(item => item.id === "lightpanda")?.passed, 227);
});

test("search datasets keep their own quality metrics and exact image values", () => {
  const [scene, qa] = search.benchmarks;
  assert.equal(scene.taskCount, 149);
  assert.equal(qa.taskCount, 773);
  assert.deepEqual(scene.metrics.map(metric => metric.id), ["ndcg5", "responseTime", "pricePerThousand", "precision5", "success5"]);
  assert.deepEqual(qa.metrics.map(metric => metric.id), ["hit5", "responseTime", "pricePerThousand", "mrr5", "answerMatch5"]);
  const expected: Record<string, number[]> = {
    lexmount: [1.46, 0.75, 64.0, 62.7, 77.2, 78.0, 0.645, 72.1],
    serper: [2.26, 1.00, 64.4, 71.9, 74.5, 80.2, 0.720, 69.0],
    browserbase: [3.97, 5.00, 58.8, 62.4, 71.1, 76.3, 0.513, 20.8],
    brightdata: [46.41, 1.50, 23.2, 25.8, 25.5, 30.1, 0.267, 27.7],
  };
  for (const provider of scene.providers) {
    const pair = qa.providers.find(item => item.id === provider.id)!;
    assert.deepEqual([
      provider.scores.responseTime, provider.scores.pricePerThousand, provider.scores.ndcg5,
      provider.scores.precision5, provider.scores.success5, pair.scores.hit5,
      pair.scores.mrr5, pair.scores.answerMatch5,
    ], expected[provider.id]);
    assert.equal(pair.scores.responseTime, provider.scores.responseTime);
    assert.equal(pair.scores.pricePerThousand, provider.scores.pricePerThousand);
  }
  assert.deepEqual(sortProviders(scene.providers, "responseTime", "asc").map(item => item.id), ["lexmount", "serper", "browserbase", "brightdata"]);
  assert.equal(sortProviders(scene.providers, "ndcg5", "desc")[0].id, "serper");
  assert.equal(sortProviders(qa.providers, "hit5", "desc")[0].id, "serper");
});

test("semantic versions sort numerically and historical links identify the same result", async () => {
  const { canonicalVersion, nextVersion, releaseDate } = await import("./result-version.mjs");
  assert.equal(canonicalVersion("v2"), "v2.0.0");
  assert.ok(compareVersions("v2.10.0", "v2.9.9") > 0);
  assert.ok(compareVersions("v2.0.1", "v2") > 0);
  assert.equal(nextVersion("v2", "results"), "v2.1.0");
  assert.equal(nextVersion("v2.1.9", "protocol"), "v3.0.0");
  assert.equal(nextVersion("v2.1.9", "metadata"), "v2.1.10");
  const entries = [{ id: "historical", version: "v2", file: "fixture.json", benchmarks: ["fixture"] }];
  assert.equal(selectEntry(entries, "v2.0.0", "fixture")?.id, "historical");
  assert.equal(selectEntry(entries, "v2.0.1", "fixture"), null);
  assert.deepEqual(releaseDate({ source: { importedAt: "2026-11-10T08:00:00Z" } }), { date: "2026-11-10", kind: "imported" });
  assert.deepEqual(releaseDate({ source: {} }), { date: null, kind: "unknown" });
  assert.deepEqual(releaseDate({ release: { date: "2026-11-16" } }), { date: "2026-11-16", kind: "released" });
});

test("shared presentation uses percentages and seconds without changing stored values", () => {
  for (const [value, unit, decimals, expected] of [
    [0.827, "ratio", 3, "82.7%"], [77.86, "percent", 2, "77.86%"],
    [14745, "ms", 0, "14.745 s"], [14.745, "seconds", 3, "14.745 s"],
    [0, "ratio", 3, "0.0%"], [1, "ratio", 3, "100.0%"],
  ] as const) assert.equal(formatMetric(value, unit, decimals), expected);
  const count = { count: 109, total: 140 };
  assert.equal(formatMetric(77.86, "percent", 2, false, count), "77.86%");
  assert.deepEqual(count, { count: 109, total: 140 });
  assert.equal(formatMetric(null, "ratio", 3), "—");
  assert.equal(formatMetric(-0.15, "ms", 2, true), "-0.00015 s");
});


test("source detail formatting retains native units and the original ratio scale", () => {
  assert.equal(formatMetric(14174, "ms", 0, false, undefined, "source"), "14174 ms");
  assert.equal(formatMetric(.827, "ratio", 3, false, undefined, "source"), "0.827");
  assert.equal(formatMetric(-.15, "ms", 2, true, undefined, "source"), "-0.15 ms");
});

test("key views expose essential quality, representative timing and plotted measurements", () => {
  const qualityByBenchmark: Record<string, string[]> = {
    "lexbench-webfetch-api": ["passRate", "requestRate"],
    "lexbench-webfetch": ["passRate", "requestRate"],
    "webmainbench": ["overall", "fullText", "code", "formula", "tableContent", "tableStructure"],
    "lexbench-websearch": ["ndcg5", "precision5", "success5"],
    "simpleqa-verified": ["hit5", "mrr5", "answerMatch5"],
    "lexbench-websearch-excerpts": ["ndcg5", "precision5", "success5"],
    "simpleqa-verified-excerpts": ["excerptMatch5"],
    "lexbench-websearch-answers": ["usefulness", "citationSupport", "citationMembership"],
    "simpleqa-verified-answers": ["answerAccuracy", "citationSupport", "citationMembership"],
    "webarena-verified": ["successRate"],
    "lexbench-headless-372": ["successRate"],
    "lexbench-swde": ["pageMacroF1", "valueMicroF1", "fieldSetExact", "pageExact"],
    "lexbench-zyte-product-extraction": ["pageExact", "priceF1", "skuF1", "stockF1", "outOfStockF1"],
    "lexbench-web-extract": ["queryAccuracy", "pageAllCorrect", "structuredAnswers"],
    "bu-bench-v1": ["successRate"],
    "online-mind2web": ["successRate"],
    "webvoyager": ["successRate"],
    "osworld": ["scoreRate"],
    "bu-bench-v2-1": ["scoreRate"],
    "odysseys-v1": ["scoreRate"],
    "lexbench-captcha-services": ["turnstile", "recaptcha", "hcaptcha", "geetest"],
    "lexbench-captcha-risk": ["recaptcha-v3"],
    "lexbench-captcha-access": ["perimeterx"],
    "lexbench-captcha-text": ["text"],
  };
  for (const info of catalog.benchmarks) {
    assert.ok(qualityByBenchmark[info.id], `${info.id}: declare essential quality metrics before publishing results`);
    for (const name of resultFiles(info.id)) {
      const benchmark = readSnapshot(`${info.id}/${name}`).benchmarks[0];
      const visible = decisionMetrics(benchmark, false, benchmark.primaryMetric);
      const ids = visible.map(metric => metric.id);
      for (const id of qualityByBenchmark[info.id]) {
        if (benchmark.metrics.some(metric => metric.id === id) && benchmark.providers.some(provider => typeof provider.scores[id] === "number")) assert.ok(ids.includes(id), `${info.id}: ${id} belongs in Key metrics`);
      }
      const measured = benchmark.metrics.filter(m => benchmark.providers.some(p => typeof p.scores[m.id] === "number"));
      const mean = (m: typeof visible[number]) => ["seconds", "ms"].includes(m.unit) && !/p50|p95/i.test(m.id);
      if (measured.some(mean)) assert.ok(visible.some(mean), name + " needs mean time");
      if (measured.some(m => m.unit === "usd")) assert.ok(visible.some(m => m.unit === "usd"), name + " needs cost");
      const plotted = radarAxes(benchmark).filter(axis=>axis.defaultSelected).map(axis=>axis.id);
      const columns = [...ids, ...benchmark.categories.map(category=>"category:"+category.id)];
      for (const id of plotted) assert.ok(columns.includes(id), name+" missing "+id);
      assert.ok(visible.filter(m=>mean(m) && !plotted.includes(m.id)).length <= 1);
      assert.ok(!ids.some(id => /meanChars|Delta/.test(id) || (/p50|p95/i.test(id) && !plotted.includes(id))), name+" unplotted diagnostics belong in More metrics");
    }
  }
});

test('selected-metric ranks share ties and survive reverse ordering, zero, negatives and missing values', () => {
  const rows = [{id:'a',quality:0,cost:2},{id:'b',quality:0,cost:3},{id:'c',quality:-2,cost:1},{id:'d',quality:null,cost:null}];
  const columns = [{id:'quality',direction:'desc' as const,value:(row:typeof rows[number])=>row.quality},{id:'cost',direction:'asc' as const,value:(row:typeof rows[number])=>row.cost}];
  const normal=tableComparison(rows,columns,'quality','desc');
  const reversed=tableComparison(rows,columns,'quality','asc');
  assert.deepEqual(normal.ordered.map(row=>row.id),['a','b','c','d']);
  assert.deepEqual(reversed.ordered.map(row=>row.id),['c','a','b','d']);
  assert.deepEqual([...normal.ranks],[['a',1],['b',1],['c',3]]);
  assert.deepEqual([...reversed.ranks],[...normal.ranks]);
  assert.deepEqual(rows.filter(row=>reversed.winner(row,columns[0])).map(row=>row.id),['a','b']);
  const cost=tableComparison(rows,columns,'cost','desc');
  assert.deepEqual(cost.ordered.map(row=>row.id),['b','a','c','d']);
  assert.deepEqual([...cost.ranks],[['c',1],['a',2],['b',3]]);
  assert.deepEqual(rows.filter(row=>cost.winner(row,columns[1])).map(row=>row.id),['c']);
  const constant=tableComparison(rows.slice(0,2),columns,'quality','desc');
  assert.deepEqual([...constant.ranks],[['a',1],['b',1]]);
  assert.ok(rows.slice(0,2).every(row=>!constant.winner(row,columns[0])));
});


test('a non-comparable selected metric cannot acquire ranks or winners through highlight flags', () => {
  const rows=[{id:'a',value:99},{id:'b',value:98}];
  const columns=[{id:'reported',direction:'desc' as const,value:(row:typeof rows[number])=>row.value,rankable:false,highlight:true}];
  const comparison=tableComparison(rows,columns,'reported','desc');
  assert.equal(comparison.ranks.size,0);
  assert.ok(rows.every(row=>!comparison.winner(row,columns[0])));
  assert.deepEqual(comparison.ordered.map(row=>row.id),['a','b']);
});

test("dataset distributions use the selected edition and a valid denominator", () => {
  for (const info of catalog.benchmarks) for (const file of resultFiles(info.id)) {
    const snapshot=readSnapshot(info.id+"/"+file);
    const b=snapshot.benchmarks[0];
    const groups=datasetProfile(b,snapshot.id);
    assert.ok(groups.length>0,file);
    for (const group of groups) {
      assert.equal(new Set(group.rows.map(([name])=>name)).size, group.rows.length,file);
      assert.ok(group.rows.every(([,n])=>Number.isInteger(n)&&n>=0&&(!group.total||n<=group.total)),file);
      if (group.total && !group.title.includes("overlap") && group.title!=="Methods reporting each metric") {
        assert.equal(group.rows.reduce((sum,[,n])=>sum+n,0),group.total,file);
      }
    }
    if (b.id==="lexbench-web-extract") {
      const pages=groups[0];
      assert.equal(pages.total,b.metricSamples?.pageAllCorrect.sampleCount);
      assert.equal(pages.rows.reduce((sum,[queries,n])=>sum+Number(queries)*n,0),b.taskCount);
    }
  }
});

test("task links distinguish dataset commits from code revisions", () => {
  const datasetUrl = "https://huggingface.co/datasets/example/tasks";
  const info = { id: "webmainbench", datasetUrl } as import("./results.ts").BenchmarkInfo;
  const revision = "a".repeat(40);
  const tree = datasetUrl + "/tree/" + revision;
  const link = (dataset?: string) => taskSetLink(info, {
    id: "sample-v1", source: { revision, dataset },
  } as Snapshot)?.href;
  for (const dataset of [undefined, datasetUrl + "/tree/" + "b".repeat(40), tree + "extra"]) {
    assert.equal(link(dataset), datasetUrl + "/tree/v1.0.0");
  }
  assert.equal(link(tree), tree);
  assert.equal(link(tree + "/definitions/evaluation"), tree);
});

test("the version picker distinguishes content scopes while keeping historical version labels", () => {
  assert.equal(resultVersionLabel("v7.0.0", "main-content-v5"), "Main content · v7.0.0");
  assert.equal(resultVersionLabel("v6.1.0", "full-content"), "Full content · v6.1.0");
  assert.equal(resultVersionLabel("v1"), "v1.0.0");
});
