#!/usr/bin/env python3
"""Prepare private project-local reporting hook candidates, never install them."""
import argparse
import json
import os
from pathlib import Path
import sys
import tempfile

from assignment_hook_config import load_config, merged_config, write_candidate

CONFIGS = {"codex": (".codex", "hooks.json"), "claude-code": (".claude", "settings.local.json")}


def prepare(workspace, agents, *, executable, hook, output_parent=None):
    workspace = Path(workspace).resolve(strict=True)
    if not workspace.is_dir() or workspace in (Path.home().resolve(), Path(workspace.anchor)):
        raise ValueError("Select a project workspace, not the home directory")
    if not agents or len(set(agents)) != len(agents) or any(agent not in CONFIGS for agent in agents):
        raise ValueError("Invalid agent selection")
    parent = Path(output_parent or tempfile.gettempdir()).resolve(strict=True)
    if not parent.is_dir() or parent == workspace or workspace in parent.parents:
        raise ValueError("Keep review candidates outside the project")
    # Validate every requested input before generating any candidates. Do not follow
    # project config symlinks or discover global settings, processes, credentials, or terminals.
    prepared = []
    for agent in agents:
        folder, name = CONFIGS[agent]
        config_dir = workspace / folder
        source = config_dir / name
        if config_dir.is_symlink() or source.is_symlink() or (source.exists() and not source.is_file()):
            raise ValueError("Review unusual project config manually")
        existing = load_config(source) if source.exists() else {}
        json.dumps(merged_config(existing, agent, executable=executable, hook=hook), allow_nan=False)
        prepared.append((agent, existing, source.exists()))
    output = Path(tempfile.mkdtemp(prefix="engops-reporting-review-", dir=parent))
    for agent, existing, _ in prepared:
        target = output / (agent + ".json")
        write_candidate(target, existing, agent, executable=executable, hook=hook)
        target.chmod(0o600)
    return output, [(agent, present) for agent, _, present in prepared]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", required=True, type=Path, help="Explicit project folder; use a disposable workspace first")
    parser.add_argument("--agent", choices=["both", *CONFIGS], default="both")
    args = parser.parse_args()
    try:
        if os.name != "posix":
            raise ValueError("Use the agent's actual WSL/Linux runtime")
        agents = list(CONFIGS) if args.agent == "both" else [args.agent]
        hook = str(Path(__file__).resolve().with_name("assignment_hook.py"))
        output, inputs = prepare(args.workspace, agents, executable=sys.executable, hook=hook)
    except (OSError, ValueError, TypeError, RecursionError):
        print("No hook installed. Review the project configuration and runtime. A partial private review folder may remain after an I/O failure.", file=sys.stderr)
        return 1
    print("Review-only candidates: " + str(output))
    for agent, present in inputs:
        print(f"{agent}: {'existing project settings preserved' if present else 'new project config'}")
    print("Keep these local; existing settings may be private. Compare and apply only after review in a fresh session.")
    print("No active settings, agent permissions, services or sessions changed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
