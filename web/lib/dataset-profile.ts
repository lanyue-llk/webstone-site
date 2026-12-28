import metadata from "../../benchmarks/dataset-profiles.json" with { type: "json" };
import type { Benchmark } from "./results.ts";

type Row = [label: string, count: number];
export type Breakdown = { title: string; rows: Row[]; total?: number; source?: string };

// prepare:data validates JSON row tuples before the site is built.
const profiles = metadata as unknown as Record<string, {benchmark: string; taskCount: number; groups: Breakdown[]}>;

export function datasetProfile(b: Benchmark, edition: string): Breakdown[] {
  const groups: Breakdown[] = [];
  const add = (title: string, rows: Row[], total?: number, source?: string) => {
    if (rows.length) groups.push({title, rows, total, source});
  };
  const samples = b.metricSamples ?? {};
  const count = b.taskCount;
  if (b.categories.length && count) {
    add("Task categories", b.categories.map(c => [c.name, c.total]), count);
  } else if (b.trackId === "captcha" && count) {
    const fixtures: Row[] = [];
    for (const metric of b.metrics) {
      const n = samples[metric.id]?.sampleCount;
      if (n && metric.unit === "percent") fixtures.push([metric.label,n]);
    }
    add("Sessions per fixture", fixtures, count);
  } else if (b.id === "webmainbench" && count) {
    const rows: Row[] = [];
    for (const metric of b.metrics) {
      const n = samples[metric.id]?.sampleCount;
      if (n && !["ms","seconds"].includes(metric.unit)) rows.push([metric.label,n]);
    }
    add("Pages scored by metric · groups overlap", rows, count);
  }
  // Both editions use the same 434 pages from Web Extract v1.2.0.
  const profile = profiles[edition === "lexbench-web-extract-v1.1.0" ? "lexbench-web-extract-v1.0.0" : edition];
  if (profile?.benchmark === b.id && profile.taskCount === count) groups.push(...profile.groups);
  const calls = samples.responseTime;
  if (calls?.scope === "all-search-calls" && calls.sampleCount) {
    add("Timing across both question sets", [["Search calls",calls.sampleCount]]);
  }
  if (!groups.length) {
    const rows: Row[] = b.metrics.flatMap(m => {
      const measured=b.providers.filter(p=>typeof p.scores[m.id]==="number").length;
      return measured ? [[m.label,measured] as Row] : [];
    });
    add("Methods reporting each metric",rows,b.providerCount);
  }
  return groups;
}
