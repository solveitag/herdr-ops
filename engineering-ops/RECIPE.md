# Engineering Ops

Turn Herdr into a read-only engineering workspace: a Linear Kanban board above the native terminal, a live agent sidebar on the right, and optional GitHub PR and check visibility. Keep the user's existing terminal sessions, settings, keybindings and control over every decision. The preview uses fictional illustrative data, not a captured native session.

![Engineering Ops](preview.png)

## What you see

A compact top toolbar with Board, PRs and Attention views; working and needs-you counts; board/terminal split controls; Integrations and Settings. Under it, put an outlined 238 × 30 search field labelled Search, with a "Ticket ID or agent" placeholder, project filters, Show backlog and Show review controls, provider freshness indicators and Reload or Refresh view. Use a 9 px outer inset, 6 px gaps, 34 px toolbar rows, 30 px lane headings, 12 px ticket titles, 11 px buttons and 10 px badges. Wrap the toolbar into three rows below 1200 px; below 1040 px show a lane picker rather than squeezing all columns together.

Default board lanes: Queue, In Progress and Done (last seven days). Backlog and In Review can be revealed; keep review hidden by default and reveal matching review tickets while searching. Cards have clickable ticket IDs, titles, project names, priority, agent names/status and relevant PR links. Sort assigned work before unassigned work. Use scrollable lanes, not a large page scroll. Show a message for known active assignments hidden outside visible lanes.

The lower area is a native terminal/workspace with the agent rail next to it. Show the agent name, actual live state, assigned ticket (if any), independent Linear state and a decision indicator. Clicking an agent opens that agent's terminal. A Workspace button returns to the normal terminal tabs. Right-click allows renaming the pane using Herdr's native action.

Both mods follow Herdr's light/dark setting. Use native theme surfaces and borders with distinct solid lane colors (text/header fill/lane background):

| Lane | Dark | Light |
| --- | --- | --- |
| Queue | #C4B5FD / #382C58 / #282238 | #6543B2 / #E9DFFF / #F5F1FC |
| In Progress | #7DD3FC / #153E59 / #172C3D | #075985 / #D6EDFC / #EEF7FC |
| In Review | #FCD34D / #48341C / #30281E | #854D0E / #FCEBC4 / #FDF7E9 |
| Done | #6EE7B7 / #164B3A / #17332C | #047857 / #D4F3E2 / #ECF8F1 |
| Backlog | #AABBD0 / #303C50 / #202733 | #405675 / #DCE6F1 / #F1F5FA |
| Blocked | #FCA5A5 / #54292D / #312125 | #991B1B / #FCE1E1 / #FDF2F2 |

Use orange for high priority, blue for working, green for completed, red for blocked, amber for a business decision, neutral for idle. The native terminal owns its colors.

## How it behaves

- Let the user choose one discovered Linear team and between 1 and 20 projects; optionally map one discovered GitHub repository to one selected project. Save only local preferences. Render an explicit unconfigured, awaiting snapshot, stale, offline or current state as appropriate. Scope changes invalidate old snapshots and require a fresh sync.
- Search both board and rail with a shared, case-insensitive search of ticket ID/title and agent identity; exact whole-ID matching for ticket IDs, multi-term matching, max 120 characters. Search can reveal matching cached tickets in hidden lanes or older completed work. Clear restores the normal view. Open validated provider-returned Linear HTTPS ticket links from live-source snapshots when users click their IDs. Never invent a link for a demo ticket.
- Show live agent status independently of Linear issue status and GitHub PR state. Use explicit agent ticket and decision labels before local identity-bound assignments. Session names or branch strings are hints, not authoritative assignments. Never move a completed ticket into In Progress because its agent is working. Surface unresolved or out-of-view active assignments rather than guessing.
- Show open PRs and recent merged/closed history, related tickets and checks. Allow PR filtering and opening validated GitHub links. Unknown/stale checks must not read as passing. Attention separates actionable items from missing coverage. Clicking provider status opens a read-only health view.
- Refresh local snapshots every 10 seconds. Foreground provider workers poll Linear every 120 seconds and GitHub every 180 seconds by default (minimum 60). Reload requests a refresh from an online worker; Refresh view reads local files. Stop workers with Ctrl+C and restart explicitly after selecting a new integration scope. No background services or auto-start.

