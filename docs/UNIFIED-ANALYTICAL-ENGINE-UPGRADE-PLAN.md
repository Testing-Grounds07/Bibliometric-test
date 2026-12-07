# Unified analytical engine: backend upgrade plan

**Status:** P0-P9 backend implementation and local release acceptance completed in 0.5.0. The installed AI skill now selects the common engine; protected BiblioMap API/MCP and source/wheel installs passed acceptance. See [release results](UNIFIED-ENGINE-RELEASE-RESULTS.md) and [coverage ledger](UNIFIED-ENGINE-COVERAGE-LEDGER.md). Live service/database cutover and the deferred interface work have not been performed.  
**Date:** October 23, 2026.  
**Scope baseline:** [Official inventory 1.1](OFFICIAL-CAPABILITY-INVENTORY.md).  
**User decisions:** Preserve separate and combined use of BiblioMap and the AI skill. Size the first release for personal use and a small team on the existing infrastructure. This upgrade is backend work; interface design and additions are a later workstream.  
**Companion artifacts:** [Method/option coverage ledger](UNIFIED-ENGINE-COVERAGE-LEDGER.md), [frozen source/contract baseline](UNIFIED-ENGINE-BASELINE.json), [foundation implementation and review results](UNIFIED-ENGINE-FOUNDATION-RESULTS.md).

## 1. Recommended outcome

Use the protected BiblioMap infrastructure as the shared project's service layer. Consolidate scientific computation into the separately versioned BNR engine package. BiblioMap and the AI skill submit the same typed analysis specifications and read the same result contracts. When they use a shared project, they reference the same jobs, evidence versions and results rather than copying work into parallel systems.

Keep the standalone skill genuinely standalone: it runs the same engine package with local study/artifact storage, without requiring a BiblioMap server, Neo4j or institutional login. Joining a shared project is an explicit connected mode, not an automatic upload or background synchronization.

One analytical engine means one authoritative implementation and definition for each named operation/version. It does not mean one executable language, one machine, one giant process, or a single clustering algorithm. Pinned solvers such as Leiden, Infomap and graph-tool remain distinct backends under the engine's controlled adapters. Separate reference implementations used to verify calculations remain independent.

The scope includes all existing inventory capabilities and reviewed variants, plus the explicitly requested partial/unverified additions. Newly cataloged methods require implementation and scientific-contract work. The approved inventory is not evidence that they already run.

## 2. What exists and what needs upgrading

| Existing component | Reuse | Work required |
| --- | --- | --- |
| Protected Node BiblioMap service | Project membership, invitations, evidence, findings, request authorization and result access | Add the unified method API and request identities; preserve checks on submission, polling, artifact reads and publication |
| Neo4j project/job store | Users/projects, immutable references, execution ownership, leases, lineage and shared-job subscriptions | Extend logical records and migrations rather than introduce a second project database; measure transaction and graph-materialization cost |
| Checksummed filesystem artifact store | Existing artifact references, protected location outside web root, hash verification and retention roots | It currently serializes canonical JSON. Add original-byte and typed binary artifacts, streaming/range reads, manifests, durable publication/recovery and large-output support |
| Durable coordinator and worker limits | Queued jobs, retries, checkpoints, resource classes, fencing and per-user fairness | Unify native and BNR job paths; preserve one execution owner per attempt; add method-specific budgets and engine/environment pinning |
| BNR 0.4.0 standalone package | Scientific contracts, 37 mapped entries, registered extensions, graph/text/temporal engines and study record | Make it the sole production calculation authority; reconcile app variants and add methods absent from both implementations |
| Optional BNR project runner | Configured interpreter, bounded workers, exact source identity, authorized project requests | Replace narrowly duplicated bridge admission rules with versioned shared contracts; move large results from inline JSON/base64 archives to referenced artifacts |
| Local graph-tool/model runtimes | Existing pinned graph-tool container, optional MiniLM and Qwen assets | Standardize engine adapters, dependency discovery, actual health probes and CPU/model resource scheduling |
| Native app/browser calculations | Existing scientific behavior and historical outputs | Inventory, test and port distinct behavior into the engine. Keep historical implementations readable; new unified runs must not silently invoke a native alternative |
| Existing skill CLI/MCP and app API | Existing entry points and research/project adapters | Make them thin clients/adapters of one operation catalog. Do not duplicate formulas, parameter defaults or compatibility rules in each client |

