"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, BookOpenText, Bot, Clipboard, Download, FileJson2, Gauge, Globe2, MousePointerClick, Search, Server, ShieldCheck, Star } from "lucide-react";
import { trackHref, benchmarkHref, evaluationReports, reportCards, DATASETS_URL, EVALUATION_URL, EVALUATION_SKILL, SUBMISSION_SKILL, SUBMISSION_URL, FEEDBACK_URL, WEBSTONE_REPOSITORY_URL, trackOverview } from "../lib/overview";
import ExampleDialog from "./example-dialog";
import type { Language } from "../lib/i18n";
import type { ReportReference } from "../lib/overview";
import type { BenchmarkInfo, Catalog } from "../lib/results";

type Props = { catalog: Catalog; snapshots: ReportReference[]; language?: Language; t: (value: string) => string };
export const TRACK_ICONS: Record<string, typeof Globe2> = {
  "webfetch-api": Download, webextract: FileJson2, websearch: Search,
  webfetch: Globe2, "trajectory-replay": Bot, browserarena: Server,
  captcha: ShieldCheck, "browser-engine": Gauge, "browser-use": MousePointerClick,
};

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

function ReportEntry({ links, t }: {
  links: ReturnType<typeof evaluationReports>; t: Props["t"];
}) {
  const first = links[0];
  const titles = links.map(link => t(link.title).split(/\s*·\s*/));
  const heading = titles[0].slice(0, -1).join(" · ");
  const compact = links.length > 1 && heading && titles.every(parts => parts.slice(0, -1).join(" · ") === heading);
  return <>
    <h3>
      {compact && heading}
      <span className={links.length > 1 ? "report-scopes" : undefined}>
        {links.map((link, index) => <a key={link.source} data-report={link.source} href={link.href} hrefLang={link.language} target="_blank" rel="noreferrer">
          {compact && <span className="sr-only">{heading} · </span>}
          {compact ? titles[index].at(-1) : t(link.title)}{"\u00a0"}<ArrowUpRight size={15} aria-hidden="true" /><span className="sr-only"> ({t("opens in a new tab")})</span>
        </a>)}
      </span>
    </h3>
    <p>{[...new Set(links.map(link => t(link.summary)))].join(" ")}</p>
    <div className="article-date">{first.official && !first.blog && <strong>{t("Official report")} · </strong>}{t("Published")} <time dateTime={first.publishedAt}>{first.date}</time>{first.language && !first.bilingual && (first.language === "zh" ? " · 中文" : " · English")}</div>
  </>;
}

type Articles = ReturnType<typeof evaluationReports>;

function Shelf({ articles, t, blog = false, rows = 1, children, filter }: {
  articles: Articles; t: Props["t"]; blog?: boolean; rows?: number; children?: React.ReactNode; filter: string;
}) {
  const id = blog ? "blog" : "reports";
  if (!articles.length && !children) return null;
  return <section className="evaluation-articles" id={id} aria-labelledby={id+"-heading"}>
    <h2 id={id+"-heading"}>{t(blog ? "Blog" : "Reports")}</h2>
    {children}
    {!articles.length && <p role="status">{t("No blog posts for this selection.")}</p>}
    <ArticlePages key={filter} articles={articles} t={t} blog={blog} rows={rows} />
  </section>;
}

