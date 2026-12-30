"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, BookOpenText, Bot, CircleDashed, Clipboard, FileJson2, Globe2, Layers3, MousePointerClick, Search, Star } from "lucide-react";
import { trackHref, benchmarkHref, evaluationReports, reportCards, DATASETS_URL, EVALUATION_URL, EVALUATION_SKILL, SUBMISSION_SKILL, SUBMISSION_URL, FEEDBACK_URL, WEBSTONE_REPOSITORY_URL, navigationGroups, trackOverview } from "../lib/overview";
import ExampleDialog from "./example-dialog";
import type { Language } from "../lib/i18n";
import type { ReportReference } from "../lib/overview";
import type { BenchmarkInfo, Catalog } from "../lib/results";

type Props = { catalog: Catalog; snapshots: ReportReference[]; language?: Language; t: (value: string) => string };
export const TRACK_ICONS: Record<string, typeof Globe2> = { webfetch: Globe2, websearch: Search, "trajectory-replay": Bot, webextract: FileJson2, "browser-use": MousePointerClick };

type CommunityProject = { name: string; type: string; href: string; use: string } & (
  | { repo: string; stars: number }
  | { repo?: never; stars?: never }
);
const communityAsOf = "2026-12-29";
const communityExamples: { title: string; projects: CommunityProject[] }[] = [
  {
    title: "Page reading",
    projects: [
      { name: "All-Crawl-System", type: "Web toolkit", repo: "ratneshdagli/All-Crawl-System", stars: 0, href: "https://github.com/ratneshdagli/All-Crawl-System/blob/5e3313251a71cad242572a005dd98700f1156171/benchmarks/lexbench_score.py", use: "Scores saved pages against Webstone’s main content requirements." },
      { name: "oh-my-pi", type: "Coding agent", repo: "can1357/oh-my-pi", stars: 42131, href: "https://github.com/can1357/oh-my-pi/commit/4ff706c0e8be1d9c7349fca9f66944db3f98910b", use: "Made full-page reading the default after it preserved required content on 18 of 30 LexBench-Web-Fetch pages, up from 8." },
      { name: "Lightpanda", type: "Browser engine", repo: "lightpanda-io/browser", stars: 43981, href: "https://github.com/lightpanda-io/browser/pull/5364", use: "Fixed missing iframe content in Markdown and semantic trees after Webstone tasks failed." },
      { name: "Moli", type: "Browser engine", repo: "lexmount/moli", stars: 25644, href: "https://github.com/lexmount/webstone/pull/494", use: "Contributed eight task-specific Web Fetch profiles for Moli 1.1.31 on LexBench-Web-Fetch v5." },
      { name: "pageon", type: "Browser engine", repo: "hupe1980/pageon", stars: 1, href: "https://github.com/hupe1980/pageon/pull/21", use: "Retested Webstone pages after fixing incomplete reads on scrollable pages." },
    ],
  },
  {
    title: "API evaluation",
    projects: [
      { name: "Diting", type: "Browser engine", repo: "yinnho/diting", stars: 29, href: "https://github.com/lexmount/webstone/pull/537", use: "Added its self-hosted search API to Web Search." },
      { name: "EveryInfra", type: "Web API", href: "https://github.com/lexmount/webstone/pull/527", use: "Integrated its search and page reader APIs with Web Search and Web Fetch." },
      { name: "TinyFish", type: "Web API", href: "https://github.com/lexmount/webstone/pull/504", use: "Connected TinySearch to the Web Search scorer to evaluate the first five results." },
      { name: "MrScraper", type: "Web API", href: "https://github.com/lexmount/webstone/pull/473", use: "Added its JSON API to Web Extract to check fields against a supplied schema." },
    ],
  },
  {
    title: "Browser compatibility",
    projects: [
      { name: "Webfold", type: "Browser engine", repo: "webfold-ai/webfold", stars: 2, href: "https://webfold.ai/benchmarks/browser-compatibility/", use: "Reran LexBench-Headless-Browser on the same machine. Webfold passed 1,925 of 1,928 tests and Chrome passed all 1,928." },
    ],
  },
  {
    title: "News",
    projects: [
      { name: "The Primary", type: "News outlet", href: "https://theprimary.com/ai-tech/2026-12-28/web-requests-returning-success-codes-often-deliver-empty-pages-to-automated-agents#arthist", use: "Dec 28, 2026 · Reported on 532 LexBench-Web-Fetch tasks run with Webstone and why HTTP 200 can still leave agents without usable content." },
    ],
  },
  {
    title: "Citations",
    projects: [
      { name: "Benchmark Almanac", type: "Benchmark catalog", repo: "brianlzhou/benchmark-almanac", stars: 12, href: "https://github.com/brianlzhou/benchmark-almanac/pull/1005", use: "Compiled published LexBench results and separated changes in scoring from new runs." },
      { name: "ScrapingBee", type: "Technical blog", href: "https://www.scrapingbee.com/blog/moli-headless-browser/", use: "Cited LexBench results in a guide to switching browsers for web scraping." },
    ],
  },
];

