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

type CommunityProject = { name: string; type: string; href: string; use: string; issue?: number } & (
  | { repo: string; stars: number }
  | { repo?: never; stars?: never }
);
const communityAsOf = "2026-12-30";
const communityExamples: { title: string; projects: CommunityProject[] }[] = [
  {
    title: "Page reading",
    projects: [
      { name: "All-Crawl-System", type: "Web toolkit", repo: "ratneshdagli/All-Crawl-System", stars: 0, href: "https://github.com/ratneshdagli/All-Crawl-System/blob/5e3313251a71cad242572a005dd98700f1156171/benchmarks/lexbench_score.py", use: "Scores saved pages against Webstone’s main content requirements." },
      { name: "oh-my-pi", type: "Coding agent", repo: "can1357/oh-my-pi", stars: 42242, href: "https://github.com/can1357/oh-my-pi/commit/4ff706c0e8be1d9c7349fca9f66944db3f98910b", use: "Switched to full-page reading after 18 of 30 pages passed, up from 8." },
      { name: "Lightpanda", type: "Browser engine", repo: "lightpanda-io/browser", stars: 44102, href: "https://github.com/lightpanda-io/browser/pull/5364", use: "Fixed missing iframe text in Markdown and semantic trees after failed Webstone tests." },
      { name: "Moli", type: "Browser engine", repo: "lexmount/moli", stars: 25725, href: "https://github.com/lexmount/webstone/pull/494", use: "Contributed eight Web Fetch profiles for Moli 1.1.31, one per task category." },
      { name: "pageon", type: "Browser engine", repo: "hupe1980/pageon", stars: 1, href: "https://github.com/hupe1980/pageon/commit/90c0c159d7f735238fef82ea24cea6e8d72eec3b", use: "Runs pageon and Chromium side by side with the same Webstone scorer." },
    ],
  },
  {
    title: "API evaluation",
    projects: [
      { name: "Diting", type: "Browser engine", repo: "yinnho/diting", stars: 30, href: "https://github.com/lexmount/webstone/pull/537", use: "Added self-hosted search and proposed separate Main and Full Web Fetch runs.", issue: 571 },
      { name: "EveryInfra", type: "Web API", href: "https://github.com/lexmount/webstone/pull/579#measurement-report", use: "EveryInfra Web returned 540 useful results in 745 slots. Read passed 102 of 530 tasks.", issue: 568 },
      { name: "TinyFish", type: "Web API", href: "https://github.com/lexmount/webstone/pull/576#measurement-report", use: "TinySearch returned 610 useful results in 745 slots and found labeled sources for 558 of 831 questions.", issue: 569 },
      { name: "MrScraper", type: "Web API", href: "https://github.com/lexmount/webstone/pull/473", use: "Added a JSON adapter and requested product extraction tests on Zyte and SWDE.", issue: 567 },
    ],
  },
  {
    title: "Browser compatibility",
    projects: [
      { name: "Webfold", type: "Browser engine", repo: "webfold-ai/webfold", stars: 2, href: "https://webfold.ai/benchmarks/browser-compatibility/", use: "Passed 1,925 of 1,928 LexBench compatibility tests. Chrome passed all on the same host." },
      { name: "Clearcote", type: "Browser engine", repo: "clearcotelabs/clearcote-browser", href: "https://github.com/lexmount/webstone/pull/560", use: "Local replay check with Chromium. Both passed 25/30 locally and 27/30 in Docker.", issue: 570, stars: 338 },
    ],
  },
  {
    title: "Engineering",
    projects: [
      { name: "agents.nix", type: "Package manager", repo: "sudosubin/agents.nix", href: "https://github.com/sudosubin/agents.nix/pull/309333", use: "Updated the Webstone agent skill from 0.12.0 to 0.13.0 for Nix users.", stars: 26 },
      { name: "TristanIsK", type: "Contributor", href: "https://github.com/lexmount/webstone/pull/559", use: "Enabled benchmark runs to build and reuse images from experiment branches." },
      { name: "DX39062", type: "Contributor", href: "https://github.com/lexmount/webstone/pull/538", use: "Fixed early timeouts when replay waits for text to appear." },
    ],
  },
  {
    title: "Method reuse",
    projects: [
      { name: "LiveStage", type: "Benchmark framework", repo: "lexmount/livestage", stars: 10, href: "https://github.com/lexmount/livestage/blob/main/README.md", use: "Uses Webstone’s scheduler and report template for Lexmount’s desktop agent evaluations." },
      { name: "AI-Skills", type: "Agent skill", repo: "luotiandong799-coder/AI-Skills", stars: 1, href: "https://github.com/luotiandong799-coder/AI-Skills/blob/64b3015ab0bfd4730362c5847989683ae72f8c47/research/web-scrape/SKILL.md", use: "Checks request success, page validity and content completeness separately." },
    ],
  },
  {
    title: "News",
    projects: [
      { name: "The Primary", type: "News outlet", href: "https://theprimary.com/ai-tech/2026-12-28/web-requests-returning-success-codes-often-deliver-empty-pages-to-automated-agents#arthist", use: "Dec 28 · Explained why HTTP 200 can hide missing content in 532 Web Fetch tasks." },
      { name: "Data Phoenix", type: "News outlet", href: "https://dataphoenix.info/news/lexbench-web-fetch-moli-chromium-browser-tests", use: "Covered the 90-task gap between Moli and Chromium despite equal request success rates." },
      { name: "Agents Report", type: "Technical blog", href: "https://www.agents-report.net/lexbench-web-fetch-agent-browser-benchmark/", use: "Explained the eight Web Fetch task categories for browser agents." },
      { name: "aixai.ru", type: "Technical blog", href: "https://aixai.ru/blog/lexbench-web-fetch/", use: "Used Web Fetch to explain how to check the content an agent receives." },
    ],
  },
  {
    title: "Citations",
    projects: [
      { name: "Benchmark Almanac", type: "Benchmark catalog", repo: "brianlzhou/benchmark-almanac", stars: 13, href: "https://github.com/brianlzhou/benchmark-almanac/pull/1005", use: "Compiled published LexBench results and separated changes in scoring from new runs." },
      { name: "ScrapingBee", type: "Technical blog", href: "https://www.scrapingbee.com/blog/moli-headless-browser/", use: "Cited LexBench results in a guide to switching browsers for web scraping." },
      { name: "OSU NLP", type: "Research index", repo: "OSU-NLP-Group/GUI-Agents-Paper-List", href: "https://github.com/OSU-NLP-Group/GUI-Agents-Paper-List/blob/ce485551a215a1590076b8b3b83b3173f04e9eaf/adjacent.yaml", use: "Indexed the Web Fetch paper and dataset for GUI agent researchers.", stars: 947 },
      { name: "FrontierMiningAI", type: "Benchmark catalog", repo: "FrontierMiningAI/ai-benchmarks", href: "https://github.com/FrontierMiningAI/ai-benchmarks/commit/68f9efc63e0cde9d6c453fa868613ee30e934103", use: "Added LexBench-Web-Fetch and linked its Hugging Face dataset.", stars: 0 },
      { name: "BiModalDesign", type: "Research digest", repo: "jgoldfoot/BiModalDesign", href: "https://github.com/jgoldfoot/BiModalDesign/pull/207", use: "Used the paper to explain why a successful request can return unusable content.", stars: 2 },
      { name: "Fodev JEO", type: "Technical blog", href: "https://akillness.github.io/posts/moli-benchmark-provenance-audit/", use: "Traced Moli’s compatibility and resource figures to tests with different sample sizes." },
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
  const [useCase, setUseCase] = useState("");
  const matching = communityExamples.flatMap(({title, projects}) =>
    projects.filter(project => !projectType || project.type === projectType).map(project => ({title, project}))
  );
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
        <h2><a href="https://lexmount.com/" target="_blank" rel="noopener" referrerPolicy="origin">
          <b>{t("About Lexmount")}</b><ArrowUpRight size={15} aria-hidden="true" />
        </a></h2>
        <p>{t("We build apps and infrastructure for AI agents that use browsers and computers.")}</p>
        <nav aria-label={t("Lexmount projects")}>
          {[
            { name: "Lexmount Browser", logo: "/brand/browser.png", href: "https://browser.lexmount.com/",
              description: t("Cloud browsers for agents"), compact: t("Cloud sessions") },
            { name: "Yours", logo: "/brand/yours.png", href: "https://yours.lexmount.com/artifact-site",
              description: t("Host and share agent work"), compact: t("Share agent work") },
            { name: "Moli", logo: "/brand/moli.png", href: "https://github.com/lexmount/moli",
              description: t("Fast, precise, memory-efficient agent-native browser"), compact: t("Fast, precise, low-RAM browser") },
            { name: "LiveStage", logo: "/brand/livestage.svg", href: language === "zh" ? "https://livestage.lexmount.io/zh" : "https://livestage.lexmount.io/",
              description: t("How do Skydive and Freefall handle interruptions?"), compact: t("Can you interrupt Skydive?") },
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
        <label>{t("Project type")} <select value={projectType} onChange={event => { setProjectType(event.target.value); setUseCase(""); }}>
          <option value="">{t("All types")}</option>
          {projectTypes.map(type => <option key={type} value={type}>{t(type)}</option>)}
        </select></label>
      </div>
      <div className="community-filters" role="group" aria-label={t("Use case")}>
        {["", ...communityExamples.map(group => group.title)].map(title => {
          const count = matching.filter(item => !title || item.title === title).length;
          return <button key={title} aria-pressed={useCase === title} disabled={!count}
            onClick={() => setUseCase(title)}>
            {t(title || "All uses")} <span>{count}</span>
          </button>;
        })}
      </div>
      <ul className="community-list">
        {matching.filter(item => !useCase || item.title === useCase).map(({title, project}) => {
          const {name, href, type, repo, stars, use, issue} = project;
          return <li key={name}>
            <div className="community-name">
              <a href={href} target="_blank" rel="noreferrer">{name} <ArrowUpRight size={13} aria-hidden="true" /><span className="sr-only"> ({t("opens in a new tab")})</span></a>
              {repo && <a className="community-stars" href={`https://github.com/${repo}`} target="_blank" rel="noreferrer"><span className="sr-only">{name} GitHub </span>★{"\u00a0"}{stars.toLocaleString("en-US")}<span className="sr-only"> ({t("opens in a new tab")})</span></a>}
            </div>
            <div className="community-tags"><span>{t(title)}</span>{t(type)}
              {issue && <a href={`https://github.com/lexmount/webstone/issues/${issue}`} target="_blank" rel="noreferrer">
                <span className="sr-only">{name} {t("Evaluation request")} </span>#{issue}<span className="sr-only"> ({t("opens in a new tab")})</span>
              </a>}
            </div>
            <p>{t(use)}</p>
          </li>;
        })}
      </ul>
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
