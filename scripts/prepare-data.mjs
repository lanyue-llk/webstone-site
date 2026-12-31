import { fingerprint as sourceFingerprint } from "../web/shared/release/fingerprint.mjs";
import { methodTags, tagsForMethod } from "../web/lib/method-tags.mjs";
import { readFile, readdir, mkdir, writeFile, lstat, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createHash } from "node:crypto";

import { compareVersions, canonicalVersion, isSemanticVersion, versionParts } from "../web/lib/result-version.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogPath = path.join(root, "benchmarks/catalog.json");
const resultRoot = path.join(root, "results");
const outputRoot = path.join(root, "web/public/results");

function metricMaximum(metric) {
  if (metric?.chartRange) return metric.chartRange[1];
  if (metric?.unit === "ratio") return 1;
  if (["percent", "score", "points"].includes(metric?.unit)) return 100;
  return Infinity;
}

function uniqueIds(items, label) {
  if (!Array.isArray(items) || !items.length || items.some(item => !item || typeof item !== "object" || Array.isArray(item) || typeof item.id !== "string" || !item.id)) throw new Error(`Invalid ${label}`);
  if (new Set(items.map(item => item.id)).size !== items.length) throw new Error(`Duplicate ${label} id`);
}

function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
}

export function publicEvidenceUrl(value) {
  if (!httpsUrl(value)) return false;
  const host = new URL(value).hostname.toLowerCase().replace(/\.$/, "");
  // Evidence is linked, never fetched by the validator. Reviewers still verify access.
  return host.includes(".") && !host.includes(":") && !/^\d+\.\d+\.\d+\.\d+$/.test(host) &&
    !/(^|\.)(localhost|local|internal|test|invalid)$/.test(host);
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateTranslations(value) {
  if (value === undefined) return;
  if (!record(value) || Object.entries(value).some(([language, messages]) =>
    !["en", "zh"].includes(language) || !record(messages) || Object.entries(messages).some(([key, text]) => !key || typeof text !== "string" || !text.trim()))) throw new Error("Invalid display translations");
}

// A project URL is evidence for review, never an instruction to merge products.
export function projectKey(value) {
  const url = new URL(value);
  const host = url.hostname.replace(/^www\./, "").replace(/\.$/, "");
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (host === "github.com" && parts.length >= 2)
    return "github:" + parts[0].toLowerCase() + "/" + parts[1].replace(/\.git$/i, "").toLowerCase();
  return host + "/" + parts.join("/");
}

function validateProductIdentities(catalog) {
  const roots = new Map();
  const names = new Map();
  const projects = new Map();
  for (const method of catalog.methods) {
    const id = method.productId;
    if (!method.variantOf) {
      if (roots.has(id)) throw new Error("Shared product identity requires an explicit variantOf: " + id);
      roots.set(id,method.id);
    }
    const display = Object.hasOwn(catalog.productNames,id) ? catalog.productNames[id] : method.name;
    // Ignore a trailing release when checking stable product names. Never infer an alias.
    const key = display.normalize("NFKC").trim().toLowerCase()
      .replace(/\s+(?:v(?:ersion)?\s*\d+|\d+\.\d+)(?:\.\d+)*(?:[-+][\w.-]+)?$/, "");
    if (names.has(key) && names.get(key)!==id) throw new Error("Conflicting product identity or version: "+display);
    names.set(key,id);
    for (const alias of method.providerIds) {
      const project = projectKey(catalog.providerUrls[alias]);
      if (projects.has(id) && projects.get(id)!==project) throw new Error("Product identity spans different projects: "+id);
      projects.set(id,project);
    }
  }
  for (const method of catalog.methods) {
    if (method.variantOf!==undefined && (typeof method.variantOf!=="string" || !method.variantOf ||
        roots.get(method.productId)!==method.variantOf || method.id===method.variantOf))
      throw new Error("Invalid variantOf for product identity: "+method.id);
  }
}

export function validateCatalog(catalog) {
  validateTranslations(catalog.translations);
  if (catalog.schemaVersion !== 1) throw new Error("Invalid benchmark catalog");
  if (!catalog.providerUrls || typeof catalog.providerUrls !== "object" || Array.isArray(catalog.providerUrls) || !Object.keys(catalog.providerUrls).length || !Object.values(catalog.providerUrls).every(httpsUrl)) throw new Error("Missing or invalid provider project URL");
  if (!Array.isArray(catalog.methods) || !catalog.methods.length) throw new Error("Missing global method registry");
  uniqueIds(catalog.methods, "method");
  const methodMembers = [];
  for (const method of catalog.methods) {
    if (![method.id, method.productId, method.name].every(value => typeof value === "string" && value.trim()) ||
      !Array.isArray(method.providerIds) || !method.providerIds.length || method.providerIds.some(id => typeof id !== "string" || !Object.hasOwn(catalog.providerUrls, id))) throw new Error("Invalid global method identity");
    if (Object.hasOwn(catalog.providerUrls, method.id) && !method.providerIds.includes(method.id)) throw new Error("Method ID collides with another participant");
    if (method.tags !== undefined) {
      if (!Array.isArray(method.tags) || method.tags.some(tag => typeof tag !== "string") ||
          new Set(method.tags).size !== method.tags.length) throw new Error("Invalid method tags");
      tagsForMethod("", method.tags);
    }
    methodMembers.push(...method.providerIds);
  }
  if (new Set(methodMembers).size !== methodMembers.length) throw new Error("Ambiguous global method identity");
  if (Object.keys(catalog.providerUrls).some(id => !methodMembers.includes(id))) throw new Error("Missing global method identity");
  if (!record(catalog.productNames) || Object.entries(catalog.productNames).some(([id,name]) =>
    !catalog.methods.some(method=>method.productId===id) || typeof name!=="string" || !name.trim())) throw new Error("Invalid product display name");
  validateProductIdentities(catalog);
  if (catalog.pricingSources !== undefined && (!record(catalog.pricingSources) || Object.entries(catalog.pricingSources).some(([id, sources]) =>
    !Object.hasOwn(catalog.providerUrls, id) || !Array.isArray(sources) || sources.length === 0 || sources.some(source =>
      !record(source) || typeof source.label !== "string" || !source.label.trim() || !publicEvidenceUrl(source.url))))) throw new Error("Invalid official pricing sources");
  uniqueIds(catalog.tracks, "track");
  uniqueIds(catalog.benchmarks, "benchmark");
  if (catalog.navigationGroups !== undefined) {
    uniqueIds(catalog.navigationGroups, "navigation group");
    const upcoming = [];
    for (const group of catalog.navigationGroups) {
      if (![group.name, group.description].every(value => typeof value === "string" && value.trim())) throw new Error("Missing navigation group information");
      if (group.upcoming !== undefined && !Array.isArray(group.upcoming)) throw new Error("Invalid upcoming tracks");
      for (const item of group.upcoming ?? []) {
        if (!record(item) || ![item.name, item.description].every(value => typeof value === "string" && value.trim()) || catalog.tracks.some(track => track.id === item.id)) throw new Error("An upcoming track must be separate from published tracks");
        upcoming.push(item);
      }
    }
    if (upcoming.length) uniqueIds(upcoming, "upcoming track");
    if (catalog.tracks.some(track => !catalog.navigationGroups.some(group => group.id === track.groupId))) throw new Error("Unknown track navigation group");
  }

  for (const track of catalog.tracks) {
    if (track.url !== undefined && !httpsUrl(track.url)) throw new Error("Invalid external track URL");
    const hasBenchmarks = catalog.benchmarks.some(benchmark => benchmark.trackId === track.id);
    if (track.url ? hasBenchmarks : !hasBenchmarks) throw new Error("A track must have either local benchmarks or an external URL");
    if (track.overview !== undefined) {
      if (track.url || !record(track.overview)) throw new Error("Invalid track overview");
      if (Object.keys(track.overview).length) throw new Error("Overview identities belong in the global method registry");
    }
  }
  for (const benchmark of catalog.benchmarks) {
    if (!catalog.tracks.some(track => track.id === benchmark.trackId)) throw new Error("Unknown benchmark track");
    if (![benchmark.name, benchmark.datasetName, benchmark.description, benchmark.providerLabel].every(value => typeof value === "string" && value)) throw new Error("Missing benchmark information");
    if (![benchmark.datasetUrl, benchmark.reportUrl].every(httpsUrl)) throw new Error("Missing or invalid benchmark resource URL");
    if (benchmark.paperUrl !== undefined && !httpsUrl(benchmark.paperUrl)) throw new Error("Invalid benchmark paper URL");
    if (benchmark.datasetUrl === benchmark.reportUrl) throw new Error("Dataset and report must have separate URLs");
    if (new URL(benchmark.datasetUrl).pathname.split("/").filter(Boolean).at(-1) !== benchmark.datasetName) throw new Error("Dataset name must match its URL");
    if (benchmark.releaseTransitions !== undefined) {
      if (!Array.isArray(benchmark.releaseTransitions) || new Set(benchmark.releaseTransitions.map(item => item?.version)).size !== benchmark.releaseTransitions.length) throw new Error("Invalid approved release transitions");
      for (const transition of benchmark.releaseTransitions) {
        if (!record(transition) || !isSemanticVersion(transition.previous) || !isSemanticVersion(transition.version)
          || transition.kind !== "protocol" || !/^v[1-9]\d*\.0\.0$/.test(transition.version)
          || versionParts(transition.version)[0] <= versionParts(transition.previous)[0]
          || typeof transition.reason !== "string" || !transition.reason.trim() || /\p{Script=Han}/u.test(transition.reason)) throw new Error("Invalid approved release transition");
      }
    }
    if (benchmark.example !== undefined) {
      const example = benchmark.example;
      if (!record(example) || ![example.taskId, example.input, example.outputLabel, example.output, example.check].every(value => typeof value === "string" && value.trim())
        || !publicEvidenceUrl(example.sourceUrl) || (example.referenceUrl !== undefined && !publicEvidenceUrl(example.referenceUrl))
        || !Array.isArray(example.steps) || example.steps.length < 2 || example.steps.some(step => typeof step !== "string" || !step.trim())) throw new Error("Invalid benchmark example");
      if (example.recording !== undefined && (!record(example.recording)
        || typeof example.recording.provider !== "string" || !example.recording.provider.trim()
        || !publicEvidenceUrl(example.recording.reportUrl)
        || typeof example.recording.file !== "string" || !/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+\.json$/.test(example.recording.file)
        || !/^[a-f0-9]{64}$/.test(example.recording.sha256))) throw new Error("Invalid recorded example provenance");
    }
    uniqueIds(benchmark.definitions, "definition");
    for (const definition of benchmark.definitions) {
      if (definition.comparisonMode !== undefined && (definition.comparisonMode !== "reported" || definition.rankable === false)) throw new Error("Invalid reported-value comparison");
      if (definition.rankable !== undefined && typeof definition.rankable !== "boolean") throw new Error("Invalid ranking presentation");
      uniqueIds(definition.metrics, "metric");
      if (!definition.metrics.some(metric => metric.id === definition.primaryMetric)) throw new Error("Unknown primary metric");
      if (!Array.isArray(definition.keyMetricIds) || definition.keyMetricIds[0] !== definition.primaryMetric
        || new Set(definition.keyMetricIds).size !== definition.keyMetricIds.length
        || definition.keyMetricIds.some(id => !definition.metrics.some(metric => metric.id === id))) throw new Error("Invalid key metric presentation");
      const means = definition.metrics.filter(metric => ["ms", "seconds"].includes(metric.unit)
        && /\b(mean|avg|average)\b/i.test(metric.label));
      const costs = definition.metrics.filter(metric => metric.unit === "usd");
      for (const group of [means, costs]) {
        if (group.length && !group.some(metric => definition.keyMetricIds.includes(metric.id))) {
          throw new Error(`Key metrics must include a representative mean time and cost when defined for ${benchmark.id}`);
        }
      }
      if (definition.leadingMetricIds && (new Set(definition.leadingMetricIds).size !== definition.leadingMetricIds.length || definition.leadingMetricIds.some(id => !definition.metrics.some(metric => metric.id === id)))) throw new Error("Unknown or duplicate leading metric");
      if (definition.categories) uniqueIds(definition.categories, "category");
      for (const metric of definition.metrics) {
        if (!["percent", "score", "seconds", "usd", "ratio", "ms", "mib", "points", "count", "characters"].includes(metric.unit)) throw new Error("Invalid metric unit");
        if (metric.displayUnit !== undefined && ![metric.unit,metric.displayUnit].every(unit => ["ms","seconds"].includes(unit))) throw new Error("Invalid duration display unit");
        if (metric.measuredCost !== undefined && (metric.measuredCost !== true || metric.unit !== "usd" ||
            metric.direction !== "asc" || metric.comparisonMode === "reported" || metric.highlightBest === false))
          throw new Error("Invalid measured cost metric");
        if (!["asc", "desc"].includes(metric.direction)) throw new Error("Invalid metric direction");
        if (metric.highlightBest !== undefined && typeof metric.highlightBest !== "boolean") throw new Error("Invalid metric highlight rule");
        if (metric.comparisonMode !== undefined && (metric.comparisonMode !== "reported" || metric.highlightBest === false)) throw new Error("Invalid reported metric comparison");
        if (metric.chartRange !== undefined && (!Array.isArray(metric.chartRange) || metric.chartRange.length !== 2 || metric.chartRange[0] !== 0 || !Number.isFinite(metric.chartRange[1]) || metric.chartRange[1] <= 0)) throw new Error("Invalid metric chart range");
        if (metric.signed !== undefined && typeof metric.signed !== "boolean") throw new Error("Invalid metric sign");
        if (metric.decimals !== undefined && (!Number.isInteger(metric.decimals) || metric.decimals < 0 || metric.decimals > 6)) throw new Error("Invalid metric display precision");
        if ("sampleCount" in metric || "scope" in metric) throw new Error("Metric samples belong in the result file");
      }
    }
  }
}

export function parseReportFile(benchmarkId, name) {
  const match = /^([a-z0-9-]+)-(v[1-9]\d*(?:\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))?)-report\.json(?![\s\S])/.exec(name);
  if (!match || match[1] !== benchmarkId) throw new Error("Expected <benchmark>-vX.Y.Z-report.json (or historical vN) directly inside its benchmark directory");
  return { benchmarkId, version: match[2] };
}

