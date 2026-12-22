#!/usr/bin/env python3
"""Owner-run foreground service console. No installed tasks, stored keys, or agent input."""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import signal
import socket
import re
import secrets
import stat
import time
import subprocess
import sys
import threading
from contextlib import ExitStack, contextmanager

import portable_github as github
import portable_linear as linear
import portable_poll as poll
import sync_github
import sync_linear
from integration_config import ConfigError

LOCKS = {"linear": "portable-worker", "github": "portable-github-worker"}
INTERVALS = {"linear": 120, "github": 180}
BRIDGE_HEALTH_FILE = "bridge-health.json"


class PreflightError(ValueError):
    """Fixed operator-facing guidance; never contains paths or raw exceptions."""


def local_control_supported():
    return (sys.platform == "linux" and os.getuid() == os.geteuid()
            and os.getuid() != 0)


def control_parent():
    path = Path("/tmp")
    st = path.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != 0 or not st.st_mode & stat.S_ISVTX:
        raise PreflightError("Local runtime directory is not trusted. Use Ctrl+C in the service console.")
    return path


def private_directory(path, create):
    if create:
        path.mkdir(mode=0o700, exist_ok=True)
    st = path.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid() or stat.S_IMODE(st.st_mode) != 0o700:
        raise PreflightError("Local console control directory has unexpected ownership or permissions.")
    return path


def control_directory(home, create=False):
    root = private_directory(control_parent() / ("herdr-ops-stop-v1-" + str(os.getuid())), create)
    scope = hashlib.sha256(os.fsencode(home.resolve())).hexdigest()
    return private_directory(root / scope, create)


def control_lock_file(directory, create=False):
    flags = os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK
    if create:
        flags |= os.O_CREAT
    fd = os.open(directory / "console.lock", flags, 0o600)
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid() or stat.S_IMODE(st.st_mode) != 0o600:
            raise PreflightError("Local console control lock has unexpected ownership or permissions.")
        return os.fdopen(fd, "rb+")
    except BaseException:
        os.close(fd)
        raise


@contextmanager
def control_run(home):
    """One generation per owner/app-home, no sockets, PID signaling or credentials."""
    if not local_control_supported():
        yield None
        return
    import fcntl
    directory = control_directory(home, create=True)
    with control_lock_file(directory, create=True) as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise PreflightError("A local service console already owns this app home.") from None
        run = secrets.token_hex(16)
        sync_linear.atomic_write(directory / "active.json", {"run": run})
        yield directory, run


def lock_held(directory):
    import fcntl
    with control_lock_file(directory) as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return True
        return False


def active_run(directory):
    record = read_object(directory / "active.json", 256)
    run = record.get("run")
    if set(record) != {"run"} or not isinstance(run, str) or not re.fullmatch(r"[0-9a-f]{32}", run):
        raise PreflightError("Invalid local console identity. Check the original terminal.")
    return run


def stop_requested(control):
    if control is None:
        return False
    directory, run = control
    try:
        return read_object(directory / "request.json", 256) == {"run": run}
    except (OSError, ValueError):
        return False


def complete_control(control, clean):
    if control is None:
        return
    directory, run = control
    sync_linear.atomic_write(directory / "result.json", {"run": run, "stopped": clean})


def stop_console(home):
    if not local_control_supported():
        raise PreflightError("Stop is available from the original non-root Linux/WSL user. Otherwise use Ctrl+C in the service console.")
    if not sys.stdin.isatty():
        raise PreflightError("Use a visible interactive terminal for stop confirmation.")
    try:
        directory = control_directory(home)
        if not lock_held(directory):
            raise FileNotFoundError
        run = active_run(directory)
    except FileNotFoundError:
        raise PreflightError("No matching local stop-capable service console found. Check its terminal; use Ctrl+C there if running.") from None
    print("Finish agent work and resolve or cancel pending permission/owner requests first.")
    print("This requests stop of only the matching foreground service console. It does not exit agents or shut down Windows.")
    if input("Type STOP to continue: ").strip() != "STOP":
        print("Cancelled; no stop requested.")
        return 2
    if not lock_held(directory) or active_run(directory) != run:
        raise PreflightError("The service console changed during confirmation. No stop requested.")
    # A racing restart cannot consume this request: it has a new random run ID.
    sync_linear.atomic_write(directory / "request.json", {"run": run})
    print("Stop requested. Waiting for the console to finish owned services.", flush=True)
    try:
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            try:
                result = read_object(directory / "result.json", 256)
                if set(result) == {"run", "stopped"} and result.get("run") == run and result.get("stopped") is True:
                    print("Owned services confirmed stopped. Review agents and desktop separately.")
                    return 0
                if set(result) == {"run", "stopped"} and result.get("run") == run and result.get("stopped") is False:
                    break
            except (OSError, ValueError):
                pass
            time.sleep(0.25)
    except KeyboardInterrupt:
        pass
    print("Stop was not confirmed. Inspect the original console before shutdown. No force-kill attempted.", file=sys.stderr)
    return 1


