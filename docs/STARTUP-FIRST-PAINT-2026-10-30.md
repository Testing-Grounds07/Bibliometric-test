# Hide the original interface before the first paint

The loading/error mask and rules hiding the original controls previously lived in the external workspace theme stylesheet. The initial HTML now carries a self-contained critical style block before every external stylesheet, with a modern BiblioMap loading label, opaque background, readable fallback fonts/colors, reduced-motion behavior and a keyboard-accessible Reload action.

The current study navigation stylesheet now loads from the head. Five nonempty core stylesheets are marked as required. Startup preserves the existing canvas-shell, study-interface and saved-map readiness gates, then checks for parsed rules in every required stylesheet. Missing, empty or inaccessible required styles keep the opaque error screen with Reload, even if the scripts and saved-map gate finish later. No CSP or authorization policy was weakened.

## Validation

- Final interface regression run: 439 tests, 438 passed, no failures, one existing skipped test.
- Independent review: no P1/P2 findings; 39/39 focused startup and authenticated HTTP tests passed.
- A temporary loopback fixture served the actual initial HTML and startup script with external styles deliberately unavailable. Loading stayed opaque and hid the original controls. The first browser error-case check exposed an insufficient sheet-object-only check; requiring nonempty parsed rules fixed it, and the corrected error case retained the modern Reload screen with original controls hidden.
- A final public reload using `first-paint-gate-2` displayed the modern Opening screen, then reached the current interface and exact 20-cluster / 335-work saved map. The top menu, 292px rail and new cards were present.
- The separate description-processing tab was left untouched. Fixture tabs were closed and its exact verified loopback process was stopped.

This change covers the main BiblioMap entrypoint and its authenticated copies. The separate legacy trial template retains its previous startup styling. Cache references are `workspace-startup.js?v=first-paint-gate-2` and `workspace-theme.css?v=startup-first-paint-1`. Browser screenshots, receipt, fixture source and regression log are retained under `C:/Users/Austin/Documents/Codex/startup-first-paint-upgrade/`.