export function validateSnapshot(snapshot, entry, catalog) {
  if (!record(snapshot) || !record(snapshot.source) || (snapshot.source.kind !== undefined && (typeof snapshot.source.kind !== "string" || !snapshot.source.kind))) throw new Error("Missing result source provenance");
  validateTranslations(snapshot.translations);
  if ("schemaVersion" in snapshot || "measuredAt" in snapshot || ("source" in snapshot && "versionId" in snapshot.source)) throw new Error("Results must not contain a format or source version");
  if (typeof snapshot.id !== "string" || !snapshot.id || snapshot.id !== `${entry.benchmarkId}-${entry.version}`) throw new Error("Result identity does not match its filename");
  if (snapshot.version !== entry.version) throw new Error("Result version does not match its filename");
  if (isSemanticVersion(snapshot.version) || snapshot.release !== undefined) {
    const release = snapshot.release;
    if (!record(release) || !["protocol", "results", "metadata"].includes(release.kind) || typeof release.summary !== "string" || !release.summary.trim() || !/[A-Za-z]/.test(release.summary) || /\p{Script=Han}/u.test(release.summary)) throw new Error("A semantic result version requires an English release summary and kind");
    if (typeof release.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(release.date) || !Number.isFinite(Date.parse(release.date)) || new Date(release.date).toISOString().slice(0, 10) !== release.date || release.date > new Date().toISOString().slice(0, 10)) throw new Error("Invalid result release date; use an actual UTC calendar date, not a future date");
    if (release.previous !== null) versionParts(release.previous);
  }
  if (typeof snapshot.datasetDifference !== "string" || !snapshot.datasetDifference.trim() || !/[A-Za-z]/.test(snapshot.datasetDifference) || /\p{Script=Han}/u.test(snapshot.datasetDifference)) throw new Error("Missing or non-English dataset difference");
  if (snapshot.source.kind === "user-provided-text") {
    if (!snapshot.source.method || !snapshot.source.scope) throw new Error("Missing user-provided text provenance");
  } else {
    const source = new URL(snapshot.source.url);
    if (!publicEvidenceUrl(snapshot.source.url)) {
      throw new Error("Source provenance requires a public HTTPS DNS hostname");
    }
    if (snapshot.source.kind === "user-provided-image") {
      if (!/^[a-f0-9]{64}$/.test(snapshot.source.sha256 ?? "")) throw new Error("Invalid image source provenance");
    }
  }
  if (!Array.isArray(snapshot.benchmarks) || snapshot.benchmarks.length !== 1) throw new Error("Each result file must contain exactly one benchmark");
  for (const benchmark of snapshot.benchmarks) {
    const allowed = ["id", "definitionId", "taskCount", "categoryTotals", "metricSamples", "otherBest", "notes", "reportUrl", "providers", "sourceMatches"];
    if (Object.keys(benchmark).some(key => !allowed.includes(key))) throw new Error("Unexpected result field; put benchmark and page definitions in the catalog");
    if (!Array.isArray(benchmark.notes) || benchmark.notes.some(note => typeof note !== "string" || !note.trim())) throw new Error("Invalid result notes");
    for (const field of ["categoryTotals", "metricSamples", "sourceMatches", "otherBest"]) {
      if (benchmark[field] !== undefined && !record(benchmark[field])) throw new Error(`Invalid ${field} mapping`);
    }
    if (entry.benchmarkId !== benchmark.id || (benchmark.taskCount !== null && (!Number.isInteger(benchmark.taskCount) || benchmark.taskCount < 1))) {
      throw new Error("Unexpected benchmark or task count");
    }
    const definition = catalog.benchmarks.find(item => item.id === benchmark.id)?.definitions.find(item => item.id === benchmark.definitionId);
    if (!definition) throw new Error("Unknown benchmark or evaluation definition");
    if (benchmark.reportUrl != null && !httpsUrl(benchmark.reportUrl)) throw new Error("Invalid evaluation report URL");
    const categories = definition.categories ?? [];
    const totals = benchmark.categoryTotals ?? {};
    if (Object.keys(totals).length !== categories.length || categories.some(category => !Number.isInteger(totals[category.id]) || totals[category.id] < 0) || (categories.length && Object.values(totals).reduce((sum, value) => sum + value, 0) !== benchmark.taskCount)) throw new Error("Category totals must match the definition and task count");
    for (const [id, sample] of Object.entries(benchmark.metricSamples ?? {})) {
      if (!definition.metrics.some(metric => metric.id === id)) throw new Error("Unknown metric sample reference");
      if (sample.sampleCount !== undefined && (!Number.isInteger(sample.sampleCount) || sample.sampleCount < 0)) throw new Error("Invalid metric sample count");
      if (sample.scope !== undefined && typeof sample.scope !== "string") throw new Error("Invalid metric sample scope");
      if (sample.note !== undefined && (typeof sample.note !== "string" || !sample.note.trim() || !/[A-Za-z]/.test(sample.note) || /\p{Script=Han}/u.test(sample.note))) throw new Error("Invalid or non-English metric sample note");
    }
    uniqueIds(benchmark.providers, "provider");
    if (benchmark.sourceMatches !== undefined) {
      if (!benchmark.sourceMatches || Object.keys(benchmark.sourceMatches).length !== benchmark.providers.length) throw new Error("Invalid source match population");
      for (const provider of benchmark.providers) {
        const match = benchmark.sourceMatches[provider.id];
        const counts = match && [match.original, match.equivalent, match.replica, match.missing];
        if (!Array.isArray(counts) || counts.length !== 4 || counts.some(value => !Number.isInteger(value) || value < 0) || counts.reduce((a, b) => a + b, 0) !== benchmark.taskCount) throw new Error("Invalid source match population");
      }
    }
    for (const provider of benchmark.providers) {
      if (![provider.name, provider.description, provider.mode].every(value => typeof value === "string" && value.trim()) || !record(provider.scores)) throw new Error("Missing or invalid method configuration or scores");
      for (const field of ["counts", "confidenceIntervals", "categoryPassed"]) {
        if (provider[field] !== undefined && !record(provider[field])) throw new Error(`Invalid method ${field} mapping`);
      }
      if (!httpsUrl(catalog.providerUrls?.[provider.id])) throw new Error(`Missing or invalid provider project URL: ${provider.id}`);
      if ("color" in provider || "categories" in provider) throw new Error("Unexpected provider presentation field in result file");
      if (Object.keys(provider.scores).some(id => !definition.metrics.some(metric => metric.id === id))) throw new Error("Unknown metric score reference");
      for (const metric of definition.metrics) {
        const value = provider.scores[metric.id];
        const maximum = metricMaximum(metric);
        const minimum = metric.signed ? -maximum : 0;
        if (value !== null && (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum)) {
          throw new Error("Invalid or fabricated metric value");
        }
        if (metric.unit === "count" && value !== null && (benchmark.taskCount === null || !Number.isInteger(value) || value > benchmark.taskCount)) throw new Error("Invalid metric count");
      }
      for (const [id, detail] of Object.entries(provider.counts ?? {})) {
        const metric = definition.metrics.find(item => item.id === id);
        if (!metric || !["percent", "count"].includes(metric.unit) || !detail ||
          !Number.isInteger(detail.count) || !Number.isInteger(detail.total) || detail.count < 0 ||
          detail.total < 1 || detail.count > detail.total || benchmark.taskCount === null || detail.total > benchmark.taskCount) throw new Error("Invalid count breakdown");
        const value = metric.unit === "count" ? detail.count : Number((detail.count / detail.total * 100).toFixed(metric.decimals ?? 1));
        if (provider.scores[id] !== value || (benchmark.metricSamples?.[id]?.sampleCount != null && benchmark.metricSamples[id].sampleCount !== detail.total)) throw new Error("Inconsistent count breakdown");
      }
      for (const [id, interval] of Object.entries(provider.confidenceIntervals ?? {})) {
        const score = provider.scores[id];
        const metric = definition.metrics.find(item => item.id === id);
        const maximum = metricMaximum(metric);
        if (!metric || score == null || !interval || ![interval.lower, interval.upper, interval.level].every(Number.isFinite) ||
          interval.lower > score || interval.upper < score || (!metric.signed && interval.lower < 0) || interval.upper > maximum || interval.level <= 0 || interval.level >= 1) throw new Error("Invalid confidence interval");
      }
      if (provider.pricing !== undefined) {
        const pricing = provider.pricing;
        const disclosed = pricing && [pricing.min, pricing.max].every(value => typeof value === "number" && Number.isFinite(value) && value >= 0);
        if (!pricing || ((pricing.min !== null || pricing.max !== null) && (!disclosed || pricing.min > pricing.max)) ||
          typeof pricing.description !== "string" || !pricing.description.trim() || /\p{Script=Han}/u.test(pricing.description) ||
          (pricing.approximate !== undefined && typeof pricing.approximate !== "boolean") ||
          (pricing.softwareCost !== undefined && (typeof pricing.softwareCost !== "number" || !Number.isFinite(pricing.softwareCost) || pricing.softwareCost < 0))) throw new Error("Invalid pricing range or description");
      }
      if (provider.passed !== null && (benchmark.taskCount === null || !Number.isInteger(provider.passed) || provider.passed < 0 || provider.passed > benchmark.taskCount)) {
        throw new Error("Invalid passed count");
      }
      for (const [id, value] of Object.entries(provider.categoryPassed ?? {})) {
        const category = categories.find(item => item.id === id);
        if (!category || !Number.isInteger(value) || value < 0 || value > totals[id]) throw new Error("Invalid category pass count");
      }
      if (categories.some(category => !Number.isInteger(provider.categoryPassed?.[category.id]))) throw new Error("Missing category pass count");
      if (categories.length && provider.passed !== null && categories.reduce((sum, category) => sum + provider.categoryPassed[category.id], 0) !== provider.passed) throw new Error("Category pass counts do not match the passed count");
    }
  }
}

