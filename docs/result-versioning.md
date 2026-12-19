# Result versioning

Every Benchmark owns an independent sequence of result editions, separate from the Webstone Python package version, HF Dataset revision and website deployment hash.

| Kind | Version | Use when |
| --- | --- | --- |
| `protocol` | MAJOR, e.g. v2.0.0 | Task selection/population, reference answers, scoring or pass criteria change and affect comparability. Add a definition ID when evaluation semantics change. |
| `results` | MINOR, e.g. v1.1.0 | New methods, configurations, measurements or numeric corrections under the same task population and protocol. |
| `metadata` | PATCH, e.g. v1.0.1 | Wording, provenance or links change; measurements, denominators, method identities and configurations stay identical. |

The first release is v1.0.0. A major change resets minor and patch; a minor change resets patch. Do not reuse a version for new measurements or order versions by timestamps. Every change is a new result PR and needs fresh checks and approval.

An explicitly requested protocol edition may skip major numbers to match its dataset release. Review the exact `previous`, `version`, protocol `kind` and English `reason` in the benchmark's catalog `releaseTransitions` before submitting the result in a separate PR. The trusted base catalog must already contain that transition. It applies only to that exact predecessor and destination; ordinary next-version validation and release checks still apply to every other release. Web Fetch reserves v2.1.0 → v5.0.0 for the requested 532-task dataset edition; it creates no v3 or v4 result files.

New files are `results/<benchmark>/<benchmark>-vX.Y.Z-report.json`, with matching `id` and `version`. They contain:

```json
"release": {
  "date": "2026-11-16",
  "kind": "results",
  "previous": "v1.0.0",
  "summary": "Add measured results for a new method."
}
```

`date` is the actual declared UTC publication date reviewed with the PR, not the execution date, source import time or deployment time. Do not use a future date. The CLI proposes today's date when left blank. Reviewers must verify the date and release classification, public evidence and protocol compatibility. CI enforces numeric progression, previous-edition identity, unchanged populations for minor/patch updates and unchanged measurements for patches; reviewers verify semantic changes that cannot be inferred from JSON alone.

Historical vN reports keep their original paths. They resolve as vN.0.0 without rewriting filenames, identities, download targets or old links. The UI omits the release date when no actual publication date is known. Website build time is shown separately; neither import nor build time substitutes for a result release date. This migration adds no new measurements and fabricates no historical dates.

## Correcting a published report

Submit a data PR for corrections to an existing edition. State what changed,
why, and which evidence supports the correction. List any changes to scores,
denominators or ranks, or confirm that none changed. Reviewers compare the
diff with the evidence and check the public downloads. The validator lists
affected reports and providers with score changes. It cannot verify intent.

Keep the report path, edition, release record, task population and participants.
A correction may adopt a public identity already registered in the base branch's
public export. Submit other catalog changes separately. Preserve source quotations
and keep private evidence outside Git. Use a new edition for reruns, new methods
or changes to the evaluation protocol.

## Publishing a new edition

Prepare the next edition through a result PR, following the [submission skill](../.agents/skills/submit-webstone-result/SKILL.md) and [PR guide](submitting-results.md). Allocate the next version against freshly fetched main and record `release.previous`; after a collision update the branch and obtain review again. The optional `webstone results` CLI automates the same contract, but is not required.
