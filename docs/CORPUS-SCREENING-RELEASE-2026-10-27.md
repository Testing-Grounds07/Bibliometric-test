# Corpus screening release

The app and researcher skill share versioned corpus screening. In the app, open
**Papers → Screen collection**, or screen the source collection from analysis
setup or a saved result. Every physical observation has an independent decision,
including duplicate and unavailable scholarly identifiers.

Keep, Exclude and Undecided are separate from AI recommendations. Unreviewed
records stay included. Applying decisions creates a separate corpus version;
original evidence, saved analyses and canvas features remain available. Guided
analysis settings carry forward. A custom continuation requiring an earlier
graph asks for a complete analysis before running on different papers.

The local model assesses bounded batches against the saved research question,
criteria and available title/abstract/full text. Progress can be paused. Missing
text supports an uncertain recommendation, rather than an automatic exclusion.
Quotes are checked against the admitted saved text. Model prompts, outputs and
runtime receipts are retained with the result.

Skill screening uses a real fresh subagent. Imported recommendations retain its
reported identity, task and receipt separately from user decisions. Partial,
empty and interrupted imports suppress local inference; importing a separate
version also stops older matching local cases. Different research scopes remain
independent. Portable archives retain screening history and source reservations.
External agent execution is reported provenance, not independently attested by
the server and not human scientific review.

## Verification

- Independent review: 37 Python, 6 native worker, 39 app/core/transfer and
  14 real database/HTTP tests passed. The browser author additionally ran
  123 focused interface/settings/race tests successfully. These groups overlap.
- Actual local Qwen inference passed, followed by an actual app worker run through
  admission, inference, policy checks, publication and cleanup retention. Three
  records received include/exclude/uncertain advice; no decisions were applied.
  The app worker retained 13 model artifacts and exact supporting quotes.
- An actual fresh screening subagent assessed all eight synthetic records.
  Its saved packet reopened in the browser with eight recommendations, zero user
  decisions and local AI disabled.
- Browser checks covered all 51 records, duplicate IDs, saved decisions, a
  separate 49-record selection, reopening, viewer controls and mobile layout.
- Chrome blocked automated file-picker upload because file-URL permission was
  disabled. Browser security settings were preserved. Packet adoption through
  the actual service and subsequent browser reopening passed; import parsing,
  chunking and binding are covered by automated tests.
- The broad legacy interface suite has nine pre-existing failures reproduced on
  the unchanged live source. An additional historical fixture was intentionally
  absent from the isolated staging copy. No new failure appeared in the focused
  feature suites.

Screening packets are bounded at 100,000 observations and 32 MiB serialized.
Record pages retry smaller whole-record pages when needed; a single oversized
record reports an explicit limitation, with bounded source-byte access retained.
Nothing silently samples or truncates the corpus. AI text prefixes retain their
coverage and truncation metadata.

Release: researcher skill/runtime **0.5.2**. Deployment and original-data checks
are recorded in the private release receipt.