This is reuse of the protected backend, not automatic reuse of the current public single-user deployment. The repository explicitly distinguishes the legacy server/tunnel from the multiuser service. Identify the actual deployment and its data/artifacts before any cutover.

## 3. Target architecture

```mermaid
flowchart TD
    APP[BiblioMap interface — later wiring] --> API[Existing protected BiblioMap API]
    CONNECTED[AI skill in connected mode] --> ADAPTER[Scoped MCP / project adapter]
    ADAPTER --> API
    API --> JOBS[Existing durable job coordinator]
    API --> META[Neo4j: projects, permissions, versions, jobs, lineage]
    JOBS --> HOSTED[Workers: versioned BNR engine package]
    HOSTED --> SOLVERS[Pinned solver and model adapters]
    HOSTED --> FILES[Durable typed artifact store]
    META --> FILES
    LOCAL[AI skill in standalone mode] --> LOCALENGINE[Same BNR engine package]
    LOCALENGINE --> LOCALSTORE[Local study and artifact storage]
    LOCALSTORE -. explicit verified import/export .-> API
```

The registry and stage implementations are shared across the hosted and local package. Hosted and local executions need not be the same process or share writable directories. Compatible local/hosted runs must disclose package, schema, dependency and model versions; reproducibility tests must account for solver nondeterminism rather than promise identical numeric labels.

### Initial deployment on the existing host

- Keep Node as the web/API and durable orchestration layer, Neo4j as the project/job metadata service, and the restricted artifact filesystem as the initial durable data store.
- Run BNR computation outside the web process in bounded Python workers; retain the pinned Linux graph-tool container where required. Keep heavy model execution in a separate resource slot.
- Reuse the existing resource classes and configured concurrency as the starting configuration, then benchmark. Do not raise worker counts or hard-code a new throughput promise from this plan.
- Do not add Redis, Kafka, Kubernetes, another application database or a new cloud provider merely to unify calculation paths. Add a service only if measured capacity, recovery or storage requirements justify it.
- Add a storage adapter boundary now so a shared filesystem or object store can replace the local store later without changing method semantics. The first deployment does not require object-storage procurement.
- Document host shutdown/restart behavior. This release does not assume continuous availability from a personal workstation.

## 4. A single analytical contract and method catalog

Promote the existing method registry/operation schemas into the authoritative catalog consumed by all execution entry points. Each capability/version needs:

1. Bibliometric family, stable operation ID, implementation version, maturity and scientific references.
2. Permitted entity kinds, direction, pairwise/incidence/hypergraph/layer representation and full node/edge universe policy.
3. Counting/weighting/normalization definition, score/objective and solver, each stored separately.
4. Complete option schema, types, defaults, ranges, required combinations, rejected/unused fields and effective settings after validation.
5. Input/output artifact contracts, prerequisite stages, transformation decisions, validation options, resource estimates and dependency requirements.
6. Runtime availability with reason: implemented, installed, healthy, applicable to these inputs, execution verified, and scientific appraisal are separate states.
7. Friendly labels/help text for later clients; the backend stores this metadata but this workstream does not design screens.

Use the catalog to admit requests in Node/CLI/MCP without reimplementing scientific constraints three times. The engine remains authoritative if a client has stale metadata. Reject unsupported combinations with a specific reason; never substitute an algorithm, silently sample, discard isolates, flatten a hypergraph, or ignore an option.

An execution specification references immutable input versions and includes the family, representation, weighting, objective, optimizer, parameters/seeds, validation plan, explicit budget and catalog/engine versions. The engine emits the exact effective specification. User intent, preset version and resolved settings are retained separately.

Expose backend operations for catalog/schema discovery, input audit, preflight, submit, status/events, supported controls, typed result/artifact paging, compatible comparison and explicit import/export. These are semantic API requirements, not a prescribed new URL hierarchy; reuse protected project routes where possible.

### Full option parity, not just matching method names

The coverage ledger is an implementation checklist, not a claim that every algorithm accepts every model. Expand each entry into concrete variants before coding. Capture app/source examples and skill schemas, including hidden advanced controls, fixed historical profiles, representation versions, stopping rules, output interpretation and failed-input behavior.