// Archived editions can contain multiple builds of the same method. Only a new
// submission or the current edition must be unambiguous in the overview.
export function validateInstances(benchmark,catalog) {
  const seen=new Set();
  for (const provider of benchmark.providers) {
    const method=catalog.methods.find(item=>item.providerIds.includes(provider.id));
    if (!method) throw new Error("Missing method identity: "+provider.id);
    if (seen.has(method.id)) throw new Error("Duplicate method instance in one edition: "+method.id);
    seen.add(method.id);
  }
}

// Mode also records settings such as layout and solver choice. Only a declared
// deployment is evidence of a conflict. Other settings never establish identity.
export function validateDeployments(reports,catalog) {
  const methods = new Map(catalog.methods.flatMap(method=>method.providerIds.map(id=>[id,method])));
  const modes = new Map();
  for (const report of reports) for (const provider of report.benchmarks[0].providers) {
    const {productId:id, tags} = methods.get(provider.id);
    const mode = tagsForMethod(provider.mode, tags).find(tag => methodTags[tag].group === "deployment");
    if (!mode) continue;
    if (modes.has(id) && modes.get(id)!==mode) throw new Error("Conflicting deployments for product: "+id);
    modes.set(id,mode);
  }
}

export async function discoverResults(inputRoot, catalog) {
  const files = [];
  const ids = new Set();
  for (const directory of (await readdir(inputRoot)).filter(name => !name.startsWith(".")).sort()) {
    const folder = path.join(inputRoot, directory);
    const stat = await lstat(folder);
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Results must be stored in benchmark directories, without an index or symbolic links");
    if (!catalog.benchmarks.some(benchmark => benchmark.id === directory)) throw new Error(`Unknown benchmark directory: ${directory}`);
    for (const name of (await readdir(folder)).filter(name => !name.startsWith(".")).sort()) {
      const input = path.join(folder, name);
      const info = await lstat(input);
      if (info.isSymbolicLink() || !info.isFile()) throw new Error("Result reports must be direct files, not nested directories or symbolic links");
      const entry = parseReportFile(directory, name);
      const report = JSON.parse(await readFile(input, "utf8"));
      validateSnapshot(report, entry, catalog);
      const identity = `${directory}-${canonicalVersion(report.version)}`;
      if (ids.has(identity)) throw new Error("Duplicate result id or equivalent version");
      ids.add(identity);
      files.push({ file: `${directory}/${name}`, report });
    }
  }
  validateDeployments(files.map(file=>file.report),catalog);
  const latest=new Map();
  for (const {report} of files) {
    const id=report.benchmarks[0].id;
    if (!latest.has(id) || compareVersions(report.version,latest.get(id).version)>0) latest.set(id,report);
  }
  for (const report of latest.values()) validateInstances(report.benchmarks[0],catalog);
  return files;
}

