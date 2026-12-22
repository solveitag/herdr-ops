# Services and workspace recovery

The optional foreground service console runs on Linux/WSL; it is not a background service or automatic startup mechanism. Existing manual provider watchers and the Android standalone supervised bridge remain supported. Windows-native Herdr with WSL is the tested pilot environment; native Linux desktop and macOS desktop behavior have not been verified.

## Set up the visible console

1. Complete the [demo and read-only integration setup](CONNECT.md). Identify the actual app home, existing Linux user, reviewed desktop source checkout and, only if using Android, the existing reviewed mobile checkout. For desktop-only operation leave the mobile checkout empty.
2. In **Services**, select **Edit setup** and save local paths and only the bridge options already configured. This local profile contains no credentials. Inspect any existing workers or bridge before requesting a new start; do not run both startup methods.
3. Review **Check service status** and open the dedicated visible status console. For optional local bridge evidence see [Integration Health](INTEGRATION_HEALTH.md).
4. If no duplicate workers are running and you intend to start the reviewed foreground console, review **Start all configured services** and open the separate service Space. Enter dedicated read-only provider credentials only at the hidden prompts. Leave the console running. Never paste credentials into the app or chat.
5. When intentionally stopping, resolve or cancel any outstanding decisions in the native agent terminals. Press Ctrl+C in the matching foreground console, or review **Stop all owned services** and open the separate stop console under the same Linux user and app home. Confirm `STOP` and wait for confirmation. If confirmation is unavailable, inspect the original console; do not force-close processes or bypass security protections.

Equivalent desktop-only commands from the reviewed source checkout are:

```bash
python3 scripts/services.py --home /path/to/app-home status
python3 scripts/services.py --home /path/to/app-home start
python3 scripts/services.py --home /path/to/app-home stop
```

The start and stop commands are intentional lifecycle actions, not examples to run together. The optional bridge requires its existing authorized mobile checkout; see the [Android connection guide](https://github.com/solveitag/herdr-ops-android/blob/main/docs/trusted-connection.md). Do not re-enroll a trusted phone merely because the tunnel dropped.

## Recover existing Spaces manually

The Spaces tab shows existing native layouts independently of current agent reports. Select the exact ready Space to switch to its existing terminal. A retained shell or previous scrollback does not prove that an agent is still running; unavailable machine inventory is not an empty workspace.

Before a computer reboot, finish or explicitly pause live work and resolve pending requests, preserve changes and handoff notes in their intended checkouts, then stop only the reviewed provider and bridge consoles you own. Close Herdr normally. Preserve original agent identities, profiles, session IDs, directories and permissions locally, never in Git.

After your normal startup, check the existing Spaces before creating anything new. Inspect the original terminal and verify its program, checkout, exact session and permissions. If the original agent is still running, leave it alone. Resume an intentionally stopped session only after checking for duplicates and confirming a clean shell prompt. Never type a shell command into an active agent composer. The optional `scripts/recovery_plan.py --help` describes a read-only planner that prints a command for an exact session; it does not launch it. Recheck integrations and phone connectivity separately. No automatic recovery is included.
