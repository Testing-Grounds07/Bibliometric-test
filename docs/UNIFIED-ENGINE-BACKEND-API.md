# Shared analytical backend API

This describes backend contracts. Interface additions remain in the upgrade
plan. Authentication, resource admission and scientific appraisal are separate
from whether a method is implemented. Release acceptance receipts are recorded
in the coverage ledger and continuation/release results.

## Analytical execution

All project routes below live under
`/conservative-atlas/workspace-api/projects/{projectId}/research/`. A current
project session or configured individual delegation is required on every call;
compute mutations require the existing compute role. Operator credentials are
not a substitute for a user's project delegation.

| Route | Contract |
| --- | --- |
| `GET engine/catalog` | Common versioned stage/plan schemas, family descriptions, exact source/runtime identity and configuration-aware availability/reasons |
| `POST engine/jobs` | `evidenceId`, `expectedEvidenceChecksum`, `idempotencyKey`, `protocol`, optional `eligibility`, and an explicit `plan` |
| `GET jobs/{subscriptionId}` | Durable queued/running/succeeded/failed/cancelled state; completed result ID/checksum; no implicit restart |
| `POST jobs/{subscriptionId}/cancel` | Existing subscriber-aware cancellation; a shared job may remain needed by another subscriber |
| `GET engine/results/{resultId}?offset=0&limit=25` | Exact retained step/job references and paged typed artifact manifest |
| `GET engine/results/{resultId}/artifacts/{index}?offset=0&max_bytes=32000` | Original binary/UTF8 bytes as base64, complete artifact checksum/length, chunk checksum and next offset |

Plans use `bnr.engine-plan.v1`: each named step declares stage, parameters,
dependencies, related jobs and explicit job/artifact bindings. There is no
implicit latest-result prerequisite. Graph projections, source universes,
settings helpers, objective/search variants and temporal overlays retain their
separate versioned definitions. Unsupported combinations fail explicitly.

The connected skill's `bibliomap_read(..., "engine_catalog", {})` returns all
contracts and families plus a source-manifest summary. Read the exact original
source list through `engine_sources` with explicit `offset`/`limit` pages;
`next_offset`, source-manifest SHA-256 and original engine SHA-256 bind the
complete list. The direct HTTP catalog includes that list in one response.
Configured model asset hashing can take tens of seconds; the connected client
allows 180 seconds for catalog discovery and 300 seconds for job admission.

To continue a completed project result, supply `parentResultId`,
`expectedParentChecksum` and `parentBindings` mapping new aliases to exact
retained step IDs. The selected evidence and eligibility must match. Historical
jobs, IDs, artifacts and protocol bodies remain unchanged; new steps receive
fresh audit/runtime/settings/attempt records. A repeated request key does not
create a new execution. The parent app envelope and its typed dependencies are
retained together.

To deliberately retry a failed or cancelled attempt, use a fresh
`idempotencyKey` and `retryOf` naming the owner's terminal project subscription.
The evidence and eligibility must match. The new attempt binds the old input,
request and execution checksums and leaves the failed workspace intact. This is
a new attempt, not an automatic solver checkpoint resume. Unknown AI usage is
handled by the separate research-session budget/control contract.

## Portable studies

| Route | Contract |
| --- | --- |
| `POST engine/imports/begin` | Explicit key, `archive_sha256`, `archive_bytes`, `max_expanded_bytes`; maximum512MiB |
| `POST engine/imports/chunk` | Owned `uploadId`, exact byte `offset`, canonical `data_base64`; chunks at most256KiB; identical replay allowed |
| `POST engine/imports/finish` | `uploadId`, explicit key, original `corpusJobId` and `auditJobId`; returns a durable job subscription |
| `POST engine/imports/abandon` | Explicitly abandon the owned upload; ordinary cleanup may reclaim its unneeded chunks |

Imports validate the complete archive index, path safety, hashes, declared
sizes, completed seals and transitive prerequisites. Archived code is evidence
only and is never loaded as executing code. Original study/job IDs, protocol,
reviews and import history remain intact. Historical reviews do not become new
approval. An import also retains the exact original ZIP. Current hosted limits
are512MiB for total expanded artifacts including that retained ZIP, and2MiB /
10,000 physical raw works for the project evidence adapter. Oversized imports
fail explicitly rather than sampling.

