import { reportLinks, reviewPublications } from "./report-review.mjs";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { publicResults, validateDeployments, validateInstances, projectKey, validateCatalog, validateSnapshot, parseReportFile, publicEvidenceUrl } from "./prepare-data.mjs";

import { canonicalVersion, compareVersions, isSemanticVersion, nextVersion } from "../web/lib/result-version.mjs";

const reportPattern = /^results\/([a-z0-9-]+)\/([a-z0-9-]+-v[1-9]\d*(?:\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))?-report\.json)(?![\s\S])/;
const maximumBytes = 1024 * 1024;

function rejectCredentials(value) {
  if (typeof value === "string") {
    if (/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----|(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[A-Z0-9]{16})/.test(value)) throw new Error("A submission contains a credential-like value. Remove credentials before submitting.");
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) { rejectCredentials(key); rejectCredentials(child); }
  }
}

// Match retired product and deployment tokens without republishing them in fixtures.
const retiredTokens = new Set([
  "9e66a118b9a0fb8cada5eb0f357806a21cc067fa4b9d9f76eb9773a24e022438",
  "1616de21c1da33fe8fed4bd1287c999c2f56c21c3e00dcd811bac7bf5bdb332b",
]);
const sha256 = text => createHash("sha256").update(text).digest("hex");

function parsePublicJSON(raw, checkDisclosure = false) {
  const strings = /"(?:[^"\\]|\\.)*"/g;
  // Inspect every string token, including values hidden by duplicate JSON keys.
  for (const [token] of raw.matchAll(strings)) {
    let value;
    try { value = JSON.parse(token); } catch { throw new Error("Invalid JSON string"); }
    rejectCredentials(value);
    if (checkDisclosure) {
      const tokens = value.normalize("NFKC").toLowerCase().match(/[a-z0-9]+/g) ?? [];
      if (tokens.some(word => retiredTokens.has(sha256(word))) ||
          sha256(value) === "29dc52af878196ff64fc199f2dac26cb049373f7fe657727628d91e8154f3e52" ||
          /\.svc\.cluster\.local\b/i.test(value))
        throw new Error("Replace internal labels or deployment details with public descriptions.");
    }
  }
  try { return JSON.parse(raw); } catch { throw new Error("Invalid JSON document"); }
}

function submissionChanges(changes) {
  const reports = changes.filter(change => change.path.startsWith("results/"));
  if (reports.some(change => !["A", "M"].includes(change.status)))
    throw new Error("Do not delete, rename or replace published report files.");
  if (reports.length > 20) throw new Error("Split submissions into at most 20 report files per pull request.");
  if (reports.length && changes.some(change => change.path === "reports/metadata.json"))
    throw new Error("Register reports in a separate PR after the results have merged.");
  if (reports.length && changes.some(change => change.path !== "benchmarks/catalog.json" && !reportPattern.test(change.path))) throw new Error("Submit results separately from code, definitions and website changes; invalid result report paths are not allowed.");
  return reports;
}