def read_object(path, limit=65536):
    with path.open("rb") as f:
        raw = f.read(limit + 1)
    if len(raw) > limit:
        raise ValueError("Oversized file")
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("Not a JSON object")
    return data


def age(value):
    if not isinstance(value, str):
        raise ValueError("Missing timestamp")
    at = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    return (sync_linear.utc_now() - at).total_seconds()


def recent_worker(record):
    """Conservative duplicate warning independent of current scope."""
    phase = record.get("phase")
    if phase not in ("idle", "error", "syncing"):
        return False
    elapsed = age(record.get("updatedAt"))
    return -10 <= elapsed <= (180 if phase == "syncing" else 35)


def read_status(directory, source):
    return read_object(directory / poll.FILES[source][1])


def status_label(directory, source, config):
    """Reduced evidence only; heartbeat is not proof of process identity."""
    if source == "github" and not config["github"]:
        return "Not configured"
    try:
        record = read_status(directory, source)
        if (record.get("version") != 1 or record.get("scope") != config
                or record.get("phase") not in ("idle", "syncing", "error", "stopped")):
            return "Unknown (scope or status mismatch)"
        elapsed = age(record.get("updatedAt"))
        if elapsed < -10:
            return "Unknown (future timestamp)"
        if record["phase"] == "stopped":
            return "Stopped (last reported)"
        if not recent_worker(record):
            return "Offline / stale heartbeat"
        if record["phase"] == "idle":
            snapshot = read_object(directory / poll.FILES[source][0], 850000)
            fetched = snapshot.get("fetchedAt")
            if (snapshot.get("source") != source or snapshot.get("scope") != config
                    or fetched != record.get("lastSuccessAt") or not isinstance(fetched, str)):
                return "Unknown (snapshot not acknowledged)"
            lag = age(fetched)
            return "Current" if -60 <= lag < (300 if source == "linear" else 600) else "Online, stale snapshot"
        return "Refreshing" if record["phase"] == "syncing" else "Worker reported an error"
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return "Unknown / no valid heartbeat"


def providers(config):
    return ["linear"] + (["github"] if config["github"] else [])


def validate_catalog(directory, source, config):
    name = linear.CATALOG if source == "linear" else github.CATALOG
    data = read_object(directory / name, 850000 if source == "linear" else 16384)
    if data.get("source") != source:
        raise sync_linear.SyncError("Run live discovery before starting " + source)
    if source == "github" and data.get("repository") != config["github"]["repository"]:
        raise sync_linear.SyncError("Discover the selected GitHub repository first")


def validate_no_recent_worker(directory, source):
    try:
        record = read_status(directory, source)
        if recent_worker(record):
            raise sync_linear.SyncError(source + " recently reported a live worker. Stop it first.")
    except FileNotFoundError:
        pass
    except (OSError, ValueError, TypeError):
        raise sync_linear.SyncError(source + " worker status is unreadable. Verify offline state first.") from None


def guarded(stop, fn):
    def call(*args, **kwargs):
        if stop.is_set():
            raise sync_linear.SyncError("Stop requested; previous cache retained")
        return fn(*args, **kwargs)
    return call


