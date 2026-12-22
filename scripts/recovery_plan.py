#!/usr/bin/env python3
"""Validate one known local conversation and print a Bash recovery command.

Never launches a process, reads conversation contents, contacts a Core, changes
configuration or sends terminal input. Use only at a verified clean shell.
"""
import argparse
import os
from pathlib import Path
import shlex
import uuid


def recovery_command(program, profile, executable, session, cwd, permission_mode=None):
    """Return one quoted command after verifying paths and exact saved ID."""
    try:
        if str(uuid.UUID(session)) != session:
            raise ValueError
    except (ValueError, AttributeError):
        raise ValueError("Session must be the exact canonical UUID") from None
    if program not in ("codex", "claude"):
        raise ValueError("Unsupported agent program")
    profile, executable, cwd = (Path(p).expanduser() for p in (profile, executable, cwd))
    if not all(p.is_absolute() for p in (profile, executable, cwd)):
        raise ValueError("Use absolute local profile, executable and checkout paths")
    if not profile.is_dir() or not cwd.is_dir():
        raise ValueError("Original profile or checkout is missing")
    if not executable.is_file() or not os.access(executable, os.X_OK):
        raise ValueError("Original executable is missing or not executable")
    profile = profile.resolve()
    if program == "codex":
        if permission_mode is not None:
            raise ValueError("Claude permission mode is not a Codex option")
        root = profile / "sessions"
        records = list(root.glob("*/*/*/rollout-*-" + session + ".jsonl"))
        args = ["env", "CODEX_HOME=" + str(profile), str(executable), "resume", session]
    else:
        # Explicit permission mode is required, not inferred solely from the agent type.
        if permission_mode not in ("plan", "default"):
            raise ValueError("Specify the original Claude permission mode: plan or default")
        root = profile / "projects"
        records = list(root.glob("*/" + session + ".jsonl"))
        args = ["env", "CLAUDE_CONFIG_DIR=" + str(profile), str(executable), "--permission-mode", permission_mode, "--resume", session]
    if len(records) != 1 or not records[0].is_file() or not records[0].resolve().is_relative_to(profile):
        raise ValueError("Exactly one matching saved conversation in the original profile is required")
    return shlex.join(["cd", "--", str(cwd)]) + " && " + shlex.join(args)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--program", required=True, choices=("codex", "claude"))
    parser.add_argument("--profile", required=True, help="Original CODEX_HOME or CLAUDE_CONFIG_DIR")
    parser.add_argument("--executable", required=True, help="Original absolute agent executable")
    parser.add_argument("--session", required=True, help="Exact saved conversation UUID")
    parser.add_argument("--cwd", required=True, help="Original working directory")
    parser.add_argument("--permission-mode", choices=("plan", "default"))
    args = parser.parse_args()
    try:
        command = recovery_command(args.program, args.profile, args.executable, args.session, args.cwd, args.permission_mode)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    print("Verified one saved conversation file; actual agent state is not checked.")
    print("Run only in its original Space at an empty shell, after checking no duplicate session is running.")
    print("Review the agent's original model, approval policy, and other required flags before using the command.")
    print(command)


if __name__ == "__main__":
    main()
