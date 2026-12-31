"use client";
import { currentMethodCount } from "../lib/methods";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowDownToLine, ArrowRight, ArrowUpRight, BookOpenText, ChevronUp, CircleDashed, Layers3, Menu } from "lucide-react";
import { rankableMetric, canonicalVersion, compareVersions, benchmarkEntries, bestValueLabel, formatMeasurement, formatPricing, latestEntry, reportEntries, resolveBenchmark, selectEntry, type Catalog, type Entry, type Metric, type Provider, type ReportFile, type Snapshot } from "../lib/results";
import DisclosureMenu from "./disclosure-menu";
import DatasetStats from "./dataset-stats";
import ExampleDialog from "./example-dialog";
import InfoTooltip from "./info-tooltip";
import Insights from "./insights";
import LayerControl from "./layer-control";
import {radarAxes} from "../lib/radar";
import {chartable, comparisonColumns} from "../lib/track-comparison";
import TrackResults from "./track-results";
import MethodDetails from "./method-details";
import MethodCell from "./method-label";
import { DemoLinks, EvaluationOrigin } from "./evaluation-source";
import ResultsTable, {type TableColumn} from "./results-table";
import ReleaseCheck from "./release-check";
import Analytics from "./analytics";
import { RELEASE, BUILT_AT } from "../lib/release.generated";
import { translator } from "../lib/i18n";
import { useLanguage } from "../lib/use-language";
import { evaluationScopeCopy, isMainContent, resultVersionLabel, taskSetLink } from "../lib/result-copy";
import { decisionMetrics, hasPricingInformation } from "../lib/comparisons";

import Home, { EvaluationReports, TRACK_ICONS } from "./home";
import { type ReportReference, benchmarkTabs, outputLayers, evaluationReports, benchmarkHref, trackHref, DATASETS_URL, WEBSTONE_REPOSITORY_URL, EVALUATION_URL, SUBMISSION_URL, FEEDBACK_URL, navigationGroups } from "../lib/overview";
type Selection = { benchmark: string; version: string; metric: string };

type HomeData = {methodCount:number; catalog: Catalog; reports: ReportReference[]};

function fetchBenchmark(track?: string) {
  if (track === "webfetch") return "lexbench-webfetch";
  if (track === "webfetch-api") return "lexbench-webfetch-api";
}