export function releaseFingerprint(files, sourceRoot = root) {
  return sourceFingerprint(sourceRoot, files, ["scripts/prepare-data.mjs", ...files.map(file => `results/${file.file}`)]);
}

export function validateEvaluationSources(evaluations, files) {
  if (!record(evaluations)) throw new Error("Invalid evaluation sources");
  for (const [resultId, sources] of Object.entries(evaluations)) {
    const report = files.find(file => file.report.id === resultId)?.report;
    if (!report || !record(sources)) throw new Error("Unknown evaluation result");
    const providerIds = new Set(report.benchmarks.flatMap(benchmark => benchmark.providers.map(provider => provider.id)));
    for (const [providerId, source] of Object.entries(sources)) {
      if (!providerIds.has(providerId) || !record(source) || !['author', 'blog', 'paper', 'repository', 'model-card', 'archive'].includes(source.origin)
        || ![source.publisher].every(value => typeof value === 'string' && value.trim() && !/[\u3400-\u9fff]/.test(value))
        || !Array.isArray(source.links) || !source.links.length || source.links.some(link => !record(link) || typeof link.label !== 'string' || !link.label.trim() || !publicEvidenceUrl(link.url))) throw new Error("Invalid evaluation source");
    }
  }
}

export function validateDatasetProfiles(profiles, files) {
  const results = new Map(files.map(({report}) => [report.id, report.benchmarks[0]]));
  if (!record(profiles)) throw new Error("Invalid dataset profiles");
  for (const [edition, profile] of Object.entries(profiles)) {
    const b = results.get(edition);
    if (!b || !record(profile) || b.id !== profile.benchmark || b.taskCount !== profile.taskCount ||
        !Array.isArray(profile.groups) || !profile.groups.length) throw new Error("Invalid dataset edition " + edition);
    const titles = new Set();
    for (const group of profile.groups) {
      if (!record(group)) throw new Error("Invalid dataset group " + edition);
      const {title, source, rows, total, overlap = false} = group;
      if (!publicEvidenceUrl(source) || typeof title !== "string" || !title.trim() || titles.has(title) ||
          !Array.isArray(rows) || !rows.length || typeof overlap !== "boolean") throw new Error("Invalid dataset group " + edition);
      titles.add(title);
      const labels = new Set();
      let sum = 0;
      for (const row of rows) {
        if (!Array.isArray(row) || row.length !== 2) throw new Error("Invalid dataset count " + edition);
        const [label, n] = row;
        if (typeof label !== "string" || !label.trim() || labels.has(label) || !Number.isSafeInteger(n) ||
            n < 0 || n > total) throw new Error("Invalid dataset count " + edition);
        labels.add(label);
        sum += n;
      }
      if (total !== undefined && (!Number.isSafeInteger(total) || total <= 0 || (!overlap && sum !== total))) {
        throw new Error("Invalid dataset total " + edition);
      }
    }
  }
}

