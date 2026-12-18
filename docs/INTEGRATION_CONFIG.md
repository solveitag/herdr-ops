# Portable integration configuration

The v0.3 configuration is stored at `<Herdr app home>/data/engineering-ops/integration-config.json`.
A missing file leaves the board unconfigured. The older cache and heartbeat
files are never read by either mod.
The [example](../examples/integration-config.example.json) uses fictional team
and project labels and leaves GitHub disabled.

- `version`: 1. Unknown versions and extra keys are invalid.
- `linear.team`: exact uppercase team identifier, 2 to 12 letters/digits,
  starting with a letter.
- `linear.projects`: 1 to 20 distinct exact project names, 1 to 120 characters
  each; no leading/trailing spaces, control characters or reserved `All`.
- `github`: null to disable, or one object with `repository` (a lowercase
  GitHub owner/repository slug, not a URL) and `project` (one of the selected
  Linear projects).

No tokens, commands, filesystem paths or API endpoints belong in this file.
Malformed input fails closed without echoing its contents.
The configuration parsers are pure and do not read the filesystem or contact providers.
The JS and Python implementations are tested against the same fictional
fixtures. The preview Python reader bounds configuration input to 65,536 bytes and its parser limits it to 16,384 characters. The native mod uses the existing local text-read API and rejects oversized parsed input.

## Integrations selector

The Integrations button opens a local team/project selector, separate from
Herdr's native Settings button. One team at a time; select 1 to 20 projects.
Saving compares the current catalog and config against the reviewed copies,
writes only the non-secret configuration, and confirms the saved result.
Switching teams clears the selection. If the prior GitHub mapping would
be invalid, it is disabled and the UI warns before saving. The regular board
tabs reflect the saved selection, including projects with no tickets.

The [Linear API docs](https://linear.app/developers/graphql) and
[published schema](https://github.com/linear/linear/blob/master/packages/sdk/src/schema.graphql)
describe team and team-project relationships. The visible discovery command
reads only team identifiers/names and associated project identifiers/names.
Discovery is bounded, paginated, and excludes ambiguous or unsupported project
names. Local catalog data contains names and team keys, not provider UUIDs or credentials.
Catalogs expire for selection after 24 hours.

## Isolated demo commands

Use a new temporary test home, not your active Herdr installation. The demo files are fictional and require no credentials.

```bash
python3 scripts/portable_linear.py --home /path/to/isolated-test-home demo-catalog
# In a separately validated test UI: Integrations, choose ENG and projects, Save.
python3 scripts/portable_linear.py --home /path/to/isolated-test-home demo-board
```

The separate `discover` and `sync` actions require an intentional interactive
run and a read-only key entered at a hidden terminal prompt. Live discovery has been exercised on Windows with WSL. Use an isolated profile for your own validation.

On live sync, resolve the selected names against the accessible team again,
then scope the ticket query by team and exact project IDs. Reject missing or
ambiguous selections and returned ID mismatches. Snapshot files carry the selected configuration. Both mods reject
a snapshot whose scope or issue membership differs from the saved selection.
Only an exact-scope heartbeat can establish current status. Manual results are shown as cached snapshots. Demo data cannot overwrite existing live snapshots.

## Optional GitHub mapping

In the same isolated preview home, prepare a fictional repository catalog:

```bash
python3 scripts/portable_github.py --home /path/to/isolated-test-home demo-catalog
# In Integrations, map the demo repo to a selected project and Save.
python3 scripts/portable_linear.py --home /path/to/isolated-test-home demo-board
python3 scripts/portable_github.py --home /path/to/isolated-test-home demo-sync
```

The separate visible `discover --repository owner/repo` and `sync` actions
require an interactive hidden prompt for a dedicated fine-grained read-only
GitHub token. Discovery uses the existing bounded PR query to verify access,
discarding the returned PR rows. No credentials are retained. The local catalog
contains only the verified repository slug and timestamp. The Integrations
selector can map that repository to one selected project or disable the mapping.
Saving checks the reviewed catalog again. Repo discovery is explicit rather than
enumerating every repository the token can access.

The GitHub preview writes a separate scope-bound local snapshot with the
configured repository, project and team. Ticket associations require one
unambiguous ticket key in the selected team. PR links use the validated
repository; demo links are not clickable. Manual snapshots never establish
current CI, merge approval or a live worker heartbeat. Changes to any selection
invalidate previous snapshots until refreshed. Windows desktop demo and live integration have been exercised with foreground workers in WSL.

## Foreground polling

Use `watch` instead of `sync` for either provider. The default intervals are
120 seconds for Linear and 180 seconds for GitHub (minimum 60). Keep the
terminal open; stop with Ctrl+C. The credential stays in process memory and
is never written to disk by these commands.

A worker's scope is fixed when it starts. A changed or removed configuration
stops the loop; a response received after a scope change cannot publish a
snapshot. The worker writes a separate scope-bound status file. The UI only
labels an idle worker current if it acknowledges the exact snapshot timestamp.
The board and sidebar read local snapshots every 10 seconds.
Reload writes a scope-bound local request when a worker is online; otherwise
Refresh view rereads local snapshots. A request ID is not a command or API
endpoint. Old or wrong-scope status and requests cannot establish current data.

There is no automatic startup or service installation. Native desktop and
live provider validation are separate gates; demo and mocked tests do not
establish either. Review the selected scope and provider results before relying on live data.