Resolve semantic differences explicitly. Examples include native mean-weight CPM versus BNR's declared objective convention, raw versus quantized vectors, source/reference resampling units, strict versus expanded drill-down, institution/country identity policies, historical versus revised heading rankings, direct hypergraph search variants and component policies in spectral trials. Preserve scientifically meaningful alternatives under named versions; do not force superficially identical settings to mean the same thing.

Previously accepted but ignored or invalid options are not requirements for silent acceptance. Record them as rejected historical behavior with a migration note. Numerical and semantic defects require a reviewed correction and regression evidence, not forced historical output equality.

## 5. Data and storage design

Keep immutable evidence distinct from work identities, computation, interpretation and display. The names below are logical records to map onto existing entities rather than instructions to duplicate them.

| Data | Durable representation | Key requirement |
| --- | --- | --- |
| Project membership, requests, jobs, attempts, manifests, references and lineage | Extend existing Neo4j records/relationships | Current authorization; durable owner/fence; transactional publication references |
| Raw provider/import observations | Original bytes plus immutable record/index manifests in artifact storage | Preserve duplicates, conflicting observations and missing/null/empty references; original-byte hashes are distinct from semantic fingerprints |
| Corpus versions and screening/identity decisions | Immutable selection/decision artifacts with project references | Reversible aliases and explicit eligibility; no inference from latest shared work properties |
| Citation/source incidence, pair edges and node tables | Typed Parquet/Arrow or equivalent declared sparse artifacts | Entity IDs, direction, isolates, raw support, normalized weights and exact evidence traces |
| Whole-group networks | Hyperedge and membership/incidence artifacts | Preserve complete groups, weights, categories and supporting observations; a display projection is a derivative |
| Embeddings and text | Versioned vector/text artifacts and exact text/model binding | Model revision, dimensions, numeric/quantization format, chunk policy, missingness and reuse scope |
| Publication slices and observations | Slice manifests plus input observations and membership | Publication dates do not establish historical availability; observation date is a separate field |
| Partitions, ranks, metrics, nulls, resamples and checks | Typed artifacts with run/attempt and node-universe binding | Undefined remains undefined; seeds/stopping state and executed/failed/not-assessed status retained |
| Sources, extracted text, appraisal and AI outputs | Original source bytes and exact derived evidence artifacts | Access/license/extraction coverage; source locators; generation versions; raw attempts and costs |
| Findings, interpretations and display state | Project references and separate versioned annotations | Display changes do not alter scientific results; old reviews bind old evidence |

Neo4j can retain queryable native graph projections for eligible results, but do not require duplicating every large network, resample, vector or raw provider snapshot into it. Declare which artifact is authoritative and verify that materialized projections refer to its exact version. Do not load the whole OpenAlex snapshot into Neo4j as a prerequisite for standalone or shared analysis.