// Only public identities go in metadata. Match the exact source ID by digest.
const fingerprint = value => createHash("sha256").update(value).digest("hex");

export function publicResults(catalog, files, { identities, editions }) {
  const aliases = new Map();
  for (const [id, {providerSha256, name}] of Object.entries(identities)) {
    const method = catalog.methods.find(item => fingerprint(item.id) === providerSha256);
    if (!method) {
      const current = catalog.methods.find(item => item.id === id);
      if (current?.productId === id && current.name === name && catalog.productNames[id] === name &&
          current.providerIds.length === 1 && current.providerIds[0] === id) continue;
    }
    if (!method || method.providerIds.length !== 1 || method.providerIds[0] !== method.id ||
        Object.hasOwn(catalog.providerUrls, id) || Object.hasOwn(catalog.productNames, id)) {
      throw new Error("Public identity does not match a unique source method");
    }
    aliases.set(method.id, {id, name});
    catalog.providerUrls[id] = catalog.providerUrls[method.id];
    delete catalog.providerUrls[method.id];
    delete catalog.productNames[method.productId];
    catalog.productNames[id] = name;
    Object.assign(method, { id, productId: id, name, providerIds: [id] });
  }
  validateCatalog(catalog);
  const byEdition = new Map();
  for (const {report} of files) {
    const bench = report.benchmarks[0];
    for (const row of bench.providers) {
      const identity = aliases.get(row.id);
      if (identity) Object.assign(row, identity);
    }
    byEdition.set(report.id, report);
  }
  // Descriptions and notes belong to a single measured edition, even for reused IDs.
  for (const [resultId, changes] of Object.entries(editions)) {
    const report = byEdition.get(resultId);
    if (!report) throw new Error("Unknown public display edition: " + resultId);
    const bench = report.benchmarks[0];
    for (const [id, entry] of Object.entries(changes)) {
      const row = bench.providers.find(item => item.id === id);
      if (row && aliases.size === 0) {
        // Once sources use public identities, later reviewed wording is authoritative.
        if (fingerprint(row.description) === entry.descriptionSha256 ||
            (entry.note && bench.notes.some(note => fingerprint(note) === entry.note.sha256)))
          throw new Error("Public display source mismatch: " + resultId + "/" + id);
        continue;
      }
      if (!row || fingerprint(row.description) !== entry.descriptionSha256)
        throw new Error("Public display source mismatch: " + resultId + "/" + id);
      const zh = report.translations.zh;
      function replace(original, copy) {
        if (!copy.en?.trim() || !copy.zh?.trim()) throw new Error("Missing public translation");
        delete zh[original];
        zh[copy.en] = copy.zh;
        return copy.en;
      }
      row.description = replace(row.description, entry);
      if (entry.note) {
        const index = bench.notes.findIndex(note => fingerprint(note) === entry.note.sha256);
        if (index < 0) throw new Error("Public note source mismatch: " + resultId);
        bench.notes[index] = replace(bench.notes[index], entry.note);
      }
    }
  }
  for (const {report, file} of files) validateSnapshot(report, parseReportFile(...file.split("/")), catalog);
}

