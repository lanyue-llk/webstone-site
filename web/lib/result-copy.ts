import type { Language } from "./i18n.ts";
import { canonicalVersion } from "./result-version.mjs";
import type { BenchmarkInfo, Snapshot } from "./results.ts";

export function isMainContent(id?: string) {
  return id === "main-content-v5" || id === "main-content";
}

export function resultVersionLabel(version: string, definitionId?: string) {
  const value = canonicalVersion(version);
  if (isMainContent(definitionId)) return `Main content · ${value}`;
  if (definitionId === "full-content") return `Full content · ${value}`;
  return value;
}

// Dataset tags identify the task population. A result release can change
// methods or scoring independently of this version.
const taskSetVersions: Readonly<Partial<Record<string, string>>> = {
  "lexbench-webfetch-v1": "v1.0.0",
  "lexbench-webfetch-v1.1.0": "v1.0.0",
  "lexbench-webfetch-v2.0.0": "v1.0.0",
  "lexbench-webfetch-v2.1.0": "v1.0.0",
  "lexbench-webfetch-v5.0.0": "v5.0.0",
  "lexbench-webfetch-api-v1.0.0": "v3.0.0",
  "lexbench-webfetch-api-v1.2.0": "v3.0.0",
  "lexbench-webfetch-api-v1.1.0": "v3.0.0",
  "lexbench-webfetch-api-v1.3.0": "v3.0.0",
  "lexbench-webfetch-api-v1.4.0": "v3.0.0",
  "lexbench-swde-v1": "v1.0.0",
  "lexbench-swde-v1.0.1": "v1.0.0",
  "lexbench-zyte-product-extraction-v1": "v1.0.0",
  "lexbench-zyte-product-extraction-v1.0.1": "v1.1.0",
  "simpleqa-verified-v1": "v1.0.0",
  "simpleqa-verified-v2": "v1.0.0",
  "simpleqa-verified-v3.0.0": "v2.0.0",
  "simpleqa-verified-excerpts-v1": "v1.0.0",
  "simpleqa-verified-excerpts-v2.0.0": "v2.0.0",
  "simpleqa-verified-answers-v1": "v1.0.0",
  "simpleqa-verified-answers-v2.0.0": "v2.0.0",
};

// A named subset or upstream edition can exist without a release tag.
// Keep it distinct from a pinned commit and the site's own result number.
const populations: Partial<Record<string, string>> = {
  "bu-bench-v1": "v1",
  "bu-bench-v2-1": "v2.1",
  "odysseys-v1": "v1",
  "online-mind2web": "Online-Mind2Web · 300",
  "webvoyager": "WebVoyager · 512",
  "osworld": "OSWorld · 75",
  "lexbench-headless-372": "Headless · 372",
};

