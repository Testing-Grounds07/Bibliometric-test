# Browser QA — October 27, 2026

Tested the deployed BiblioMap through Chrome using computer-use browser controls. Saved decisions were changed only in an isolated synthetic corpus served on localhost; production paper decisions were never committed. No application source was changed during this run.

## Findings

| Priority | Finding | Reproduction and impact |
| --- | --- | --- |
| P2 | Long project names widen the phone layout. | Open the existing research software sustainability project at a measured 390×844 viewport. The document body measures 452px wide; the project header extends beyond the viewport. The overflow was seen on the saved Results page. The shorter synthetic project and its rapid-review page fit within 390px. The observed overflowing header is the issue; this does not establish a failure of the 3D renderer. |
| P3 | Applied advanced filters become hidden after Apply. | Set a year range, saved-text category, recommendation and rule filter, then apply. The advanced section collapses and the main list does not summarize those active extra filters. Results are correct, but users can overlook why papers are absent. Keep the section open or show removable active-filter chips. |

## Checks completed

| Check | Result |
| --- | --- |
| Live selection across pages | Selected 50 papers on page one and the last paper on page two. The frozen preview bound all 51. Discarded without confirming. |
| Combined live filters | Research-software query, years 2020–2022, title-only text, pending advice and no reported rule returned the expected three papers. |
| Empty search and reset | A deliberate no-match query showed zero rows and the unchanged-decision notice. Reset restored all 51 papers. |
| Live history | Zero saved batches confirmed that previews had not applied decisions. |
| Live CSV download | Browser reported a verified complete download. The actual file contained 51 distinct physical keys, 11 columns, revision 0, and only undecided rows. |
| Live CSV round trip | Pasted the actual downloaded CSV. Preview showed 51 matched, zero changes, 51 unchanged, with confirmation disabled. Discarded. |
| Isolated bulk save and Undo | Confirmed exclusion of all 51 synthetic records. The saved history contained the batch. Confirmed Undo restored the prior one-keep/zero-exclude/50-undecided state and the literal formula-like multiline note. |
| Stale spreadsheet | Revision-3 CSV was rejected against the newer isolated review with an exact-revision error. No choices were applied. |
| Isolated CSV edit and Undo | Downloaded revision-7 CSV, changed only record 2, and pasted it into the browser. Preview reported one change and 50 unchanged. Confirmed, then undid the one-record batch. |
| Imported skill recommendations | Existing eight-record advice displayed four keep, two exclude and two uncertain suggestions. Local AI stayed disabled. Accept-suggestions preview reported five changes, one already matching and two skipped. Discarded. |
| Phone-width rapid review | Measured viewport and body both 390px wide, height 844px. Notes accepted a literal x without excluding a record. After clearing that draft, the real U shortcut advanced record 2 to 3 and reported no new decision batch. |
| Viewer permissions | Fresh synthetic viewer sign-in showed all rapid decision buttons disabled. A K shortcut did not advance or change the current record. CSV and reason fields were actually read-only; import preview was disabled. |
| Existing live 3D canvas | Saved cluster names remained available. Collapse/Explode toggled, the combination selector advanced, Frame cluster responded, and zoom in/out worked. Rendered exploded layers were visually inspected. Analytical counts remained unchanged. |
| Final live state | Reopened the saved screening: zero keep, zero exclude, 51 not reviewed. Cleared transient selection and left the live screening idle. |

## Scope and cleanup

This was a browser interaction run, not a fresh scientific analysis or independent screening assessment. Existing imported skill advice was inspected; no new model or skill inference was launched. No claims of scientific validation follow from these UI checks.

The browser's download-event listener timed out, but the real downloaded CSV was located and independently verified; the download was not blindly retried. File-picker upload was not exercised. Pasted CSV preview/save/undo was exercised.

Temporary viewport overrides were reset. The temporary mobile and isolated browser tabs were closed. The owned localhost fixture and its disposable database were stopped; test artifacts and undo history were retained. The user's live tab remains open.

Screenshots, the CSV verification receipt and recorded browser checks are in `.trials/browser-qa-followup/`.