function demoTask(bench) {
  if (bench.demoTaskId !== undefined && (typeof bench.demoTaskId !== "string" ||
      !bench.demoTaskId.trim() || bench.example)) throw new Error("Invalid or competing demo task for " + bench.id);
  return bench.example?.taskId ?? bench.demoTaskId;
}

// Ordinary source links and earlier paired teaching clips never count as a participant's demo.
export function checkDemos(catalog, files, evaluations) {
  const missing = [];
  const latest = new Map();
  for (const {report} of files) {
    const [result] = report.benchmarks;
    const previous = latest.get(result.id);
    if (!previous || compareVersions(report.version,previous.version)>0) latest.set(result.id,report);
  }
  for (const {report} of files) {
    const [result] = report.benchmarks;
    const task = demoTask(catalog.benchmarks.find(bench=>bench.id===result.id));
    const absent = [];
    for (const {id} of result.providers) {
      const demos = evaluations?.[report.id]?.[id]?.links.filter(link=>link.demo !== undefined) ?? [];
      if (!demos.length) {
        absent.push(id);
        continue;
      }
      const [{url,demo}] = demos;
      if (demos.length !== 1 || !task || !record(demo) || demo.taskId !== task ||
          demo.version !== report.version || !["measured","replay"].includes(demo.kind) ||
          !publicEvidenceUrl(url) || new URL(url).search)
        throw new Error(`Invalid demo for ${report.id}/${id}. Use task ${task ?? "(none designated)"} and version ${report.version}, or omit the demo.`);
    }
    if (task && absent.length && latest.get(result.id) === report)
      missing.push(`${result.id}/${task}: ${absent.join(", ")}`);
  }
  return missing;
}

