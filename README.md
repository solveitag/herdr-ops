# Engineering Ops for Herdr (Desktop)

<img src="docs/images/engineering-ops-icon.svg" alt="Engineering Ops icon" width="64" />

A local engineering dashboard for [Herdr desktop](https://herdr.dev/). See your Linear work, GitHub pull requests, and coding agents in one native workspace.

**Android companion:** [Engineering Ops for Herdr, Android](https://github.com/solveitag/herdr-ops-android). Monitor the same scoped engineering work securely on your phone.

![Engineering Ops v0.3.9 with fictional board, terminal and current agent assignment reports](docs/images/demo-workspace-v039.png)

*The v0.3.9 workspace illustration uses fictional projects, tickets, PRs, agent labels and terminal content to show explicit assignment reporting and background agents. It is not a live screenshot or native acceptance evidence. The supporting Activity, Digest, Projects and Help illustrations below show the earlier v0.3.6 design; Integration Health shows v0.3.8.*

**v0.4.2 (beta)** · Source-available · Read-only integrations

## What it does

- Choose one Linear team and up to 20 projects. Filter a Kanban board by project, with Backlog and In Review hidden by default.
- Optionally map one GitHub repository to a selected project and view pull requests, check status and review signals.
- Switch between existing Herdr Spaces and live agent reports in a vertical sidebar, including retained shell-only Spaces and read-only background agent reports. See current ticket assignments, permission requests and owner decisions.
- Enable reviewed, opt-in [Codex and Claude Code assignment reporting](docs/CURRENT_TICKET_REPORTING.md) using explicit first-line declarations. Old or unconfirmed reports are not treated as current assignments.
- Keep terminal sessions in view. Resize the board and terminal panes using the native layout controls.
- Inspect Herdr Core inventory, Linear and GitHub worker/cache health, and optional manually checked Android bridge evidence in one Health view.
- Use Services to review a visible foreground service console on Linux/WSL, with explicit start, stop and status actions. No automatic startup or agent launches.
- Use Attention to review live requests, blockers and PR review signals, then open the actual native terminal.
- Follow observed changes in Activity, with optional local history (off by default).
- Use Digest and Projects for dated delivery totals and current ticket flow.
- Open offline Help for guided setup, a searchable curated Changelog, commands, retention and troubleshooting.
- View opt-in structured agent decision requests, progress and handoffs in Reports. These are agent assertions, not verified outcomes or native approvals.
- Keep the optional visible service console in a dedicated owner-started tmux session on Linux/WSL. Individual provider workers and the owned bridge supervisor retry unexpected exits independently; host reboot still requires manual startup.

Engineering Ops does not write to Linear or GitHub, grant approvals, launch agents, merge PRs or deploy software. This is an independent Herdr layout containing two custom mods, not a fork or official Herdr product.

## A closer look

| Activity history | Daily digest |
| --- | --- |
| [![Illustrative timeline](docs/images/demo-activity.webp)](docs/images/demo-activity.webp) | [![Illustrative delivery and attention metrics](docs/images/demo-digest.webp)](docs/images/demo-digest.webp) |
| **Project dashboard** | **Searchable Help and About** |
| [![Illustrative project ticket flow](docs/images/demo-projects.webp)](docs/images/demo-projects.webp) | [![Illustrative Help center](docs/images/demo-help.webp)](docs/images/demo-help.webp) |

**Integration Health (v0.3.8)**

[![Fictional Integration Health overview](docs/images/demo-health.png)](docs/images/demo-health.png)

Click an image to see the full-size illustration.

## Try the demo first

You need Herdr desktop (not the TUI), its core runtime and Python 3.10+. Node.js 22+ is needed only for developer tests. The layout does not require an additional web server or third-party Python packages.

1. [Install into a separate test profile](docs/INSTALL.md).
2. From the repository directory, prepare the fictional catalogs. Use the actual test app home instead of the example path.

   ```bash
   python3 scripts/portable_linear.py --home /path/to/test-home demo-catalog
   python3 scripts/portable_github.py --home /path/to/test-home demo-catalog
   ```

   On Windows, use `py` instead of `python3` in PowerShell.

3. Select the Engineering Ops layout. Open **Integrations**, choose Engineering (ENG), select Project Atlas and Project Horizon, optionally map `example-org/atlas-demo` to Project Atlas, and save.
4. Generate the fictional snapshots:

   ```bash
   python3 scripts/portable_linear.py --home /path/to/test-home demo-board
   python3 scripts/portable_github.py --home /path/to/test-home demo-sync
   ```

   Skip the GitHub command when no repository is selected.
5. Open **Board** and use **Refresh view**. Try the project filters and PRs tab. The demo requires no credentials and makes no provider requests.

## Connect your own projects

Read [integration setup](docs/CONNECT.md) before using a token. The provider scripts run visibly in a terminal, prompt for credentials locally, and retain only scoped metadata in the app home. They support manual snapshots and foreground polling. The desktop mod reads those files.

**Compatibility:** Windows Herdr desktop with WSL foreground workers is the tested native pilot environment. The v0.3.8 development pilot passed native mod checks, workspace recovery (owner-confirmed), wide light-mode Health, Board, Activity and Services checks, and an explicit local Android bridge observation with expiry while the phone remained connected. The v0.3.9 development pilot also passed isolated native mod checks, a side-by-side layout switch, explicit Codex and Claude assignment changes, background agent visibility and coordinated Android reporting. Native Linux and macOS desktop behavior has not been verified. Both v0.3.8 version-named mods passed the native check command in an isolated profile from a normal Windows PowerShell session. The v0.4.2 development candidates passed both Windows native mod checks and a side-by-side Help Changelog rendering check. In a scoped Windows/WSL pilot the owner-started tmux console, SSH tunnel reconnection and owned bridge supervisor restart recovered successfully with Android v0.1.19. Independent provider fault injection, full host reboot, and the full new structured-report workflow were not independently native-tested in this release cycle. No automatic startup is included.

## Ticket navigation

Use the outlined Search field to filter tickets and agents by ticket ID, title, or agent name. Matching cached tickets in hidden columns are included during search. Clear the search to restore the default layout. The search is shared between the board and sidebar in local Herdr state.

Click a linked ticket ID to open the original Linear issue in your browser. Links require a provider URL from a fresh sync using the updated worker; demo records and uncached tickets do not have links. Active assignments outside the displayed columns appear above the board, without altering the ticket's status or provider scope.

Choose **Settings**, then the native Herdr **Look** options to select a light or dark appearance. The board and agent sidebar follow Herdr's selected dark/light appearance. Light mode uses a higher-contrast Engineering Ops palette; dark mode follows the native theme. Herdr and terminal program colors outside the mods remain unchanged.

## Activity, reports and Help

Open **Activity** for observed agent, Linear and GitHub changes. By default, only the current session's recent observations are kept. Opt in to 1, 7 or 30 days of local history if desired; up to 500 reduced observations are stored in plaintext under the Herdr app home. See [activity and privacy](docs/ACTIVITY.md). Activity is not an audit log.

Open **Digest** or **Projects** to switch between Today and Last 7 days. Counts represent available, scoped snapshots rather than a complete delivery audit. See [reporting](docs/REPORTING.md).

**Help**, at the top right, includes a searchable curated [Changelog](CHANGELOG.md), guided setup, manual workspace recovery and generic command examples. Open **Reports** to review [structured agent requests, progress and handoffs](docs/STRUCTURED_REPORTS.md) for current scoped tickets. The [Android companion and mobile bridge](https://github.com/solveitag/herdr-ops-android) are separate projects. Keep the supervised standalone bridge if already configured, or use the optional reviewed combined service console on Linux/WSL. Do not run both startup methods. Desktop-only use needs no mobile checkout.

## Documentation

- [Herdr gallery layout and rebuild recipe](engineering-ops/RECIPE.md)

- [Installation, validation and removal](docs/INSTALL.md)
- [Integration setup](docs/CONNECT.md)
- [Services and workspace recovery](docs/SERVICES.md)
- [Guided setup](docs/GUIDED_SETUP.md)
- [Structured agent reports](docs/STRUCTURED_REPORTS.md)
- [Integration Health](docs/INTEGRATION_HEALTH.md)
- [Configuration and architecture](docs/INTEGRATION_CONFIG.md)
- [Agent reporting](docs/AGENTS.md)
- [Optional automatic assignment reporting and compatibility](docs/CURRENT_TICKET_REPORTING.md)
- [Attention Center](docs/ATTENTION.md)
- [Activity history and privacy](docs/ACTIVITY.md)
- [Digest and project dashboard](docs/REPORTING.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Contributing](CONTRIBUTING.md) and [security reporting](SECURITY.md)
- [Release notes](CHANGELOG.md)

## License

Copyright 2026 Solve IT Advisory Group LLC. The repository license is Apache License 2.0 with Commons Clause License Condition v1.0. This is a source-available license, not OSI-approved open source. See the complete [license](LICENSE) and [attribution](NOTICE). The Commons Clause restricts selling the software as defined in its terms; it is not a blanket ban on every commercial use. Herdr itself is distributed separately under its own terms.
