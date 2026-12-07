# Projects, maps and clusters in the left rail

The study shell now provides Projects / Maps / Clusters tabs with searchable vertical lists. Projects and maps use the existing project and saved-result controllers. Maps include saved findings and analysis versions, while supporting annotation outputs remain in analysis history.

Clusters use the original live cluster controls, moved rather than copied. Cluster selection, importance stars, tag filtering and context actions retain their handlers. Cluster search matches every saved tag, including tags beyond the two shown in a label. Search narrows the list; selecting a cluster focuses the map.

The sidebar has its own scroll area, keyboard-operable tabs and a responsive mobile layout. The network canvas, Inspect panel and 3D controls remain in the workspace. Non-network results and historical panels do not expose a stale cluster list. Project/result/step/run/layer identity and asynchronous opening guards prevent an older navigation response from replacing a newer selection.

## Validation

- Independent review: no remaining P1/P2 findings after fixes and additional regression cases.
- Final interface regression run: 430 tests, 429 passed, 0 failed, 1 existing skipped test.
- Live browser checks passed for desktop, 390px mobile and short desktop layouts, keyboard tabs, project/map inventory and search, all-tag cluster search, cluster selection, Inspect, importance-control placement and 3D controls.
- Reopening the known-valid Initial batch / 20-cluster saved finding through Maps passed: the exact saved map opened, its active row was correct, the error cleared and the rail automatically selected Clusters.
- The current pairwise map correctly disables exploded layers with an explanation because it has no saved larger groups.
- Public saved-map/project switches returned `Failed to fetch` during browser testing. The current map remained intact. A comparison through the original project management screen rejected the older 03 Whole-triple finding with `The saved view is missing required graph, controls or display state. The current study was not changed.` That saved-state compatibility issue is separate from the new rail. Successful project roundtrips and an exploded view on a different saved map are not claimed by this release check. The tunnel also logged connection interruptions; causality has not been established.

The updated assets are served by the existing live host at https://mx5.io/bibliomap/. No analytical data migration or backend restart was needed. Release files use `library-rail-2` / `rail-2` cache versions.

Browser receipt, screenshots and the test log are saved in `C:/Users/Austin/Documents/Codex/left-rail-upgrade/`. The independent browser tab was kept separate from the tab running cluster descriptions.