// The two archived tables share a one-task baseline. Keep the original
// evidence in Git and publish only measurements independent of that row.
export function publishHeadlessHistory(catalog, files) {
  const retired = "headless-1-1-4-off";
  const info = catalog.benchmarks.find(b => b.id === "lexbench-headless-372");
  catalog.methods = catalog.methods.filter(method => method.id !== retired);
  delete catalog.providerUrls[retired];
  for (const def of info.definitions) {
    if (!["standard", "cpu-resources"].includes(def.id)) continue;
    delete def.rankable;
    for (const metric of def.metrics.filter(m => m.id.endsWith("Delta"))) {
      delete catalog.translations.zh[metric.description];
    }
    def.metrics = def.metrics.filter(m => !m.id.endsWith("Delta"));
  }
  validateCatalog(catalog);
  for (const {report, file} of files) {
    const bench = report.benchmarks[0];
    if (bench.id !== info.id) continue;
    if (["v1", "v2.0.0"].includes(report.version)) {
      const baseline = bench.providers.find(row => row.id === retired);
      bench.providers = bench.providers.filter(row => row.id !== retired);
      if (bench.providers.length !== 6 || bench.providers.some(row => row.samples.tasks !== 372))
        throw new Error("Expected six complete Headless runs in " + report.id);
      for (const row of bench.providers) {
        for (const key of Object.keys(row.scores)) if (key.endsWith("Delta")) delete row.scores[key];
      }
      for (const translations of Object.values(report.translations)) {
        for (const text of [...bench.notes, baseline.description, baseline.passedDerivation]) delete translations[text];
      }
      bench.notes = [];
      if (report.version === "v1") {
        delete report.translations.zh[report.datasetDifference];
        report.datasetDifference = "Six configurations each ran the historical 372-task subset, with three samples per task.";
        report.translations.zh[report.datasetDifference] = "六种配置各实测 372 题，每题采样三次。";
        report.source.scope = "Historical 372-task subset. Only aggregate measurements are available.";
      }
      report.evidence[0].text = "六种配置的通过数、成功率、内存和时间均取自原始汇总表。";
    }
    validateSnapshot(report, parseReportFile(...file.split("/")), catalog);
  }
}