export function checkResultChange(baseCatalog, catalog, changes, publishedPaths, publishedReports = new Map()) {
  const resultChanges = submissionChanges(changes);
  if (!resultChanges.length) return { reports: 0 };
  const { providerUrls: originalUrls, methods: originalMethods, ...originalDefinitions } = baseCatalog;
  const { providerUrls, methods, ...definitions } = catalog;
  if (!isDeepStrictEqual(originalDefinitions, definitions)) throw new Error("A result submission may only add participant project URLs and new method identities to the catalog. Definition changes need a separate pull request.");
  if (Object.entries(originalUrls).some(([id, url]) => providerUrls?.[id] !== url)) throw new Error("Existing participant URLs cannot be changed by a result submission.");
  if (!Array.isArray(methods) || methods.some(method => !method || typeof method !== "object" || Array.isArray(method))) throw new Error("Invalid global method registry");
  if (originalMethods.some(method => !methods.some(candidate => isDeepStrictEqual(candidate,method)))) throw new Error("Existing method identities cannot be changed by a result submission.");
  for (const method of methods ?? []) {
    if (originalMethods.some(original=>original.id===method.id)) continue;
    if (method.providerIds?.length !== 1 || method.id !== method.providerIds[0] || Object.hasOwn(originalUrls,method.id)) throw new Error("New method identities must register a new participant; aliases require a separate reviewed catalog change.");
  }
  validateCatalog(catalog);
  rejectCredentials(providerUrls);
  rejectCredentials(methods);
  const reportsByPath = new Map(publishedReports);
  const latest = new Map();
  for (const published of publishedPaths) {
    const match = reportPattern.exec(published);
    if (!match) continue;
    const { version } = parseReportFile(match[1], match[2]);
    if (!latest.has(match[1]) || compareVersions(version, latest.get(match[1]).version) > 0) latest.set(match[1], { version, path: published });
  }
  const corrections = [];
  const reports = resultChanges.map(change => {
    const match = reportPattern.exec(change.path);
    if (!match || change.mode !== "100644") throw new Error("Reports must be regular JSON files in a benchmark directory.");
    if (Buffer.byteLength(change.content, "utf8") > maximumBytes) throw new Error("A report exceeds 1 MiB. Keep raw logs and large evidence outside Git.");
    const entry = parseReportFile(match[1], match[2]);
    const editing = change.status === "M";
    const original = publishedReports.get(change.path);
    if (!editing && !isSemanticVersion(entry.version)) throw new Error("New result submissions must use semantic versions vX.Y.Z.");
    if (editing !== Boolean(original)) throw new Error("Report status must match published history.");
    const report = parsePublicJSON(change.content, true);
    rejectCredentials(report);
    if ((!editing || report.source?.url || original.source?.url) && !publicEvidenceUrl(report.source?.url)) throw new Error("Submissions require a public HTTPS source URL with a DNS hostname and no credentials.");
    validateSnapshot(report, entry, catalog);
    if (editing) {
      const before = original.benchmarks[0], after = report.benchmarks[0];
      if (!isDeepStrictEqual(original.release, report.release) ||
          !isDeepStrictEqual(population(before), population(after)) ||
          !isDeepStrictEqual(before.providers.map(p => p.id), after.providers.map(p => p.id)))
        throw new Error("Use a new edition for release, population or participant changes.");
      corrections.push({
        path: change.path,
        changedMeasurements: !isDeepStrictEqual(measurements(before), measurements(after)),
        changedScores: after.providers.filter((p, i) => !isDeepStrictEqual(p.scores, before.providers[i].scores)).map(p => p.id),
      });
      reportsByPath.set(change.path, report);
    } else if (report.release.kind !== "metadata") validateBrowserCohort(catalog, report.benchmarks[0]);
    validateInstances(report.benchmarks[0],catalog);
    return { entry, report, editing };
  }).sort((a, b) => a.entry.benchmarkId.localeCompare(b.entry.benchmarkId) || compareVersions(a.entry.version, b.entry.version));
  validateDeployments([...reportsByPath.values(),...reports.filter(item => !item.editing).map(item=>item.report)],catalog);
  const participants = new Set(reports.flatMap(({ report }) => report.benchmarks[0].providers.map(provider => provider.id)));
  for (const id of Object.keys(providerUrls)) {
    if (!Object.hasOwn(originalUrls, id) && !participants.has(id)) throw new Error("Only add project URLs used by this submission.");
  }
  const knownProjects=new Set(Object.values(originalUrls).map(projectKey));
  const knownProducts=new Set(originalMethods.map(method=>method.productId));
  for (const method of methods) {
    if (Object.hasOwn(originalUrls,method.providerIds[0])) continue;
    const project=projectKey(providerUrls[method.providerIds[0]]);
    if (method.productId!==method.id || knownProducts.has(method.productId) || knownProjects.has(project))
      throw new Error("Review product identity in a separate catalog PR before adding a variant, alias or another service on an existing project.");
    knownProjects.add(project);
    knownProducts.add(method.productId);
  }
  for (const { entry, report, editing } of reports) {
    if (editing) continue;
    const previous = latest.get(entry.benchmarkId);
    const next = nextVersion(previous?.version, report.release.kind);
    const approvedTransition = previous && baseCatalog.benchmarks.find(item => item.id === entry.benchmarkId)?.releaseTransitions?.some(item =>
      item.previous === canonicalVersion(previous?.version) && item.version === entry.version && item.kind === report.release.kind);
    if (entry.version !== next && !approvedTransition) throw new Error(`Expected ${entry.benchmarkId} ${next}. Rebase the submission if another version was published first.`);
    if ((previous ? canonicalVersion(previous.version) : null) !== (report.release.previous === null ? null : canonicalVersion(report.release.previous))) throw new Error("The release must identify the latest previous result version.");
    const prior = previous && reportsByPath.get(previous.path);
    if (previous && !prior) throw new Error("The previous published result must be inspected before releasing an update.");
    if (prior) {
      if (prior.release?.date && report.release.date < prior.release.date) throw new Error("A result release cannot predate its previous release.");
      validateReleaseChange(prior, report);
    }
    latest.set(entry.benchmarkId, { version: entry.version, path: `${entry.benchmarkId}/${entry.version}` });
    reportsByPath.set(`${entry.benchmarkId}/${entry.version}`, report);
  }
  return corrections.length ? { reports: reports.length, corrections } : { reports: reports.length };
}

