# Submit public benchmark results

Results are pull requests in [lexmount/webstone-site](https://github.com/lexmount/webstone-site). Internal and external contributors use the same reviewed JSON contract. A GitHub account, Git and Node.js 22.13+ are sufficient; installing Webstone or Python is optional. There is no website account or upload database.

## Choose a contribution

A category groups tracks. Each track contains benchmarks with a common goal. A method can compete on several benchmarks. Each result identifies the method, benchmark and version.

| Change | What the PR needs |
| --- | --- |
| Category | Reuse an entry in `navigationGroups` in `benchmarks/catalog.json` when possible. For a new category, give its English and Chinese names, the question it answers and the tracks it covers. |
| Track | Give the track a stable ID. Set `groupId` to its category ID and list its scope, comparable metrics and benchmarks. External tracks link to their owner. Check navigation in both languages. |
| Benchmark | Link the [runner and scoring change](https://github.com/lexmount/webstone/blob/main/CONTRIBUTING.md). Pin the task set and license, population, scorer and metric direction. Register a catalog definition and a reproducible example. Test a pass, a failure and missing data. |
| Method | Follow [first listing](#first-listing). Maintainers run new methods. Submit updates through the [direct PR workflow](#direct-pr-workflow). Reuse the method ID for the same setup. Register the official project URL and provider IDs. Document distinct configurations. |
| Result or update | Add a new version under `results/<benchmark>/`. Follow [versioning](result-versioning.md) and preserve prior editions. Include the method build, settings, failures, denominators and public evidence. Explain corrections and review the recording below. |

## Same-task recordings

We strongly recommend a fresh screen recording per method for the designated task on every new or updated result. It is optional. A missing clip never changes eligibility, rank or evidence requirements.

1. Before running, use `npm run demos` in this checkout. It reads `example.taskId` or, where the catalog has no example, `demoTaskId`. Use the same task, mode, inputs, seed and reset state across methods. If no task is designated, propose one separately instead of picking a success. For example, use `ds-price-en` on the LexBench Web Search view. Keep the selected output layer. For a tool with no UI, capture the sanitized terminal. Some source compilations have no common task. Leave these blank until one is agreed.
2. Record from the input through the outcome, including failures. Disclose edits and timing. Never include recording overhead in the measured interval. Label a separate replay and keep it out of scores. Keep raw captures private. Review frames and audio for personal data, keys and licensed content. Obtain explicit approval to publish the redacted clip. Otherwise omit it.
3. After the result merges, open a separate metadata PR for the approved clip. Prepare the handoff with the score update. Use the existing `reports/metadata.json` entry at `evaluations[resultId][providerId]`. Preserve its publisher, origin and other links. Append at most one item like this to `links`, replacing the placeholders with the exact published values.

```json
{"label":"Task recording","url":"https://media.example.org/path/to/clip","demo":{"taskId":"TASK_ID","version":"v1.0.0","kind":"measured"}}
```

Use `replay` for a separate demonstration. Use a stable HTTPS link without credentials or query parameters. Check anonymous playback and compare the input, method build and edition against the evidence before approval. Never relabel an older recording. If a correction changes the run, revisit the clip even if the edition stays the same. Follow the public link review below with a `link` decision for `reference/<resultId>/<providerId>`. Run `npm run prepare:data` to check the binding and see missing recordings for current results.

## First listing

Check published results across benchmarks, including earlier editions and participant aliases. A catalog entry alone does not count as a published result. A new release with the same setup can use the direct PR workflow below. A new configuration with its own method ID needs a first evaluation.

**Contributors** should [integrate the method in Webstone](https://github.com/lexmount/webstone/blob/main/CONTRIBUTING.md#add-a-method) first. Include the version, setup and a runnable smoke test. If the setup already works, link it in a Webstone issue requesting evaluation. Self-reported measurements are welcome there. Leave registration and the first result PR to the maintainers.

**Maintainers** run the comparison under the same protocol as the other participants. Link the Webstone integration and public evidence from that run in the first listing PRs. If the browser project or domain is missing from `browserProjects`, review that catalog change separately before submitting the result. Otherwise include permitted new identities with the result.

**Reviewers** should hold any new listing without both links, including catalog-only proposals. Point the contributor to Webstone and resume review once the maintainer run is available.

## Ask your agent

Use the [copyable instruction in the README](../README.md#for-agents). If your agent has no skill installer, copy the complete [SKILL.md](../.agents/skills/submit-webstone-result/SKILL.md) into its `submit-webstone-result/` skills directory and ask it to follow the file. Inspect an existing installation before replacing it.

## Identify the product, method and test instance

Use the same registry across benchmarks. Check the official project, deployment, service and configuration before assigning an ID. A shared vendor, website or name alone cannot establish that two products are the same.

- **Product** — `productId` identifies the service or implementation users choose. Keep it across releases. Give separately operated services and local implementations separate IDs, even if they share a repository.
- **Method** — reuse the method ID for a new release with the same setup. Register participant aliases in `providerIds`. A different model, tier or execution configuration gets its own method ID under the same product. Set `variantOf` to the original method ID. Only one method per product can omit it.
- **Test instance** — the result ID and participant ID together identify one measurement. The site displays them as `resultId/providerId`, with each part URL-encoded. Record the build and settings in the result. A new edition can reuse a participant ID. Two aliases for the same method cannot compete in one new edition.

For an independent new project, use the same stable, version-free ID for the product, method and first participant. For a new alias, configuration or distinct offering at an existing project URL, review the catalog change separately before the result PR. For a new method, complete the [first evaluation](#first-listing) before opening either PR. Link the official evidence and explain which IDs you reused and why. Run `npm run prepare:data` and `npm test` before submitting. Reviewers should check the resulting product rows and the configurations available for each benchmark.

## Choose a Web Fetch track

Choose the Web Fetch comparison that matches the task set and the way the product ran.

- **Browsers → Web Fetch** compares browsers and retrieval engines running locally on the same tasks. Record the engine, version, render mode and output format. A local engine can expose an API or MCP interface.
- **Web Tools → Web Fetch** covers retrieval tools and services, including local libraries, command-line tools, self-hosted services and hosted APIs.

For LexBench Web Fetch, publish Full content and Main content against the same saved responses and dataset revision when both scopes are available. Full content opens by default. Keep separate result files for the two scopes. A public article is optional. If a product offers both modes, keep their evidence separate and publish each measurement once.

## Direct PR workflow

```sh
gh auth status
git switch -c results/my-method
# Add a new JSON file under results/<benchmark>/ using the catalog and version guide.
# For a first listing after the maintainer run, add its official HTTPS URL to catalog.providerUrls
# and a catalog.methods entry: id, productId, name and providerIds: [id].
npm ci --ignore-scripts
npm test
npm run build
git add results/<benchmark>/<benchmark>-vX.Y.Z-report.json benchmarks/catalog.json
git commit -m "feat(results): add measured results for my method"
# Fork, push your feature branch to YOUR fork, then:
gh pr create --repo lexmount/webstone-site --base main --head YOUR_LOGIN:results/my-method
```

Replace placeholders and stage only paths actually changed. Use `gh repo fork lexmount/webstone-site --clone=false` and a separate contributor remote if needed; never replace an existing remote or push directly to upstream main. Inspect `git diff --cached` before committing. Include the source report, dataset/scorer identities, execution scope, timing and billing basis and known limitations in the PR body. A skill is guidance for the contributing agent; GitHub remains the submission protocol.

Read [Result versioning](result-versioning.md) and the current catalog before preparing a report. Add the next semantic result version, with matching filename, `id`, `version`, `release.previous`, UTC `release.date`, `release.kind` and English `release.summary`. First release: v1.0.0; new measurements under the same protocol: MINOR; metadata-only: PATCH; changed population/scoring: MAJOR. A new definition requires a separate definition PR first. Do not copy old scores into a new edition as placeholders.

Every new submission needs a public HTTPS `source.url`. Each file contains exactly one benchmark, an existing `definitionId`, `taskCount` (null if the source does not disclose the population), method configurations, scores and applicable sample/category counts. Missing metrics are `null`; genuine zeros stay zero. Keep units and independent denominators intact. `datasetDifference` explains the difference from the linked dataset in English. A result-specific `reportUrl` must describe that particular result. Preserve original evidence and quotations separately from display translations.

## Review a public report

Keep reports local by default. A request to run an evaluation, write a report,
share it internally or update scores does not authorize a public report. Publish
only when the user clearly asks for that report on the public site, in their own
words. Confirm the intended audience and edition before uploading or pushing
anything to a public repository. Keep private files, URLs and conversations out
of Git and PRs. For scores alone, use a [public measurement record](#restricted-reports)
with `source.kind` set to `measurement` and `reportUrl` set to null.

Before adding a publication to `reports/metadata.json`, open the proposed report
and the existing reports that share any benchmark. Include joint reports, other
output layers in the same search group, earlier editions and other additions in
the PR. Check the actual task population, saved responses or run, scoring rules,
method versions and conclusions. A title, URL, date or task count alone cannot
establish whether two reports cover the same work.

- **Reuse** the existing publication when it already answers the same question
  with the same evidence. A mirror or translation needs no second listing.
- **Update** the same ID for a correction, translation or missing benchmark
  already covered by that publication. Preserve its publication date, original
  language, existing URLs and benchmark links.
- **Add** a separate publication for distinct results, a different scoring scope
  or a new analysis that readers need alongside the original. Bind it to an
  existing result edition and list the benchmarks it covers. Keep older and
  partially overlapping publications accessible. If evidence is inconclusive,
  leave the archive unchanged until the difference can be verified.

Set `official: true` on new publications. Listings appear newest first.
For a blog post, set `blog: true`, keep the publisher’s original headline and
supply the Chinese headline and summary in the translation catalog. Provide
both language URLs when available. Set `bilingual: true` for a single page
that offers both languages.

A Blog entry can use its own article ID and `benchmarkIds` without a result.
Set `blog: true` and supply the publisher's URLs and headline. The same public
request and overlap review apply. For optional source links, use
`evaluations[resultId][providerId].links` and a `link` decision for
`reference/<resultId>/<providerId>`. Keep private links out of public forks.

Reports are optional. Use the result ID as the publication key and list the
measured `providerIds` the report covers. Omit the list only for a report
covering every method in that edition. For another report on the same edition,
use a distinct publication key, set `resultId` to the merged edition, and
include `providerIds` and the report’s own URLs. Leave `versionReport` unset.
A method’s current results never inherit an earlier edition’s report.

Keep existing reports and their status. To promote an earlier article, verify
the user explicitly requested official status and use `promote` with a fresh
comparison of all overlapping publications. An `update` cannot change its status.
Summarize the user's request in `publicRequest` without quoting private text.
The independent reviewer verifies its scope before accepting the change.
If that cannot be verified, keep the report private.

The result submission check lists the IDs to compare. In the PR body, include
one line per changed listing. For example, when one previous report overlaps:

```text
Report review: {"id":"example-v2.0.0","action":"add","publicRequest":"The owner asked to publish this full-page study on Webstone.","reason":"Scores the full page, including embedded files.","compared":{"example-v1.0.0":"Uses the same responses but scores only the article text."}}
```

Use `update` for an existing ID. Explain what changed in `reason`. For additions
and expanded coverage, give a concrete comparison for each overlapping ID.
Use `"compared":{}` when none overlap or coverage is unchanged on an update.
Direct report links also need a decision. Use `action: "link"` with
`id: "result/<result-id>"` for a result report or report-page source and
`id: "benchmark/<benchmark-id>"` for a benchmark or recording report.
Use an empty `compared` object for links to approved reports.
Keep the review in the PR. To check the proposed description locally, run
`node scripts/check-result-change.mjs "$(git rev-parse origin/main)" "$(git rev-parse HEAD)" pr-body.md`
with the body file outside the commit. The independent reviewer checks the
claims against the reports before merge.

## Review and publication

CI checks added and edited reports against the trusted base validator. Limit each result PR to 20 regular JSON reports of at most 1 MiB each. Explain [corrections](result-versioning.md#correcting-a-published-report) and their impact on scores and ranks. Keep paths and edition IDs stable. New results may add required participant URLs and matching identities. Review other catalog changes separately. Keep application code and definition changes out of result PRs.

Run `node scripts/check-result-change.mjs origin/main HEAD` after committing, with a freshly fetched `origin/main`. CI remains authoritative. Follow checks with `gh pr checks NUMBER --repo lexmount/webstone-site`; respond to evidence and configuration review. Passing CI checks consistency, not scientific truth. Maintainers decide when to merge. If another PR consumes your version, merge current upstream main into your contributor branch, allocate the next version again, preserve measurements, rerun checks and request review; never force-push.

Run `gh pr checks NUMBER --repo lexmount/webstone-site --required` to see what blocks the merge. When the branch requires `Lex Maintainer`, a red LexReview report with only low-severity findings needs independent review. A maintainer checks each finding against the submitted commit. Fix any confirmed P0 or P1 before merging. If LexReview skipped the scan or the report is incomplete, ask for a full review before merging.

After merge, verify the public site deployed the actual merge commit, then check the selected result version, report links and downloaded JSON on the live site. A merged PR does not prove deployment success. Corrections and rollbacks add a new explained edition; they do not modify history.

## Optional CLI / SDK

`webstone results template|validate|submit|status|rebase` automates this same PR workflow when Webstone is already installed. It is useful in an evaluation pipeline but is not a submission prerequisite. It does not bypass CI or maintainer review. See the [Webstone agent workflow](https://github.com/lexmount/webstone/blob/main/docs/agent-workflows.md) for installation and supported stages. Source-only instructions apply until the corresponding PyPI release is actually published.

## Public data and repository settings

Pending PRs are public too. Keep credentials, private raw logs, customer data and large evidence artifacts outside Git. Supply public evidence links instead. Reports must open without signing in; run `npm run check:reports` to check the page and any embedded preview. Use your contributor identity, never Rainbond's read-only deployment credential.

Keep pull requests, required checks, conversation resolution and protection against direct pushes, force pushes and deletion. Branch protection determines which checks are required. Check anonymous report access for every public submission, even when GitHub lists it as optional. Human approval counts are a maintainer setting; this repository currently does not require a separate human approval. A workflow or this document alone does not configure branch protection. PyPI software publication has its own protected environment and is independent of result submissions.

### Restricted reports

Website publication does not authorize changing access on Yours. Keep organization
reports, delivery URLs and their receipts out of public commits and discussions.
For an authorized public result, publish the approved measurements, units, sample
counts and reproduction link under a `## Measurement report` heading in the
merged integration PR. Link to its `#measurement-report` section. The anonymous
check reads that public table through GitHub. A separately approved public
Yours report follows the existing preview and download checks.

## Comparing results

Before running or refreshing a result, note the benchmark's expected task
count and the metric you plan to submit. For Browser Use, keep executed
and evaluable totals separate. For Web Fetch, identify Main or Full content.
For Search and SimpleQA, count scored questions separately from timing calls.

In the PR's `## Comparability` section, give the final and expected counts
per method, link the evidence and explain any exclusions that affect the
score. Group methods with the same coverage. Use `datasetDifference` for
the scope note. For example, “Both methods covered 50/50 tasks, including
two timeouts.”
Match final task IDs to the inventory when available. Keep the original
outcomes. A new evaluation of the same task can supply a later success
for an updated result. Count the task once and include any failures that
remain in the submitted set.

The [reviewer and maintainer](references/review-guidelines.md#result-comparability)
check the final results. Historical rows need no extra paperwork.