export async function prepareData({ write = true } = {}) {
  const catalogBytes = await readFile(catalogPath);
  const catalog = JSON.parse(catalogBytes);
  validateCatalog(catalog);
  const files = await discoverResults(resultRoot, catalog);
  validateDatasetProfiles(JSON.parse(await readFile(path.join(root, "benchmarks/dataset-profiles.json"), "utf8")), files);
  const metadata = JSON.parse(await readFile(path.join(root, "reports/metadata.json"), "utf8"));
  validateEvaluationSources(metadata.evaluations, files);
  const missing = checkDemos(catalog, files, metadata.evaluations);
  if (write && missing.length) console.warn("Optional same-task demos missing (refresh on updates):\n" + missing.join("\n"));
  publicResults(catalog, files, metadata.publicDisplay);
  publishHeadlessHistory(catalog, files);
  const release = await releaseFingerprint(files);
  if (write) {
    const builtAt = new Date().toISOString();
    await mkdir(path.join(root, "web/public"), { recursive: true });
    await writeFile(path.join(root, "web/public/release.json"), JSON.stringify({ release, builtAt }) + "\n");
    await writeFile(path.join(root, "web/lib/release.generated.ts"), `// Generated by prepare:data.\nexport const RELEASE = "${release}";\nexport const BUILT_AT = "${builtAt}";\n`);
    await rm(outputRoot, { recursive: true, force: true });
    await mkdir(outputRoot, { recursive: true });
    await mkdir(path.join(root, "web/public/benchmarks"), { recursive: true });
    await writeFile(path.join(root, "web/public/benchmarks/catalog.json"), JSON.stringify(catalog) + "\n");
    await writeFile(path.join(outputRoot, "reports.json"), JSON.stringify(files) + "\n");
    const bundles = path.join(root, "web/public/bundles");
    await rm(bundles, { recursive: true, force: true });
    await mkdir(path.join(bundles, release), { recursive: true });
    await mkdir(path.join(outputRoot, "tracks"), { recursive: true });
    for (const track of catalog.tracks.filter(track => !track.url)) {
      if (!/^[a-z0-9-]+$/.test(track.id)) throw new Error("Invalid track ID");
      const benchmarks = catalog.benchmarks.filter(item => item.trackId === track.id);
      const definitions = Object.fromEntries(benchmarks.map(item => [item.id, item.definitions]));
      const reports = files.filter(file => Object.hasOwn(definitions, file.report.benchmarks[0].id));
      const { methods, productNames, providerUrls, pricingSources } = catalog;
      const bundle = { release, definitions, reports, methods, productNames, providerUrls, pricingSources };
      const bytes = JSON.stringify(bundle);
      await writeFile(path.join(bundles, release, track.id + ".json"), bytes);
      // Keep the original, uncached URLs available to clients from earlier releases.
      await writeFile(path.join(outputRoot, "tracks", track.id + ".json"), bytes);
    }
    for (const file of files) {
      const target = path.join(outputRoot, file.file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, JSON.stringify(file.report) + "\n");
    }
  }
  return { files: files.length, benchmarks: new Set(files.flatMap(item => item.report.benchmarks.map(benchmark => benchmark.id))).size };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--demos") {
    const {benchmarks} = JSON.parse(await readFile(catalogPath, "utf8"));
    for (const bench of benchmarks) console.log(bench.id, demoTask(bench) ?? "(no designated task)");
  } else {
    const summary = await prepareData();
    console.log(`Prepared ${summary.files} result versions with ${summary.benchmarks} benchmark views.`);
  }
}
