# Library list controls

Projects, Maps and Clusters each have Filter, Group and Sort icons beside their search field. Each icon opens a labelled, nonmodal popup. Escape returns focus to the icon; clicking elsewhere dismisses it. Only one list popup is open at a time.

| List | Filter | Group | Sort |
| --- | --- | --- | --- |
| Projects | Your access | Your access; recent activity | Recently active; newest projects; name A–Z/Z–A |
| Maps | Saved map/analysis version; recorded method | Saved item type; recorded analysis method; month saved | Newest; oldest; name A–Z/Z–A |
| Clusters | Important status; saved description; completed check; exact saved tag | Important status; check status; first official label tag | Largest; smallest; name; cluster number |

Group and sort preferences are remembered on this browser. List filters reset for a newly opened project/map. Search and list filters intersect. Reset filters clears local filters while retaining the chosen group/sort.

All controls reorganize the rail only. They do not change network membership, scientific parameters, the canvas filter, saved cluster IDs, descriptions, or importance marks. Existing map-wide tag filtering remains available through the cluster Filter popup as **Filter map by cluster tags…** and through Articles.

Cluster tag grouping uses the first official label tag, then other saved tags as fallback. Each cluster appears once. All clusters stays first; unlinked works stay separate at the end. Cluster cards and their existing controls are reused rather than cloned. Unknown roles, dates, methods, importance loading states and unavailable descriptions are not invented. Older map summaries without a method appear under **Method not recorded**.

Implementation: `library-list-options.js` is a pure presentation model; `library-list-controls.js` owns the popups; `study-navigation.js` adapts existing saved records and original cluster cards. No API/database migration or backend restart is required. Static assets are served from the live source directory with cache prevention.

Validation: the final UI regression run passed 492 tests with 0 failures and 1 existing skip (493 total). Independent code review closed the identified issues, including popup autosave exclusion, focus preservation during asynchronous regrouping, exact tag highlighting, canonical dates and thematic-name sorting. Computer-control browser checks passed live Projects/Maps/Clusters options, reset behavior, popup dismissal/focus, desktop and 390px layouts. The test map retained 335 works, 4,966 connections, 20 clusters and 5 important cluster marks. Evidence: `C:/Users/Austin/Documents/Codex/library-list-options/`.
