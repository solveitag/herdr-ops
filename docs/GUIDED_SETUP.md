# Engineering Ops: guided setup

In Help, choose **Setup guide**, or use the shortcut in Services. The guide
links to integration instructions, service folder setup, status checks, and
optional reporting and Android instructions. Services remains the operational
dashboard, with controls and saved configuration side by side on wide screens.
The guide uses responsive cards and never runs a command. Existing service
launch confirmation and hidden credential prompts are unchanged.

## Project-local assignment reporting

From the reviewed desktop checkout in the agent's WSL/Linux runtime, choose a
new disposable workspace. Run:

```bash
python3 scripts/setup_reporting.py --workspace /path/to/disposable-workspace
```

Optionally add `--agent codex` or `--agent claude-code`. This reads only the
selected project-local JSON configs, preserves their existing settings and
generates separate review candidates in a private temporary directory outside the
project. It does not install them, alter global settings, discover credentials
or start agents. The candidates may contain private project settings. Keep them
local, compare them against the project configs, and apply only reviewed changes
using the CLI's normal trust flow in a fresh disposable session.

Use an explicit `Assignment: ENG-101` first line on each controlling prompt, or
`Assignment: none` when unassigned. See CURRENT_TICKET_REPORTING.md for the full
acceptance sequence. Do not change any running agent's configuration.

## Acceptance

Check both staged mods with the native Herdr checker. Verify the guide opens,
steps reach the expected setup pages, and no service or agent starts automatically.
Check with a new disposable Codex and Claude workspace separately. Keep the
previous layout and existing service checkout available.
