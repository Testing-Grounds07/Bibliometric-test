# BiblioMap interface upgrade

This implementation follows the approved **crisp blue** direction in
`docs/design/interface-direction-2026-10-24.json`. It is developed in the isolated
`Bibliomap-interface-upgrade` worktree, over the existing uncommitted shared
backend release. It has not been activated on the live service.

## Workspace

The sidebar organizes the application into Overview, Papers & sources, Analyze,
Results and History. Existing project, research, evidence-version and snapshot
tools remain available through these pages and More tools. The existing canvas
and its display controls remain the network workspace.

The analysis chooser starts with ten bibliometric goals. Everyday options are
separate from the exact advanced stage editor. The advanced editor discovers
the configured shared engine catalog rather than maintaining a second list of
scientific implementations. It includes explicit prerequisite/job/artifact
bindings, study protocol, eligibility, resource limits and original plan export.
Unsupported combinations are rejected; optional runtimes remain conditional.

| Goal | Guided implementation | Result views |
| --- | --- | --- |
| Shared foundations | Co-citation; pairwise core or native supported groups/orders | Existing canvas, graph/fit tables and exact artifacts |
| Similar research | Bibliographic coupling; pairwise or native whole groups | Existing canvas, graph/fit tables and exact artifacts |
| Citation connections | Directed citation; optional directed Infomap and explicit DAG main path | Directed canvas and retained path tables |
| Related content | Native words or recorded topics; configured embeddings through advanced steps | Existing semantic canvas and tables |
| Collaboration | Authors, institutions or countries; declared publication credit | Canvas and exact actor/edge tables |
| Literature overview | Observed publication/attribution summaries | Bar charts, complete paged tables and source inspection |
| Follow citations | Bounded forward/backward traversal in the frozen corpus | Discovered identities, edges, missingness and continuation evidence |
| Historical reference years | RPYS with explicitly frozen reference-year evidence | Spectrum, references behind a year and citing-paper inspection |
| Theme landscape | Explicit period, co-word construction and selected partition | Callon centrality/density view, term groups and tables |
| Themes over time | Ordered nonoverlapping periods and selected overlap measure | Theme flows using that measure, term groups and complete tables |

Publication-period comparison extends compatible network goals using separately
filtered corpora, constructions and fits. These are independent retrospective
period networks, not a joint temporal fit or historical citation reconstruction.
Joint fits, other diagnostics, settings scans, source/reference crosswalks,
model operations and other catalog profiles are accessible through advanced
steps and the retained specialist tools.

## Adjusting and retaining results

Adjust analysis opens the saved inputs in a drawer. Reviewing freezes the plan,
collection, eligibility, protocol and parent bindings. Editing invalidates that
review. Only Run updated analysis submits a request. Completed updates receive
separate result identities; opening a result never starts an analysis.

Reopening an older result through History recovers the friendly options from its
recorded plan when regenerating those options produces exactly the same plan and
eligibility. Object-key order is immaterial; step order, values, prerequisites and
bindings must match. Custom definitions retain the exact advanced editor. Catalog
availability is loaded before either adjustment editor opens.

Project loading and late result/finding preparation cannot replace a page chosen
after loading began. Completed jobs remain in History when the user navigates
elsewhere. History and Papers refresh when the selected project's details arrive.

Ordinary saved native maps retain their exact settings and native rebuild
adapter. Semantic, collaboration and citation-history maps use their own exact
settings and stage adapters. Imported or historical definitions are not
silently converted to the ordinary citation profile. A retained continuation
resolves its original parent by checksum and exact step/job references.

Selection fences cover project, result, step, run and layer changes. A late
response cannot install or save over a newer selection. Failed result loads and
view changes restore the prior identity, canvas and controls. Active job ownership
and cancellation remain separate from the currently displayed result.

## Storage and compatibility

The existing per-user project workspace stores `studyView` for a shared-engine
result, step, run, layer, view and optional interface recipe/display state. The
prior native canvas result and display state are retained separately. Changing
between table/chart/network views carries forward the latest display settings.
Source artifacts and scientific job output remain immutable.

Typed findings retain the selected view with their exact result and reopen
through the study viewer. Legacy findings continue through the existing atomic
snapshot installer, including sparse semantic/coupling parent chains. Older
unified results without the new history summary are recognized by the protected
result reader and delegated to the typed viewer.

The AI skill 0.5.1 companion uses these same presentation recipes for read-only
preparation and adjustment, with the existing engine executing its plans.
Protected findings now return their bounded selected-view metadata, and saving
a typed selection verifies that its run/layer actually exists in retained
artifacts. `scripts/multiuser/study-views.mjs` supplies that read-only validation;
the original finding call without a selected view stays compatible. Separate
skill/package/installed acceptance is recorded in the skill repository's
`usability/skill-workspace-upgrade-0.5.1.json`.

Core graph display projections preserve canonical corpus IDs, raw provider
metadata separately, original weights, direction, exact selected membership and
unassigned items. Generic graph labels describe the recorded construction rather
than presenting every graph as co-citation. Native raw graph/order stages are
explicitly connections-only when no optimizer was run. Layout coordinates are
display state and are not scientific results.

Typed file reads verify chunk and full-file hashes. The service reauthorizes
project access on reads and mutations. Viewers may retain their own workspace
view but cannot submit computations or save a project finding.

The enhanced guided execution requires the authenticated service and configured
shared runner. A local legacy workspace retains its existing analysis controls
and receives an explicit explanation when the shared service is not connected.

## Implementation and verification

