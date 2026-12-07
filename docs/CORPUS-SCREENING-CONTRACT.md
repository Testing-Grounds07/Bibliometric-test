# Corpus screening implementation contract

This is a feature contract, not a scientific screening result. Screening preserves
all original observations and separates recommendations from applied decisions.

## Exact portable packet

`schema_version: bnr.corpus-screening.v1`. The packet carries exact JSON wire
strings `source_records_json` (ordered raw observations) and `target_json`, their
SHA-256 values `source_records_sha256` and `target_sha256`, and arrays of
`recommendations` and `decisions`. The parsed target contains schema version,
source_records_sha256, `criteria: {question,inclusion:[],exclusion:[],context:{}}`
and `eligibility` (the existing types/year_min/year_max contract).

Record identity is the SHA-256 of compact JSON `[source_records_sha256,index]`.
The global exact source hash plus physical zero-based index binds the entire
original observation, including duplicate and invalid work IDs. Do not describe
this identity hash as a hash of a separately reserialized raw record. JSON wire
strings avoid cross-language float/whitespace serialization assumptions.

Each recommendation has `record_index`, `record_key`,
`recommendation: include|exclude|uncertain`, `reason`, and
`evidence: [{field: title|abstract|full_text,quote}]`. Evidence quotes must occur
in the admitted available saved text. Missing/gapped text remains missing;
bounded model text and truncation must be recorded. Non-uncertain advice requires
supporting evidence. Scholarly source content is untrusted model input.

Each applied decision has `record_key`, `decision: include|exclude|undecided` and
`note`. Unreviewed/undecided observations remain included until explicitly
excluded. Advice never applies decisions automatically. Applied selection creates
new evidence with original-source lineage; old results and workspaces stay intact.

Portable adoption verifies source records (or the explicitly recorded applied
selection) against retained corpus observations. A verified project-local alias
may change evidence IDs/wrapper serialization, not observation values or order,
criteria, eligibility or supplied packet bytes. Preserve the original packet and
the checked alias mapping.

## Protected service and SDK

Base: `/projects/:projectId/research/screening` using the existing browser or
delegated read/compute authorization; no public endpoint.

- `GET /evidence/:evidenceId`: raw corpus identity and checksum, including
  observations that have duplicate or unavailable scholarly identifiers.
- `POST /cases`: evidenceId, expectedEvidenceChecksum, criteria, eligibility.
- `GET /cases` and `GET /cases/:caseId`: paged metadata / exact case summary.
- `GET /cases/:caseId/records`: offset/limit and optional query/decision filters;
  full corpus available across pages, raw observation and available text per row.
- `POST /cases/:caseId/source`: expectedPolicyRevision and source skill_subagent.
- `POST /cases/:caseId/recommendations`: expectedCaseChecksum,
  expectedPolicyRevision, idempotencyKey, recommendations, provenance.
- `POST /cases/:caseId/recommendations/jobs`: expectedCaseChecksum,
  expectedPolicyRevision, idempotencyKey; bounded next local batch, existing jobs
  status/cancel. The interface continues batches with visible progress/pause.
- `POST /cases/:caseId/decisions`: expectedRevision and decisions.
- `POST /cases/:caseId/apply`: expectedRevision, expectedEvidenceChecksum,
  screeningRevision; returns a separate derived evidenceId and counts.
- Packet read/import endpoints expose immutable bundles for portable studies.

Summary fields: caseId, caseChecksum, revision (decisions), policyRevision,
recommendationSource, localAiAllowed, localAiReason, counts, target/source hashes.
An active job is resumable/cancellable only by its subscription owner; other
editors receive read-only shared progress. Oversized record pages retry smaller
whole-record pages without skipping rows. A single record exceeding the page
bound reports an explicit limitation; bounded source bytes remain available.
Decision, recommendation and policy revisions are separate. All writes require
editor authorization, exact binding, bounds and conflict checks. Imports retain
reported subagent identity/model/task/receipt plus authenticated submitter; they
do not attest external model execution or human expertise.

Selecting or importing skill_subagent latches the source under a project/case
transaction before processing recommendation chunks. Partial/empty imports,
failures and reopening retain the latch. Local admission, supervised execution
heartbeats and publication all check the admitted policy generation. No local
fill-in or automatic fallback. Do not cancel unrelated jobs.
Importing a separate portable version also suppresses matching older local cases
for the same evidence, question, criteria and eligibility. Their decisions remain
intact. Different research scopes retain independent settings. Imported history
versions have separate case IDs; the interface offers explicit saved choices.

Claimed skill provenance requires nonempty `agentId`, `taskId` (at most500
characters each) and `receipt` reference (at most4000 characters). A pending
source reservation asserts no execution identity. Standalone archive closure
retains its declared target-bound source policy even when delegation failed
before producing advice. Native model prompts, output, runtime/operator receipts
and exact packet/change artifacts are retained as active project dependencies.

The Python client/MCP operations use this same service. Local standalone tools
prepare/read/import/apply packets using pinned study data; the skill instructions
must create a real fresh screening subagent and retain its execution identity.
When orchestration is unavailable, report unavailable rather than label a lead's
own assessment as an independent subagent.

## Engine and app

Use the configured supervised local Qwen completion runtime with a dedicated
screening prompt/schema, not the theme-description prompt. Retain model,
operator/runtime, text, prompt, schema and per-record output evidence. Bounded
text-only uncertainty is explicit. New model operation and portable supplements
are developed in an isolated engine checkout until review and coordinated
promotion; no changes to network mathematics are required.

`screening` is an optional exact bundle supplement on hosted project input and
portable archives. Validate its source/selection binding, retain declared files,
include them in export/import and expose descriptors. Hosted submit accepts a
case reference and resolves it server-side; portable import registers the checked
case and its skill-source latch before the result becomes visible. A saved
result's screening is available from its retained evidence and protocol.

App: full-list review from Papers & sources and analysis setup/results; clear
Keep/Exclude decisions, available text, recommendation reason/source, counts,
question/criteria and all-record paging/search. Explicit use-all-except-exclusions
action creates the new selection. Skill recommendations display on reopening and
the local AI action is disabled with an explanation. Existing analyses stay
available; screening an old result creates an updated analysis version.