function ArticlePages({ articles, t, blog, rows }: {
  articles: Articles; t: Props["t"]; blog: boolean; rows: number;
}) {
  const reports = reportCards(articles);
  const [page, setPage] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState(3 * rows);
  useEffect(() => {
    const node=grid.current;
    if (!node) return;
    const measure = () => {
      const columns = window.getComputedStyle(node).gridTemplateColumns.split(" ").filter(Boolean).length;
      const size=Math.max(1,columns)*rows;
      setPageSize(size);
      setPage(current=>Math.min(current,Math.max(0,Math.ceil(reports.length/size)-1)));
    };
    measure();
    const observer = new window.ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [reports.length, rows]);
  const pageCount = Math.ceil(reports.length / pageSize);
  const selectedPage = Math.min(page, Math.max(0, pageCount - 1));
  const visible = reports.slice(selectedPage * pageSize, (selectedPage + 1) * pageSize);
  const columns = pageSize / rows;
  const lines = [visible.slice(0,columns),visible.slice(columns)].filter(row=>row.length);
  return <>
    <div className="article-grid" ref={grid} data-page-size={pageSize}>
      {lines.map(row=><div key={row[0].article.source} className="article-row">{row.map(({article,links}) => {
      const Icon = TRACK_ICONS[article.track.id] ?? BookOpenText;
      return <article key={article.source} className="article-card" data-report={article.source} data-track={article.track.id}>
        <a className="article-topic" href={article.track.overview ? trackHref(article.track.id) : benchmarkHref(article.trackLanding.id)}>
          <Icon size={18} aria-hidden="true" /><span>{t(article.track.name)}{article.groupLabel && " · "+t(article.groupLabel)}</span>
        </a>
        <ReportEntry links={links} t={t} />
        <div className="article-tags">
          <span className="article-related-label">{t("Benchmarks")}</span>
          {article.benchmarks.map(benchmark => <a key={benchmark.id} href={benchmarkHref(benchmark.id)}>{t(benchmark.name)} <ArrowRight size={12} aria-hidden="true" /></a>)}
        </div>
      </article>;
    })}</div>)}
    </div>
    {pageCount > 1 && <nav className="report-pagination" aria-label={t(blog ? "Blog pages" : "Report pages")}>
      <button disabled={selectedPage === 0} onClick={() => setPage(selectedPage - 1)}>{t("Previous")}</button>
      <span role="status">{selectedPage + 1} / {pageCount}</span>
      <button disabled={selectedPage + 1 === pageCount} onClick={() => setPage(selectedPage + 1)}>{t("Next")}</button>
    </nav>}
  </>;
}

export function EvaluationReports({ catalog, snapshots, t, current, language = "en", articles, home = false }: Props & {
  current?: BenchmarkInfo; articles?: Articles; home?: boolean;
}) {
  const [trackId, setTrack] = useState("");
  const [benchId, setBench] = useState("");
  const [example, setExample] = useState(false);
  const tracks = trackOverview(catalog);
  const track = tracks.find(item => item.id === trackId);
  const matches = (articles ?? evaluationReports(catalog, snapshots, current, language)).filter(item =>
    (!trackId || item.track.id === trackId) && (!benchId || item.benchmarks.some(bench => bench.id === benchId)));
  const examples = track?.benchmarks.filter(bench => bench.example && (!benchId || bench.id === benchId)) ?? [];
  const filter = trackId + "/" + benchId;
  const rows = home ? 2 : 1;
  return <>
    <Shelf filter={filter} articles={matches.filter(item => item.blog)} blog rows={rows} t={t}>
      {home && <div className="publication-filters">
        <div role="group" aria-label={t("Track")}>
          <button aria-pressed={!trackId} onClick={() => {setTrack(""); setBench("");}}>{t("All tracks")}</button>
          {tracks.map(item => <button key={item.id} data-track={item.id} aria-pressed={trackId === item.id}
            onClick={() => {setTrack(item.id); setBench("");}}>
            {t(item.name)}{tracks.some(other => other.id !== item.id && other.name === item.name) && " · " + t(item.groupName)}
          </button>)}
        </div>
        {track && <div role="group" aria-label={t("Benchmarks")}>
          <button aria-pressed={!benchId} onClick={() => setBench("")}>{t("Any benchmark")}</button>
          {track.benchmarks.map(bench => <button key={bench.id} data-benchmark={bench.id} aria-pressed={benchId === bench.id} onClick={() => setBench(bench.id)}>{t(bench.name)}</button>)}
          {!!examples.length && <button className="example-open" aria-haspopup="dialog" onClick={() => setExample(true)}>{t("See an example")}</button>}
        </div>}
        {example && track && <ExampleDialog title={track.name} description={track.description} benchmarks={examples} onClose={() => setExample(false)} t={t} />}
      </div>}
    </Shelf>
    {!home && <Shelf filter={filter} articles={matches.filter(item => !item.blog)} t={t} />}
  </>;
}

export default function Home({ catalog, snapshots, methodCount, t, language = "en" }: Props & {methodCount:number}) {
  // The report grid changes height when it measures its columns on mount.
  useEffect(() => {
    if (window.location.hash !== "#community") return;
    const frame = requestAnimationFrame(() => document.getElementById("community")?.scrollIntoView({ behavior: "instant" }));
    return () => cancelAnimationFrame(frame);
  }, []);
  const [projectType, setProjectType] = useState("");
  const tracks = trackOverview(catalog);
  const articles = evaluationReports(catalog, snapshots, undefined, language);
  const count = new Set(tracks.flatMap(track => track.benchmarks.map(benchmark => benchmark.name))).size;
  const firstBenchmark = tracks.flatMap(track => track.benchmarks)[0];
  const evaluationPrompt = t("Install and use the Webstone evaluation skill at {skill} to evaluate [the tools or models I want to compare].").replace("{skill}", EVALUATION_SKILL) + " " + t("Before running, check the site catalog for example.taskId or demoTaskId. A fresh screen recording of that task for each method is strongly recommended but optional. Keep it private unless I approve publication.");
  const submissionPrompt = t("Install the Webstone submission skill at {skill} and use it to submit these benchmark results and public evidence as a pull request to lexmount/webstone-site.").replace("{skill}", SUBMISSION_SKILL) + " " + t("Run npm run demos in the site checkout. Strongly recommend an optional screen recording of the designated task per method. Refresh it with each result update or omit it. Label replays. Only link clips approved for public release.");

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
        <div><dt>{t("Methods")}</dt><dd>{methodCount}</dd></div>
        <div><dt>{t("Blogs")}</dt><dd>{articles.filter(item => item.blog).length}</dd></div>
      </dl>
      <div className="overview-about">
        <nav aria-label={t("Lexmount projects")}>
          <a className="company" href="https://lexmount.com/" target="_blank" rel="noopener" referrerPolicy="origin">
            <img src="/brand/lexmount.png" alt="" width={24} height={24} /><b>{t("About Lexmount")}</b><ArrowUpRight size={14} aria-hidden="true" />
            <span>{t("Agent apps and infrastructure for browsers and computers")}</span>
            <span className="compact-copy">{t("Apps & infrastructure")}</span>
          </a>
          {[
            { name: "Lexmount Browser", logo: "/brand/browser.png", href: "https://browser.lexmount.com/",
              description: t("Cloud browsers for agents"), compact: t("Cloud sessions") },
            { name: "Yours", logo: "/brand/yours.png", href: "https://yours.lexmount.com/artifact-site",
              description: t("Host and share agent work"), compact: t("Share agent work") },
            { name: "Moli", logo: "/brand/moli.png", href: "https://github.com/lexmount/moli",
              description: t("Fast, precise, memory-efficient agent-native browser"), compact: t("Fast, precise, low-RAM browser") },
            { name: "LiveStage", logo: "/brand/livestage.svg", href: language === "zh" ? "https://livestage.lexmount.io/zh" : "https://livestage.lexmount.io/",
              description: t("Skydive vs. Freefall on apps, games & interruptions"), compact: t("Apps, games & interruptions") },
          ].map(({ name, logo, href, description, compact }) => (
            <a key={name} href={href} target="_blank" rel="noopener" referrerPolicy="origin">
              <img src={logo} alt="" width={24} height={24} /><b>{name}</b><ArrowUpRight size={14} aria-hidden="true" />
              <span>{description}</span><span className="compact-copy">{compact}</span>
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
        <p>{t("Submit results and evidence. A recording of the shared task is optional but encouraged.")}</p>
        <div className="getting-started-actions"><AgentPrompt id="submission-prompt" prompt={submissionPrompt} t={t} /><a href={SUBMISSION_URL} target="_blank" rel="noreferrer">webstone-site <ArrowUpRight size={14} aria-hidden="true" /></a></div>
      </article>
      <article className="getting-started-card">
        <img src="/huggingface.svg" width={25} height={25} alt="" aria-hidden="true" />
        <h2>{t("Get datasets")}</h2>
        <p>{t("Browse the dataset cards, tasks and reference data.")}</p>
        <div className="getting-started-actions"><a className="dataset-action" href={DATASETS_URL} target="_blank" rel="noreferrer">{t("Datasets")} <ArrowUpRight size={16} aria-hidden="true" /></a></div>
      </article>
    </section>
    <EvaluationReports home articles={articles} catalog={catalog} snapshots={snapshots} t={t} language={language} />
    <section className="community" id="community" aria-labelledby="community-heading">
      <div className="community-options">
        <h2 id="community-heading">Community</h2>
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