def fetch_for(source, token, config, stop):
    # Stop after the current request, not after all pages in a queued refresh.
    if source == "linear":
        def snapshot(*args, **kwargs):
            return sync_linear.snapshot(*args, **kwargs, page_fn=guarded(stop, sync_linear.request_page))
        return lambda: linear.configured_board(token, config,
            request=guarded(stop, linear.request_data), fetch=snapshot)
    def snapshot(*args, **kwargs):
        repo = kwargs["repository"]
        return sync_github.snapshot(*args, **kwargs, page_fn=guarded(stop,
            lambda token, states, after: sync_github.request_page(token, states, after, repo)))
    return lambda: github.configured_snapshot(token, config, fetch=snapshot)


def bridge_running():
    """Same-user /proc inventory, without reading/reporting credentials or terminal content."""
    if sys.platform != "linux":
        return False
    uid = os.getuid()
    for process in Path("/proc").iterdir():
        if not process.name.isdecimal():
            continue
        try:
            if process.stat().st_uid != uid:
                continue
            args = (process / "cmdline").read_bytes().split(b"\0")
            for arg in args:
                if (arg.endswith((b"/bridge/server.py", b"/bridge/supervise.py", b"/bridge/run-supervised.sh"))
                        or arg in (b"bridge/server.py", b"bridge/supervise.py", b"bridge/run-supervised.sh")):
                    return True
                if arg in (b"server.py", b"supervise.py", b"run-supervised.sh") and (process / "cwd").resolve().name == "bridge":
                    return True
        except (FileNotFoundError, ProcessLookupError, PermissionError):
            continue
    return False


def bridge_listening(port):
    # Loopback only; no authentication attempt and no inference of identity.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(1)
        return sock.connect_ex(("127.0.0.1", port)) == 0


def bridge_command(args):
    if args.bridge_repo is None:
        if args.bridge_windows_core or args.bridge_approvals or args.bridge_terminal_view or args.bridge_activity_events:
            raise PreflightError("Specify --bridge-repo with bridge options")
        return None
    if sys.platform != "linux" or os.geteuid() == 0:
        raise PreflightError("Run the optional bridge from its existing non-root Linux/WSL owner")
    repo = args.bridge_repo
    if not repo.is_absolute() or not (repo / "bridge/run-supervised.sh").is_file() or not (repo / "bridge/supervise.py").is_file() or not (repo / "bridge/server.py").is_file():
        raise PreflightError("Bridge checkout path is missing or incomplete. Specify the absolute path to the existing reviewed mobile checkout.")
    if not 1024 <= args.bridge_port <= 65535:
        raise PreflightError("Invalid bridge port")
    command = ["/bin/bash", str(repo / "bridge/run-supervised.sh"), "--home", str(args.home),
               "--port", str(args.bridge_port)]
    for enabled, flag in [(args.bridge_windows_core, "--windows-core"),
                          (args.bridge_approvals, "--enable-approvals"),
                          (args.bridge_terminal_view, "--enable-terminal-view"),
                          (args.bridge_activity_events, "--enable-activity-events")]:
        if enabled:
            command.append(flag)
    return command


def check_bridge_idle(port):
    if bridge_running() or bridge_listening(port):
        raise sync_linear.SyncError("A bridge or loopback listener already exists. Leave it running and reconcile its owner first.")


def record_bridge_observation(directory, port, request_id):
    """Explicit status check only; bounded metadata, no credentials or identity proof."""
    if (not isinstance(request_id, str) or not re.fullmatch(r"[A-Za-z0-9-]{1,64}", request_id)
            or type(port) is not int or not 1024 <= port <= 65535):
        raise PreflightError("Invalid diagnostic request")

    def observe(fn):
        try:
            return bool(fn())
        except OSError:
            return None

    observation = {"version": 1, "requestId": request_id,
                   "observedAt": sync_linear.iso(sync_linear.utc_now()),
                   "listener": observe(lambda: bridge_listening(port)),
                   "process": observe(bridge_running)}
    sync_linear.atomic_write(directory / BRIDGE_HEALTH_FILE, observation)
    return observation


def start_bridge(command):
    # Visible console, explicit reviewed shell script, no shell interpolation.
    # Own only this supervisor; keep its output visible and separate its signal
    # group so the first Ctrl+C is handled by this console.
    return subprocess.Popen(command, stdin=subprocess.DEVNULL, start_new_session=True)


