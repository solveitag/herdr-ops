# Engineering Ops for Herdr (Desktop)

<img src="docs/images/engineering-ops-icon.svg" alt="Engineering Ops icon" width="64" />

A local engineering dashboard for [Herdr desktop](https://herdr.dev/). See your Linear work, GitHub pull requests, and coding agents in one native workspace.

**Android companion:** [Engineering Ops for Herdr, Android](https://github.com/solveitag/herdr-ops-android). Monitor the same scoped engineering work securely on your phone.

![Full Engineering Ops workspace with fictional board, terminal and agent sidebar](docs/images/demo-workspace.webp)

*Updated v0.3.6 full-window illustration. Projects, tickets, PRs, agent labels and terminal content are fictional; the images below are UI illustrations, not live screenshots or native acceptance evidence.*

**v0.3.6 (beta)** · Source-available · Read-only integrations

## What it does

- Choose one Linear team and up to 20 projects. Filter a Kanban board by project, with Backlog and In Review hidden by default.
- Optionally map one GitHub repository to a selected project and view pull requests, check status and review signals.
- Switch between live Herdr agents in a vertical sidebar. See current ticket assignments, permission requests and owner decisions.
- Keep terminal sessions in view. Resize the board and terminal panes using the native layout controls.
- Inspect local sync health and distinguish current, cached, unavailable and fictional information.
- Use Attention to review live requests, blockers and PR review signals, then open the actual native terminal.
- Follow observed changes in Activity, with optional local history (off by default).
- Use Digest and Projects for dated delivery totals and current ticket flow.
- Search offline Help for setup, commands, retention and troubleshooting.

Engineering Ops does not write to Linear or GitHub, grant approvals, launch agents, merge PRs or deploy software. This is an independent Herdr layout containing two custom mods, not a fork or official Herdr product.

## A closer look

| Activity history | Daily digest |
| --- | --- |
| [![Illustrative timeline](docs/images/demo-activity.webp)](docs/images/demo-activity.webp) | [![Illustrative delivery and attention metrics](docs/images/demo-digest.webp)](docs/images/demo-digest.webp) |
| **Project dashboard** | **Searchable Help and About** |
| [![Illustrative project ticket flow](docs/images/demo-projects.webp)](docs/images/demo-projects.webp) | [![Illustrative Help center](docs/images/demo-help.webp)](docs/images/demo-help.webp) |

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

**Compatibility:** the demo and native mod checks have been exercised on Herdr desktop for Windows, including version 0.1.21. Live Linear and GitHub synchronization, project selection, PR history, automatic UI refresh and manual Reload have been exercised on Windows with foreground workers in WSL. Automated tests cover JavaScript and Python; CI runs on Linux and Windows. The v0.3.6 development candidate passed both interactive native Windows mod checks; the pilot rendered Board, Activity with saved history, Digest, Projects, and searchable Help across the development candidates. The final public export changes the version and adds a desktop-only availability notice in Help. Automated tests and native pilot screenshots are not a production assurance. Native Linux and macOS desktop behavior has not yet been verified. No automatic startup is included.

## Ticket navigation

Use the outlined Search field to filter tickets and agents by ticket ID, title, or agent name. Matching cached tickets in hidden columns are included during search. Clear the search to restore the default layout. The search is shared between the board and sidebar in local Herdr state.

Click a linked ticket ID to open the original Linear issue in your browser. Links require a provider URL from a fresh sync using the updated worker; demo records and uncached tickets do not have links. Active assignments outside the displayed columns appear above the board, without altering the ticket's status or provider scope.

Choose **Settings**, then the native Herdr **Look** options to select a light or dark appearance. The board and agent sidebar follow Herdr's selected appearance and theme, including the semantic lane and status colors. Terminal programs can have their own color settings.

## Activity, reports and Help

Open **Activity** for observed agent, Linear and GitHub changes. By default, only the current session's recent observations are kept. Opt in to 1, 7 or 30 days of local history if desired; up to 500 reduced observations are stored in plaintext under the Herdr app home. See [activity and privacy](docs/ACTIVITY.md). Activity is not an audit log.

Open **Digest** or **Projects** to switch between Today and Last 7 days. Counts represent available, scoped snapshots rather than a complete delivery audit. See [reporting](docs/REPORTING.md).

**Help**, at the top right, includes searchable offline docs and generic command examples. The [Android companion and mobile bridge](https://github.com/solveitag/herdr-ops-android) are separate from this desktop release. For public desktop v0.3.6 use the supervised standalone bridge alongside the existing provider workers; the optional combined service console requires a newer desktop version.

## Documentation

- [Herdr gallery layout and rebuild recipe](engineering-ops/RECIPE.md)

- [Installation, validation and removal](docs/INSTALL.md)
- [Integration setup](docs/CONNECT.md)
- [Configuration and architecture](docs/INTEGRATION_CONFIG.md)
- [Agent reporting](docs/AGENTS.md)
- [Attention Center](docs/ATTENTION.md)
- [Activity history and privacy](docs/ACTIVITY.md)
- [Digest and project dashboard](docs/REPORTING.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Contributing](CONTRIBUTING.md) and [security reporting](SECURITY.md)
- [Release notes](CHANGELOG.md)

## License

Copyright 2026 Solve IT Advisory Group LLC. The repository license is Apache License 2.0 with Commons Clause License Condition v1.0. This is a source-available license, not OSI-approved open source. See the complete [license](LICENSE) and [attribution](NOTICE). The Commons Clause restricts selling the software as defined in its terms; it is not a blanket ban on every commercial use. Herdr itself is distributed separately under its own terms.
