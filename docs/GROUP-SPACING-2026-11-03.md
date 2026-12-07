# Clearer separation between map groups

The app uses a deterministic cluster layout with Compact, Comfortable and Spacious presets. Comfortable is the default for fresh maps. View → Group spacing applies a preset immediately; Rearrange groups also applies the current preset to an older retained map. Neither action runs an analysis or changes memberships, links, scores, tags or importance marks.

The layout reserves each group's actual node footprints and a small halo, then verifies a minimum boundary gap of 40, 80 or 140 world units. It uses weak weighted attraction to keep connected groups nearby, followed by authoritative collision-free placement. Unassigned nodes have their own grid below the groups. Existing citation geometry within each group is uniformly scaled and translated. Coupling retains a deterministic local arrangement. Layout calculations finish and validate before any coordinates are committed.

Citation and uniform-size nodes now shrink with the overview zoom, removing the previous 85% size floor that made far-away groups look crowded. Fit includes actual glyph footprints. Labels and the minimum screen-pixel node floor are not part of the world-space boundary guarantee.

Custom full saved-map coordinates remain intact on opening. Known unarranged imported snapshots use the improved layout. Display snapshots retain the selected spacing and, only after an arrangement actually happened, its presentation recipe. Native views replay that recipe with its original layout scale after restoring controls; full snapshots keep their retained positions. Restored 3D views retain their saved camera through the replay. Legacy workspace autosave records the exact finding identity, and restoration is fenced to that project and finding. Citation timelines and non-network panels cannot be rearranged.

## Verification

- Pure layout tests cover determinism, large node counts, singletons, unassigned nodes, unchanged scientific fields and array identity, final clearance, invalid-input atomicity and a 6,000-node / 400-group performance case.
- All 177 selected tests passed, with no failures or skips. Integration tests cover the controls, current-map synchronization, saved spacing and geometry, overview radius, Fit, legacy finding identity and authenticated asset loading. Existing saved-map, tag, highlight, 3D and startup regressions are included. An independent code review found no remaining material issues.
- A read-only audit checked all 30 saved maps in the Leadership impact project. All 27 cluster-based maps passed the new layout with zero overlapping group boundaries; the smallest measured boundary gap exceeded 80 units. Two citation timelines and one empty network were excluded. Scientific fields and all stored records were unchanged. The largest checked coupling map had 5,836 nodes and 356 groups and arranged in under 0.5 seconds in the direct JavaScript audit.
- The 77-cluster map was visually inspected in an offline Chrome rendering using the exact saved graph and production layout calculations. Local evidence is under `C:/Users/Austin/Documents/Codex/group-spacing-check/` (`receipt.json`, `geometry-check.html`, `geometry-check.png`).
- Live interactive browser verification remains unavailable: one bounded retry of the browser-control tool failed internally with `timeoutMs` undefined. The offline check is not a substitute claim of live browser verification.

The running service serves these static files directly from this checkout. Versioned entries were updated for the layout, app, toolbar, stylesheet and workspace scripts; a backend restart is unnecessary.