def stop_bridge(process):
    if process.poll() is None:
        try:
            process.send_signal(signal.SIGINT)
        except ProcessLookupError:
            pass
    try:
        return process.wait(timeout=25) == 0
    except subprocess.TimeoutExpired:
        print("Bridge stop not confirmed. Inspect the existing supervisor; no force-kill attempted.", flush=True)
        return False


def run_services(args, directory, config, command):
    if not sys.stdin.isatty():
        raise sync_linear.SyncError("Use an interactive terminal for hidden key prompts")
    sources = providers(config)
    stop = threading.Event()
    failures = []
    threads = []
    bridge = None
    with ExitStack() as stack:
        # Same OS as previous foreground workers. Existing locks are reused.
        for source in sources:
            stack.enter_context(sync_linear.sync_lock(directory / LOCKS[source]))
            validate_no_recent_worker(directory, source)
            validate_catalog(directory, source, config)
        if command:
            check_bridge_idle(args.bridge_port)
        print("Will start: " + ", ".join(sources) + (", trusted Android bridge" if command else ""), flush=True)
        if command:
            print("Bridge options: " + (", ".join(f for f in command if f.startswith("--enable-")) or "None (read only)"))
        print("Use the same OS as previous provider watchers. Confirm no other watcher or bridge task is scheduled to run.")
        if input("Type START to continue: ").strip() != "START":
            print("Cancelled; no services started.")
            return 0
        keys = {}
        for source in sources:
            key = sync_linear.read_hidden_token(("Read-only Linear API key" if source == "linear" else
                "Fine-grained READ-ONLY GitHub token") + " (hidden): ")
            if not key or any(c.isspace() for c in key) or (source == "github" and not key.startswith("github_pat_")):
                raise sync_linear.SyncError("Invalid dedicated credential entry")
            keys[source] = key
        if not poll.scope_matches(directory, config):
            raise sync_linear.SyncError("Integration scope changed; restart the console")
        if command:
            check_bridge_idle(args.bridge_port)
        control = stack.enter_context(control_run(args.home))
        def worker(source, fetch):
            try:
                poll.watch(directory, source, config, fetch, INTERVALS[source],
                           sleep=stop.wait, stop_requested=stop.is_set)
                if not stop.is_set():
                    print(source + " scope changed or poll ended; stopping console.", flush=True)
                    failures.append(source)
            except Exception:
                print(source + " stopped unexpectedly; inspect local status.", flush=True)
                failures.append(source)
            finally:
                stop.set()

        def request_stop(*_):
            stop.set()

        old_int = signal.signal(signal.SIGINT, request_stop)
        old_term = signal.signal(signal.SIGTERM, request_stop)
        try:
            if command and not stop.is_set():
                bridge = start_bridge(command)
            for source in sources:
                if stop.is_set():
                    break
                thread = threading.Thread(target=worker, args=(source, fetch_for(source, keys.pop(source), config, stop)))
                thread.start()
                threads.append(thread)
            print("Services requested. Check each fresh dashboard status and Android connection.", flush=True)
            print("Before stopping: finish agent work and resolve pending permission/owner requests in their terminals.", flush=True)
            print("Press Ctrl+C here to stop only services started by this console. Leave agent terminals open.", flush=True)
            if control is not None:
                print("Alternatively use services.py --home <same-app-home> stop in a visible WSL terminal.", flush=True)
            previous = None
            while not stop.wait(2):
                if stop_requested(control):
                    print("Local owner stop requested.", flush=True)
                    stop.set()
                    break
                labels = service_labels(directory, config, args.bridge_port if command else None)
                if labels != previous:
                    print(" | ".join(labels), flush=True)
                    previous = labels
                if bridge is not None and bridge.poll() is not None:
                    print("Bridge supervisor exited; stopping owned workers.", flush=True)
                    failures.append("bridge")
                    stop.set()
        finally:
            stop.set()
            print("\nStopping owned services; waiting for in-flight work.", flush=True)
            if bridge is not None:
                if not stop_bridge(bridge):
                    failures.append("bridge")
            for thread in threads:
                thread.join()
            signal.signal(signal.SIGINT, old_int)
            signal.signal(signal.SIGTERM, old_term)
            print_summary(directory, config, args.bridge_port if command else None)
            for source in sources[:len(threads)]:
                if status_label(directory, source, config) != "Stopped (last reported)":
                    failures.append(source)
            if command and (bridge_running() or bridge_listening(args.bridge_port)):
                failures.append("bridge")
            if failures:
                print("Needs attention: " + ", ".join(sorted(set(failures))))
            else:
                print("Owned services stopped. Agent terminals and desktop were not changed.")
        result = 1 if failures else 0
        # Report the exact generation's result after releasing all locks.
        # If the local result cannot be written, the stop shortcut must not
        # infer success from a missing process or a stale heartbeat.
        stack.close()
        complete_control(control, not result)
        return result


