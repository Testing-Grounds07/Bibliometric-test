# Canvas menu formatting

View, Analysis tools and Export use aligned dropdown buttons. The original live check status is displayed as a neutral inline badge; its saved/scientific wording, title, role and updates are retained.

The panels use consistent headings, section spacing, action sizes, labelled form fields and disclosures. Theme and motion actions have separate spacing. View settings distinguish Theme & motion, Visibility, and Labels, size & lines. Export uses Download and Saved analysis files sections.

The existing project analysis controls are placed beneath the Network settings heading, including when the controls arrive after toolbar installation. The original elements, event handlers, disabled states and scope guards are retained. History-specific label/reliability hiding is preserved.

Implementation is scoped to the three consolidated menus in study-navigation.css, with retained-node placement and label changes in study-toolbar.js. No changes to analytical definitions, saved projects or results are required. Screenshots and verification records are under C:/Users/Austin/Documents/Codex/menu-formatting/.

Validation: 25 targeted toolbar, shell and provenance checks pass. The broader guard/adjustment run passed 209 of 210 tests; the remaining optimizer integration could not import its pre-existing external ../../engine/src/bnr/native/adapter.mjs dependency (ERR_MODULE_NOT_FOUND). No engine or test dependency paths were changed for this formatting task. Live computer-control testing covered the three menus on desktop and a 390px viewport; visibility toggle restoration retained 335 works and 4,966 connections.
