# Connect Linear and GitHub

Complete the credential-free demo and native checks first. Live synchronization has been exercised on Windows with WSL foreground workers. Use a dedicated test team/repository, where you have permission to access the data, before relying on the board for operational decisions.

The scripts use the providers' read-only GraphQL queries. They do not change provider-side permissions; the operator must restrict the credentials appropriately. Enter tokens only at the hidden prompt in an interactive terminal. Never place them in arguments, preferences, a screenshot, a PR, or an environment/config file for this project.

## Linear

Create a dedicated Linear API key with read-only access to the intended team. Consult the [Linear API documentation](https://linear.app/developers/graphql).

```bash
python3 scripts/portable_linear.py --home /path/to/app-home discover
```

Open **Integrations**, select one team and 1 to 20 projects, and save. Discovery reads accessible team/project names; sync restricts ticket queries to the selected team and resolved project IDs. Only unambiguous project names can be selected.

For a one-time refresh:

```bash
python3 scripts/portable_linear.py --home /path/to/app-home sync
```

Open the board and click **Refresh view**. Compare the result with Linear before relying on it.

## GitHub (optional)

Create a dedicated fine-grained GitHub personal access token restricted to the intended repository and the read permissions necessary for PR, commit/check and metadata queries. Consult [GitHub's fine-grained token documentation](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens). Do not add write permissions.

```bash
python3 scripts/portable_github.py --home /path/to/app-home discover --repository example-org/example-repo
```

Replace the fictional slug with your repository's lowercase owner/name. Map the discovered repo to one selected Linear project in Integrations and save. Saving a changed or invalidated scope requires new scoped snapshots.

```bash
python3 scripts/portable_linear.py --home /path/to/app-home sync
python3 scripts/portable_github.py --home /path/to/app-home sync
```

Verify the PR titles and check information against GitHub. A cached result is not a current CI result or an approval to merge.

## Visible foreground polling

After validating the one-shot results, use `watch` in separate interactive terminals:

```bash
python3 scripts/portable_linear.py --home /path/to/app-home watch
python3 scripts/portable_github.py --home /path/to/app-home watch
```

Default provider intervals are 120 and 180 seconds respectively. The board and agent sidebar reread local snapshots every 10 seconds. Keep the terminals open. Stop using Ctrl+C. The UI's **Reload** asks an online worker to refresh; **Refresh view** rereads the local cache when no worker is online. Changing integration preferences stops the old scope's polling; restart it explicitly for the new selection. There is no automatic startup. As an alternative to separate watchers, the reviewed Linux/WSL foreground [Services console](SERVICES.md) can own the configured workers together.

Use `py` rather than `python3` in Windows PowerShell. The credential remains in the worker process memory while running. Local snapshots contain real ticket titles, PR metadata and selected scope; protect your app home and never commit or attach those snapshots.

Offline Help, reports and opt-in local activity history remain available. Provider worker commands and intervals are unchanged. The [Health view](INTEGRATION_HEALTH.md) reads local evidence and never requests a provider sync or restart. Retained observations are separate from snapshot caches; see [activity and privacy](ACTIVITY.md).