export function taskSetLink(info: BenchmarkInfo, snapshot: Snapshot) {
  const url = info.datasetUrl;
  const version = taskSetVersions[snapshot.id];
  if (version) return {label: version, href: url + "/tree/" + version};
  if (snapshot.id === "lexbench-web-extract-v1.0.0" || snapshot.id === "lexbench-web-extract-v1.1.0")
    return {label: "v1.2.0", href: url + "/tree/fef78a3900ad96eda8f25f8c482c41fed08dee79"};
  const revision = snapshot.source?.revision;
  if (revision && /^[0-9a-f]{40}$/.test(revision) && url.includes("/tree/" + revision + "/"))
    return {label: revision.slice(0, 8), href: url};
  const dataset = snapshot.source?.dataset;
  const tree = url + "/tree/" + revision;
  if (revision && /^[0-9a-f]{40}$/.test(revision) && /^https:\/\/huggingface\.co\/datasets\/[^/]+\/[^/?#]+$/.test(url) &&
      (dataset === tree || dataset?.startsWith(tree + "/")))
    return {label: revision.slice(0, 8), href: tree};
  if (revision && /^[0-9a-f]{40}$/.test(revision) && url.includes("/tree/main/"))
    return {label: revision.slice(0, 8), href: url.replace("/tree/main/", "/tree/" + revision + "/")};
  if (info.id === "webmainbench") return {label: "v1.0.0", href: url + "/tree/v1.0.0"};
  if (info.id === "webarena-verified") return {label: "full-812-v1", href: url + "/viewer/full-812-v1"};
  if (info.searchGroup === "scenarios") return {label: "scenarios-v2", href: url + "/viewer/scenarios-v2"};
  const label = populations[info.id];
  return label ? {label, href: url} : null;
}

type Copy = [english: string, chinese: string];

const webFetch: Copy = [
  "430 tasks across seven website and content categories, including 17 embedded-media and three direct-media tasks.",
  "430 道任务分为七类，其中嵌入媒体 17 道，直链媒体 3 道。",
];
const webMain: Copy = ["545 frozen HTML pages, scored on full text, code, formulas, table content and table structure.", "545 份冻结 HTML，评测全文、代码、公式、表格内容和表格结构。"];
const scenarios: Copy = ["149 scenario queries. Search results, supplemental text and generated answers are scored separately.", "149 道场景题，搜索结果、补充原文和生成答案分别评分。"];
const factual773: Copy = ["Quality scores use 773 questions with valid references; timing covers all 831 questions.", "质量评分采用参考资料有效的 773 道题，耗时统计覆盖全部 831 道题。"];
const factual831: Copy = ["Quality and timing cover the same 831 factual questions.", "质量评分和耗时统计均覆盖同一批 831 道事实题。"];
const replay: Copy = ["812 WebArena-Verified tasks executed as fixed action sequences.", "按固定操作序列执行 812 个 WebArena-Verified 任务。"];
const swde: Copy = ["800 archived pages. Full-page exact match uses 740 pages; null handling uses 25 empty reference fields across 24 pages.", "800 份归档网页；整页全对率按 740 页计算，空值处理使用 24 页中的 25 个空参考字段。"];
const zyte: Copy = ["140 product pages, with six empty reference fields across six pages for null handling.", "140 个商品页，空值处理使用 6 页中的 6 个空参考字段。"];

// Attempt counts and missing denominators apply only to the reported edition.
const editionScopes: Record<string, Copy> = {
  "webarena-verified-v1.2.0": ["812 fixed trajectories per browser. Moli retried two server timeouts. Timings use its final attempts. Retry policies may differ across browsers.", "每款浏览器回放 812 条固定轨迹。Moli 遇到两次服务端超时，重试后按最后一次统计耗时。其他浏览器的重试规则可能不同。"],
  "blood-browser-benchmarks-v1.0.0": ["27 trials per browser on Apple M4 Pro. Three crawls of 933 URLs, three batches of 100 product checks, 20 screenshots and one size measurement.", "每款浏览器在 Apple M4 Pro 上测 27 次。爬取 933 个网址和连续检查 100 次商品页各测 3 轮，另测 20 次截图和 1 次解压体积。"],
  "lexbench-webfetch-api-v1.4.0": ["530 tasks across eight categories. EveryInfra used Full content. The other 16 methods retain their recorded scoring rules and timings.", "共 530 题，分为八类。EveryInfra 按完整内容评分，其他 16 种方法沿用各自的评分规则和耗时记录。"],
  "lexbench-headless-372-v4.0.0": ["372 tasks in four driver groups. All three attempts must pass. Times cover all 1,116 attempts per browser, including failures and timeouts. CPU models varied across hosts.", "372 道题按驱动类型分成四组，每题三次都成功才算通过。每款浏览器的耗时统计包含全部 1,116 次尝试，包括失败和超时。各主机的 CPU 型号不同。"],
  "lexbench-headless-372-v3.1.0": ["372 tasks, three attempts each, 2 CPU cores and 4 GiB per browser. Only three passes count. The retests cover launch settings, driver compatibility and timeouts.", "共 372 题，每款浏览器限用 2 核 CPU 和 4 GiB 内存。每题三次全过才算通过。复测覆盖启动设置、驱动兼容性和超时问题。"],
  "lexbench-headless-372-v3.0.0": ["372 tasks, three attempts per task. Each browser ran with 2 CPU cores and 4 GiB of memory.", "共 372 题，每题运行三次。每款浏览器限用 2 核 CPU 和 4 GiB 内存。"],
  "bu-bench-v1-v1.0.0": ["Published BU Bench v1 results use different attempt policies. Cook's 94% uses each task's best graded run, with up to nine runs; its first-run rate is 84%. Costs retain each source's billing basis.", "BU Bench v1 的公开结果采用不同尝试策略。Cook 的 94% 按每题最佳结果计算，最多运行九次；首次运行通过率为 84%。成本保留各来源的统计口径。"],
  "online-mind2web-v1.0.0": ["The linked report describes 300 Online-Mind2Web tasks. Participants use different judges; the 98.96% result has no disclosed numerator or scored denominator. Costs retain each source's billing basis.", "关联报告描述了 300 道 Online-Mind2Web 任务。各方案采用的裁判不同；98.96% 这一结果未披露通过数和评分分母。成本保留各来源的统计口径。"],
  "webvoyager-v1.0.0": ["The linked report describes 512 tasks across 13 websites. Other participant reports use different task populations; the 98.95% result has no disclosed numerator or scored denominator. Costs retain each source's billing basis.", "关联报告描述了 13 个网站的 512 道任务，其他方案的来源报告使用不同题目范围；98.95% 这一结果未披露通过数和评分分母。成本保留各来源的统计口径。"],
};

const scopes: Record<string, Copy> = {
  "lexbench-webfetch-api-v1.3.0": ["Across 530 tasks, Kimi Fetch API, Z.AI Web Reader, Claude Web Fetch and Firecrawl Local recorded Full content. The other 12 methods did not record a content scope.", "共 530 项任务。Kimi Fetch API、Z.AI Web Reader、Claude Web Fetch 和 Firecrawl Local 的评分记录均标明 Full content，其余 12 款未注明评分范围。"],
  "lexbench-webfetch-api-v1.2.0": ["530 tasks across eight categories. Empty responses count as failed requests. Each method retains its recorded scoring rules and final-call latency.", "共 8 类 530 个任务。空返回计为请求失败。各方法沿用原评分规则，耗时取最后一次调用。"],
  "lexbench-webfetch-api-v1.1.0": ["530 tasks across eight categories. Empty responses count as failed requests. Each method retains its recorded scoring rules and final-call latency.", "共 8 类 530 个任务。空返回计为请求失败。各方法沿用原评分规则，耗时取最后一次调用。"],
  "lexbench-webfetch-api-v1.0.0": ["530 tasks across eight categories. Recorded scoring revisions differ by method; latency uses the final call and excludes earlier retries.", "8 类任务共 530 题，各方法保留原评分版本；耗时取最终一次调用，不含此前重试。"],
  "lexbench-webfetch-v1": webFetch,
  "lexbench-webfetch-v1.1.0": webFetch,
  "lexbench-webfetch-v2.0.0": webFetch,
  "lexbench-webfetch-v2.1.0": webFetch,
  "lexbench-webfetch-v11.0.0": ["Main content covers 524 unchanged tasks. The scorecard reports the eight English pages separately.", "主要内容按 524 道未改动的题目计分。8 道英文页面复测题在成绩表中单列。"],
  "lexbench-webfetch-v9.0.0": ["Moli 1.1.37 passed 427 of 532 tasks on core content. Switch to Full content to see how the same answers scored on all requirements.", "Moli 1.1.37 在 532 项任务中通过了 427 项。切换到 Full content，可查看同一批回答在完整要求下的成绩。"],
  "lexbench-webfetch-v7.0.0": ["Main content covers the core requirements of 532 tasks. Switch to Full content for the same answers under the complete requirements.", "Main content 考查 532 项任务的核心内容。切换到 Full content，可查看同一批回答在完整任务要求下的成绩。"],
  "lexbench-webfetch-v12.0.0": ["Full content covers 524 unchanged tasks. The scorecard reports the eight English pages separately.", "完整内容按 524 道未改动的题目计分。8 道英文页面复测题在成绩表中单列。"],
  "lexbench-webfetch-v10.0.0": ["Moli 1.1.37 passed 356 of 532 tasks under the full requirements for text, resources and files.", "按正文、资源和文件的完整要求评测，Moli 1.1.37 在 532 项任务中通过了 356 项。"],
  "lexbench-webfetch-v8.0.0": ["Full content covers text, resources and files across 532 tasks. Switch to Main content to compare the same answers on core task requirements.", "Full content 共 532 项任务，覆盖正文、资源和文件。切换到 Main content，可查看同一批回答在核心任务要求下的成绩。"],
  "lexbench-webfetch-v6.0.0": ["Diting’s original Full content results cover text, resources and files across 532 tasks.", "Diting 首次发布的 Full content 成绩涵盖 532 项任务，考查正文、资源和文件。"],
  "lexbench-webfetch-v5.0.0": ["532 Main content tasks across eight categories. Obscura used a different scorer version from the other four browsers. Latency includes failed final calls.", "共 8 类 532 道 Main content 任务，Obscura 的评分器版本与其他四款不同。耗时取末次调用，包含失败任务。"],
  "webmainbench-v1": webMain,
  "webmainbench-v1.1.0": webMain,
  "webmainbench-v2.0.0": webMain,
  "webmainbench-v2.1.0": webMain,
  "lexbench-websearch-v1": ["149 scenario queries. Mean latency covers 980 calls across both question sets.", "149 道场景题，平均耗时按两套题库合计 980 次调用计算。"],
  "lexbench-websearch-v2": scenarios,
  "lexbench-websearch-excerpts-v1": scenarios,
  "lexbench-websearch-answers-v1": scenarios,
  "simpleqa-verified-v1": ["773 factual questions. Mean latency covers 980 calls across both question sets.", "773 道事实题，平均耗时按两套题库合计 980 次调用计算。"],
  "simpleqa-verified-v2": factual773,
  "simpleqa-verified-excerpts-v1": factual773,
  "simpleqa-verified-answers-v1": factual773,
  "simpleqa-verified-v3.0.0": factual831,
  "simpleqa-verified-excerpts-v2.0.0": factual831,
  "simpleqa-verified-answers-v2.0.0": factual831,
  "lexbench-headless-372-v1": ["No ranking. Moli 1.1.4 ran 1 of 372 tasks and inherited 371 failures. The other six configurations ran all 372.", "Moli 1.1.4 只实测了 1 题，另 371 题沿用关联失败判定。其他六种配置实测了全部 372 题，本版不排名。"],
  "lexbench-headless-372-v2.0.0": ["No ranking. Moli 1.1.4 ran 1 of 372 functional tasks and inherited 371 failures. Resource statistics cover 1,045 calls across 209 common-pass tasks.", "Moli 1.1.4 只实测了 372 道功能题中的 1 题，另 371 题沿用关联失败判定，本版不排名。资源统计覆盖 209 道共同通过任务的 1,045 次调用。"],
  "webarena-verified-v1": replay,
  "webarena-verified-v1.1.0": replay,
  "lexbench-web-extract-v1.1.0": ["811 queries on 434 pages. The four agent runs used supplied URLs on December 27. The other 11 methods retain their earlier results.", "434 个网页，共 811 道题。四组 Agent 在 12 月 27 日读取指定网址，其余 11 种方法沿用此前的结果。"],
  "lexbench-web-extract-v1.0.0": ["811 queries on 434 live pages. A page passes when all its queries pass.", "434 个在线网页，共 811 道题。每页所有题均通过才算该页全对。"],
  "lexbench-swde-v1": swde,
  "lexbench-swde-v1.0.1": swde,
  "lexbench-zyte-product-extraction-v1": zyte,
  "lexbench-zyte-product-extraction-v1.0.1": zyte,
  "osworld-v1.0.0": ["75 OSWorld browser and web-to-document tasks.", "75 道 OSWorld 浏览器及网页与文档联动任务。"],
};

export type ScopeSnapshot = {
  id: string;
  version?: string;
  datasetDifference?: string;
  translations?: Partial<Record<Language, Record<string, string>>>;
  benchmarks?: Array<{ id: string }>;
  release?: { kind?: string; previous?: string | null };
};

const versionSuffix = /^([a-z0-9-]+)-(v[1-9]\d*(?:\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))?)$/;

