# Retained co-citation map layout repair — 2026-11-03

The saved finding **10 — Python Leiden · 77 clusters · updated names** (`a370ac31-5c59-4b23-bdca-8358a1c84f6d`) retained all 865 coordinates from the old `buildWorkspaceNetwork` placeholder initializer. Every position matched the index spiral using angle step 2.39996 and radius 32√(index+1). The saved 77-way partition was intact, but the existing restore path only applied cluster separation to marked standalone imports, excluding this legacy compatibility import.

The new `saved-cluster-layout.js` presentation policy runs the existing `separateClusters()` layout before first rendering only for eligible saved citation/coupling maps with an explicit legacy provenance marker and one complete recognized initializer. It does not infer layout defects from generic visual overlap. Any moved coordinate, custom saved camera, unrecognized layout, single-group map, semantic/collaboration map or citation timeline excludes the new legacy repair. The existing standalone-import first-open behavior is retained.

A versioned session-level `clusterLayout` marker binds exact node IDs and memberships, outside the analytical graph. It survives capture/clone/restore, preserving subsequent user positions and camera rather than packing again. Failed/nonfinite arrangements roll positions back. No optimizer, metadata generation, database migration or saved-record rewrite is required. App/index assets are versioned `retained-layout-2`; the running protected service uses this checkout and serves the static source directly.

Validation:

- 23 focused policy, actual app restore/capture, saved-canvas and legacy-adapter tests pass.
- The exact saved 865-node / 16,903-link / 77-cluster record was read using a read-only database session. Running the production layout on a copy took approximately 1.1 seconds. Analytical graph hashes excluding only x/y match before/after, and raw stored payload hashes match before/after.
- Production-code geometry preview: `C:/Users/Austin/Documents/Codex/saved-map-layout-fix/geometry-check.png`. This is an offline rendering of exact saved data, not a live app screenshot. Geometry and source-record receipts are beside it.
- Broader UI suite: 518 pass, 8 fail, 1 existing skip (527 total). Independent review confirmed the eight failures are stale VM contexts in study-workspace-races.test.mjs missing the newer snapshotTransfer/transport dependencies; none reaches this layout policy. They were not modified for this task.
- Live browser acceptance remains unavailable: browser-control inspection/screenshot calls fail internally on timeoutMs, including a bounded fresh-session retry. No user tabs, map settings, analyses or saved records were changed by the browser agent. Blocker receipt is in the same artifact directory.
