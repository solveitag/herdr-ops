# Release notes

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