def service_labels(directory, config, port=None, observation=None):
    labels = [name + ": " + status_label(directory, source, config) for source, name in (("linear", "Linear"), ("github", "GitHub"))]
    if port is not None:
        listener = bridge_listening(port) if observation is None else observation["listener"]
        process = bridge_running() if observation is None else observation["process"]
        labels.append("Android bridge: " + ("Loopback listening (verify authenticated phone connection)" if listener is True else
              "No loopback listener observed" if listener is False else "Loopback check unavailable") +
              ("; same-user bridge process present" if process is True else "; process check unavailable" if process is None else ""))
    return labels


def print_summary(directory, config, port=None, observation=None):
    for label in service_labels(directory, config, port, observation):
        print(label)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--home", required=True, type=Path, help="Existing absolute app home")
    p.add_argument("--bridge-repo", type=Path, help="Optional existing trusted mobile checkout (Linux/WSL only)")
    p.add_argument("--bridge-port", type=int, default=18765)
    p.add_argument("--bridge-windows-core", action="store_true")
    p.add_argument("--bridge-approvals", action="store_true")
    p.add_argument("--bridge-terminal-view", action="store_true")
    p.add_argument("--bridge-activity-events", action="store_true")
    p.add_argument("--hold-console", action="store_true", help="Keep interactive result visible until Enter (desktop service terminal)")
    p.add_argument("--diagnostic-id", help="Optional matching local status observation request; no service changes")
    p.add_argument("action", choices=("status", "start", "stop"))
    args = p.parse_args()
    try:
        if args.hold_console and not local_control_supported():
            raise PreflightError("Desktop service controls require the existing non-root Linux/WSL owner.")
        if not args.home.is_absolute() or not args.home.is_dir():
            raise PreflightError("Use the existing absolute Herdr app home")
        if args.diagnostic_id is not None and (args.action != "status" or args.bridge_repo is None or
                not re.fullmatch(r"[A-Za-z0-9-]{1,64}", args.diagnostic_id)):
            raise PreflightError("Diagnostic observations require status and an existing bridge checkout")
        if args.action == "stop":
            if args.bridge_repo or args.bridge_port != 18765 or args.bridge_windows_core or args.bridge_approvals or args.bridge_terminal_view or args.bridge_activity_events:
                raise PreflightError("Stop needs only the same --home. It stops the services owned by that console.")
            return stop_console(args.home)
        directory = args.home / "data/engineering-ops"
        config = poll.load_scope(directory)
        command = bridge_command(args)
        if args.action == "status":
            observation = record_bridge_observation(directory, args.bridge_port, args.diagnostic_id) if args.diagnostic_id else None
            print_summary(directory, config, args.bridge_port if command else None, observation)
            return 0
        return run_services(args, directory, config, command)
    except KeyboardInterrupt:
        print("\nCancelled.")
        return 2 if args.action == "stop" else 0
    except (OSError, ValueError, ConfigError, sync_linear.SyncError, TypeError, KeyError) as exc:
        print(str(exc) if isinstance(exc, (PreflightError, ConfigError, sync_linear.SyncError)) else
              "Service preflight or operation failed. Check paths, configuration and existing processes.", file=sys.stderr)
        return 1


def console_entry():
    code = main()
    if "--hold-console" in sys.argv[1:] and sys.stdin.isatty():
        try:
            input("Service console finished. Press Enter to close: ")
        except (EOFError, KeyboardInterrupt):
            print()
    return code


if __name__ == "__main__":
    sys.exit(console_entry())