function canonicalScopeKey(id: string): string | null {
  const match = versionSuffix.exec(id);
  if (!match) return null;
  try {
    return `${match[1]}-${canonicalVersion(match[2])}`;
  } catch {
    return null;
  }
}

const canonicalScopes = new Map<string, Copy>();
for (const [id, copy] of Object.entries(scopes)) {
  const key = canonicalScopeKey(id);
  if (key && !canonicalScopes.has(key)) canonicalScopes.set(key, copy);
}

export function evaluationScopeCopy(
  target: string | ScopeSnapshot,
  language: Language,
  snapshots?: readonly ScopeSnapshot[],
) {
  const index = language === "zh" ? 1 : 0;
  const id = typeof target === "string" ? target : target.id;
  const direct = editionScopes[id] ?? scopes[id] ?? (canonicalScopeKey(id) ? canonicalScopes.get(canonicalScopeKey(id)!) : undefined);
  if (direct) return direct[index];
  if (typeof target === "string") return null;

  const byId = snapshots ? new Map(snapshots.map(item => [item.id, item])) : null;
  const byCanonical = new Map<string, ScopeSnapshot>();
  for (const item of snapshots ?? []) {
    const benchmarkId = item.benchmarks?.[0]?.id;
    let key: string | null = null;
    if (benchmarkId && item.version) {
      try { key = `${benchmarkId}-${canonicalVersion(item.version)}`; } catch { key = null; }
    }
    key ??= canonicalScopeKey(item.id);
    if (key && !byCanonical.has(key)) byCanonical.set(key, item);
  }

  const visited = new Set<string>([target.id]);
  const startCanonical = canonicalScopeKey(target.id);
  if (startCanonical) visited.add(startCanonical);
  let current: ScopeSnapshot | undefined = target;
  while (current?.release?.kind !== "protocol" && current?.release?.previous) {
    const benchmarkId: string | undefined = current.benchmarks?.[0]?.id;
    if (!benchmarkId) break;
    const rawPreviousId: string = `${benchmarkId}-${current.release.previous}`;
    let canonicalPreviousId: string | null = null;
    try {
      canonicalPreviousId = `${benchmarkId}-${canonicalVersion(current.release.previous)}`;
    } catch {
      canonicalPreviousId = null;
    }
    const visitKey = canonicalPreviousId ?? rawPreviousId;
    if (visited.has(visitKey)) break;
    visited.add(visitKey);
    const inherited = scopes[rawPreviousId] ?? (canonicalPreviousId ? canonicalScopes.get(canonicalPreviousId) : undefined);
    if (inherited) return inherited[index];
    current = byId?.get(rawPreviousId) ?? (canonicalPreviousId ? byCanonical.get(canonicalPreviousId) : undefined);
  }

  const rawFallback = target.datasetDifference;
  const fallback = rawFallback?.trim();
  if (!rawFallback || !fallback) return null;
  if (language === "zh") {
    return target.translations?.zh?.[rawFallback]?.trim()
      || target.translations?.zh?.[fallback]?.trim()
      || null;
  }
  return fallback;
}
