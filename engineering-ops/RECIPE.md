# Engineering Ops

Engineering Ops for Herdr is a local command center for AI-assisted engineering, with a desktop layout and a separate Android companion app. Track live coding agents, Linear tickets, GitHub pull requests and CI checks, see what needs your attention, and review recent activity, daily delivery metrics and project dashboards. On your phone, monitor the same scoped work through an authenticated SSH connection, with no hosted relay. Provider integrations are read-only, and your existing Herdr sessions, settings and keybindings stay intact.

![Engineering Ops](preview.png)

*Fictional demo illustrations: Desktop v0.3.9 and Android v0.1.16. No live session captures.*

## Android companion

[Engineering Ops for Herdr, Android](https://github.com/solveitag/herdr-ops-android) is a separately installed, source-available Android app for checking scoped agent status, Linear tickets, pull requests, attention items, Daily Digest and Project Dashboard from your phone. The [signed Android beta releases](https://github.com/solveitag/herdr-ops-android/releases) includes checksum and signing-certificate files. Start with the fictional demo or follow the [connection guide](https://github.com/solveitag/herdr-ops-android/blob/main/docs/trusted-connection.md) for a trusted phone and authenticated SSH local forward. Use the supervised standalone bridge or the optional visible Linux/WSL Services console, never both. The Android app is not a Herdr mod, and it is not installed by this layout or its mods. No cloud relay or provider write access is required; terminal preview and request-bound approvals are explicit host opt-ins.

## Current assignment reporting

Desktop v0.3.9 and Android v0.1.16 support opt-in [explicit assignment reporting](../docs/CURRENT_TICKET_REPORTING.md) from reviewed Codex and Claude Code prompt hooks. Current ticket IDs and scoped Linear titles update together. Live background agents appear in the desktop rail without attached panes, but cannot be focused or renamed there. Historical or unconfirmed reports are not current. The preview above illustrates matching ticket IDs and scoped titles across desktop and Android, a background agent without an attached pane, and an unknown current assignment.

## What's new in v0.4.2

Help includes guided setup and a searchable Changelog of major functional and system improvements. The read-only Reports view shows scoped decision requests, progress and handoffs as agent-reported assertions. An optional owner-started tmux service session on Linux/WSL continues after SSH detachment and independently recovers unexpected provider or owned bridge supervisor exits. Host reboot still requires manual startup. See [Services](../docs/SERVICES.md) and [structured reports](../docs/STRUCTURED_REPORTS.md). The preview above retains its original fictional v0.3.9 / v0.1.16 illustrations.

## What you see

The v0.3.8 Health overview shows independent Core, Linear, GitHub and optional Android bridge evidence in four summary cards on wide screens, two columns on medium screens and one on narrow screens. Align card bottoms and Details controls. Expand a single evidence panel for exact timestamps and actions. A bridge listener observation expires after two minutes and never proves authenticated phone connectivity. The Spaces/Agents rail retains existing native shell Spaces even when no agent reports are available. Services provides explicit command review for a separate visible Linux/WSL console, never background launch or automatic agent resume. Light mode uses cool neutral surfaces, stronger borders, dark secondary text and blue selected controls.

A compact top toolbar with Board, PRs, Activity, Digest, Projects, Reports, Health and Attention views; working and needs-you counts; board/terminal split controls; Services, Integrations and Settings, and Help at the far right. Display the installed mod version beside the title. Under it, put an outlined 238 × 30 search field labelled Search, with a "Ticket ID or agent" placeholder, project filters, Show backlog and Show review controls, provider freshness indicators and Reload or Refresh view. Use a 9 px outer inset, 6 px gaps, 34 px toolbar rows, 30 px lane headings, 12 px ticket titles, 11 px buttons and 10 px badges. Wrap the toolbar into three rows below 1200 px; below 1040 px show a lane picker rather than squeezing all columns together.

Default board lanes: Queue, In Progress and Done (last seven days). Backlog and In Review can be revealed; keep review hidden by default and reveal matching review tickets while searching. Cards have clickable ticket IDs, titles, project names, priority, agent names/status and relevant PR links. Sort assigned work before unassigned work. Use scrollable lanes, not a large page scroll. Show a message for known active assignments hidden outside visible lanes.

The lower 40% is a native terminal/workspace on the left and a 280 px agent rail on the right. The board occupies the upper 60% by default. The layout keeps the native title bar and follows the user’s theme. Show the agent name, actual live state, assigned ticket (if any), independent Linear state and a decision indicator. Clicking an agent opens that agent's terminal. A Workspace button returns to the normal terminal tabs. Right-click allows renaming the pane using Herdr's native action.

Both mods follow Herdr's light/dark setting. Use native dark theme surfaces and a higher-contrast light palette with distinct solid lane colors (text/header fill/lane background):

| Lane | Dark | Light |
| --- | --- | --- |
| Queue | #C4B5FD / #382C58 / #282238 | #6543B2 / #E9DFFF / #F5F1FC |
| In Progress | #7DD3FC / #153E59 / #172C3D | #075985 / #D6EDFC / #EEF7FC |
| In Review | #FCD34D / #48341C / #30281E | #854D0E / #FCEBC4 / #FDF7E9 |
| Done | #6EE7B7 / #164B3A / #17332C | #047857 / #D4F3E2 / #ECF8F1 |
| Backlog | #AABBD0 / #303C50 / #202733 | #405675 / #DCE6F1 / #F1F5FA |
| Blocked | #FCA5A5 / #54292D / #312125 | #991B1B / #FCE1E1 / #FDF2F2 |

Use orange for high priority. The agent rail has a blue working dot, red blocked dot and needs-you indicator, green done dot, and a neutral idle dot. A business decision adds an amber border and badge; native approval requests remain distinct. Hover over clickable controls to highlight them. The native terminal owns its colors.

## How it behaves

- Let the user choose one discovered Linear team and between 1 and 20 projects; optionally map one discovered GitHub repository to one selected project. Save only local preferences. Render an explicit unconfigured, awaiting snapshot, stale, offline or current state as appropriate. Scope changes invalidate old snapshots and require a fresh sync.
- Search both board and rail with a shared, case-insensitive search of ticket ID/title and agent identity; exact whole-ID matching for ticket IDs, multi-term matching, max 120 characters. Search can reveal matching cached tickets in hidden lanes or older completed work. Clear restores the normal view. Open validated provider-returned Linear HTTPS ticket links from live-source snapshots when users click their IDs. Never invent a link for a demo ticket.
- Show live agent status independently of Linear issue status and GitHub PR state. Use explicit agent ticket and decision labels before local identity-bound assignments. Session names or branch strings are hints, not authoritative assignments. Never move a completed ticket into In Progress because its agent is working. Surface unresolved or out-of-view active assignments rather than guessing.
- Show open PRs and recent merged/closed history, related tickets and checks. Allow PR filtering and opening validated GitHub links. Unknown/stale checks must not read as passing. Attention separates actionable items from missing coverage. Clicking provider status opens a read-only health view.
- Activity observes bounded state transitions rather than terminal output or an audit trail; use local date groups, filters, details and exact scoped current-context links. Retention is off by default; explicit selection of 1, 7 or 30 days saves up to 500 reduced observations in a local plaintext history file. Saved Core observations cannot focus live requests. See [activity and privacy](../docs/ACTIVITY.md).
- Digest and Projects combine dated completion/merge totals with independent current counts and freshness indicators. Wide panes place report sections side by side with proportional flow bars; narrow panes stack. Never convert unavailable counts into zero. See [reporting](../docs/REPORTING.md).
- Help opens a local topic menu and readable article, with search over static sections and command examples. Help never runs commands. Separate Android companion software is linked above, not included in the desktop bundle.
- Refresh local snapshots every 10 seconds. Foreground provider workers poll Linear every 120 seconds and GitHub every 180 seconds by default (minimum 60). Reload requests a refresh from an online worker; Refresh view reads local files. Stop workers with Ctrl+C and restart explicitly after selecting a new integration scope. No auto-start or hidden worker launch. Services optionally opens a visible foreground console on Linux/WSL after explicit command review.

## Built from

Read the installed app home's AGENTS.md and API declarations first. Use a compatible Herdr desktop build. Create two cooperating JavaScript ES-module mods, each with a main.js, model.js and mod.json declaring `{"place":"none"}`. Use Herdr's native UI primitives (flex, text, buttons, scroll containers, InputState), theme/settings, shared state, agent/terminal metadata, app-home text file reads and writes, and documented command dispatch. Keep derived model functions independently testable and the two model copies identical.

Create a separate layout at `layouts/engineering-ops.json`; the bundled copy is identical to the repository’s installable layout. Its root is a vertical column with board block `ops-board` (weight 3, min 280) and work row `ops-work` (weight 2, min 180). Within the row, a stack `ops-terminal-stack` holds `ops-workspace` (column with 46 px `ops-tabs` using sheet-tabs, and active tab `ops-terminal`) and `ops-agent` (focused agent); its minimum is 320. The sibling `ops-agent-rail` hosts the agent mod at 280 px, min 190, max 480. Use 1 px native draggable dividers. Default split 3:2; board-heavy 5:1 and terminal-heavy 1:5. Use supported layout.select/resize, agent.focus, pane.rename and app.settings commands with capability checks. Use the shipped `sheet-tabs` mod; do not copy or modify it. The custom mods each have a single view and need no role props. No custom global keys are required. Use the host’s layout switcher (Ctrl+Shift+L by default) to return to the original layout. Keep any native title bar and theme settings unchanged.

Use shared keys `engineering-ops.search.v1` and `engineering-ops.ticket-assignments.v1`; explicit agent labels `engineering-ops.assignment-context`, `engineering-ops.assignment` and `engineering-ops.decision` (legacy `engineering-ops.ticket` is historical only). Discover and validate scope, provider identifiers and timestamps. Store local config, catalogs, snapshots, worker status and refresh request in app-home/data/engineering-ops/ (integration-config.json, linear-catalog.json, github-catalog.json, portable-board.json, portable-github.json, portable-linear-status.json, portable-github-status.json, portable-sync-request.json; optional activity-history.json). Reject mismatched scope; keep the last valid snapshot on failures. Linear freshness is five minutes, GitHub ten; check worker heartbeat independently. Write atomically and guard against concurrent workers.

Implement the provider adapter as separately launched, visible Python 3.10+ standard-library scripts. Use only read-only HTTPS queries, hidden interactive token prompts, least-privilege credentials, memory-only token handling, bounded pagination and scoped snapshots. Keep demo data fictional. The mods themselves never execute workers or read tokens. For ready-to-use scripts, matching release installation and a credential-free demo, see [the public source repository](https://github.com/solveitag/herdr-ops-desktop) and its [connection guide](../docs/CONNECT.md). To rebuild from an empty folder without the reference code, implement the data boundary and behaviors above before hooking up real providers.

## Watch out

Install as a separate layout. Preserve all existing sessions, keybindings, settings and unrelated layouts. Back up before applying changes, never overwrite an existing file, ask before installation and test in an isolated app home. The gallery folder contains the layout and both mods, but the external Python workers live in the main public repository. Follow its install and connection instructions before using them. The mods read scoped local data and write local integration preferences and refresh requests. Only explicit Services command review and confirmation opens a separate visible native service Space using fixed arguments; opening or refreshing a view never launches services. The mods do not directly call provider APIs. No provider writes, agent prompts, automated approvals, merges, deployments or privilege changes. Do not disable endpoint security. Never commit or capture real provider snapshots, keys, private ticket text, terminal output, or local machine paths in public assets. Missing or invalid configuration must not fall back to another scope's cache. Treat the preview as illustrative; use a native demo for actual visual acceptance. The release was piloted on Windows with WSL; other native platforms need validation.

## Done when

- With fictional data, all three default lanes, both project filters, optional review/backlog and the four-agent rail render; both themes are legible and the narrow layout is usable.
- Search and clear work across both areas, including a hidden-lane ticket, and ticket/PR links open the correct validated provider URLs only on click.
- Selecting an agent opens the correct native terminal; workspace return, split controls, and settings work without closing running sessions.
- Working/idle/done, decision-needed, unresolved assignments, fresh/stale data and CI coverage remain distinct; stale or invalid scopes cannot masquerade as current.
- The credential-free test suite passes; both native mods pass Herdr's check command in an isolated profile, and switching to the Engineering Ops layout and back preserves the original workspace. Separately verify a real read-only one-shot sync and foreground polling only after user authorization.
