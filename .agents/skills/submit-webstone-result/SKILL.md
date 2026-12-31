---
name: submit-webstone-result
description: Route new methods to Webstone and submit measured benchmark results to the Webstone leaderboard through a GitHub pull request, fix review or version collisions, and verify publication. Use with public result files and evidence; does not require the Webstone CLI.
---

Before starting or resuming a run, [check the benchmark notes](https://github.com/lexmount/webstone-site/blob/main/docs/submitting-results.md#comparing-results).
Record the expected total and metric. In `## Comparability`, give the final
count against that total per method, link evidence and explain material
differences in the scored population or metric. Count a retried task once.
Keep partial runs unranked.

Check the [contribution routes and recording instructions](https://github.com/lexmount/webstone-site/blob/main/docs/submitting-results.md#same-task-recordings) in the site checkout. Run `npm run demos` before evaluation or submission. Strongly recommend one optional screen recording per method on the designated task. On updates, check the task, input, method and version again. Replace the recording or omit it. Never pass off an earlier clip or a replay as a measured run. Only link reviewed recordings explicitly approved for public release. After the result merges, open a separate metadata PR for the approved clip. Prepare the handoff with the score update. Mention any missing demo in the handoff and continue without it.

# Submit a Webstone result

Use GitHub PRs in **lexmount/webstone-site**. Git, GitHub CLI and Node.js 22.13+ are sufficient. Do not require Python or Webstone. Never fabricate measurements or silently convert billing ranges into point costs.

For Web Fetch, [choose the track](https://github.com/lexmount/webstone-site/blob/main/docs/submitting-results.md#choose-a-web-fetch-track) from the measured configuration. Web Tools accepts local tools and self-hosted services as well as hosted APIs. Use Browser Capabilities → Web Fetch for the direct comparison of local browsers and retrieval engines. Keep the engine and render mode explicit. For paired Full and Main results, verify that both use the same task set and saved responses. Check the default Full view and both scope buttons on the overview and benchmark pages.

For new groups, tracks, benchmarks or datasets, follow the [catalog workflow](https://github.com/lexmount/webstone-site/blob/main/docs/spec.md#extending-the-catalog) before preparing any result file.
## Check for a first listing

Before requesting evidence or editing files, check the upstream catalog and published results across editions for each method, including aliases. Follow [First listing](https://github.com/lexmount/webstone-site/blob/main/docs/submitting-results.md#first-listing). An unused catalog ID or a new configuration with its own method ID still needs a maintainer evaluation.

For an unpublished method, direct the contributor to [Webstone](https://github.com/lexmount/webstone/blob/main/CONTRIBUTING.md#add-a-method) with the version, setup and smoke test. If already supported, link the setup in an evaluation request there. Stop before opening any site PR, even if the contributor supplies scores. Proceed with a first listing only on behalf of maintainers with the integration link and public evidence from their comparison. Include both links in each PR. If browser project registration is required, complete its separate review before the result PR.

## Review report listings

Keep reports local unless the user clearly asks to publish that report on
Webstone. Check intent before any upload, public branch or PR. A score update,
internal share or report draft grants no permission to publish the report.
For scores alone, follow [restricted reports](../../../docs/submitting-results.md#restricted-reports).
Use `source.kind: "measurement"`, the approved measurement record and a null
`reportUrl`. Never upload a private report to obtain an export receipt.

Before proposing a Reports entry, follow [Review a public report](../../../docs/submitting-results.md#review-a-public-report).
Read the overlapping reports and their benchmark editions. Decide whether to reuse,
update or add the publication, and record the evidence in the listing PR.
Keep measured result files in their separate result PR.

## Submit results

Before a public commit or upload, apply the [public disclosure review](../../../docs/references/review-guidelines.md#public-disclosure-review) in the site checkout to the proposed data, generated files and linked evidence. Stop on unresolved exposure. Never paste matched values into a PR.

1. Inspect the supplied evidence, benchmark, dataset/scorer identities, actual populations, participant versions/configurations, latency and cost definitions. Missing measurements stay null. If no real evidence is provided, stop before creating a result; ask for it.
2. Reuse a clean site checkout or clone `https://github.com/lexmount/webstone-site.git` into an isolated directory. Preserve existing user modifications. Verify `gh api user --jq .login`, fetch upstream main, and branch from that exact revision. An authentication error is different from a network/DNS error.
3. Read the checkout's `AGENTS.md`, `docs/submitting-results.md`, `docs/result-versioning.md` and `benchmarks/catalog.json`. For a separately installed skill, these files belong to the site checkout, not the skill's installation directory. Inspect current result JSON for the selected benchmark as a schema example, never as invented measurements. Reusable definitions belong to the catalog; result data and provenance belong to the report.
4. Check the product, method and test instance rules in `docs/submitting-results.md` across all benchmarks. Reuse IDs across releases. Separate deployments and independent services. For aliases or configuration variants, obtain a reviewed catalog change first. Include the mapping and its evidence in the PR. Add the next semantic report under `results/<benchmark>/<benchmark>-vX.Y.Z-report.json`. Set matching id/version and release.previous/kind/date/summary. For corrections to existing reports follow docs/result-versioning.md and explain the reason, evidence and effects on scores and rankings in the PR. Add official HTTPS participant URLs needed by the result to catalog.providerUrls and register matching new method identities following docs/submitting-results.md. Existing method identities require a separate reviewed catalog PR. Propose definition changes separately before using them. Do not change source evidence, scores or denominators to satisfy validation.
5. Run `npm ci --ignore-scripts`, `npm test`, `npm run check:reports` and `npm run build`. Report links must open without a login, including any embedded preview; a 200 response containing a sign-in page fails. Only change evidence access when the user has authorized sharing. Inspect the complete diff for private data and unrelated changes. Commit only the result JSON and necessary catalog URLs and new method identities, then run `node scripts/check-result-change.mjs origin/main HEAD` against freshly fetched main. For an authorized report link, pass the PR body file as the third argument. These checks validate consistency, not scientific truth.
6. Fork through the authenticated contributor when necessary; keep the upstream remote intact. Push a feature branch to the contributor fork and open `gh pr create --repo lexmount/webstone-site --base main --head LOGIN:BRANCH`. The PR body must state evidence URLs, dataset/scorer identity, scope, billing/timing assumptions, release classification and validation. Reuse an existing equivalent open PR rather than duplicating it. The user's request to submit results authorizes this public PR; it does not authorize merging or exposing private evidence.
7. Inspect CI and review, fix confirmed issues, rerun affected checks. Resolve only individually verified discussions. On version collision merge current upstream main, advance the new edition identity and previous value, preserve measurements, and push normally; never rewrite history or force-push. Maintainers control merging.
8. After an authorized merge, check the deployed commit and release manifest, live selected result, report links and downloaded JSON. Report PR URL, tested source SHA, version and publication status separately. Do not claim a merged PR is already live.

Optional: when Webstone is already installed, `webstone results --help` offers template/validate/submit/status/rebase helpers for the same contract. Never make installation a prerequisite for this skill. Evaluating systems and building reports belong to [Webstone](https://github.com/lexmount/webstone); publishing dataset definitions belongs to Hugging Face PRs, not this leaderboard PR.

Keep Yours access unchanged. Follow [restricted reports](../../../docs/submitting-results.md#restricted-reports) for public measurements with an internal report. Never grant anonymous access to satisfy a website check.