An imported result exposes the same manifest/byte routes and returns its new
project evidence ID in job status. Continue it with `parentResultId` and aliases
to the retained job IDs. A fresh project audit and fresh current engine execution
are recorded separately from the imported historical results.

For project-to-local transfer, run an explicit `export` plan step with the
desired jobs admitted as dependencies/related jobs, then download its
`evidence.zip` artifact by exact index and checksum. The standalone commands are
`bibliomap-study-upload`, `bibliomap-artifact-download` and `import-study`; the
first two require an operator-configured connection and an individual project
delegation. Local file paths are accepted only by the local CLI adapter, never
as remote analytical request fields.

## Citation acquisition

Existing configured snapshot catalog/search/freeze routes are extended by
`POST snapshot/walk`. Specify catalog, seeds, forward/backward direction,
1–10-hop depth, year/type filters, shard scope and explicit scan limits. Each
attempt scans one bounded chunk and freezes its full physical records. Continue
using `arguments: {continue_acquisition_id, limits}`; the service restores the
original owner-bound definition/scope. Every partial result remains inspectable.

Full physical observations and conflicting identity versions are retained.
Frontiers use a declared union of observed references for acquisition only;
later corpus identity decisions remain explicit. Completion covers available
configured shards at the requested depth. Missing shards, unmatched references,
unknown bibliographies and full snapshot/scientific coverage stay qualified.
The profile does not make live provider requests.

Standalone local MCP/connector tools are `citation_discovery_submit`,
`citation_discovery_read`, and `citation_discovery_selection`. The last explicitly
materializes the exact acquired rows into the ordinary corpus-building route.

## Separate reference text and native interpretation

An evidence exchange may contain separately frozen `reference_metadata` rows.
They are retained and hashed separately from citing source works. Derive their
explicit corpus with `build_corpus` and `source_field: "reference_metadata"`;
bind that completed job through native keyword `reference_metadata_job`.
Reference text supplies titles/abstracts only, never extra citing sources or
replacement source bibliographies.

Native `theme-headings` requires `native_graph_job` and `native_cache_job` from
`keywords`, with empty settings. It performs the original deterministic heading
aggregation without model inference. Native `description` instead takes the
original keyword cache through `native_themes_job`; aggregated heading output
does not satisfy that selector. Its completion packet uses frozen selected
text while citation foundations use the bound source works alone.

## Installation contract

Both clients can select the same source release: BiblioMap runner `engineRoot`
and skill `local-runtime.json.engine_root` point to the directory containing
`src/bnr`. The skill defaults to its complete bundled runtime when no explicit
shared root is configured. `asset_root` chooses assets only. Optional models,
Docker, Node and the connector/operator profile are explicit local setup and
are not bundled with private credentials or data. Shared authenticated MCP
launchers do not load personal connector configuration.

## Research and interpretation

The existing project research-session routes accept explicit public result
attachments. For shared engine results, select `resultId`, `relationship`,
`step`, optional retained `run`/`layer`, and optional `checkSteps`. Graph,
membership/settings, the actual selected source population and selected checks
are copied as exact checksum-bound public documents. Unrelated check lineage,
unselected runs, private prompts and private reviewer archives are not inferred.
Joint fits require an explicit layer graph. Documents are bounded by4MiB without
sampling. Source appraisal still needs exact authorized source material and its
own fresh reviewer/quote/member bindings.

## Storage and operation

The existing Neo4j coordinator/auth/job metadata and content-addressed filesystem
artifact store remain authoritative for connected use. Standalone use retains
the filesystem study adapter. No additional queue/database service is required
for the personal/small-team profile. CPU and model lanes remain separate.

Successful research runs receive a retention root at publication, before status
polling. Open uploads and terminal attempt inputs remain retained until their
explicit lifecycle/project removal permits cleanup. Typed dependencies and
parent/retry evidence are registered within fenced publication. Mutable process
control/progress files are kept in workspaces and excluded from immutable
published analytical manifests. Retained failed workspaces support operator
inspection; reads never recompute them.

Cleanup is manual. Pending write recovery requires stopped writers. Backup and
restore must match Neo4j (including system/auth state as applicable), artifact
bytes, retained workspace evidence, operator configuration and dependency/model
identities. A disposable matched restore is an engineering receipt, not a backup
of live user evidence. Live cutover, credential/tunnel changes and browser client
wiring use the existing deployment procedure and are separate from this backend
source release.
