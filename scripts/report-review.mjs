// Shared by the Webstone and LiveStage submission checks. Each site validates
// its own evidence and supplies publications keyed by stable edition ID.
import { isDeepStrictEqual } from "node:util";

const text = value => typeof value === "string" && value.trim().length > 0;

function evidence(catalog) {
  if (!Array.isArray(catalog?.benchmarks)) throw new Error("Invalid catalog benchmarks.");
  const rows = new Map();
  for (const bench of catalog.benchmarks) {
    if (!text(bench?.id) || rows.has(bench.id)) throw new Error("Invalid catalog benchmark ID.");
    rows.set(bench.id, [bench.reportUrl, bench.example?.recording?.reportUrl]);
  }
  return rows;
}

export function reportLinks(before, after) {
  const previous = evidence(before);
  const current = evidence(after);
  for (const [id, urls] of previous) {
    if (urls.some((url, i) => text(url) && !text(current.get(id)?.[i])))
      throw new Error("Preserve the published report and recording links for " + id);
  }
  const links = [];
  for (const [id, urls] of current) {
    if (urls.some((url, i) => text(url) && url !== previous.get(id)?.[i])) links.push("benchmark/" + id);
  }
  return links;
}

function validateRegistry(entries) {
  if (!entries || typeof entries !== "object" || Array.isArray(entries)) throw new Error("Invalid publication registry.");
  for (const [id, report] of Object.entries(entries)) {
    if (!Array.isArray(report?.benchmarkIds) || !report.benchmarkIds.length || !report.benchmarkIds.every(text) ||
        !report.urls || typeof report.urls !== "object" || Array.isArray(report.urls) ||
        !Object.keys(report.urls).length || !Object.values(report.urls).every(text))
      throw new Error("Invalid publication: " + id);
  }
}

export function reviewPublications(before, after, body, {
  group = id => id, parse = JSON.parse, retired = [], links = []
} = {}) {
  validateRegistry(before);
  validateRegistry(after);
  if (!links.length && isDeepStrictEqual(before, after)) return;
  const reviews = new Map();
  for (const line of body.split(/\r?\n/)) {
    if (!line.startsWith("Report review:")) continue;
    const review = parse(line.slice("Report review:".length));
    if (!text(review?.id) || reviews.has(review.id)) throw new Error("Use one Report review per publication ID.");
    reviews.set(review.id, review);
  }

  // CI checks completeness. The independent reviewer verifies the user's
  // publication request and comparisons against the actual reports.
  const missing = [];
  function requireDecision(id, action, related = []) {
    const review = reviews.get(id);
    const compared = review?.compared;
    if (review?.action !== action || !text(review.publicRequest) || !text(review.reason) ||
        !compared || typeof compared !== "object" || Array.isArray(compared) ||
        Object.keys(compared).length !== related.length ||
        related.some(other => !Object.hasOwn(compared, other) || !text(compared[other])))
      missing.push(`Report review: ${id} requires ${action}, publicRequest, a reason and comparisons with [${related.join(", ")}].`);
  }
  for (const id of links) requireDecision(id, "link");
  for (const [id, old] of Object.entries(before)) {
    if (!Object.hasOwn(after, id) && retired.includes(id)) {
      requireDecision(id, "retire");
      continue;
    }
    const next = after[id];
    if (!Object.hasOwn(after, id) || !next || (old.official && !next.official) ||
        next.publishedAt !== old.publishedAt || next.originalLanguage !== old.originalLanguage ||
        !!next.versionReport !== !!old.versionReport || !Array.isArray(next.benchmarkIds) ||
        old.benchmarkIds.some(key => !next.benchmarkIds.includes(key)) ||
        Object.entries(old.urls).some(([lang,url]) => next.urls?.[lang] !== url))
      throw new Error(`Preserve official status, date, benchmarks and language links for ${id}. Add a separate edition for new measurements.`);
  }

  const coverage = new Map();
  const destinations = new Map();
  for (const [id, report] of Object.entries(after)) {
    if ((!Object.hasOwn(before,id) && report.official !== true) ||
        (report.official !== undefined && typeof report.official !== "boolean"))
      throw new Error(`Only official reports may be published: ${id}.`);
    coverage.set(id, new Set(report.benchmarkIds.map(group)));
    for (const url of Object.values(report.urls)) {
      const key = new URL(url, "https://local.invalid").href;
      if (destinations.has(key) && destinations.get(key) !== id)
        throw new Error(`Duplicate destination for ${id} and ${destinations.get(key)}. Reuse the existing report.`);
      destinations.set(key, id);
    }
  }
  for (const [id, keys] of coverage) {
    if (isDeepStrictEqual(before[id],after[id])) continue;
    const promote = after[id].official && !before[id]?.official;
    const action = !Object.hasOwn(before,id) ? "add" : promote ? "promote" : "update";
    const expanded = action === "add" || after[id].benchmarkIds.length > before[id].benchmarkIds.length ||
      promote || after[id].evidenceSha256 !== before[id].evidenceSha256;
    const related = expanded ? [...coverage].filter(([other, set]) =>
      other !== id && [...keys].some(key => set.has(key))).map(([other]) => other) : [];
    requireDecision(id, action, related);
  }
  if (missing.length) throw new Error(missing.join("\n"));
}