const projectTypes = Array.from(new Set(communityExamples.flatMap(group => group.projects.map(project => project.type))));

function ReportEntry({ links, t, archived = false }: {
  links: ReturnType<typeof evaluationReports>; t: Props["t"]; archived?: boolean;
}) {
  const first = links[0];
  const Heading = archived ? "h4" : "h3";
  const titles = links.map(link => t(link.title).split(/\s*·\s*/));
  const heading = titles[0].slice(0, -1).join(" · ");
  const compact = links.length > 1 && heading && titles.every(parts => parts.slice(0, -1).join(" · ") === heading);
  return <>
    <Heading>
      {compact && heading}
      <span className={links.length > 1 ? "report-scopes" : undefined}>
        {links.map((link, index) => <a key={link.source} data-report={link.source} href={link.href} hrefLang={link.language} target="_blank" rel="noreferrer">
          {compact && <span className="sr-only">{heading} · </span>}
          {compact ? titles[index].at(-1) : t(link.title)}{"\u00a0"}<ArrowUpRight size={15} aria-hidden="true" /><span className="sr-only"> ({t("opens in a new tab")})</span>
        </a>)}
      </span>
    </Heading>
    <p>{[...new Set(links.map(link => t(link.summary)))].join(" ")}</p>
    <div className="article-date">{first.official && <strong>{t("Official report")} · </strong>}{t("Published")} <time dateTime={first.publishedAt}>{first.date}</time></div>
  </>;
}

