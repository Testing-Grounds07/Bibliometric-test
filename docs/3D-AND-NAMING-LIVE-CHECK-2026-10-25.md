# Live check: 3D, exploded combinations and automatic naming

**Follow-up:** the naming gap documented below was repaired in the
[integration audit](INTEGRATION-AUDIT-2026-10-25.md). That record includes real
completed naming jobs and saved-result reload checks. The original diagnosis
below is retained as historical evidence.

## Result

Live browser checks on 25 October 2026 verified working WebGL rendering,
camera zoom/frame controls, collapse/explode toggling, next-combination
navigation and the linked 2D exploded inspector. Automatic cluster naming is
not connected to the new guided shared-engine result flow. Model availability
alone does not establish automatic naming availability in that flow.

No analytical settings, saved memberships, source records or saved findings
were changed during this investigation. Browser view state may persist.

## 3D evidence

- Research software sustainability, saved map
  `3cb5e894-d022-4bc5-b3f7-6de914e2c27e`: retained graph has order 2 and zero
  bundles. 3D renders eleven cluster base sheets but has zero complete groups
  of three or more members, so its exploded-combination inspector is disabled.
  This is the selected saved analytical scope, not a failed WebGL renderer.
  An open Inspect panel initially obscured part of the scene; closing it
  exposed the controls and rendered base sheets.
- Saved higher-order map `8efedb5d-d30d-4c53-97fa-b9f74474e5f7`, **Generated
  OpenAlex trial · higher orders and Qwen**: order all, cap four, fourteen
  retained nodes and eight retained bundles. With its saved Cluster 1 focus,
  the live 3D preview displays eight of ten complete within-cluster
  combinations and eight of eleven displayed articles. Collapse/explode
  toggles work; next-combination updates exact membership; frame/zoom work.
  Open 2D exploded view displays the selected three-reference combination
  and its three jointly citing source articles.

Screenshot: `.trials/shared-live-20261025/3d-exploded-live-check.png`.
This confirms the existing exact-combination visualization. It does not
establish a separate facility to explode an entire cluster into arbitrary
layers independent of its saved higher-order groups.

## Naming diagnosis

Existing saved AI names display on the higher-order map. Fresh generation is
deliberately blocked for ordinary legacy snapshots (`linkedBrowse`) and
automatic generation is paused for completed-view navigation. Those guards
preserve the frozen scientific result and project authorization.

There is also a separate integration gap for newly guided analyses:

- Default recipes do not include keyword/description stages.
- The guided viewer installs retained results in completed-browse mode.
- `independent-bnr` results skip the old keyword preload.
- Generic `studyDisplay` overview rendering bypasses the legacy theme panel.
- The old native Generate keywords action rejects shared research-engine
  parents rather than operating on a compatible retained result.

Relevant implementation: `scripts/description-policy.mjs`,
`scripts/canvas-descriptions.mjs`, `scripts/startup-navigation.mjs`,
`public/conservative-atlas/study-model.js`, `study-results.js`,
`study-workspace.js`, `app.js`, and `scripts/multiuser/computations.mjs`.

Restoring automatic naming requires an authorized, separately retained
interpretation step bound to exact membership and matching frozen text, with
an explicit viewer entry point and visible progress. Removing the browse
guard, reusing unrelated keywords or returning to the public description
service would not resolve that gap correctly. No such bypass was introduced.

## Verification limits

An independent reviewer traced the naming paths and confirmed the integration
gap. Fifty-two targeted automated tests passed for 3D geometry, exact groups,
layer navigation, exploded inspection and naming queue/policy behavior.
These passing component tests do not imply the missing guided naming flow
exists. No new naming model job or thematic validation was claimed.