// Standard browser comparisons publish one configuration per verified project.
// The historical Headless Browser protocol explicitly compares build/layout variants.
export function validateBrowserCohort(catalog, benchmark) {
  const info = catalog.benchmarks.find(item => item.id === benchmark.id);
  if (info?.trackId !== "webfetch" && benchmark.id !== "webarena-verified") return;
  const identities = new Map();
  for (const [id, aliases] of Object.entries(catalog.browserProjects ?? {})) {
    for (const alias of aliases) {
      const key = browserProjectKey(alias);
      if (identities.has(key)) throw new Error("Browser project aliases must identify one registered project.");
      identities.set(key, id);
    }
  }
  const projects = new Set();
  for (const provider of benchmark.providers) {
    const project = identities.get(browserProjectKey(catalog.providerUrls[provider.id]));
    if (!project) throw new Error("A registered browser project is required. For a new method, start at https://github.com/lexmount/webstone/blob/main/CONTRIBUTING.md#add-a-method. Maintainers run the comparison before opening a separate catalog PR. For a domain alias, see docs/submitting-results.md.");
    if (projects.has(project)) throw new Error("Public comparisons allow one configuration per browser.");
    projects.add(project);
  }
  for (const provider of benchmark.providers) {
    const project=identities.get(browserProjectKey(catalog.providerUrls[provider.id]));
    const method=catalog.methods.find(item=>item.providerIds.includes(provider.id));
    if (method?.productId!==project) throw new Error("Browser product identity must match the registered project.");
  }
}

function browserProjectKey(value) {
  const key=projectKey(value);
  return key.startsWith("github:") ? key : key.split("/")[0];
}

function population(benchmark) {
  return {
    definitionId: benchmark.definitionId, taskCount: benchmark.taskCount,
    categoryTotals: benchmark.categoryTotals,
    metricSamples: Object.fromEntries(Object.entries(benchmark.metricSamples ?? {}).flatMap(([id, { note, ...sample }]) => Object.keys(sample).length ? [[id, sample]] : [])),
  };
}

function measurements(benchmark) {
  const { notes, reportUrl, metricSamples, ...data } = benchmark;
  return { ...data, metricSamples: population(benchmark).metricSamples,
    providers: data.providers.map(({ description, billingDescription, ...provider }) => {
      if (!provider.pricing) return provider;
      const { description: pricingDescription, ...pricing } = provider.pricing;
      return { ...provider, pricing };
    }) };
}

export function validateReleaseChange(previous, report) {
  const prior = previous.benchmarks[0], next = report.benchmarks[0];
  if (report.release.kind !== "protocol" && !isDeepStrictEqual(population(prior), population(next))) throw new Error("Population or evaluation definition changes require a protocol release.");
  if (report.release.kind === "metadata" && !isDeepStrictEqual(measurements(prior), measurements(next))) throw new Error("Metadata releases cannot change measurements or method configurations; use a results release.");
}

const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = value => typeof value === "string" && value.trim().length > 0;