DuckDB can query pinned Parquet selections with column/filter pushdown; Arrow supports streamed and random-access record batches. These support the proposed bulk-artifact layer, not a requirement to replace the project database. See [DuckDB Parquet documentation](https://duckdb.org/docs/stable/data/parquet/overview) and [Arrow IPC documentation](https://arrow.apache.org/docs/python/ipc.html).

### Publication, privacy and lifecycle

- Extend the JSON-only artifact adapter to store exact bytes with a typed manifest, MIME/format/schema, length, checksum and authorized opaque reference. Streaming and pagination must not silently truncate scientific evidence.
- Use staged writes, hash verification and a fenced metadata publication step. A database transaction cannot atomically commit arbitrary filesystem bytes; define crash recovery for staged/orphan files and incomplete manifests.
- Reuse calculations only when complete scientific inputs, engine/dependency/model identities, options and access scopes match. Public-only reuse must never expose private screening, labels, notes, source text, request existence or collaborator identities.
- Cache keys include effective settings and actual evidence/identity/text/representation versions. Raw observation equality, graph equality and partition similarity are different comparisons.
- Local mode uses a local study/artifact adapter, without making Neo4j mandatory. Import/export is a verified, explicit operation into an authorized destination; IDs and conflicts are mapped without overwriting either origin.
- Preserve existing manual-only retention until an explicit retention policy is designed. Cleanup traverses live project/study/findings/review dependencies and does not delete shared artifacts used elsewhere.
- Back up Neo4j, the matched artifact tree and required external study/model manifests together. Validate restore on a disposable copy. Use the installed Neo4j edition/version's supported backup method rather than copy commands from newer documentation. [Neo4j backup guidance](https://neo4j.com/docs/operations-manual/current/backup-restore/) applies to the database component; application-artifact consistency remains our responsibility.

## 6. Worker, execution and resource infrastructure

Hosted execution reuses BiblioMap's durable job owner and routes scientific stages through BNR. BNR owns the stage calculation and its receipts; the service owns user authorization, durable scheduling and publication. Avoid nested coordinators each believing they own the same attempt.

- Distinguish request, subscription, immutable execution specification, job, attempt and result. Idempotency replay must not create a second calculation; cancelling one subscriber must not cancel another's retained shared job.
- Pin package/build/dependency/model identities for an attempt. A worker with changed source/configuration must not publish under an old run identity. Package rollout uses new workers/identities; old results remain readable.
- CPU, retrieval, container and model work use explicit resource classes. Preflight event/pair expansion, disk/output size, null/resampling workload and exact-enumeration cost before allocating.
- Existing bridge limits (for example the method graph caps and short outer pipeline deadlines) are current guardrails, not scientific universes to hard-code into the unified product. Replace duplicated ad hoc ceilings with method-specific profiles bounded by host capacity. Raising them requires representative measurement, not silent node/edge removal.
- Cache reusable exact stages: source observation, corpus/identity, graph/incidence, matched vectors, partition, checks and interpretation. Changing one layer invalidates dependent stages only.
- Expose durable progress by stage and actual completed work. Pause/checkpoint support is method-specific; a native solver may only stop after a bounded call. Never present a stopped process as a resumable checkpoint without a verified resume contract.
- Keep recoverable transient failures separate from scientific incompatibility, nonconvergence and unknown provider usage. Retry creates a recorded attempt; it does not reset AI spend or reclassify an incomplete result as success.
- Package long-running analysis outside HTTP response lifetime. Return a job reference and page results by artifact; do not send an entire engine ZIP/base64 graph through a prompt or every status request.
- Record queue delay, runtime, sampled memory, input/output size, disk growth, dependency failures and known model usage without logging credentials/private source content by default.

## 7. Method scope and new development

The [coverage ledger](UNIFIED-ENGINE-COVERAGE-LEDGER.md) covers every one of the 37 historical entries, both registered evaluation extensions, six separately named structural/multilayer operation families, and six newly clarified/proposed workflows. Counts describe checklist entries at different levels, not 51 independent scientific methods. Native variants must be expanded beneath these records.

Existing solver adapters can remain optional in a minimal local installation, but the documented full-capability worker/install profile must actually execute all promised implementations. Availability discovery must explain absent dependencies. The app and skill must have equal semantic access when connected to the same full-capability backend; differing authorization, installed dependencies or resource budgets remain visible.

New development includes:

- **Descriptive/performance analysis:** reconcile publication/entity/venue/country counts, counting policies and citation observation scope; define the exact indicator set. Do not silently expand into h-index, field-normalized impact or evaluation claims without adding their data and reviewed contracts.
- **Forward/backward tracing:** verify prior work, then provide a common bounded acquisition/traversal workflow. Freeze seeds, direction, depth, date/type filters, source endpoint/snapshot, duplicates, reference/citing-work coverage, rate limits and continuation. A complete observed traversal is not a comprehensive literature review.
- **RPYS:** define referenced-publication-year counts, duplicate/version/year policy, baseline/peak interpretation and links to contributing works. Distinguish it from source publication trends and bursts.
- **Main-path analysis:** select and version the actual traversal-weight and path-selection definitions, direction/cycle policy and tie handling. Existing transitive reduction is not the method.
- **Thematic mapping/evolution:** define vocabulary/language policy, co-word construction, centrality/density conventions, time bins, theme matching/split/merge rules and interpretive limits. General clustering, labels and temporal layers are prerequisites, not proof of this workflow.

For new or changed scientific definitions, record the source-informed contract and independent numerical/reference cases before production integration. Retain experimental labels and original published-algorithm distinctions. An agent or computational test cannot supply human expert approval.

## 8. Delivery milestones and acceptance

| Milestone | Backend deliverable | Completion evidence |
| --- | --- | --- |
| P0 — Freeze semantics and inventory | Exact method/option matrix, native/BNR discrepancy decisions, deployment/data map and package baseline | All inventory entries linked to contracts or explicit implementation work; no availability promoted from a listing alone |
| P1 — Shared contracts and typed storage | Unified catalog/spec/result schemas; binary artifact and local/project storage adapters | Round-trip fixtures preserve raw observations, isolates, hyperedges, numeric formats and effective settings; incompatible inputs reject |
| P2 — Unified execution path | Existing coordinator submits BNR jobs with immutable attempts, budgets, progress and publication | Restart, duplicate-request, cancellation, lease loss and artifact-publication failure cases pass on disposable storage |
| P3 — First end-to-end slice | Pairwise co-citation and coupling construction, Leiden/Infomap, settings and core checks through local CLI and project API/MCP | Same pinned requests use the same engine implementation; effective specs and eligible graphs match; solver results verified with appropriate objective/tolerance rather than color labels |
| P4 — Existing capability consolidation | Remaining citation/hypergraph/model/metadata/collaboration/temporal/structural diagnostics, app-only policies and advanced variants | Every existing ledger entry and branch has executable requests, independent reference checks where applicable, and explicit missing-backend/unsupported behavior |
| P5 — Newly cataloged workflows | Descriptive suite, tracing, RPYS, main path, thematic mapping and evolution | Reviewed definitions plus bounded synthetic and representative-record execution; acquisition coverage and scientific limits retained |
| P6 — Interpretation/research backend | Keywords, description versions, source appraisal, reviewer bindings, reports and controls use common result identities | Prior reports do not become fresh checks; invalid source/quote/member bindings reject; partial/exhausted/unknown-usage outcomes remain honest |
| P7 — Backend client parity | Existing app server API, connected skill adapter and standalone CLI/MCP invoke shared operation catalog | Contract tests exercise every supported option branch through both transports; full local/hosted profiles exercised; no native scientific fallback in new unified server jobs |
| P8 — Migration and operations readiness | Versioned migration/import, dependency installation profile, matched backup/restore, resource benchmarks and release packaging | Legacy IDs/results reopen unchanged; failed attempts remain; clean install outside checkout; recovery and small-team concurrency results measured |
| P9 — Backend handoff | Complete backend API/capability documentation and separate interface backlog | All backend in-scope entries pass or remain explicitly unresolved (in which case backend scope is not complete); no claim that browser-only callers are migrated |

P0 precedes semantic migration. P1/P2 enable the P3 vertical slice. P4–P6 build on that proven path, with P5 scientific definitions established before their implementation. P7–P9 are release gates. Do not call the whole upgrade complete after only P3.

## 9. Migration and release rules

Retain original evidence, saved maps, raw engine archives, native/BNR implementation identities, settings, reviews, findings and display states. Convert storage references without rewriting original scientific bytes. Compare migrated counts and hashes, and retain old readers where necessary.

Old native and new engine results need not match when their declared semantics differ. Offer explicit comparisons or fresh recomputation with versioned construction; never relabel an old result as a unified-engine run, reuse an old review as new approval, or let a new preset silently change a selected corpus.

Release backend endpoints alongside the old read paths during transition. Route existing server-owned calculations to the unified engine after their parity checks. Browser-only calculations require later interface/client wiring; backend readiness is a separate milestone from product-wide retirement of native calculation paths.

Do not reconfigure/repoint the running tunnel, migrate production databases, install dependencies into operator profiles, change credentials or rebuild the installed skill during planning. Implementation uses disposable fixtures/copies, then the existing matched backup/cutover procedure for actual deployment.

## 10. Verification plan

- **Mathematics:** independently enumerate tiny incidence/pair/hypergraph cases and objective values; verify solver scores, node universes, constraints, direction and weight transformations. Reusing the engine in two clients is transport parity, not independent numerical verification.
- **Options:** exercise enums, defaults, boundaries, representative parameter branches, unused-field rejection and each published historical profile; not every point of a continuous range. The coverage ledger records exact requests, input/code hashes, attempts and artifacts.
- **Data:** retain missing/empty/null, duplicate physical observations, conflicting years/identities, external references, isolates, unassigned nodes, partial text and quantization differences.
- **Transports:** local CLI/MCP and authorized project API/MCP exercise the same specifications without alternate calculations or interface-local defaulting. These are backend tests, not a browser acceptance claim.
- **Infrastructure:** current-member checks, project isolation, shared-job subscription behavior, cancellation, stale-worker fences, crash recovery, staged-artifact loss, matched restore and reads with compute offline.
- **Methods with stochastic search:** compare achieved objective, invariants, rank/partition diagnostics and declared tolerances; do not demand identical cluster numbers, guarantee a global optimum, or require different objectives to agree.
- **Scale:** measure representative small/medium and deliberately over-limit corpora including long reference lists, dense pair projections, overlapping groups and many isolates. Measure total disk/output/review/model costs as well as execution time. Choose published resource profiles from evidence; no invented throughput/SLA in this plan.
- **Sources/models:** exercise actual optional runtimes in the full profile, preserve unsuccessful generations and usage, and separate literal integrity from semantic appraisal.

## 11. Deferred interface additions

The backend work must expose the contracts and outputs these later changes need. No screen redesign or new interactive controls are in this implementation scope.

| Later interface/client addition | Backend prerequisite |
| --- | --- |
| Friendly bibliometric-family chooser with model/weight/objective/solver choices | Shared catalog, applicability reasons, help metadata and effective-spec preview |
| Controls for every supported option, including advanced and experimental variants | Complete schemas, valid-combination discovery, presets and explicit dependencies |
| Descriptive, RPYS, main-path and thematic views | Typed summary/spectrum/path/theme-lineage results with source drill-down and qualifications |
| Forward/backward tracing controls | Seed/direction/depth/filter/continuation contracts and acquisition coverage |
| Time options attached to compatible families | Slice/window contracts, observation-date distinctions, per-slice data/membership and missingness |
| Additional structural, motif and link tools | Compatible graph selectors, metric/null/candidate contracts and typed outputs |
| Map construction and subcluster actions no longer calculate science in browser workers | Engine endpoints for those exact operations and versioned parent/anchor/expansion behavior |
| Progress, queue/budget, pause/retry/cancel and resume displays | Durable job events/control contracts with actual method-specific checkpoint semantics |
| Reopen, compare, annotate, export and recover results without rerunning | Stable artifact/result references, compatibility API, retained reports and display-state separation |
| Skill guidance and packaging for standalone versus connected operation | Tested install profiles, common CLI/MCP contracts, registry routing and explicit sync/import/export semantics |

Do not report full app/skill product parity until the later client changes are wired and exercised in the actual interfaces. The backend work can demonstrate complete transport parity first without claiming that deferred product work happened.

## 12. Remaining sizing and implementation decisions

The existing host/small-team target and backend-only scope are settled. Read-only P0 inspection and disposable P8 measurement are recorded in the release results: Neo4j Community 5.26.12, about 1.2 million nodes/7.0 million relationships, host RAM/headroom, unset live shared-engine/artifact configuration, configured snapshot/provider/model access, two-worker synthetic concurrency, explicit over-limit failure and matched recovery. A short private runner profile is prepared and preflighted. Production capacity is not inferred from the small synthetic benchmark; live activation still requires matched backup and the normal cutover procedure.

Default design choices in this plan are: existing Node/Neo4j/filesystem infrastructure, standalone filesystem adapter, separate bounded workers, same versioned engine/catalog, no extra queue/database service initially, and no automatic migration of live services. Change a choice only with recorded operational or scientific evidence.

## Evidence used

- [Protected backend/storage/workers documentation](../MULTIUSER.md).
- [Neo4j observation and graph storage](../NEO4J.md).
- [Existing integration plan](AI-RESEARCH-INTEGRATION-PLAN.md) and [local implementation/deployment boundary](AI-RESEARCH-IMPLEMENTATION-RESULTS.md).
- [Runner and engine identity](../scripts/multiuser/research-runner.mjs), [artifact adapter](../scripts/multiuser/artifacts.mjs), [native coordinator paths](../scripts/multiuser/computations.mjs), [project graph-method contracts](../scripts/multiuser/research-method-contracts.mjs).
- [BNR source registry](../../bibliometric-network-researcher/src/bnr/registry.py), [operation contracts](../../bibliometric-network-researcher/src/bnr/operation_contracts.py), [standalone storage](../../bibliometric-network-researcher/src/bnr/store.py), [project connection](../../bibliometric-network-researcher/docs/bibliomap.md).

This plan distinguishes inspected current code from proposed work. The official capability inventory remains version 1.1; it is not rewritten to mark planned methods as implemented.
