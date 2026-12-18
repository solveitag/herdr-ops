# Release notes

## 0.3.1 (beta)

- Add shared local search by ticket identifier, title, project, status or agent name. Matching Backlog and In Review cards are visible during search. Older completions can be found within the existing cache window.
- Open a known ticket in Linear from the board or agent sidebar using its validated provider URL. Existing snapshots gain links after a sync with the updated foreground worker. Demo records and missing URLs are not linked.
- Prioritize active assignments in board columns. Show explicit active assignments outside the visible columns in a compact row, including tickets absent from the current cache when All projects is selected. Highlight active agents whose ticket is completed.
- Keep project scope, read-only integration behavior, and the existing polling intervals unchanged. Clearing search restores the default board layout.
- Give the search field a visible outline and label, with an accent for active searches. Open native Look settings directly and cover both light and dark board and agent palettes in view tests.

Windows pilot verification: native mod checks, shared search, light appearance with the outlined field, and navigation to the correct Linear issue passed. Automated view tests cover both appearances, active assignments outside the visible columns, and completed-ticket warnings; those assignment behaviors were not independently confirmed in a native test profile. Some terminal-program colors have low contrast in light mode; the mod follows the host theme without overriding program-specific colors. The README includes a sanitized full-window illustrative preview with fictional content.

## 0.3.0 (initial beta)

- Refresh the board and agent sidebar from local snapshots every 10 seconds. Default provider polling remains 120 seconds for Linear and 180 seconds for GitHub.
- Save integration preferences through the native asynchronous task context. An in-flight cache read no longer blocks a save or publishes a superseded scope.
- Recover from a rejected refresh launch and refresh newly scoped snapshots without restarting the desktop app.
- Add regression coverage for save/refresh ordering and context lifetime.

Validated on Windows with live integrations in WSL: both providers reported current data, manual Reload completed, and the board and agent sidebar remained responsive. Native Linux and macOS desktop behavior has not yet been verified.

## 0.3.0-rc.2

First prepared public release candidate for Engineering Ops.

- Configurable Linear team and multi-project Kanban; compact Integrations view.
- Optional GitHub repository mapping, PR detail and cached/current check distinctions.
- Agent sidebar, explicit ticket reporting, approval and owner-decision indicators.
- Local sync health, demo mode, one-shot snapshots and visible foreground polling.
- Separate layout and non-overwriting installer.
- Credential-free demo, documentation and contribution framework.

At this candidate stage, Windows desktop demo and native validation had been exercised on Herdr desktop 0.1.21.