export default function Dashboard({home}: {home?: HomeData}) {
  const cache = useRef(new Map<string, {catalog: Catalog; files: ReportFile[]}>());
  const [destination, setDestination] = useState<URLSearchParams | null>(null);
  const [loading, setLoading] = useState(false);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [selection, setSelection] = useState<Selection>({ benchmark: "", version: "", metric: "" });
  const [overviewTrack,setOverviewTrack] = useState("");
  const [mainContent,setMainContent] = useState(false);
  const [overviewLayer,setOverviewLayer] = useState("L1");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const trigger = document.querySelector<HTMLButtonElement>(".mobile-menu");
    const desktop = window.matchMedia("(min-width: 761px)");
    const close = () => setMenuOpen(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.querySelector<HTMLElement>(".sidebar .brand")?.focus();
    desktop.addEventListener("change", close);
    window.addEventListener("keydown", onKey);
    return () => {
      desktop.removeEventListener("change", close);
      window.removeEventListener("keydown", onKey);
      trigger?.focus({ preventScroll: true });
    };
  }, [menuOpen]);
  const [language, chooseLanguage] = useLanguage();
  const [selectedProvider, setSelectedProvider] = useState<Provider | null>(null);
  const [showCategories, setShowCategories] = useState(true);
  const [showExample, setShowExample] = useState(false);
  const [moreMetrics, setMoreMetrics] = useState(false);

  const activeQuery = useRef<string | null>(null);
  function restoreLocation() {
    if (activeQuery.current === window.location.search) return;
    activeQuery.current = window.location.search;
    const params = new URLSearchParams(window.location.search);
    setEntries(null);
    setSnapshots([]);
    setCatalog(null);
    setOverviewTrack("");
    setSelection({benchmark:"",version:"",metric:""});
    setShowExample(false);
    setSelectedProvider(null);
    setMoreMetrics(false);
    setShowCategories(true);
    setMenuOpen(false);
    setError("");
    setLoading(Boolean(params.get("track") || params.get("benchmark")));
    setDestination(params);
  }

  useEffect(() => {
    window.addEventListener("popstate", restoreLocation);
    return () => window.removeEventListener("popstate", restoreLocation);
  }, []);

  useEffect(() => {
    let active = true;
    activeQuery.current = window.location.search;
    const params = new URLSearchParams(destination ?? window.location.search);
    if (home && !params.get("track") && !params.get("benchmark")) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    async function load() {
      try {
        const id = home?.catalog.tracks.find(item=>item.overview && item.id===params.get("track"))?.id
          ?? home?.catalog.benchmarks.find(item=>item.id===params.get("benchmark"))?.trackId;
        async function read(path: string, verifyRelease = false) {
          const url = verifyRelease ? path : path + "?release=" + RELEASE;
          async function request(target: string) {
            const response = await fetch(target, {signal:controller.signal});
            if (!response.ok) throw new Error("Unable to load result data.");
            return response.json();
          }
          try {
            const result = await request(url);
            if (!verifyRelease || result.release === RELEASE) return result;
          } catch (error) {
            // A dropped stream can leave a partial JSON body even after a 200.
            if (controller.signal.aborted || !(error instanceof TypeError || error instanceof SyntaxError)) throw error;
          }
          // A rollout mismatch and a transport failure share a single retry.
          return request(url + (verifyRelease ? "?" : "&") + "retry=" + Date.now());
        }
        let data = id && cache.current.get(id);
        if (!data && id && home) {
          const path = "/bundles/" + RELEASE + "/" + id + ".json";
          const {release, definitions, reports, ...registry} = await read(path, true);
          if (release !== RELEASE) throw new Error("Release changed");
          const benchmarks = home.catalog.benchmarks.map(item=>({...item, definitions: definitions[item.id] ?? []}));
          data = {catalog: {...home.catalog, ...registry, benchmarks}, files: reports};
          cache.current.set(id, data);
        }
        if (!data) {
          const [catalog, files] = await Promise.all([read("/benchmarks/catalog.json"), read("/results/reports.json")]);
          data = {catalog, files};
        }
        const {catalog: benchmarkCatalog, files} = data;
        const resultEntries = reportEntries(files);
        const records = files.map(item => item.report);
        if (!active) return;
        setCatalog(benchmarkCatalog);
        setEntries(resultEntries);
        setSnapshots(records);
        setLoading(false);
        const requestedTrack = benchmarkCatalog.tracks.find(track=>track.id===params.get('track')&&track.overview);
        if(requestedTrack) {
          const layers=outputLayers(benchmarkCatalog.benchmarks.filter(item=>item.trackId===requestedTrack.id));
          setOverviewTrack(requestedTrack.id);
          setMainContent(!!fetchBenchmark(requestedTrack.id) && params.get("scope") === "main");
          setOverviewLayer(layers.find(layer=>layer===params.get('layer')) ?? layers[0] ?? 'L1');
          return;
        }
        const candidate = params.get("benchmark");
        const benchmark = benchmarkCatalog.benchmarks.find(item => item.id === candidate)?.id ?? "";
        if (!benchmark) return;
        const requestedVersion = params.get("version");
        const selectedEntry = requestedVersion
          ? selectEntry(resultEntries, requestedVersion, benchmark)
          : latestEntry(resultEntries, benchmark);
        const version = selectedEntry ? canonicalVersion(selectedEntry.version) : requestedVersion ?? "";
        const selectedResult = records.find(record => record.id === selectedEntry?.id)?.benchmarks.find(item => item.id === benchmark);
        setMainContent(isMainContent(selectedResult?.definitionId));
        const selectedBenchmark = selectedResult ? resolveBenchmark(benchmarkCatalog, selectedResult) : null;
        const selectedMetric = (selectedBenchmark ? decisionMetrics(selectedBenchmark, true, selectedBenchmark.primaryMetric) : []).find(item => item.id === params.get("metric")) ?? selectedBenchmark?.metrics.find(item => item.id === selectedBenchmark.primaryMetric);
        setSelection({
          benchmark,
          version,
          metric: selectedMetric?.id ?? "passRate",
        });
        setDirection(selectedMetric?.direction ?? "desc");
        setMoreMetrics(Boolean(selectedBenchmark && selectedMetric && !selectedBenchmark.keyMetricIds?.includes(selectedMetric.id)));
      } catch {
        if (active) { setLoading(false); setError("Unable to load results. Please try again."); }
      }
    }
    load();
    return () => { active = false; controller.abort(); };
  }, [home, destination]);

  useEffect(() => {
    if (!entries) return;
    if (overviewTrack) {
      const params = new URLSearchParams({track:overviewTrack});
      if (fetchBenchmark(overviewTrack) && mainContent) params.set("scope","main");
      if(overviewLayer!=='L1')params.set('layer',overviewLayer);
      window.history.replaceState(null,'',`${window.location.pathname}?${params}`);
      activeQuery.current = window.location.search;
      return;
    }
    if (!selection.benchmark) return;
    const params = new URLSearchParams({ benchmark: selection.benchmark });
    if (selection.version) params.set("version", selection.version);
    params.set("metric", selection.metric);
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
    activeQuery.current = window.location.search;
  }, [selection, entries, overviewTrack, overviewLayer, mainContent]);

  const entry = entries ? selectEntry(entries, selection.version, selection.benchmark) : null;
  const snapshot = snapshots.find(item => item.id === entry?.id) ?? null;
  const navigation = catalog ?? home?.catalog;
  const showHome = home && !entries && !loading && !error;
  const t = translator(language, navigation, snapshot);
  const result = snapshot?.benchmarks.find(item => item.id === selection.benchmark);
  const benchmark = catalog && result ? resolveBenchmark(catalog, result) : null;
  const evaluationScope = snapshot ? evaluationScopeCopy(snapshot, language, snapshots) : null;
  const details = catalog?.benchmarks.find(item => item.id === selection.benchmark);
  const taskSet = snapshot && details && taskSetLink(details, snapshot);
  const repository = details && new URL(details.datasetUrl).hostname === "github.com";
  const resourceLabel = taskSet ? `${t("Task set")} ${taskSet.label}` : repository ? t("Benchmark source") : t("Dataset");
  const groups = navigation ? navigationGroups(navigation) : [];
  const tracks = groups.flatMap(group => group.tracks);
  const track = tracks.find(item => item.id === (overviewTrack || details?.trackId));
  const siblings=track?.benchmarks.filter(item=>item.searchGroup===details?.searchGroup)??[];
  const fetchId = fetchBenchmark(track?.id);
  const editions = snapshots.filter(s=>s.benchmarks.some(b=>b.id===fetchId))
    .sort((a,b)=>compareVersions(b.version,a.version));
  const latestScope = (id:string) => editions.find(s=>s.benchmarks.some(b=>b.id===fetchId && b.definitionId===id));
  const full = latestScope("full-content");
  const main = latestScope(fetchId === "lexbench-webfetch-api" ? "main-content" : "main-content-v5");
  const paired = full && main && full.source.revision && full.source.revision===main.source.revision;
  const scoped = paired && (overviewTrack || snapshot === full || snapshot === main);
  const activeScope = overviewTrack ? (mainContent ? main : full) : snapshot;
  const displayed = scoped && activeScope ? snapshots.filter(s=>!editions.includes(s) || s.id===activeScope.id) : snapshots;
  const articles=catalog && track ? evaluationReports(catalog,snapshots,details,language).filter(article=>article.track.id===track.id && (!overviewTrack || article.blog)) : [];
  if (scoped && activeScope) {
    articles.sort((a,b)=>Number(b.source===activeScope.id)-Number(a.source===activeScope.id));
  }
  const hasChart=overviewTrack && catalog
    ? comparisonColumns(catalog,displayed,overviewTrack,overviewLayer).some(chartable)
    : benchmark && benchmark.providers.length>0 && radarAxes(benchmark).length>0;
  const metric = benchmark?.metrics.find(item => item.id === selection.metric) ?? benchmark?.metrics.find(item => item.id === benchmark.primaryMetric) ?? benchmark?.metrics[0];
  const versionEntries = entries ? benchmarkEntries(entries, selection.benchmark) : [];
  const currentEdition = !!snapshot && (snapshot.id === versionEntries.at(-1)?.id ||
    (!!scoped && (snapshot === full || snapshot === main)));
  const versions = versionEntries.map(item => canonicalVersion(item.version));
  const categories = showCategories ? benchmark?.categories ?? [] : [];
  const primaryMetric = benchmark?.metrics.find(item => item.id === benchmark.primaryMetric);
  const visibleMetrics = benchmark ? decisionMetrics(benchmark, moreMetrics, selection.metric) : [];
  const leadingMetrics = benchmark && primaryMetric
    ? [primaryMetric, ...visibleMetrics.filter(item => item.id !== primaryMetric.id && isDecisionColumn(item))]
    : [];
  const trailingMetrics = benchmark
    ? visibleMetrics.filter(item => item.id !== primaryMetric?.id && !isDecisionColumn(item))
    : [];
  const showPassed = showCategories && (benchmark?.providers.some(provider => provider.passed !== null && provider.passed !== undefined) ?? false);
  const showPricing = benchmark?.providers.some(hasPricingInformation) ?? false;
  const hasTime = visibleMetrics.some(item => item.unit === "ms" || item.unit === "seconds");
  const hasCost = showPricing || visibleMetrics.some(item => item.unit === "usd");
  function isDecisionColumn(item: Metric) {
    return !["seconds", "ms", "mib", "usd"].includes(item.unit);
  }

  function chooseTrack(id: string) {
    window.scrollTo({top:0,left:0,behavior:'instant'});
    const layer = track?.id === id ? details?.outputLayer ?? overviewLayer : outputLayers(tracks.find(item=>item.id===id)?.benchmarks??[])[0] ?? 'L1';
    if (id !== track?.id) setMainContent(false);
    setOverviewTrack(id);setSelection({benchmark:'',version:'',metric:''});setOverviewLayer(layer);
    setMenuOpen(false);setSelectedProvider(null);setShowExample(false);
  }

  function chooseBenchmark(id: string) {
    setOverviewTrack('');
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    setShowCategories(true);
    setMoreMetrics(false);
    const latest = id===fetchId && paired ? (mainContent ? main : full) : entries ? latestEntry(entries, id) : null;
    const version = latest ? canonicalVersion(latest.version) : "";
    const selectedResult = snapshots.find(record => record.id === latest?.id)?.benchmarks.find(item => item.id === id);
    const selected = catalog && selectedResult ? resolveBenchmark(catalog, selectedResult) : null;
    const primary = selected?.metrics.find(item => item.id === selected.primaryMetric);
    setSelection({ benchmark: id, version, metric: primary?.id ?? "passRate" });
    setDirection(primary?.direction ?? "desc");
    setMenuOpen(false);
    setSelectedProvider(null);
    setShowExample(false);
  }

  function chooseVersion(version: string) {
    setMoreMetrics(false);
    setShowCategories(true);
    setSelectedProvider(null);
    setShowExample(false);
    const selectedEntry = entries ? selectEntry(entries, version, selection.benchmark) : null;
    const selectedResult = snapshots.find(record => record.id === selectedEntry?.id)?.benchmarks.find(item => item.id === selection.benchmark);
    setMainContent(isMainContent(selectedResult?.definitionId));
    const selected = catalog && selectedResult ? resolveBenchmark(catalog, selectedResult) : null;
    const selectedMetric = (selected ? decisionMetrics(selected, true, selected.primaryMetric) : []).find(item => item.id === selection.metric) ?? selected?.metrics.find(item => item.id === selected.primaryMetric);
    setSelection(current => ({ ...current, version, metric: selectedMetric?.id ?? current.metric }));
    if (selectedMetric && selectedMetric.id !== selection.metric) setDirection(selectedMetric.direction);
  }

  function metricDescription(item: Metric) {
    const original = details?.definitions.find(definition => definition.id === result?.definitionId)?.metrics.find(metric => metric.id === item.id);
    const sample = result?.metricSamples?.[item.id];
    return [t(original?.description ?? ""), item.unit === "ratio" ? t("Displayed as a percentage; source scores use a 0–1 scale.") : "", sample?.sampleCount == null ? "" : `${sample.sampleCount} ${t("samples")}.`,
      sample?.scope === "all-search-calls" ? t("Shared across both query sets.") : "", sample?.note ? t(sample.note) : ""].filter(Boolean).join(" ");
  }

  function tableColumns(): TableColumn<Provider>[] {
    if (!benchmark) return [];
    const metricColumn = (item: Metric): TableColumn<Provider> => ({
      id: `metric:${item.id}`, label: t(item.label), direction: item.direction,
      value: provider => provider.scores[item.id], rankable: rankableMetric(benchmark),
      highlight: rankableMetric(benchmark),
      winnerLabel: t(bestValueLabel(benchmark, item.direction, item)),
      details: item.description && <InfoTooltip label={t(item.label)} description={metricDescription(item)} detailsLabel={t("details")} />,
      title: provider => {
        const value = provider.scores[item.id], counts = provider.counts?.[item.id];
        const details: string[] = [];
        if (value === null || value === undefined) details.push(t("Not disclosed in the source"));
        if (counts) details.push(`${counts.count} / ${counts.total}`);
        return details.join(" · ") || undefined;
      },
      render: provider => item.unit === "usd" && catalog?.pricingSources?.[provider.id]?.length ? <div className="metric-heading"><span>{formatMeasurement(provider.scores[item.id], item)}</span><InfoTooltip label={`${provider.name} · ${t("Billing basis")}`} description={t(provider.billingDescription ?? "The table retains the evaluation report’s quoted price. Official rates may change.")} sources={catalog.pricingSources[provider.id]} sourcesLabel={t("Official pricing")} detailsLabel={t("details")} /></div> : formatMeasurement(provider.scores[item.id], item, provider.counts?.[item.id]),
    });
    return [
      ...leadingMetrics.map(metricColumn),
      ...(showPricing ? [{id:"pricing", label:t("Price / 1K"), direction:"asc" as const, sortable:false, highlight:false, value:()=>null, winnerLabel:"", className:"pricing-cell",
        details:<InfoTooltip label={t("Price / 1K")} description={t("Quoted prices and ranges are not realized total costs. Software-only prices exclude model usage.")} detailsLabel={t("details")} />,
        render:(provider:Provider)=><div className="metric-heading">{provider.pricing && hasPricingInformation(provider) ? <><span className="pricing-value">{t(formatPricing(provider.pricing))}</span><InfoTooltip label={`${provider.name} · ${t("Billing basis")}`} description={`${t(provider.pricing.description)} ${t("The table retains the evaluation report’s quoted price. Official rates may change.")}`} sources={catalog?.pricingSources?.[provider.id]} sourcesLabel={t("Official pricing")} detailsLabel={t("details")} /></> : "—"}</div>,
      }] : []),
      ...categories.map(category => ({id:`category:${category.id}`,label:t(category.name),direction:"desc" as const,sortable:false,value:(provider:Provider)=>provider.categoryPassed?.[category.id],highlight:rankableMetric(benchmark),winnerLabel:t(bestValueLabel(benchmark,"desc")),className:"category-value",headerClassName:"category-head",
        details:<InfoTooltip label={t(category.name)} description={`${category.total} ${t("cases")}. ${t("Pass criteria")}: ${t(category.criterion)}`} detailsLabel={t("details")} />,
        title:(provider:Provider)=>`${provider.categoryPassed?.[category.id] ?? "—"} / ${category.total}`,
        render:(provider:Provider)=>{
          const passed = provider.categoryPassed?.[category.id];
          if (passed === null || passed === undefined) return "—";
          return `${(passed / category.total * 100).toFixed(1)}%`;
        },
      })),
      ...trailingMetrics.map(metricColumn),
      ...(showPassed ? [{id:"passed",label:t("Passed / Total"),direction:"desc" as const,sortable:false,value:(provider:Provider)=>provider.passed,highlight:rankableMetric(benchmark),winnerLabel:t(bestValueLabel(benchmark,"desc")),className:"count-cell",
        details:<InfoTooltip label={t("Passed / Total")} description={`${t("Passed / Total")}: ${benchmark.taskCount}. ${t("Not disclosed in the source")}: —.`} detailsLabel={t("details")} />,
        title:(provider:Provider)=>{
          if (provider.passed === null || provider.passed === undefined) return t("Not disclosed in the source");
          if (provider.passedDerivation) return t(provider.passedDerivation);
          return undefined;
        },
        render:(provider:Provider)=>provider.passed === null || provider.passed === undefined ? "—" : <>{provider.passed}<span> / {benchmark.taskCount}</span></>,
      }] : []),
    ];
  }

  useEffect(() => {
    const active = document.querySelector<HTMLElement>('.benchmark-navigation [aria-current="page"]');
    const tabs = active?.parentElement;
    if (!active || !tabs) return;
    const revealTab = () => {
      if (tabs.scrollWidth <= tabs.clientWidth) return;
      const tab = active.getBoundingClientRect();
      const bar = tabs.getBoundingClientRect();
      if (tab.left < bar.left) tabs.scrollLeft += tab.left - bar.left;
      else if (tab.right > bar.right) tabs.scrollLeft += tab.right - bar.right;
    };
    revealTab();
    window.addEventListener("resize", revealTab);
    return () => window.removeEventListener("resize", revealTab);
  }, [track?.id, selection.benchmark, overviewTrack, language]);

  const scopeControl = scoped && full && main && <div className="column-views layer-control" role="group" aria-label={t("Web Fetch content")}>
    {[full,main].map(edition => <button key={edition.id} type="button"
      aria-pressed={activeScope?.id === edition.id}
      onClick={() => overviewTrack ? setMainContent(edition===main) : chooseVersion(canonicalVersion(edition.version))}>
      {edition===full ? t("Full content") : t("Main content")}
    </button>)}
  </div>;

  function renderResults() {
    if (showHome && home) return <Home methodCount={home.methodCount} catalog={home.catalog} snapshots={home.reports} t={t} language={language}/>;
    if (!entries || !catalog) return null;
    if (!overviewTrack && !selection.benchmark) return <Home methodCount={currentMethodCount(catalog,snapshots)} catalog={catalog} snapshots={snapshots} t={t} language={language}/>;
    return <>
          <div className="results-controls">
            {(overviewTrack || details?.outputLayer) && <LayerControl benchmarks={overviewTrack ? track?.benchmarks ?? [] : siblings} layer={details?.outputLayer ?? overviewLayer} t={t}
              onLayer={layer=>{
                if (overviewTrack) {
                  window.scrollTo({top:0,left:0,behavior:"instant"});
                  setOverviewLayer(layer);
                  return;
                }
                const target=siblings.find(item=>item.outputLayer===layer);
                if(target) chooseBenchmark(target.id);
              }}/>}
            {scopeControl}
            {versions.length > 0 && <div className="version-control">
              <label htmlFor="result-version">{t("Result version")}</label>
              <select id="result-version" value={selection.version} onChange={event => chooseVersion(event.target.value)}>
                {selection.version && !versions.includes(selection.version) && <option value={selection.version}>{selection.version} ({t("no results")})</option>}
                {[...versionEntries].reverse().map(item => {
                  const result = snapshots.find(report => report.id === item.id)?.benchmarks.find(row => row.id === selection.benchmark);
                  return <option key={item.version} value={canonicalVersion(item.version)}>{resultVersionLabel(item.version, result?.definitionId)}</option>;
                })}
              </select>
            </div>}
            {snapshot?.release && <span className="result-published">{t("Released")} <time dateTime={snapshot.release.date}>{snapshot.release.date}</time></span>}
          </div>

          {renderTable()}
        </>;
  }

  function renderTable() {
    if (!catalog) return null;
    if (overviewTrack) return <TrackResults language={language} scopeControl={scopeControl} key={overviewTrack+overviewLayer} catalog={catalog} snapshots={displayed}
            trackId={overviewTrack} layer={overviewLayer} t={t}/>;
    if (!benchmark || !metric) return <div className="empty-state">
            <h2>{t(versions.length > 0 ? "No results for this version" : "No results for this benchmark")}</h2>
            {versions.length > 0 && <button className="text-button" onClick={() => chooseVersion(versions.at(-1)!)}>{t("View latest version")}<ArrowRight size={14} /></button>}
          </div>;
    const hasExtraMetrics = benchmark && decisionMetrics(benchmark, true, benchmark.primaryMetric).length >
      decisionMetrics(benchmark, false, benchmark.primaryMetric).length;
    return <>
            <ResultsTable caption={`${t(benchmark.name)} ${t(benchmark.comparisonMode === "reported" || benchmark.rankable === false ? "Published results" : "Leaderboard")}`} rows={benchmark.providers} columns={tableColumns()} sortId={`metric:${metric.id}`} direction={direction}
              identity={`${selection.benchmark}:${selection.version}`} t={t} onSort={(id,next)=>{setDirection(next);setSelection(current=>({...current,metric:id.slice('metric:'.length)}));}}
              summary={<>{benchmark.providerCount} {t("methods")}{benchmark.comparisonMode === "reported" && <> · {t("Source-reported protocols")}</>}{benchmark.comparisonMode !== "reported" && benchmark.taskCount !== null && <> · {benchmark.taskCount.toLocaleString()} {t("cases")}</>}
                {benchmark.rankable === false && <> · {t("Unranked")}</>}
                {evaluationScope && <InfoTooltip label={t("Evaluation scope")} description={evaluationScope} detailsLabel={t("details")} />}
                {!hasTime && <> · {t("Mean time unavailable")}</>}
                {!hasCost && <> · {t("Cost unavailable")}</>}
              </>}
              controls={<>
                {benchmark.categories.length > 0 && <button aria-pressed={showCategories} onClick={() => setShowCategories(current => !current)}>{t("Category breakdown")}</button>}
                {hasExtraMetrics && <><button aria-pressed={!moreMetrics} onClick={() => {
                  if (!decisionMetrics(benchmark, false, benchmark.primaryMetric).some(item => item.id === selection.metric)) {
                    setSelection(current => ({ ...current, metric: benchmark.primaryMetric }));
                    setDirection(primaryMetric?.direction ?? "desc");
                  }
                  setMoreMetrics(false);
                }}>{t("Key metrics")}</button>
                <button aria-pressed={moreMetrics} onClick={() => setMoreMetrics(true)}>{t("More metrics")}</button></>}
              </>}
              method={provider=><MethodCell id={provider.id} name={provider.name} project={catalog.providerUrls[provider.id]}
                t={t} onOpen={()=>setSelectedProvider(provider)}
                mode={provider.mode} tags={provider.tags}>
                <EvaluationOrigin resultId={snapshot?.id} providerId={provider.id} t={t}/>
              </MethodCell>}
            />
            <Insights scopeControl={scopeControl} key={scoped && (snapshot===main || snapshot===full) ? benchmark.id : `${benchmark.id}-${selection.version}`} benchmark={benchmark} t={t} onMetricsChange={ids=>{
              if (ids.some(id=>id.startsWith("category:"))) setShowCategories(true);
              if (ids.some(id=>!id.startsWith("category:") && !benchmark.keyMetricIds?.includes(id))) setMoreMetrics(true);
            }} />
            <MethodDetails language={language} resultId={snapshot?.id}
              current={currentEdition} provider={selectedProvider} benchmark={benchmark} catalog={catalog} snapshots={snapshots} t={t} onClose={() => setSelectedProvider(null)} />
    </>;
  }

  const groupLabel = track && tracks.some(other=>other.id!==track.id && other.name===track.name)
    ? groups.find(group=>group.id===track.groupId)?.name : undefined;
  function pageTitle() {
    if (overviewTrack) return `${track?.name} · ${t("Overview")}`;
    if (details) return t(details.name);
    return "Webstone";
  }

  let analyticsPage: {url: string; title: string} | null = null;
  if (entries || showHome) {
    const params = new URLSearchParams();
    let title = "Webstone";
    if (overviewTrack) {
      params.set('track',overviewTrack);
      if (overviewLayer!=='L1') params.set('layer',overviewLayer);
      title = `${track?.name} · Overview`;
    } else if (selection.benchmark) {
      params.set('benchmark',selection.benchmark);
      title = details?.name ?? title;
    }
    analyticsPage = {url:params.size ? `/?${params}` : '/',title};
  }

  return <div className="app-shell">
    <ReleaseCheck />
    <Analytics catalog={navigation ?? null} snapshots={entries ? snapshots : home?.reports ?? []} page={analyticsPage} />
    <a inert={menuOpen} className="skip-link" href="#main">{t("Skip to results")}</a>
    {menuOpen && <button className="sidebar-scrim" aria-label={t("Close navigation")} onClick={() => setMenuOpen(false)} />}
    <aside className={`sidebar ${menuOpen ? "is-open" : ""}`}>
      <a href="/" className="brand" aria-label={t("Webstone home")}><span className="brand-heading"><span className="brand-mark" aria-hidden="true"><img src="/brand/stone-64.png" alt="" width={34} height={34} /></span><span>Webstone</span></span></a>
      <nav className="grouped-navigation" aria-label={t("Benchmark navigation")}>{groups.map(group => <section key={group.id} className="nav-group" aria-labelledby={`navigation-${group.id}`}><h2 id={`navigation-${group.id}`}>{t(group.name)}</h2>{group.tracks.map(item => {
        const Icon = TRACK_ICONS[item.id] ?? Layers3;
        if (item.url) return <a key={item.id} className="nav-item" href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`${t(item.name)} (${t("opens in a new tab")})`}>
          <Icon size={17} aria-hidden="true" /><span className="track-name">{t(item.name)}<span>{t(item.description)}</span></span><ArrowUpRight className="track-external" size={14} aria-hidden="true" />
        </a>;
        return <div key={item.id} className="nav-track"><a href={item.overview ? trackHref(item.id) : benchmarkHref(item.benchmarks[0].id)}
          className={`nav-item ${track?.id === item.id ? "active" : ""}`}
          aria-current={track?.id === item.id ? "page" : undefined}
          onClick={event => {
            if (error || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            if (!entries || track?.id !== item.id) {
              window.history.replaceState(null, "", event.currentTarget.href);
              restoreLocation();
              window.scrollTo({top:0, left:0, behavior:"instant"});
              return;
            }
            if (item.overview) chooseTrack(item.id);
            else if (track?.id === item.id) { window.scrollTo({top:0,left:0,behavior:'instant'}); setMenuOpen(false); }
            else chooseBenchmark(item.benchmarks[0].id); }}
        ><Icon size={17} /><span className="track-name">{t(item.name)}<span>{t(item.description)}</span></span></a>

        </div>;
      })}{group.upcoming.map(item => <div key={item.id} className="nav-upcoming">
        <CircleDashed size={16} aria-hidden="true" /><span className="track-name">{t(item.name)}<span>{t(item.description)}</span></span><span className="upcoming-badge">{t("Coming soon")}</span>
      </div>)}</section>)}</nav>
      <div className="sidebar-footer">
        <div className="language-control" role="group" aria-label="Language / 语言"><button lang="en" aria-pressed={language === "en"} onClick={() => chooseLanguage("en")}>EN</button><button lang="zh" aria-pressed={language === "zh"} onClick={() => chooseLanguage("zh")}>中文</button></div>
        <DisclosureMenu className="sidebar-resources"><summary><BookOpenText size={14} aria-hidden="true" /><span>{t("Guides & data")}</span><ChevronUp size={12} aria-hidden="true" /></summary><div className="sidebar-guides">
        <a href={EVALUATION_URL} target="_blank" rel="noreferrer" aria-label={`${t("Run an evaluation")} · lexmount/webstone`}>
          <Github /><span>{t("Run an evaluation")}<small>webstone</small></span><ArrowUpRight size={13} aria-hidden="true" />
        </a>
        <a href={SUBMISSION_URL} target="_blank" rel="noreferrer" aria-label={`${t("Submit results")} · lexmount/webstone-site`}>
          <Github /><span>{t("Submit results")}<small>webstone-site</small></span><ArrowUpRight size={13} aria-hidden="true" />
        </a>
        <a href={DATASETS_URL} target="_blank" rel="noreferrer" aria-label={t("Datasets")}>
          <img loading="lazy" src="/huggingface.svg" width="16" height="16" alt="" aria-hidden="true" /><span>{t("Datasets")}<small>Hugging Face</small></span><ArrowUpRight size={13} aria-hidden="true" />
        </a>
        <a href={WEBSTONE_REPOSITORY_URL + "#cite-webstone"} target="_blank" rel="noreferrer">
          <BookOpenText aria-hidden="true" /><span>{t("Cite Webstone")}<small>BibTeX · CITATION.cff</small></span><ArrowUpRight size={13} aria-hidden="true" />
        </a>
        <a href={FEEDBACK_URL} target="_blank" rel="noreferrer"><Github /><span>{t("Feedback")}<small>GitHub Issues</small></span><ArrowUpRight size={13} aria-hidden="true" /></a>
        <span className="site-updated">{t("Website updated")} <time dateTime={BUILT_AT}>{BUILT_AT.slice(0, 16).replace("T", " ")} UTC</time></span>
      </div></DisclosureMenu>
      </div>
    </aside>

    <div className="main-shell" suppressHydrationWarning inert={menuOpen}>
      <div className="benchmark-tabs-bar"><button className="mobile-menu icon-button" suppressHydrationWarning aria-expanded={menuOpen} aria-label={t("Open navigation")} onClick={() => setMenuOpen(true)}><Menu size={20} /></button>          {track && <div className="benchmark-navigation" role="group" aria-label={t("Benchmarks")}>
            {track.overview && <button aria-current={overviewTrack ? 'page' : undefined} onClick={()=>chooseTrack(track.id)}>{t('Overview')}</button>}
            {benchmarkTabs(track.benchmarks).map(bench => {
              const active = bench.searchGroup ? details?.searchGroup === bench.searchGroup : selection.benchmark === bench.id;
              return <button key={bench.id} aria-current={active ? "page" : undefined} onClick={() => {
                const target = bench.searchGroup ? track.benchmarks.find(candidate => candidate.searchGroup === bench.searchGroup && candidate.outputLayer === (details?.outputLayer ?? overviewLayer)) : bench;
                chooseBenchmark(target?.id ?? bench.id);
              }}>{bench.name}</button>;
            })}
          </div>}</div>
      {(selection.benchmark || overviewTrack) && <header className="topbar">
        <div className="title-group">
          <div className="benchmark-heading">
            {groupLabel && <span className="track-group-label">{t(groupLabel)}</span>}
            <h1>{pageTitle()}</h1>

            {details && <p className="benchmark-description">{t(details.description)}</p>}
            {(details || hasChart || articles.length>0) && <div className="benchmark-links">
              {details && <>
              <a href={taskSet?.href ?? details.datasetUrl} target="_blank" rel="noreferrer"
                aria-label={`${resourceLabel} · ${repository ? details.name : details.datasetName}`}>
                {repository ? <Github /> : <img loading="lazy" src="/huggingface.svg" width={16} height={16} alt="" aria-hidden="true" />}
                {resourceLabel}<ArrowUpRight size={13} aria-hidden="true" />
              </a>
              {details.paperUrl && <a href={details.paperUrl} target="_blank" rel="noreferrer">{t("Paper")}<ArrowUpRight size={13} aria-hidden="true" /></a>}
              {benchmark && snapshot && <DatasetStats key={snapshot.id} benchmark={benchmark} edition={snapshot.id} version={selection.version} t={t} />}
              {details.example && <button type="button" className="example-open" aria-haspopup="dialog" onClick={() => setShowExample(true)}>{t("See an example")}</button>}
              </>}
              {hasChart && <a href="#charts">{t("Charts")}<ArrowDown size={13} aria-hidden="true" /></a>}
              {articles.some(article => article.blog) && <a href="#blog">{t("Blog")}<ArrowDown size={13} aria-hidden="true" /></a>}
              {articles.some(article => !article.blog) && <a href="#reports">{t("Reports")}<ArrowDown size={13} aria-hidden="true" /></a>}
            </div>}
            {benchmark && snapshot && details && (details.example || details.demoTaskId) &&
              <DemoLinks result={snapshot} providers={benchmark.providers} zh={language==="zh"}
                task={details.example?.taskId ?? details.demoTaskId!} />}

          </div>
        </div>
        <div className="topbar-actions">
          {entry && <a className="download-link" href={`/results/${entry.file}`} download aria-label={t("Download Report")}><ArrowDownToLine size={17} aria-hidden="true" /><span>{t("Download Report")}</span></a>}
          <a className="submit-result-link" href={SUBMISSION_URL} target="_blank" rel="noreferrer">{t("Submit results")} <ArrowUpRight size={13} aria-hidden="true" /></a>
        </div>
      </header>}

      <main id="main" className="main-content" data-home-preview={showHome || undefined}
        onClick={event => {
          if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
          if (!link || link.target || link.hasAttribute("download") || link.hash ||
              link.origin !== window.location.origin || link.pathname !== window.location.pathname ||
              !/^\?(track|benchmark)=/.test(link.search)) return;
          event.preventDefault();
          if (link.href !== window.location.href) {
            window.history.pushState(null, "", link.href);
            restoreLocation();
          }
          window.scrollTo({top:0, left:0, behavior:"instant"});
        }}>
        {!entries && !error && <div className="loading-panel" role="status">{t("Loading…")}</div>}
        {error && <div className="empty-state" role="alert"><p>{t(error)}</p><button className="text-button" onClick={() => window.location.reload()}>{t("Retry")}</button></div>}
        {renderResults()}
        {catalog && articles.length>0 && <EvaluationReports key={`reports:${overviewTrack || selection.benchmark}:${scoped ? activeScope?.id : ""}`} catalog={catalog} snapshots={snapshots} articles={articles} t={t} language={language} />}
        {showExample && details && <ExampleDialog key={`example:${details.id}`} title={details.name} description={details.description} benchmarks={[details]} onClose={() => setShowExample(false)} t={t} />}
      </main>
    </div>
  </div>;
}

function Github() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.16 1.72 1.16 1 1.72 2.63 1.22 3.27.93.1-.73.39-1.22.71-1.5-2.5-.28-5.13-1.25-5.13-5.56 0-1.23.44-2.23 1.16-3.02-.12-.29-.5-1.43.11-2.98 0 0 .95-.3 3.1 1.15a10.8 10.8 0 0 1 5.63 0c2.15-1.46 3.1-1.15 3.1-1.15.61 1.55.23 2.7.11 2.98.72.79 1.16 1.8 1.16 3.02 0 4.32-2.64 5.28-5.15 5.56.4.35.76 1.03.76 2.08v3.1c0 .3.2.65.78.54A11.25 11.25 0 0 0 12 .75Z" /></svg>;
}
