# Engineering Ops for Herdr

A local engineering dashboard for [Herdr desktop](https://herdr.dev/). See your Linear work, GitHub pull requests, and coding agents in one native workspace.

![Full Engineering Ops workspace with fictional board, terminal and agent sidebar](docs/images/demo-workspace.webp)

*Full-window illustration based on the native UI. Ticket, project, PR and terminal content are fictional; this is not live integration or native acceptance evidence.*

**v0.3.1 (beta)** · Source-available · Read-only integrations

## What it does

- Choose one Linear team and up to 20 projects. Filter a Kanban board by project, with Backlog and In Review hidden by default.
- Optionally map one GitHub repository to a selected project and view pull requests, check status and review signals.
- Switch between live Herdr agents in a vertical sidebar. See current ticket assignments, permission requests and owner decisions.
- Keep terminal sessions in view. Resize the board and terminal panes using the native layout controls.
- Inspect local sync health and distinguish current, cached, unavailable and fictional information.

Engineering Ops does not write to Linear or GitHub, grant approvals, launch agents, merge PRs or deploy software. This is an independent Herdr layout containing two custom mods, not a fork or official Herdr product.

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

**Compatibility:** the demo and native mod checks have been exercised on Herdr desktop for Windows, including version 0.1.21. Live Linear and GitHub synchronization, project selection, PR history, automatic UI refresh and manual Reload have been exercised on Windows with foreground workers in WSL. Automated tests cover JavaScript and Python; CI runs on Linux and Windows. Native Linux and macOS desktop behavior has not yet been verified. No automatic startup is included.

## Ticket navigation

Use the outlined Search field to filter tickets and agents by ticket ID, title, or agent name. Matching cached tickets in hidden columns are included during search. Clear the search to restore the default layout. The search is shared between the board and sidebar in local Herdr state.

Click a linked ticket ID to open the original Linear issue in your browser. Links require a provider URL from a fresh sync using the updated worker; demo records and uncached tickets do not have links. Active assignments outside the displayed columns appear above the board, without altering the ticket's status or provider scope.

Choose **Settings**, then the native Herdr **Look** options to select a light or dark appearance. The board and agent sidebar follow Herdr's selected appearance and theme, including the semantic lane and status colors. Terminal programs can have their own color settings.

## Documentation

- [Herdr gallery layout and rebuild recipe](engineering-ops/RECIPE.md)

- [Installation, validation and removal](docs/INSTALL.md)
- [Integration setup](docs/CONNECT.md)
- [Configuration and architecture](docs/INTEGRATION_CONFIG.md)
- [Agent reporting](docs/AGENTS.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Contributing](CONTRIBUTING.md) and [security reporting](SECURITY.md)
- [Release notes](CHANGELOG.md)

## License

Copyright 2026 Solve IT Advisory Group LLC. The repository license is Apache License 2.0 with Commons Clause License Condition v1.0. This is a source-available license, not OSI-approved open source. See the complete [license](LICENSE) and [attribution](NOTICE). The Commons Clause restricts selling the software as defined in its terms; it is not a blanket ban on every commercial use. Herdr itself is distributed separately under its own terms.
