# Install and validate

Engineering Ops is a separate layout with two native JavaScript mods. It does not install Herdr, replace the default layout or edit keybindings. Install Herdr desktop and its core runtime first, following the [Herdr guide](https://herdr.dev/guide/).

## 1. Identify the app home

Start with a separate, working test profile or test machine. Do not assume that a new empty folder is a valid Herdr profile. Follow the installed app's instructions for profile selection. Read its `AGENTS.md`, API declarations and shipped layouts before installing or updating a mod.

Windows desktop typically uses `%USERPROFILE%\.config\herdr-app`. Linux typically uses `~/.config/herdr-app` (or the configured app home). A native Windows application does not read a WSL guest's home by default. Supply the exact home of the running desktop app.

## 2. Dry run, install, validate

Run these commands from the extracted or cloned project directory in an interactive Windows desktop PowerShell. Replace the example with your actual test home if different.

```powershell
$herdrHome = 'C:\path\to\test-herdr-home'
Get-Content (Join-Path $herdrHome 'AGENTS.md')
py scripts/install.py --home "$herdrHome" --dry-run
```

Stop on any error or unexpected path. If the dry run is correct:

```powershell
py scripts/install.py --home "$herdrHome"
```

Identify the installed `herdr-app.exe` by the app's normal installation path. Run both checks from the interactive desktop session (not a headless PowerShell session):

```powershell
$exe = "$env:LOCALAPPDATA\Programs\herdr-app\herdr-app.exe"
& $exe check (Join-Path $herdrHome 'mods\engineering-ops')
& $exe check (Join-Path $herdrHome 'mods\engineering-ops-agents')
```

For a native Linux installation, the equivalent commands are:

```bash
python3 scripts/install.py --home /path/to/test-home --dry-run
python3 scripts/install.py --home /path/to/test-home
herdr-app check /path/to/test-home/mods/engineering-ops
herdr-app check /path/to/test-home/mods/engineering-ops-agents
```

Linux-native rendering is not yet verified. Stop on incompatibility; the installer requires a real Herdr home with its shipped `sheet-tabs` mod and refuses to overwrite differing files.

## 3. Select and test

Only after both checks pass, select the Engineering Ops layout in Herdr. Follow the [demo quick start](../README.md#try-the-demo-first).

Verify the layout, both selected projects, filter counts, the draft demo PR, project mapping, attention indicators, sidebar focus and native Settings. Use the app's native controls to complete any permission request. The demo never establishes live CI. For ticket navigation, also test the search field with the terminal in focus, clear search, select an active review ticket, and verify that the agent rail follows the search. With a live read-only snapshot, verify a real ticket link opens the correct Linear issue. Restart the foreground Linear worker with the updated script before testing links.

Also open Attention, Activity, Digest, Projects and Help. Try both reporting periods, Help topic navigation and local Help search, and resize the board/terminal split. For opt-in retained activity, follow the isolated profile checklist in [activity and privacy](ACTIVITY.md); do not clear or corrupt an active history file to test.

Open Settings and select a light appearance in Herdr's Look panel, then switch back to dark. Check the outlined Search field, text, lane surfaces, ticket cards, agent indicators and status badges in both appearances. No separate mod theme preference is needed.

For a replacement README screenshot, use a separate working demo profile and fictional data only. Show the entire Herdr window: board, terminal and agent sidebar, with fictional terminal output and agent names. Inspect the final image for real ticket titles, repository names, paths, credentials, prompts and agent output before committing it. Do not use a live workspace screenshot for this purpose.

## Updating or removing

There is no automatic upgrade. v0.3.6 uses the same layout and mod names as earlier public versions. The fresh-install command deliberately refuses different existing files. Review and back up the old layout and both mod directories, validate the new revision in a separate working test profile, then arrange a manual replacement only after both native checks pass. Keep the prior revision for rollback. Leave the shared app-home data directory and existing Herdr sessions alone. Make a backup of the installed Engineering Ops layout and mod directories before any reviewed upgrade. Stop if the installer detects a different file; do not overwrite an existing user's local changes or copy a different API version blindly.

To remove this mod, switch to another native layout, stop any visible polling processes with Ctrl+C and back up your local data. Remove only the separate `layouts/engineering-ops.json`, `mods/engineering-ops/` and `mods/engineering-ops-agents/` you installed, after checking that they belong to this mod. Retain or remove `data/engineering-ops/` according to your data retention policy. Do not remove Herdr's shipped mods, existing layout, agent data, settings or keys.