## Built from

Read the installed app home's AGENTS.md and API declarations first. Use a compatible Herdr desktop build. Create two cooperating JavaScript ES-module mods, each with a main.js, model.js and mod.json declaring `{"place":"none"}`. Use Herdr's native UI primitives (flex, text, buttons, scroll containers, InputState), theme/settings, shared state, agent/terminal metadata, app-home text file reads and writes, and documented command dispatch. Keep derived model functions independently testable and the two model copies identical.

Compose the user's layout yourself rather than replacing it silently. In a copy of the existing layout, set up a vertical column with board block `ops-board` (weight 3, min 280) and work row `ops-work` (weight 2, min 180). Within the row, a stack `ops-terminal-stack` holds `ops-workspace` (column with 46 px `ops-tabs` using sheet-tabs, and active tab `ops-terminal`) and `ops-agent` (focused agent); its minimum is 320. The sibling `ops-agent-rail` hosts the agent mod at 280 px, min 190, max 480. Use 1 px native draggable dividers. Default split 3:2; board-heavy 5:1 and terminal-heavy 1:5. Use supported layout.select/resize, agent.focus, pane.rename and app.settings commands with capability checks. Do not supply a global layout or keys.json override with the gallery entry.

Use shared keys `engineering-ops.search.v1` and `engineering-ops.ticket-assignments.v1`; explicit agent labels `engineering-ops.ticket` and `engineering-ops.decision`. Discover and validate scope, provider identifiers and timestamps. Store local config, catalogs, snapshots, worker status and refresh request in app-home/data/engineering-ops/ (integration-config.json, linear-catalog.json, github-catalog.json, portable-board.json, portable-github.json, portable-linear-status.json, portable-github-status.json, portable-sync-request.json). Reject mismatched scope; keep the last valid snapshot on failures. Linear freshness is five minutes, GitHub ten; check worker heartbeat independently. Write atomically and guard against concurrent workers.

Implement the provider adapter as separately launched, visible Python 3.10+ standard-library scripts. Use only read-only HTTPS queries, hidden interactive token prompts, least-privilege credentials, memory-only token handling, bounded pagination and scoped snapshots. Keep demo data fictional. The mods themselves never execute workers or read tokens. For ready-to-use scripts, matching release installation and a credential-free demo, see [v0.3.1](https://github.com/solveitag/herdr-ops/tree/v0.3.1) and its [connection guide](https://github.com/solveitag/herdr-ops/blob/v0.3.1/docs/CONNECT.md). To rebuild from an empty folder without the reference code, implement the data boundary and behaviors above before hooking up real providers.

## Watch out

Preserve all existing sessions, keybindings, settings and unrelated layout blocks. Back up before applying changes, ask before installation and test in an isolated app home. No provider writes, agent prompts, automated approvals, merges, deployments or privilege changes. Do not disable endpoint security. Never commit or capture real provider snapshots, keys, private ticket text, terminal output, or local machine paths in public assets. Missing or invalid configuration must not fall back to another scope's cache. Treat the preview as illustrative; use a native demo for actual visual acceptance. The release was piloted on Windows with WSL; other native platforms need validation.

## Done when

- With fictional data, all three default lanes, both project filters, optional review/backlog and the four-agent rail render; both themes are legible and the narrow layout is usable.
- Search and clear work across both areas, including a hidden-lane ticket, and ticket/PR links open the correct validated provider URLs only on click.
- Selecting an agent opens the correct native terminal; workspace return, split controls, and settings work without closing running sessions.
- Working/idle/done, decision-needed, unresolved assignments, fresh/stale data and CI coverage remain distinct; stale or invalid scopes cannot masquerade as current.
- The credential-free test suite passes; both native mods pass Herdr's check command in an isolated profile. Separately verify a real read-only one-shot sync and foreground polling only after user authorization.
