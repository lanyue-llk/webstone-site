# Website specification

Webstone Site helps readers find the right tools for their agent to browse the
web. It publishes comparisons of web tools, browsers and browser agents. It is a
public results website: a reader needs no account, token or evaluation environment.

This specification defines product and architecture requirements. [AGENTS.md](../AGENTS.md)
owns field-level contracts and contributor instructions. The [review guide](references/review-guidelines.md)
turns these requirements into checks. Change the document that owns a rule;
link to it from other guides instead of maintaining several versions.

## Ownership and change boundaries

| Owner | Responsibility |
| --- | --- |
| [Webstone](https://github.com/lexmount/webstone) | Execute tasks, score evidence and produce evaluation reports. Its own spec governs its pipelines. |
| Hugging Face datasets | Published task inputs, references and benchmark definitions at their declared revisions. |
| `benchmarks/catalog.json` | Reusable names, introductions, definitions, metric presentation, example tasks, resource links and translations. |
| `results/` | Published measurements with reviewed corrections, actual populations, method configurations and provenance. [Result versioning](result-versioning.md) owns edition changes. |
| Website code | Validate and render results, select versions, sort, format and navigate. It does not rerun tasks or rescore evidence. |
| Linked report host | Serve the finished report at its public share link. Report access and report correctness are separate checks. |

The build validates source data before generating the static export. Generated
files under `web/public/benchmarks/`, `web/public/results/` and `web/out/` are not
editable authorities. There is no result database or server-side upload API.

Add a benchmark through catalog definitions and result files. Extend the shared
renderer only when metadata cannot express a reusable behavior; do not copy a
table or chart for one benchmark. Keep scoring out of presentation code and keep
the dependency surface small.

## Measurements and comparison

Every displayed number must trace to the selected result's evidence. Preserve its
definition, population, independent metric denominators and measured method
configuration. Dataset and related report links provide navigation; they do not
prove that every displayed edition used those exact inputs or measurements.

Missing values remain missing; zero remains zero. Formatting may show a ratio as
a percentage or milliseconds as seconds, but must preserve the underlying value
and precision. Counts, scores, memory and signed deltas keep their proper units.
Downloads retain original values, numerators and denominators.

Published numeric results retain sorting, per-column ranks, directional highlights
and quality charts. Source annotations identify author evaluations, official blogs,
papers and other publications; they do not control whether these features exist.
`comparisonMode: "reported"` uses Highest/Lowest reported value wording. Numeric
order describes the supplied values and does not certify a shared evaluation
protocol. An explicitly diagnostic `rankable: false` edition has no ranks or
extremum highlights. Descriptive metrics use neutral Highest/Lowest value wording.

For numeric metrics, the declared direction determines ranks and winners;
reversing display order changes neither. Ties share competition ranks. Constant or
insufficiently disclosed columns have no winner. Use neutral labels for `highlightBest: false`.
Output length remains a descriptive measurement. Price ranges and unknown model
charges never become exact totals.

Keep one measured configuration per browser product in a standard public cohort,
with its actual version identifiable. Temporary PR builds are not separate
products. Headless build/layout comparisons and distinct commercial tiers follow
their declared purposes; see the cohort rules in [AGENTS.md](../AGENTS.md).

## Reading the leaderboard

Every Benchmark and Overview uses `web/components/results-table.tsx`.
`web/lib/table-comparison.ts` owns ordering, missing values, competition ranks and
per-column winners. Adapters supply columns, source values and method details;
they do not copy table markup or ranking logic. Ranks use the declared direction and stay unchanged when display order is reversed.
Source-reported metrics retain the rank column.

Each benchmark has one shared table. Its definition declares Key metrics in order:
primary quality first, other essential quality measures, a representative mean
time and cost when reported. Include every default chart measurement in the
initial table, including separate task and action times or a plotted percentile. Keep quoted ranges separate from measured costs.
Show missing time or cost in the summary and omit empty columns. More metrics adds supplemental
measurements; it must not hide the benchmark's essential quality dimensions.
Dataset statistics follow the selected result version. Show the population behind
each distribution, distinguish overlapping groups and identify method-specific
subsets. Keep reference dataset counts separate from reported task counts.

Categories start expanded. Both views use the same formatting and winner rules.

Method tags appear beside names in tables, configuration lists, result history
and charts. API identifies a hosted service. Local includes self-hosted software,
even when it calls a remote model. Agent identifies an agent and makes no claim
about where it ran. A Subagent run gets a small caption below the method name.
The Local tag for Codex and Claude Code describes the client running on the
test machine. The client can still call a hosted model or search service.
Each tag belongs to a group in `web/lib/method-tags.mjs`.
A method's optional `tags` in the catalog apply to all its aliases. They must
agree with recorded execution modes. Overview rows combine the distinct tags
of the configurations currently displayed.

Table width follows its content within the available space. Numeric columns stay
equal and capped; extra viewport width must not stretch a score column across the
page. Narrow screens scroll the table while keeping rank and method visible.
Method names remain readable. [AGENTS.md](../AGENTS.md#rendering-rules) owns exact geometry.

A capability profile must reveal several meaningful dimensions. Do not construct
one from redundant timing percentiles or incomparable costs to fill three axes.
Preserve absent values and label scales. Readers can select methods and axes.
Use a horizontal comparison when only one or two dimensions are available.

All local Tracks offer a Track Overview before their
benchmark tabs. It compares current published results across the constituent
benchmarks without becoming a new benchmark or inventing an overall score.
Group rows by the catalog product ID. Keep separate services, local builds of
hosted tools and independent APIs from one vendor in separate rows. Versions
and model settings of the same product share a row. Each cell starts with the first method
in catalog order that has a primary score. Readers can switch configurations
independently for each benchmark. Show the tested configuration and link the
score to its exact edition. Keep missing cells empty and show product coverage
across all constituent benchmarks. Rank by the first benchmark’s primary score by default, with missing values last.
Group selected chart measurements under their benchmark. Each has its own
sortable column. Hiding the active column restores the default sort. Bar charts follow the
same selections. Radar comes first when three or more metrics are selected.
Start with the first three eligible entries in ranking order, or all if fewer qualify.
Keep manual selections when switching charts.
Each spoke measures a metric. Each line represents a product on the overview
or a method on a benchmark page. With three or more primary scores, the
overview compares products with complete coverage of the selected benchmarks.
Otherwise, include comparable quality, category and resource measurements
from the selected configurations. Keep the benchmark and unit for each
measurement. Missing values leave gaps. Use bars for one or two metrics.
Normalize positive resource use as the lowest value divided by the observed
value. If the minimum is zero, use one minus the fraction of the maximum.
All zeros tie at 100%. Only mark a charge as `measuredCost` when it covers the
full measured workload on the same billing basis for all participants.
Catalog order puts original benchmarks ahead of adaptations within each track.
Search overviews retain the L1/L2/L3 distinction.
Product details list method IDs, configurations, scores and sources.
A shared URL never establishes method equivalence.

Keep auxiliary sidebar resources behind a compact footer menu beside the language
switch, opening above it. The footer has no separate GitHub Star link; evaluation
and submission links already lead to the repositories. Track cards share a compact
two-row viewport for wrapping benchmark chips, with scrolling and a mobile expand
action.
Feedback links open GitHub Issues; publish an email address only after its owner
has designated and verified a public contact address. Keep the Star invitation
brief and link it to the evaluation repository.
Resource links use one icon size and a single-line title above a service or
repository name. Keep all menu rows the same height in English and Chinese.
The homepage lists Blog and Reports separately, newest first. Track and
benchmark filters apply to both lists. Each list has its own pagination, with
up to two rows on the homepage and one row below a benchmark or track.
Keep the publisher's headline for each language. Link to the matching edition
when available and label single-language destinations. Matching scopes from
one publication can share a heading, with a separate link for each scope.
The report count excludes blog posts. Method dialogs show only public reports
for the current result and provider. Historical reports remain in Reports.

Chart method selectors
have bounded height, search and select/clear controls. On wide screens keep them
beside a bounded chart grid, without an empty grid column or detached legend. Favicons use a transparent
stone cutout without the logo's white page background.

Selecting a benchmark or layer starts its content at the top. Version and metric
links must identify the intended edition and sorting metric. A missing edition
shows an empty state and an explicit route to the latest result. Downloads always
match the selected edition, including historical links.

Track and benchmark example dialogs explain input, execution and output using a
traceable dataset task. A reference answer or relevant page is labeled as such.
An actual method response must identify the method and its recorded source;
never present an invented or expected response as a measured output. Fixed action
replay means executing the supplied sequence; it does not imply an agent made
fresh decisions.

## Copy, identity and reports

Write for someone arriving without the development conversation. Keep the visible
page concise: one title, one method/case summary and the facts needed to compare.
Put denominators and pass criteria in metric details and concise evaluation scopes.
Keep execution notes and review history in downloadable provenance. Do not generate
generic warning badges from ranking flags or append raw notes to public tooltips.

English and Chinese communicate the same meaning naturally; one need not copy the
other's sentence structure. Preserve official names and original evidence. Follow
the bilingual editorial workflow in [AGENTS.md](../AGENTS.md#website-copy).

Keep **Find the right tools for your agent to browse the web.** as the homepage's
only descriptive slogan. Keep the hero compact with content-driven height, moderate
padding and no second sentence repeating the benefit. The site and evaluation repo
share the official Webstone logo asset. The image contains the Find sentence only;
README prose uses the complete “The touchstone for your agent’s web browsing.”
line and omits the Find sentence already present in the image. Their READMEs
explain their respective roles; the site's README must not read like the evaluation tool's installation page.
Use the stone symbol for the favicon, and the Hugging Face identity for datasets.

Source annotations identify the publisher and source type for the exact result
edition. Show a short label beside the method and original links in its dialog,
including results reached from Overview. Distinguish the report author's own
evaluation, official blogs, papers, public code/results, model cards and trajectory
archives. These labels describe provenance; they do not certify reproducibility.
The current Browser Use tables retain their author-compiled scores, numeric ranks
and quality charts with source labels. They do not calculate an overall score.

Publish a report only when the user requests public distribution on Webstone.
A leaderboard submission can cite a public measurement record on its own.
Show official reports first and retain access to earlier editions.

An existing published report is an authored publication. Preserve its framework,
illustrations and narrative when correcting facts or adding a necessary detail.
Do not replace it with a rewrite or revision notebook. A requested restoration
uses the named saved version. Restricted original reports may be recorded only
in repository-only source notes; they must not enter the public export, public
report body or public evidence checks. Public share links must work anonymously;
keep restricted originals within their authorized audience.

## Contribution and delivery

Umami Cloud stores website traffic and report-click events independently of the
static Pages deployment. Its private dashboard supplies date-range trends.
Record a pageview when a reader opens the homepage, a Track Overview, a benchmark or
the versioning guide;
sorting, version selection and language controls do not add pageviews. Join each
report's translated URLs and all entry points under its existing publication ID.
Report clicks measure openings from Webstone, not completed reads on Yours.
Local development and preview hosts do not send production statistics. A blocked
tracker must never prevent navigation, report opening or result inspection.

Keep the reviewed submission route available to internal and external contributors;
follow [submitting results](submitting-results.md). A submitted file is not trusted
merely because it follows the schema or was produced by Webstone. Verify its
evidence and methodology before approval.

Use a feature branch and reviewable PR. Tests and builds authorize neither merging
nor publication. Obtain the owner's authorization for that work before merging,
and a release request before publishing. Keep credentials out of output and Git.

Follow [deployment instructions](deploying-pages.md) for release identity, cache
headers and recovery. A successful upload is not delivery: open the deployed
domain and verify the changed flows, data and selected-edition downloads. A host
change must retain deep links, report access and cache behavior before retiring
the previous host.

## Extending the catalog

Use the [Webstone extension workflow](https://github.com/lexmount/webstone/blob/main/docs/spec.md#extending-webstone-and-the-website)
to locate the change before editing data. A navigation group organizes tracks.
A track collects related benchmarks. A benchmark definition describes what a
metric means. A dataset supplies its inputs. A product can have several methods,
and each result records the participant and build that ran.

1. Check existing IDs in the catalog and across historical editions. Reuse the
   group, method and product when their meaning is unchanged. Add a track only
   for a distinct evaluation contract. Keep Overview, charts, tables, examples,
   versions and downloads on the shared path.
2. For a new benchmark, link the public input revision and report. Describe one
   real task, define units, ranking direction and precision, and translate the
   reader-facing text. Test the empty state before the first result arrives.
3. Follow [first listing](submitting-results.md#first-listing) for new methods
   and [versioning](result-versioning.md) for results. Land required definitions
   and project identities before the result PR. Import the scored export without
   retyping data. Keep sample counts and source qualifications with the edition.
4. From a clean checkout run `npm ci`, `npm test`, `npm run check:reports` and
   `npm run build`. Open Overview and the exact benchmark edition in English
   and Chinese on desktop and phone. Trace a metric through its source, visible
   value, rank and downloaded JSON. Check the live release against the same
   edition after [deployment](deploying-pages.md).
