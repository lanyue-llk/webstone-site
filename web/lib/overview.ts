import reportMetadata from "../../reports/metadata.json";
import type { Language } from "./i18n.ts";
import type { BenchmarkInfo, Catalog, Snapshot } from "./results.ts";

export const DATASETS_URL = "https://huggingface.co/datasets?author=Lexmount";

export const WEBSTONE_REPOSITORY_URL = "https://github.com/lexmount/webstone";
export const FEEDBACK_URL = "https://github.com/lexmount/webstone-site/issues";
export const EVALUATION_URL = WEBSTONE_REPOSITORY_URL + "#for-agents";
export const EVALUATION_SKILL = "https://github.com/lexmount/webstone/blob/main/.agents/skills/webstone/SKILL.md";

export const SUBMISSION_URL = "https://github.com/lexmount/webstone-site#for-agents";
export const SUBMISSION_SKILL = "https://github.com/lexmount/webstone-site/blob/main/.agents/skills/submit-webstone-result/SKILL.md";

export function trackHref(id: string) {
  return `/?${new URLSearchParams({track: id})}`;
}

export function benchmarkHref(id: string) {
  return `/?${new URLSearchParams({ benchmark: id })}`;
}

export function navigationGroups(catalog: Catalog) {
  const groups = catalog.navigationGroups ?? [{ id: "tracks", name: "Tracks", description: "" }];
  return groups.map(group => ({
    ...group,
    upcoming: group.upcoming ?? [],
    tracks: catalog.tracks.filter(track => !catalog.navigationGroups || track.groupId === group.id).map(track => ({
      ...track, benchmarks: catalog.benchmarks.filter(benchmark => benchmark.trackId === track.id),
    })),
  }));
}

export function outputLayers(benchmarks: BenchmarkInfo[]) {
  return [...new Set(benchmarks.flatMap(bench=>bench.outputLayer ? [bench.outputLayer] : []))].sort();
}

export function benchmarkTabs(benchmarks: BenchmarkInfo[]) {
  return benchmarks.filter((bench,index)=>!bench.searchGroup ||
    benchmarks.findIndex(item=>item.searchGroup===bench.searchGroup)===index);
}

export function trackOverview(catalog: Catalog) {
  return navigationGroups(catalog).flatMap(group => group.tracks.filter(track => !track.url).map(track => ({
    ...track, groupName: group.name, views: track.benchmarks,
    benchmarks: benchmarkTabs(track.benchmarks),
  })));
}

type ReportMetadata = {
  publishedAt: string;
  title: string;
  summary: string;
  benchmarkIds: string[];
  official?: boolean;
  blog?: boolean;
  bilingual?: boolean;
  resultId?: string;
  providerIds?: string[];
  versionReport?: boolean;
  urls?: Partial<Record<Language, string>>;
  originalLanguage?: string;
};
const reports: Record<string, ReportMetadata> = reportMetadata.reports;

export function reportDestination(metadata: Pick<ReportMetadata, "urls" | "originalLanguage" | "bilingual">, fallback: string, language: Language) {
  const available = metadata.urls?.[language];
  if (available) return { href: available, language };
  const originalLanguage = metadata.originalLanguage;
  if (originalLanguage === "en" || originalLanguage === "zh") {
    return { href: metadata.urls?.[originalLanguage] ?? fallback, language: metadata.bilingual ? language : originalLanguage };
  }
  return { href: fallback, language: undefined };
}

export type ReportReference = Pick<Snapshot, "id"> & {
  benchmarks: Pick<Snapshot["benchmarks"][number], "reportUrl">[];
};

type Article = ReturnType<typeof evaluationReports>[number];

export function reportCards(articles: Article[]) {
  const cards: { article: Article; links: Article[] }[] = [];
  const destinations = new Set<string>();
  const scopes = new Map<string, Article[]>();
  for (const article of articles) {
    if (destinations.has(article.href)) continue;
    destinations.add(article.href);
    const heading = article.title.split(" · ").slice(0, -1).join(" · ");
    const key = JSON.stringify([article.track.id, article.benchmarks.map(b => b.id).sort(), article.date, article.official, heading]);
    const pair = scopes.get(key);
    if (pair && !article.blog && !pair.some(link => link.title === article.title)) {
      pair.push(article);
    } else {
      const links = [article];
      cards.push({ article, links });
      if (heading && !article.blog) scopes.set(key, links);
    }
  }
  return cards;
}

export function methodReports(resultId: string, providerId: string, language: Language, registry = reports) {
  return Object.entries(registry).flatMap(([id, report]) => {
    if (report.blog || (report.resultId ?? id) !== resultId || (report.providerIds && !report.providerIds.includes(providerId))) return [];
    const destination = reportDestination(report, "", language);
    return destination.href ? [{id, title: report.title, publishedAt: report.publishedAt, ...destination}] : [];
  }).sort((a,b) => b.publishedAt.localeCompare(a.publishedAt));
}

export function evaluationReports(catalog: Catalog, snapshots: ReportReference[], current?: BenchmarkInfo, language: Language = "en") {
  const benches = trackOverview(catalog).flatMap(track => track.benchmarks);
  const base = current?.searchGroup
    ? benches.find(bench => bench.trackId === current.trackId && bench.searchGroup === current.searchGroup)
    : current;

  return Object.entries(reports).flatMap(([source, { blog = false, bilingual = false, resultId = source, official = false, publishedAt, title, summary, benchmarkIds, versionReport, urls, originalLanguage }]) => {
    if (current && (!base || !benchmarkIds.includes(base.id))) return [];
    const snapshot = snapshots.find(item => item.id === resultId);
    const benchmarks = benches.filter(bench => benchmarkIds.includes(bench.id));
    const date = publishedAt.slice(0, 10);
    const href = versionReport ? snapshot?.benchmarks[0]?.reportUrl : benchmarks[0]?.reportUrl;
    if ((!blog && !snapshot) || !date || !benchmarks.length) return [];
    const destination = reportDestination({ urls, originalLanguage, bilingual }, href ?? "", language);
    const track = catalog.tracks.find(item => item.id === benchmarks[0].trackId);
    const groupLabel = track && catalog.tracks.some(other=>other.id!==track.id && other.name===track.name)
      ? catalog.navigationGroups?.find(group=>group.id===track.groupId)?.name : undefined;
    const trackLanding = track && benches.find(bench => bench.trackId === track.id);
    return track && trackLanding ? [{ source, blog, bilingual: bilingual || !!(urls?.en && urls.zh), official, groupLabel, title, summary, date, publishedAt, href: destination.href, language: destination.language, benchmarks, track, trackLanding }] : [];
  }).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}
