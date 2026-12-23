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

There is no automatic upgrade. The default installer refuses different existing files. To preserve an older installation, use the explicit `--side-by-side` option; it installs version-named mods and layout, leaving existing files, app-home data, settings and running sessions unchanged. Back up and test in a separate working profile first. For v0.4.2, the versioned layout is `engineering-ops-v0-4-2`; both mod names use the same suffix.

```powershell
py scripts/install.py --home "$herdrHome" --side-by-side --dry-run
py scripts/install.py --home "$herdrHome" --side-by-side
& $exe check (Join-Path $herdrHome 'mods\engineering-ops-v0-3-9')
& $exe check (Join-Path $herdrHome 'mods\engineering-ops-agents-v0-3-9')
```

On Linux use `python3` and the installed `herdr-app` check command with the same names. Stop on any error; select the new layout manually only after both checks pass. Switch back to the prior layout for rollback. Neither installation mode changes the selected layout or restarts any process.

To remove this mod, switch to another native layout and back up your local data. Remove only the specific layout and matching two mod directories you installed (including their version suffix if applicable), after checking they belong to this mod and are inactive. Stop any polling you no longer need separately, using the existing visible console's documented stop procedure. Retain or remove `data/engineering-ops/` according to your data retention policy. Do not remove Herdr's shipped mods, other layouts, agent data, settings or keys.