Presentation modules are `public/conservative-atlas/study-model.js`,
`study-results.js`, `study-workspace.js` and `study-workspace.css`. They introduce
no browser scientific solver or frontend framework. The existing canvas remains
in `app.js`; its small generic-result display adapter does not change native
scientific calculations.

The interface adds protected reference-metadata paging, manifest/history
checksums, typed result markers and selected-view finding support. It also fixes
authenticated bootstrap injection for versioned startup script URLs.

Useful regression commands:

```powershell
node --test scripts/study-model.test.mjs scripts/study-recovery.test.mjs scripts/study-workspace-races.test.mjs scripts/multiuser/interface-http.test.mjs
node --test scripts/saved-canvas.test.mjs scripts/workspace-routing.test.mjs scripts/workspace-startup.test.mjs scripts/workspace-projects-loading.test.mjs scripts/workspace-shell.test.mjs
npm test
node --test --test-concurrency=1 scripts/multiuser/*.test.mjs
```

The model test uses the configured common-engine Python environment; set
`BNR_TEST_PYTHON` when it differs from the sibling development environment.
Database integration tests require an explicitly disposable configuration.

Engineering receipts are under `.trials/interface-upgrade/browser-review/`:
actual execution for all ten guided families and native variants, role isolation,
workspace persistence, parent continuations, selected-view findings, period
comparisons and sixteen original artifact-to-canvas projections. Browser
acceptance and screenshots are tracked separately from these API receipts.

The final focused source/HTTP/compatibility suite passes 186 checks with no
failures or skips. The broader multiuser suite passes 54 checks with two
environment-dependent database cases skipped; separate disposable authenticated
acceptance exercises the actual engine and project store. The existing npm
gold-standard bibliometric, corpus-preset and store checks also pass.

Real Chromium acceptance uses synthetic frozen evidence and isolated user
contexts. It verifies native and guided descriptive updates, distinct retained
versions, Table view restoration after reload, exact-view findings, keyboard
drawer access, read-only controls, reference-year metadata and all 127 default
spectrum years, theme quadrants and weighted-inclusion flows. Desktop, laptop
and 390-pixel mobile checks retain canvas controls without document overflow.
SVG and data downloads work after leaving the dedicated project tools page.
Higher-order combinations render in 3D and open the retained 2D exploded view.
A reference-year peak opens its exact references and frozen citing papers. The
final browser pass reports no JavaScript exceptions or open usability blockers.

Independent source review and browser receipts are retained in
`.trials/interface-upgrade/reviewer/` and `browser-review/`. The isolated
interface-only patch and checksummed change manifest are
`.trials/interface-upgrade/interface-only.patch` and
`interface-change-manifest.json`; these distinguish this work from the inherited
uncommitted backend release.

Live cutover still requires representative production-project restore checks
and the existing matched backup/deployment procedure. Synthetic browser
acceptance and legacy compatibility checks are complete in this worktree. No live
database, institutional credentials or public tunnel configuration is part of
this interface worktree.

## Personal live interface usability fixes — October 24, 2026

The existing personal hosted interface received a separate six-asset patch for
explicit empty-project presentation, current project/map titles, overlapping SVG
target selection, direct saving and focused validation navigation. Source filters,
construction cutoffs, display filters, optimizer repeats and evidence resampling
are explained separately. These changes are also retained in this worktree where
compatible; publishing that personal patch did not activate the protected unified
workspace or migrate its database.

The scoped patch passed independent code review, 67 source regression checks
(one database-dependent case skipped), 110 upgrade compatibility/race checks and
real Chrome acceptance at desktop and 390-pixel widths. Acceptance saved a new QA
map, reopened both original study versions, inspected a real curved-edge overlap,
and verified dragging, exact source evidence, empty-project reload and persistent
mobile actions. Receipts, original live assets and screenshots are retained in
the original checkout under `.trials/usability-fixes-20261024/`.

## Personal hosted shell promotion — October 25, 2026

The crisp blue sidebar interface is now promoted to the existing personal host.
Overview, Papers & sources and History read its real saved search and snapshot
inventory through a separate read-only adapter. Results retain the existing
canvas, saved map installation, 3D/navigation controls, validation evidence and
native method tools. Adjust dispatches to the displayed method’s native controls;
Save finding opens the existing named map and notes form.

This static promotion does not configure the protected shared service. Its five
additional guided method families remain visibly unavailable on the personal
host. No project database, schema, authentication or service migration occurred.

Independent code review and 212 focused automated checks passed. Browser checks
covered representative existing maps, direct-link reloads, saved checks, empty
projects, paper preview/export disclosure, settings/save controls, 3D, navigation,
and mobile bounds. Exploded-view controls remain present, but the selected saved
pairwise map has no complete combinations on which to execute that view. This is
interface acceptance, not a new scientific validation of the study.

The seven-asset publication uses an exact live hash guard, before/after receipts,
backups and rollback on copy failure. Existing science/data bundles remain in
place. Release evidence lives under `.trials/live-promotion-20261025/`, including
`publication.json`, `public-assets-verified.json`, browser receipts and screenshots.
Scoped source changes were also carried to the original checkout while preserving
its additional integrations.

### Startup readiness correction — October 25, 2026

The loader now waits for the existing canvas shell, the new interface’s awaited
initial restoration, and any saved-map route. Early completion in any order no
longer reveals the old layout. Startup failures retain the retry screen. Project
context is appended only to the actual masthead, keeping the loader generic.

The focused regression run passed 144 tests, including 21 startup cases, followed
by independent review and a real browser test with the new module deliberately
held back. Final public reloads preserve the saved map and validation evidence.
Receipts and backups are in `.trials/startup-flash-20261025/`.