// The PR holds editorial evidence. Never put review notes in the public bundle.
function checkPublications(before, after, catalog, results, body) {
  if (!record(before) || !record(after)) throw new Error("Preserve the published report registry.");

  const benchmarks = new Map(catalog.benchmarks.map(b => [b.id,b]));
  const editions = new Map([...results.values()].map(r => [r.id,r.benchmarks[0]]));

  for (const [id, report] of Object.entries(after)) {
    const result = editions.get(report?.resultId ?? id);
    if ((report?.blog !== undefined && typeof report.blog !== "boolean") ||
        (report?.bilingual !== undefined && typeof report.bilingual !== "boolean"))
      throw new Error(`Invalid publication flag for ${id}.`);
    if (report?.resultId !== undefined && (!text(report.resultId) || report.versionReport || editions.has(id) || !report.providerIds))
      throw new Error(`Additional reports require a distinct publication ID and named providers for ${id}.`);
    if (report?.providerIds !== undefined && (report.blog || !Array.isArray(report.providerIds) ||
        !report.providerIds.length || new Set(report.providerIds).size !== report.providerIds.length ||
        report.providerIds.some(key => !result?.providers.some(provider => provider.id === key))))
      throw new Error(`Invalid report providers for ${id}.`);
    if (Object.hasOwn(before,id) && before[id].resultId !== report?.resultId)
      throw new Error(`Preserve result binding for ${id}.`);
    const ids = report?.benchmarkIds;
    const standaloneBlog = report?.blog && !result;
    if (standaloneBlog && (report.resultId || report.versionReport))
      throw new Error("A standalone blog links to benchmarks only.");
    const track = benchmarks.get(standaloneBlog ? ids?.[0] : result?.id)?.trackId;
    if (!track || !Array.isArray(ids) || (!standaloneBlog && !ids.includes(result.id)) || new Set(ids).size !== ids.length ||
        ids.some(key => benchmarks.get(key)?.trackId !== track) ||
        !text(report.title) || !text(report.summary) || !text(report.publishedAt) || !Number.isFinite(Date.parse(report.publishedAt)) ||
        !["en","zh"].includes(report.originalLanguage) || !record(report.urls) ||
        !report.urls[report.originalLanguage] || (report.versionReport && report.urls[report.originalLanguage] !== result.reportUrl))
      throw new Error(`Invalid publication or benchmark binding for ${id}.`);
    for (const [lang,url] of Object.entries(report.urls)) {
      if (!["en","zh"].includes(lang) || !text(url) || !publicEvidenceUrl(url)) throw new Error(`Invalid report link for ${id}.`);
    }
  }
  reviewPublications(before, after, body, {
    parse: parsePublicJSON,
    group(key) {
      const bench = benchmarks.get(key);
      return bench.searchGroup ? JSON.stringify([bench.trackId,bench.searchGroup]) : key;
    },
  });
}