export function EvaluationReports({ catalog, snapshots, t, current, language = "en", articles }: Props & { current?: BenchmarkInfo; articles?: ReturnType<typeof evaluationReports> }) {
  const reports = reportCards(articles ?? evaluationReports(catalog, snapshots, current, language));
  const [page, setPage] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState(6);
  useEffect(() => {
    const node=grid.current;
    if (!node) return;
    const measure = () => {
      const columns = window.getComputedStyle(node).gridTemplateColumns.split(" ").filter(Boolean).length;
      const size=Math.max(1,columns)*2;
      setPageSize(size);
      setPage(current=>Math.min(current,Math.max(0,Math.ceil(reports.length/size)-1)));
    };
    measure();
    const observer = new window.ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [reports.length]);
  const pageCount = Math.ceil(reports.length / pageSize);
  const selectedPage = Math.min(page, Math.max(0, pageCount - 1));
  const visible = reports.slice(selectedPage * pageSize, (selectedPage + 1) * pageSize);
  const columns = pageSize / 2;
  const rows = [visible.slice(0,columns),visible.slice(columns)].filter(row=>row.length);
  if (reports.length === 0) return null;
  return <section className="evaluation-articles" id="reports" aria-labelledby="reports-heading">
    <h2 id="reports-heading">{t("Reports")}</h2>
    <div className="article-grid" ref={grid} data-page-size={pageSize}>
      {rows.map(row=><div key={row[0].source} className="article-row">{row.map(article => {
      const Icon = TRACK_ICONS[article.track.id] ?? BookOpenText;
      return <article key={article.source} className="article-card" data-report={article.source} data-track={article.track.id}>
        <a className="article-topic" href={article.track.overview ? trackHref(article.track.id) : benchmarkHref(article.trackLanding.id)}>
          <Icon size={18} aria-hidden="true" /><span>{t(article.track.name)}{article.groupLabel && " · "+t(article.groupLabel)}</span>
        </a>
        <ReportEntry links={article.entries[0]} t={t} />
        <div className="article-archive">
          {article.entries.length > 1 && <details>
            <summary>{t("More reports")} ({article.entries.slice(1).flat().length})</summary>
            {article.entries.slice(1).map(links => <div key={links[0].source}>
              <ReportEntry links={links} t={t} archived />
            </div>)}
          </details>}
        </div>
        <div className="article-tags">
          <span className="article-related-label">{t("Benchmarks")}</span>
          {article.benchmarks.map(benchmark => <a key={benchmark.id} href={benchmarkHref(benchmark.id)}>{t(benchmark.name)} <ArrowRight size={12} aria-hidden="true" /></a>)}
        </div>
      </article>;
    })}</div>)}
    </div>
    {pageCount > 1 && <nav className="report-pagination" aria-label={t("Report pages")}>
      <button disabled={selectedPage === 0} onClick={() => setPage(selectedPage - 1)}>{t("Previous")}</button>
      <span role="status">{selectedPage + 1} / {pageCount}</span>
      <button disabled={selectedPage + 1 === pageCount} onClick={() => setPage(selectedPage + 1)}>{t("Next")}</button>
    </nav>}
  </section>;
}

export default function Home({ catalog, snapshots, t, language = "en" }: Props) {
  // The report grid changes height when it measures its columns on mount.
  useEffect(() => {
    if (window.location.hash !== "#community") return;
    const frame = requestAnimationFrame(() => document.getElementById("community")?.scrollIntoView({ behavior: "instant" }));
    return () => cancelAnimationFrame(frame);
  }, []);
  const [projectType, setProjectType] = useState("");
  const tracks = trackOverview(catalog);
  const [exampleTrack, setExampleTrack] = useState<(typeof tracks)[number] | null>(null);
  const count = new Set(tracks.flatMap(track => track.benchmarks.map(benchmark => benchmark.name))).size;
  const maxBenchmarks = Math.max(1, ...tracks.map(track => track.benchmarks.length));
  const firstBenchmark = tracks.flatMap(track => track.benchmarks)[0];
  const evaluationPrompt = t("Install and use the Webstone evaluation skill at {skill} to evaluate [the tools or models I want to compare].").replace("{skill}", EVALUATION_SKILL);
  const submissionPrompt = t("Install the Webstone submission skill at {skill} and use it to submit these benchmark results and public evidence as a pull request to lexmount/webstone-site.").replace("{skill}", SUBMISSION_SKILL);

  return <div className="overview">
    <section className="overview-hero">
      <div>
        <div className="overview-brand"><h1>Webstone</h1></div>
        <p>{t("Find the right tools for your agent to browse the web.")}</p>
        <div className="overview-actions">
          {firstBenchmark && <a href={benchmarkHref(firstBenchmark.id)} className="overview-primary">{t("Explore leaderboards")} <ArrowRight size={17} aria-hidden="true" /></a>}
          <a className="overview-star" href={WEBSTONE_REPOSITORY_URL} target="_blank" rel="noreferrer"><Star size={16} aria-hidden="true" />{t("Star on GitHub")} <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
        <p className="overview-feedback">{t("If Webstone helps, give it a star.")} <a href={FEEDBACK_URL} target="_blank" rel="noreferrer">{t("Report bugs or request features on GitHub")}</a></p>
      </div>
      <dl className="overview-stats">
        <div><dt>{t("Tracks")}</dt><dd>{tracks.length}</dd></div>
        <div><dt>{t("Benchmarks")}</dt><dd>{count}</dd></div>
        <div><dt>{t("Reports")}</dt><dd>{evaluationReports(catalog, snapshots).length}</dd></div>
      </dl>
      <div className="overview-about">
        <div>
          <h2>{t("About the name")}</h2>
          <p>{t("Webstone takes its name from “touchstone”. It gives browsers and web tools the same tasks so you can compare their results.")}</p>
        </div>
        <div>
          <h2>{t("About Lexmount")}</h2>
          <p>{t("We build agent apps and infrastructure, starting with browser and computer use.")}</p>
        </div>
        <nav aria-label={t("Lexmount projects")}>
          {[
            ["Lexmount Browser", "https://browser.lexmount.com/", t("Run browser sessions in the cloud.")],
            ["Moli", "https://github.com/lexmount/moli", t("An agent-native browser for fast, precise actions with less memory.")],
            ["LiveStage", language === "zh" ? "https://livestage.lexmount.io/zh" : "https://livestage.lexmount.io/", t("Compare how Skydive and Freefall use apps, play games and respond to interruptions.")],
          ].map(([name, href, description]) => (
            <a key={name} href={href} target="_blank" rel="noopener" referrerPolicy="origin">
              <strong>{name} <ArrowUpRight size={13} aria-hidden="true" /></strong>
              {description}
            </a>
          ))}
        </nav>
      </div>
    </section>
    <section className="getting-started" aria-label={t("Get started")}>
      <article id="run-evaluation" className="getting-started-card">
        <Bot size={23} aria-hidden="true" />
        <h2>{t("Run an evaluation")}</h2>
        <p>{t("Choose benchmarks, run tools and score results with Webstone.")}</p>
        <div className="getting-started-actions"><AgentPrompt id="evaluation-prompt" prompt={evaluationPrompt} t={t} /><a href={EVALUATION_URL} target="_blank" rel="noreferrer">webstone <ArrowUpRight size={14} aria-hidden="true" /></a></div>
      </article>
      <article id="submit-results" className="getting-started-card">
        <FileJson2 size={23} aria-hidden="true" />
        <h2>{t("Submit results")}</h2>
        <p>{t("Send measured results and public evidence to the leaderboard.")}</p>
        <div className="getting-started-actions"><AgentPrompt id="submission-prompt" prompt={submissionPrompt} t={t} /><a href={SUBMISSION_URL} target="_blank" rel="noreferrer">webstone-site <ArrowUpRight size={14} aria-hidden="true" /></a></div>
      </article>
      <article className="getting-started-card">
        <img src="/huggingface.svg" width={25} height={25} alt="" aria-hidden="true" />
        <h2>{t("Get datasets")}</h2>
        <p>{t("Browse the dataset cards, tasks and reference data.")}</p>
        <div className="getting-started-actions"><a className="dataset-action" href={DATASETS_URL} target="_blank" rel="noreferrer">{t("Datasets")} <ArrowUpRight size={16} aria-hidden="true" /></a></div>
      </article>
    </section>
    <section className="track-overview" aria-labelledby="track-overview-heading">
      <h2 id="track-overview-heading">{t("Explore by track")}</h2>
      <div className="track-overview-grid">{tracks.map(track => {
        const Icon = TRACK_ICONS[track.id] ?? Layers3;
        const landing = track.benchmarks[0];
        if (!landing) return null;
        const exampleBenchmarks = track.benchmarks.filter(item => item.example);
        return <div key={track.id} className="track-card" data-track={track.id}>
          <span className="track-group-label">{t(track.groupName)}</span>
          <h3><a href={track.overview ? trackHref(track.id) : benchmarkHref(landing.id)}><Icon size={18} aria-hidden="true" />{t(track.name)}<ArrowRight size={15} aria-hidden="true" /></a></h3>
          <p className="track-description">{t(track.description)}</p>
          {exampleBenchmarks.length > 0 && <button type="button" className="example-open" aria-haspopup="dialog" onClick={() => setExampleTrack(track)}>{t("See an example")}</button>}
          <div className="track-volume" aria-label={`${track.benchmarks.length} ${t("Benchmarks")}`}>
            {Array.from({ length: maxBenchmarks }, (_, index) => <span key={index} className={index < track.benchmarks.length ? "filled" : ""} aria-hidden="true" />)}
          </div>
          <p className="track-volume-label">{track.benchmarks.length} {t("benchmarks")}</p>
          <ul className="track-benchmark-list" tabIndex={0} aria-label={`${track.name} ${t("Benchmarks")}`}>{track.benchmarks.map(benchmark => <li key={benchmark.id}><a href={benchmarkHref(benchmark.id)}>{t(benchmark.name)} <ArrowRight size={12} aria-hidden="true" /></a></li>)}</ul>
          {track.benchmarks.length>2&&<details className="track-list-expand"><summary>{t("Show all benchmarks")}</summary><ul>{track.benchmarks.map(benchmark=><li key={benchmark.id}><a href={benchmarkHref(benchmark.id)}>{t(benchmark.name)} <ArrowRight size={12} aria-hidden="true" /></a></li>)}</ul></details>}
        </div>;
      })}
      {navigationGroups(catalog).filter(group => group.upcoming.length > 0).map(group => <div key={group.id} className="track-card upcoming-track"><span className="track-group-label">{t(group.name)}</span><h3><CircleDashed size={18} aria-hidden="true" />{group.upcoming.map(item => t(item.name)).join(" · ")}</h3><span className="upcoming-badge">{t("Coming soon")}</span><p>{t("Benchmarks are in development. Stay tuned.")}</p></div>)}
      </div>
    </section>
    {exampleTrack && <ExampleDialog key={exampleTrack.id} title={exampleTrack.name} description={exampleTrack.description} benchmarks={exampleTrack.benchmarks.filter(item => item.example)} onClose={() => setExampleTrack(null)} t={t} />}
    <EvaluationReports catalog={catalog} snapshots={snapshots} t={t} language={language} />
    <section className="community" id="community" aria-labelledby="community-heading">
      <div className="community-options">
        <h2 id="community-heading">Webstone Community</h2>
        <span>{t("Projects and GitHub stars as of")} <time dateTime={communityAsOf}>{communityAsOf}</time></span>
        <label>{t("Project type")} <select value={projectType} onChange={event => setProjectType(event.target.value)}>
          <option value="">{t("All types")}</option>
          {projectTypes.map(type => <option key={type} value={type}>{t(type)}</option>)}
        </select></label>
      </div>
      <table aria-labelledby="community-heading">
        <thead><tr>
          <th scope="col">{t("Use case")}</th>
          <th scope="col">{t("Project and source")}</th>
          <th scope="col">{t("Type")}</th>
          <th scope="col">{t("How it uses Webstone or LexBench")}</th>
        </tr></thead>
        {communityExamples.map(({ title, projects: all }) => {
          const projects = all.filter(project => !projectType || project.type === projectType);
          if (!projects.length) return null;
          return <tbody key={title}>
            {projects.map(({ name, href, use, type, repo, stars }, index) => <tr key={name}>
              {index === 0 && <th scope="rowgroup" rowSpan={projects.length}>{t(title)} ({projects.length})</th>}
              <td>
                <a href={href} target="_blank" rel="noreferrer">{name} <ArrowUpRight size={13} aria-hidden="true" /><span className="sr-only"> ({t("opens in a new tab")})</span></a>
                {repo && <a className="community-stars" href={`https://github.com/${repo}`} target="_blank" rel="noreferrer"><span className="sr-only">{name} GitHub </span>★{"\u00a0"}{stars.toLocaleString("en-US")}<span className="sr-only"> ({t("opens in a new tab")})</span></a>}
              </td>
              <td>{t(type)}</td>
              <td>{t(use)}</td>
            </tr>)}
          </tbody>;
        })}
      </table>
    </section>
  </div>;
}

function AgentPrompt({ id, prompt, t }: { id: string; prompt: string; t: Props["t"] }) {
  const [copyStatus, setCopyStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);

  async function copyPrompt({currentTarget}: React.MouseEvent<HTMLButtonElement>) {
    const button = currentTarget as HTMLButtonElement & {earlyCopy?: Promise<boolean>};
    const early = button.earlyCopy;
    delete button.earlyCopy;
    const copied = early ?? Promise.resolve().then(() => navigator.clipboard.writeText(prompt)).then(() => true, () => false);
    if (!await copied) {
      setCopyStatus("Select and copy the prompt below.");
      promptRef.current?.focus();
      promptRef.current?.select();
      return;
    }
    setCopyStatus("Prompt copied");
  }

  return (
    <div className="prompt-panel">
      <button type="button" data-prompt={prompt} onClick={copyPrompt}><Clipboard size={16} aria-hidden="true" />{t(copyStatus === "Prompt copied" ? copyStatus : "Copy prompt")}</button>
      <span className="sr-only" role="status">{copyStatus && t(copyStatus)}</span>
      {copyStatus === "Select and copy the prompt below." && <textarea ref={promptRef} id={id} aria-label={t("Copy prompt")} readOnly value={prompt} autoFocus onFocus={event => event.currentTarget.select()} />}
      {copyStatus === "Select and copy the prompt below." && <p className="copy-hint">{t("Prompt selected. Use your device’s copy command.")}</p>}
    </div>
  );
}
