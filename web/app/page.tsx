import { readFileSync } from "node:fs";
import { RELEASE } from "../lib/release.generated";
import type { Catalog, ReportFile } from "../lib/results";
import metadata from "../../reports/metadata.json";
import { currentMethodCount } from "../lib/methods";
import Dashboard from "../components/dashboard";

// Export a navigable home page without shipping scores or past editions in HTML.
export default function Page() {
  const source: Catalog = JSON.parse(readFileSync("public/benchmarks/catalog.json", "utf8"));
  const files: ReportFile[] = JSON.parse(readFileSync("public/results/reports.json", "utf8"));
  const catalog: Catalog = {
    schemaVersion: source.schemaVersion, tracks: source.tracks, navigationGroups: source.navigationGroups,
    translations: source.translations, methods: [], productNames: {}, providerUrls: {},
    benchmarks: source.benchmarks.map(bench => ({...bench, definitions: []})),
  };
  const listed = new Set(Object.entries(metadata.reports).map(([id, item]) => "resultId" in item ? item.resultId : id));
  const reports = files.filter(({report})=>listed.has(report.id)).map(({report}) => ({
    id: report.id, benchmarks: report.benchmarks.map(({reportUrl}) => ({reportUrl})),
  }));
  const routes = {
    tracks: source.tracks.filter(track=>track.overview).map(track=>track.id),
    benchmarks: Object.fromEntries(source.benchmarks.map(item=>[item.id,item.trackId])),
  };
  return <>
    <script dangerouslySetInnerHTML={{__html: `{
      const params = new URLSearchParams(location.search);
      if (params.get("track") || params.get("benchmark")) {
        document.documentElement.dataset.results = "";
        const routes = ${JSON.stringify(routes).replace(/</g,"\\u003c")};
        const target = params.get("track");
        const id = routes.tracks.includes(target) ? target : routes.benchmarks[params.get("benchmark")];
        if (typeof id === "string") {
          const link = document.createElement("link");
          link.rel = "preload";
          link.as = "fetch";
          link.fetchPriority = "high";
          link.crossOrigin = "anonymous";
          link.href = "/bundles/${RELEASE}/" + id + ".json";
          document.head.append(link);
        }
      }
    }`}} />
    <Dashboard home={{catalog,reports,methodCount:currentMethodCount(source,files.map(file=>file.report))}} />
  </>;
}