// Check the handoff only. Reviewers decide whether the evidence supports a comparison.
export function requireComparability(body) {
  const section = (body ?? "").replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .split(/^##[ \t]+Comparability[ \t]*\r?$/im)[1]?.split(/^#{1,2}[ \t]+/m)[0]
    .replace(/^[ \t]*(?:[-*] \[[ xX]\]|Report review:).*$/gm, "").trim();
  // Check for a count in the handoff. Reviewers assess exclusions and fairness.
  const prose = (section ?? "").replace(/https?:\/\/\S+|\bv?\d+(?:\.\d+)+\b|[\d,]+\s*[%％]/gi, "");
  const ratio = /\b\d[\d,]*\s*(?:\/|of)\s*[1-9][\d,]*\b/i;
  const labeled = /(?:\b(?:cases|tasks|coverage|samples|queries|questions|pages|games|trials|clips)|样本数|题数|任务数)\s*[:：=]\s*\d/i;
  const counted = /\b\d[\d,]*\s*(?:cases?|tasks?|samples?|quer(?:y|ies)|questions?|pages?|games?|trials?|clips?|runs?|episodes?|trajectories|prompts?|URLs?|items?)\b|\d\s*个?\s*(?:任务|样本|用例|游戏|题|页|次)/i;
  if (![ratio, labeled, counted].some(pattern => pattern.test(prose)))
    throw new Error("Add ## Comparability with final/expected cases per method (e.g. 50/50), evidence and material differences.");
}

export function checkGitChange(base, head, body = "") {
  if (![base, head].every(sha => /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(sha))) throw new Error("Use full commit hashes for the submission check.");
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const read = (ref, file) => git("show", `${ref}:${file}`);
  const fields = git("diff", "--name-status", "--no-renames", "-z", base, head, "--").split("\0");
  const changes = [];
  for (let index = 0; index < fields.length - 1; index += 2) {
    const [status, file] = fields.slice(index, index + 2);
    changes.push({ status, path: file });
  }
  const submitted = submissionChanges(changes);
  const registry = "reports/metadata.json";
  const publicationChange = changes.some(c => c.path === registry);
  if (publicationChange && !git("ls-tree",head,"--",registry).startsWith("100644 blob "))
    throw new Error("Preserve reports/metadata.json as a regular JSON file.");
  for (const record of changes) {
    const { status, path: file } = record;
    if (file === "benchmarks/catalog.json") {
      const info = git("ls-tree", head, "--", file).split(/\s+/);
      if (info[0] !== "100644" || info[1] !== "blob") throw new Error("The catalog must remain a regular non-executable JSON file.");
    }
    if (status !== "D" && /^(benchmarks|reports)\/.*\.json$/.test(file))
      parsePublicJSON(read(head, file), true);
    if (file?.startsWith("results/")) {
      if (!reportPattern.test(file)) throw new Error("Invalid result report path.");
      const info = git("ls-tree", head, "--", file).split(/\s+/);
      if (info[0] !== "100644" || info[1] !== "blob") throw new Error("Result submissions cannot contain symbolic links or executable files.");
      if (Number(git("cat-file", "-s", `${head}:${file}`)) > maximumBytes) throw new Error("A report exceeds 1 MiB.");
      record.mode = info[0];
      record.content = read(head, file);
    }
  }
  const publishedPaths = git("ls-tree", "-r", "--name-only", "-z", base, "--", "results/").split("\0").filter(Boolean);
  const prior = new Map(publishedPaths.filter(file=>reportPattern.test(file))
    .map(file=>[file, JSON.parse(read(base, file))]));
  const baseCatalog = JSON.parse(read(base, "benchmarks/catalog.json"));
  const catalog = parsePublicJSON(read(head, "benchmarks/catalog.json"));
  // Listings bind to merged results. Only corrections can affect existing edition links.
  const corrections = submitted.filter(c => c.status === "M");
  if (publicationChange || ((corrections.length || !isDeepStrictEqual(baseCatalog.benchmarks, catalog.benchmarks)) &&
      git("ls-tree", base, "--", registry))) {
    // A result correction can also break an existing version-specific report link.
    const editions = new Map(prior);
    for (const change of corrections) editions.set(change.path, JSON.parse(change.content));
    const previous = JSON.parse(read(base,registry));
    const next = JSON.parse(read(head,registry));
    checkPublications(previous.reports, next.reports, catalog, editions, body);
    const references = [];
    for (const [edition, sources] of Object.entries(next.evaluations ?? {})) {
      for (const [provider, source] of Object.entries(sources)) {
        if (!isDeepStrictEqual(previous.evaluations?.[edition]?.[provider], source))
          references.push(`reference/${edition}/${provider}`);
      }
    }
    if (references.length) reviewPublications({}, {}, body, {links:references, parse:parsePublicJSON});
  }
  // A result or benchmark link is public even without a Reports card.
  const links = reportLinks(baseCatalog, catalog);
  for (const change of submitted) {
    const old = prior.get(change.path);
    const result = JSON.parse(change.content);
    const url = result.benchmarks?.[0]?.reportUrl;
    if (old?.benchmarks[0].reportUrl && !url) throw new Error("Preserve the published report link for " + old.id);
    if ((url && url !== old?.benchmarks[0].reportUrl) ||
        (result.source?.kind === "report-page" && result.source.url !== old?.source?.url))
      links.push("result/" + result.id);
  }
  if (links.length) reviewPublications({}, {}, body, {links, parse: parsePublicJSON});
  // Compare identity corrections with the public registry already approved on the base.
  if (corrections.length && !isDeepStrictEqual(baseCatalog, catalog)) {
    const display = JSON.parse(read(base, "reports/metadata.json")).publicDisplay;
    if (display) {
      const files = [...prior].map(([file, report]) => ({ file: file.slice("results/".length), report: structuredClone(report) }));
      publicResults(baseCatalog, files, display);
      if (!isDeepStrictEqual(baseCatalog, catalog)) throw new Error("Review other catalog changes separately.");
      for (const { file, report } of files) {
        const key = "results/" + file;
        if (changes.some(c => c.path === key)) prior.set(key, report);
        else if (!isDeepStrictEqual(report, prior.get(key)))
          throw new Error("Include all affected reports when adopting public identities.");
      }
    }
  }
  return checkResultChange(baseCatalog, catalog, changes, publishedPaths, prior);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const body = process.env.GITHUB_EVENT_NAME === "pull_request"
      ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")).pull_request.body ?? ""
      : process.argv[4] ? readFileSync(process.argv[4], "utf8") : "";
    const summary = checkGitChange(process.argv[2], process.argv[3], body);
    if (summary.reports && (process.env.GITHUB_EVENT_NAME === "pull_request" || process.argv[4]))
      requireComparability(body);
    console.log(JSON.stringify(summary));
  }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
