# Bulk screening contract (0.5.3 development)

All work stays in bulk-screening-upgrade/app and /engine until reviewed promotion.
Decisions remain separate from AI recommendations; no network math changes.
Original full physical observations, exact target/source wires and eligibility
remain the reference. Existing screening packets and saved projects stay valid.

## Shared selectors and actions

Selector keys: query (saved title/abstract/ID), decision (all/include/exclude/
undecided), recommendation (all/include/exclude/uncertain/pending), year_min,
year_max, types (array), text (all/full_text/abstract/title_only/missing),
criterion_id (all/uncategorized/inclusion:N/exclusion:N), record_keys (optional
explicit physical keys). Order is source or uncertain_first. Filters select
across the whole corpus, independently of page size. No inferred confidence.
Unknown dates do not match numeric date bounds. Text missingness is never an
automatic exclusion. Recommendation criterion_ids are optional reported IDs into
the frozen inclusion/exclusion arrays; old advice remains uncategorized.

Actions: include, exclude, undecided, accept_suggestions. The last changes only
definitive include/exclude advice; pending/uncertain rows are skipped. Human
confirmation is a separate commit. Client-supplied notes/reasons are retained.

## Protected app API

Base research/screening/cases/:caseId. ResearchScreeningBulk is owned by parent.

- POST bulk/preview: {expectedRevision,expectedRecommendationRevision,
  expectedPolicyRevision,selector,action,note?,reason?}. Returns preview summary.
- GET bulk/previews/:previewId?offset=0&limit=20: immutable preview records.
- POST bulk/apply: {previewId,previewChecksum,expectedRevision,idempotencyKey}.
- GET bulk/batches?offset=0&limit=20: paged batch history.
- GET bulk/batches/:batchId?offset=0&limit=20: exact before/after change page.
- POST bulk/batches/:batchId/undo-preview: {expectedRevision,
  expectedRecommendationRevision,expectedPolicyRevision}. Returns same preview.
- POST bulk/csv-preview: {csv,expectedRevision,expectedRecommendationRevision,
  expectedPolicyRevision,reason?}; same confirmation/commit path.
- GET bulk/export?format=csv|review&offset=0&max_bytes=64000: byte chunks with
  complete checksum, chunk checksum, total_bytes, revision and next_offset.
- POST bulk/import-review: {review,expectedRevision,idempotencyKey}: verifies
  imported exact packet and history, never applies a new human choice implicitly.

Preview summary: previewId,previewChecksum,caseId,caseChecksum,revision,
recommendationRevision,policyRevision,selector,action,matchedCount,changeCount,
unchangedCount,skippedCount,countsBefore,countsAfter,examples (first<=10 changes),
expiresAt,undoOf|null. Commit returns {batch,...case summary}. Batch summary:
batchId,createdAt,revision,action,reason,changed,source,undoOf,undoneBy,canUndo.
Records: {recordKey,recordIndex,title,before:{decision,note},after:{decision,note}}.

Selection/preview are frozen server-side and bound to exact revisions. Commit
checks owner/project/editor authority, expiration, checksum and all three
revisions under the project lock. Idempotency replays a committed batch safely.
Undo is itself previewed and committed as a new batch. It restores exact prior
states only if affected rows still match that batch's after state; later edits
must never be overwritten. Other rows and all recommendation/source state stay.
Individual decisions use the same journal so rapid review is also undoable.

Existing GET records accepts the new flat selector query fields plus order and
returns existing shape with optional facets (recommendation/text/criteria counts).
The UI's existing full-list paging, raw detail, model pause and import-latch
protections remain. Viewer batch/history reads allowed; commits forbidden.

## Skill and portable review

Connected bibliomap_screening gains bulk_preview, bulk_apply, batches, batch,
undo_preview, csv_preview, export_review and import_review, using snake_case
client fields translated to the same protected API. Large exports are privately
assembled from verified byte pages; MCP never emits whole large files.

Standalone screening gains equivalent preview/commit/history/undo and spreadsheet
operations on exact bundle IDs and current target-bound review revisions. Real
fresh screening subagents process bounded pages, retain coverage/checkpoints and
reported provenance/criterion IDs, and propose bulk choices; only existing user
authorization permits committing them. Applying a review still creates a separate
corpus, never changes originals. Existing imported-skill local-model suppression
survives all bulk actions, undo and exports.

Portable review envelope: {schema_version:'bnr.screening-review.v1',packet,
batches:[{batch_json,sha256}],source_policy?}. Packet stays bnr.corpus-screening.v1
(32MiB). Complete review envelope is bounded64MiB, each batch32MiB. Batch JSON:
{schema_version:'bnr.screening-decision-batch.v1',batch_id,target_sha256,
 source_records_sha256,revision,created_at,action,reason,source,undo_of?,
 records:[{record_key,record_index,before:{decision,note},after:{decision,note}}]}.
Exact original JSON wire and SHA are retained across runtimes; no cross-language
reserialization hash assumptions. Import validates every physical key, all values,
target/source hashes and batch relations. Old packet-only imports remain valid.
Portable archives declare history files explicitly, as with source policies;
never scan or include unverified loose sidecars. Report bounds instead of dropping
papers or history. Root and engine author coordinate exact archive descriptors.

History export includes at most1000batches. If an app journal grows beyond the
portable history bound, ordinary analysis still captures the exact screening
packet and records an explicit history pointer to this project. It reports that
the full journal was not included; the project journal remains intact. Explicit
full-review export fails visibly at the bound. Standalone writes that cannot
retain their full review fail before publication.

Preview and immutable export artifacts have a one-hour lifetime, protected from
cleanup while active. Export identity binds decision, advice and source-policy
revisions. Every client verifies each chunk and the complete file before use.
Imported review versions preserve reported provenance and original batch bytes;
they do not attest new human review or subagent execution.

CSV columns: schema_version,target_sha256,revision,record_key,decision,note,title,
year,type,recommendation,reason. UTF8 RFC4180 quoting; only decision/note imported.
CSV must bind exact target, revision and unique physical keys; invalid/foreign/
duplicate rows reject the whole preview. Exports protect spreadsheet formula
cells without changing scholarly evidence; unchanged escaped notes round-trip.
CSV schema_version is bnr.screening-csv.v1. Parent/engine align fixtures/tests.

## Interface

Full-corpus filters and explicit 'all matching' versus selected records; preview
with exact affected counts/examples before applying; reason groups from actual
criterion_ids plus uncategorized, recommendation and text-coverage groups;
uncertain-first rapid queue with keyboard Keep/Exclude/Unsure; batch history and
undo preview; CSV download/import previews. Preserve mobile/viewer access and
current analysis settings, exact evidence versions, original canvas features.
