# Cluster cards with inline importance and descriptions

The left-rail cluster cards now have a single bordered shell containing the cluster-selection button and its existing importance star at the top, a native Description disclosure in the middle, and the existing validation rating plus full-scope work count on the bottom line. The star remains a separate button: it is visually inside the card without nesting interactive controls inside the cluster-selection button.

Description disclosures start collapsed and lazily use the existing guarded saved-summary renderer. Evidence passages, provisional or mixed-theme explanations, loading/errors and read-only retry behavior remain available. Expanding a disclosure does not select the cluster, edit importance or request a new description. An explicit existing Describe action may be offered when a project editor opens a cluster without a saved summary. Standalone graphs show retained summary text when available, otherwise an explicit missing-description message.

Open/closed state is retained per graph and cluster across list rerenders. A different graph gets its own disclosure state; delayed disclosure/evidence actions cannot act on another graph. Tag search hides the entire card. The All clusters control and unlinked group retain their existing behavior.

## Verification

- Interface regression run: 434 tests, 433 passed, no failures, one existing skipped test.
- Independent code review: no P1/P2 findings; 29/29 focused tests passed.
- Regression coverage includes identity of the original name/star controls, footer placement, absence of nested buttons/disclosures, lazy mounting, preserved disclosure state, isolation across graphs, stale evidence actions and retained/missing standalone summaries.
- Live browser: the star is inside the 241px desktop card; Not checked and the 17-work count align on the footer. C7's saved description, provisional-evidence notice and supporting disclosure open correctly. Keyboard Enter collapses/reopens it, with the All clusters selection and canvas counts/zoom unchanged. Tab reaches the existing star separately. Searching another saved tag hides the whole card, and clearing the search restores its open state. No stars or analysis data were edited.
- Final CSS version 2 mobile check at 375px passed without horizontal overflow: a 325px card contains the 40x44px star. The final desktop screenshot shows C1's saved description open and the other cards closed. Browser viewport was reset and the separate description-processing tab was left untouched.

The live host serves `study-navigation.css?v=cluster-cards-2`, `study-workspace.js?v=cluster-cards-1` and its versioned navigation import. No analytical or saved-data migration is needed. Browser screenshots, receipt and test log are retained under `C:/Users/Austin/Documents/Codex/cluster-card-upgrade/`.
