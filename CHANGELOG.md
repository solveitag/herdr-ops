# Release notes

## 0.4.2 (beta)

- Independent bounded restart for each read-only provider worker and the owned Android bridge supervisor. Existing process, listener and scope checks still apply.
- Optional owner-started dedicated tmux console on Linux/WSL survives client detachment; use existing hidden credential prompts. A terminated tmux server or host reboot requires explicit restart. No unattended startup or automatic agent recovery.
- Searchable Help Changelog highlights meaningful functionality and reliability changes, with links to the relevant guides.
- Windows native checks and side-by-side Help rendering passed in the development pilot. Live tunnel reconnection and owned bridge supervisor restart recovered with Android v0.1.19. Independent provider fault injection and full host reboot remain untested.

## 0.4.1 (development milestone included in 0.4.2)

- Opt-in current-ticket structured decision requests, progress and handoffs in Reports and the Android companion. Read-only agent assertions, not verified results or native permission actions.

## 0.4.0 (development milestone included in 0.4.2)

- Guided setup in Help and Services, responsive configuration and review-only project-local Codex and Claude Code hook preparation. No automatic hook installation or changes to running agents.

## 0.3.9 (beta)

- Opt-in explicit assignment headers for Codex and Claude Code report the current ticket in the local Core terminal. Ticket and scoped Linear title update together.
- Prompt-bound reports remain current across native tool turns; stale or legacy reports are historical, not current. An explicit none clears the assignment.
- Observe exact unique live background agents without attached panes in the rail and ticket coverage. Background agents are read-only in the desktop mod.
- The corresponding Android release is v0.1.16; update its bridge as well as the APK.
- Keep the existing side-by-side install path and older fictional preview. The development pilot validated both CLIs in disposable sessions and both app displays; manually typing the first-line header avoids Claude multiline-paste wrapping.

## 0.3.8 (beta)

Consolidates the workspace recovery and integration health improvements since v0.3.6.

- Spaces and Agents navigation distinguishes retained shell-only Spaces from current agent reports. Startup and shutdown Help provides manual recovery guidance; no automatic agent resume or launch is included.
- Optional visible Linux/WSL Services console for configured foreground workers and an existing reviewed Android bridge. Review exact arguments before launch. Start/stop require explicit operator actions; existing standalone worker and bridge commands remain supported.
- Integration Health presents separate Core inventory, Linear and GitHub worker/cache evidence, and optional manually requested bridge status. Local bridge evidence expires after two minutes and cannot prove an authenticated phone connection.
- Compact responsive health cards, one expanded evidence panel, higher-contrast light-mode surfaces and aligned controls; native terminal colors and dark theme settings remain unchanged.
- A side-by-side installer option creates version-named layouts and mods without overwriting prior versions or switching the active layout.

The Windows/WSL development pilot was owner-confirmed for native recovery, wide light-mode screens and bridge observation/expiry while Android stayed connected. Both final v0.3.8 version-named mods passed native checks in an isolated profile from a normal Windows PowerShell session. The approved gallery illustration is refreshed with the light-mode desktop and unchanged Android companion; it contains fictional data only. The Android companion remains separately installed; its v0.1.13 beta does not need an update for this desktop candidate.

## 0.3.6 (beta)

This public desktop update consolidates the previously unpublished desktop improvements since v0.3.1.

- Attention Center prioritizes live actionable agent requests and PR signals, separates informational coverage, and revalidates agent identity before opening the existing terminal. The agent rail prioritizes attention.
- Recent Activity groups observations by local date, supports source/project/search filters and details, and links only to valid current context. Optional 1-, 7- or 30-day local history retains up to 500 reduced observations; off by default. No terminal content or credentials are retained in history.
- Daily Digest and Project dashboard show Today or Last 7 days completed tickets and merged PRs, current ticket flow, linked agents and PR attention. Missing or stale sources remain unavailable instead of showing false zeroes.
- Responsive compact report panels, proportional lane bars and aligned metric tiles. Board lanes and activity use bounded 30-row pages; PR associations are indexed once per render to avoid repeated sorting.
- Installed version in the desktop toolbar. Searchable offline Help & About at the top right includes topic navigation, named command examples, read-only integration setup, local history and troubleshooting. The separate Android companion/bridge is not bundled.
- Updated Herdr gallery bundle, public docs and fictional UI illustrations for the main workspace, Activity, Digest, Projects and Help.

Windows pilot: both native mod checks passed for the v0.3.6-dev.5 candidate. Board and searchable Help rendered, and the earlier development candidates showed live reporting and restored history. The final public export updates the version and labels the separate companion's availability; full native validation of the exact export, native Linux/macOS, and destructive history tests in a real profile have not been performed. Automated tests use fictional data. No new provider writes, agent execution, approvals, background services or mobile release.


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
