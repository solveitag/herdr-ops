import argparse
import datetime as dt
import json
import pathlib
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch, Mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
import services as s
import portable_poll as p
from sync_linear import SyncError, atomic_write, iso, utc_now, sync_lock


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home = pathlib.Path(self.tmp.name)
        self.control_parent = self.home / "local-runtime"
        self.control_parent.mkdir(mode=0o700)
        control = patch.object(s, "control_parent", return_value=self.control_parent)
        control.start()
        self.addCleanup(control.stop)
        self.directory = self.home / "data/engineering-ops"
        self.config = {"version": 1, "linear": {"team": "ENG", "projects": ["Example"]},
                       "github": {"repository": "example-org/atlas-demo", "project": "Example"}}
        atomic_write(self.directory / "integration-config.json", self.config)
        atomic_write(self.directory / s.linear.CATALOG, {"source": "linear"})
        atomic_write(self.directory / s.github.CATALOG,
                     {"source": "github", "repository": "example-org/atlas-demo"})

    def args(self, **kw):
        return argparse.Namespace(**dict(dict(home=self.home, bridge_repo=None, bridge_port=18765,
            bridge_windows_core=False, bridge_approvals=False, bridge_terminal_view=False, bridge_activity_events=False), **kw))

    def test_status_distinguishes_acknowledged_current_cache_error_and_stopped(self):
        self.assertIn("Unknown", s.status_label(self.directory, "linear", self.config))
        now = iso(utc_now())
        p.status(self.directory, "linear", self.config, "idle", now)
        self.assertIn("Unknown", s.status_label(self.directory, "linear", self.config))
        atomic_write(self.directory / p.FILES["linear"][0], {"source": "linear", "scope": self.config, "fetchedAt": now})
        self.assertEqual(s.status_label(self.directory, "linear", self.config), "Current")
        p.status(self.directory, "linear", self.config, "error", now)
        self.assertIn("error", s.status_label(self.directory, "linear", self.config))
        p.status(self.directory, "linear", self.config, "stopped", now)
        self.assertEqual(s.status_label(self.directory, "linear", self.config), "Stopped (last reported)")

    def test_stale_and_other_scope_and_optional_github(self):
        stamp = iso(utc_now() - dt.timedelta(minutes=10))
        atomic_write(self.directory / p.FILES["github"][1], {"version": 1, "phase": "syncing",
                      "updatedAt": stamp, "scope": self.config})
        self.assertIn("stale heartbeat", s.status_label(self.directory, "github", self.config))
        other = {**self.config, "linear": {"team": "OTHER", "projects": ["Example"]}}
        self.assertIn("mismatch", s.status_label(self.directory, "github", other))
        self.assertEqual(s.status_label(self.directory, "github", {**self.config, "github": None}), "Not configured")

    def test_recent_heartbeat_prevents_start_even_with_different_scope(self):
        p.status(self.directory, "github", self.config, "syncing")
        with self.assertRaisesRegex(SyncError, "recently reported"):
            s.validate_no_recent_worker(self.directory, "github")

    def test_existing_lock_prevents_start_before_prompts(self):
        with sync_lock(self.directory / s.LOCKS["github"]), patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input") as confirm:
            with self.assertRaises(SyncError):
                s.run_services(self.args(), self.directory, self.config, None)
            confirm.assert_not_called()
        with sync_lock(self.directory / s.LOCKS["linear"]):
            pass  # first lock released even when acquisition of the second failed

    def test_cancel_before_credentials_and_no_agent_actions(self):
        with patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input", return_value="NO"), patch.object(s.sync_linear, "read_hidden_token") as prompt, patch.object(s.subprocess, "Popen") as spawn:
            self.assertEqual(s.run_services(self.args(), self.directory, self.config, None), 0)
            prompt.assert_not_called()
            spawn.assert_not_called()

    def test_cancellation_stops_before_next_page(self):
        stop = threading.Event()
        mock = Mock(return_value="example")
        f = s.guarded(stop, mock)
        self.assertEqual(f(1), "example")
        stop.set()
        with self.assertRaises(SyncError):
            f(2)
        mock.assert_called_once_with(1)

    def test_watch_graceful_stop_preserves_cache_and_stopped_status(self):
        stop = threading.Event()
        def fetch():
            return {"source": "linear", "scope": self.config, "issues": []}
        def sleep(_):
            stop.set()
        p.watch(self.directory, "linear", self.config, fetch, 120, sleep=sleep, stop_requested=stop.is_set)
        self.assertEqual(s.status_label(self.directory, "linear", self.config), "Stopped (last reported)")
        self.assertTrue((self.directory / p.FILES["linear"][0]).is_file())

    def test_bridge_requires_explicit_existing_repo_and_only_passes_selected_options(self):
        with self.assertRaises(ValueError):
            s.bridge_command(self.args(bridge_approvals=True))
        repo = self.home / "synthetic-mobile"
        (repo / "bridge").mkdir(parents=True)
        for name in ("run-supervised.sh", "supervise.py", "server.py"):
            (repo / "bridge" / name).touch()
        with patch.object(s.sys, "platform", "linux"), patch.object(s.os, "geteuid", return_value=1000, create=True):
            command = s.bridge_command(self.args(bridge_repo=repo, bridge_windows_core=True,
                bridge_terminal_view=True, bridge_activity_events=True))
        self.assertEqual(command, ["/bin/bash", str(repo / "bridge/run-supervised.sh"),
            "--home", str(self.home), "--port", "18765", "--windows-core",
            "--enable-terminal-view", "--enable-activity-events"])

    def test_diagnostic_bridge_path_is_fixed_and_does_not_echo_local_path(self):
        args = self.args(bridge_repo=self.home / "private-local-checkout")
        with patch.object(s.sys, "platform", "linux"), patch.object(s.os, "geteuid", return_value=1000, create=True):
            with self.assertRaisesRegex(s.PreflightError, "Bridge checkout path is missing or incomplete") as err:
                s.bridge_command(args)
        self.assertNotIn("private-local-checkout", str(err.exception))

    @unittest.skipUnless(s.local_control_supported(), "Requires non-root Linux file lock")
    def test_control_scope_lock_and_generation(self):
        with s.control_run(self.home) as control:
            directory, run = control
            self.assertTrue(s.lock_held(directory))
            self.assertEqual(s.active_run(directory), run)
            self.assertFalse(s.stop_requested(control))
            with self.assertRaises(s.PreflightError):
                with s.control_run(self.home):
                    pass
            with s.control_run(self.home / "other") as other:
                self.assertNotEqual(directory, other[0])
                self.assertFalse(s.stop_requested(other))
                atomic_write(directory / "request.json", {"run": run})
                self.assertTrue(s.stop_requested(control))
                self.assertFalse(s.stop_requested(other))
        self.assertFalse(s.lock_held(directory))
        with s.control_run(self.home) as new:
            self.assertNotEqual(run, new[1])
            self.assertFalse(s.stop_requested(new))
            atomic_write(directory / "request.json", {"run": new[1], "extra": True})
            self.assertFalse(s.stop_requested(new))
            (directory / "request.json").write_text("malformed")
            self.assertFalse(s.stop_requested(new))

    @unittest.skipUnless(s.local_control_supported(), "Requires non-root Linux file lock")
    def test_control_rejects_insecure_directory_and_symlink(self):
        root = self.control_parent / ("herdr-ops-stop-v1-" + str(s.os.getuid()))
        root.mkdir(mode=0o700)
        root.chmod(0o755)
        with self.assertRaises(s.PreflightError):
            s.control_directory(self.home, create=True)
        root.rmdir()
        root.symlink_to(self.home, target_is_directory=True)
        with self.assertRaises(s.PreflightError):
            s.control_directory(self.home, create=True)

    @unittest.skipUnless(s.local_control_supported(), "Requires non-root Linux file lock")
    def test_stop_cancel_no_console_and_stale_generation_fail_closed(self):
        with patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input", return_value="STOP"):
            with self.assertRaisesRegex(s.PreflightError, "No matching"):
                s.stop_console(self.home)
        with s.control_run(self.home) as (directory, run):
            with patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input", return_value="NO"):
                self.assertEqual(s.stop_console(self.home), 2)
            self.assertFalse((directory / "request.json").exists())
            def changed(_):
                atomic_write(directory / "active.json", {"run": "f" * 32 if run != "f" * 32 else "e" * 32})
                return "STOP"
            with patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input", side_effect=changed):
                with self.assertRaisesRegex(s.PreflightError, "changed"):
                    s.stop_console(self.home)
            self.assertFalse((directory / "request.json").exists())
        with patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input", return_value="STOP"):
            with self.assertRaisesRegex(s.PreflightError, "No matching"):
                s.stop_console(self.home)

    @unittest.skipUnless(s.local_control_supported(), "Requires non-root Linux file lock")
    def test_stop_request_waits_for_workers_and_lock_release(self):
        ready = threading.Event()
        outcomes = []
        errors = []
        def watch(directory, source, config, fetch, interval, sleep, stop_requested):
            ready.set()
            sleep(8)
            self.assertTrue(stop_requested())
            p.status(directory, source, config, "stopped")
        def client():
            try:
                if not ready.wait(4):
                    raise AssertionError("Workers not started")
                directory = s.control_directory(self.home)
                run = s.active_run(directory)
                atomic_write(directory / "request.json", {"run": run})
                for _ in range(80):
                    try:
                        result = s.read_object(directory / "result.json", 256)
                        if result.get("run") == run:
                            outcomes.append(result["stopped"])
                            break
                    except FileNotFoundError:
                        pass
                    time.sleep(.1)
                for source in ("linear", "github"):
                    with sync_lock(self.directory / s.LOCKS[source]):
                        self.assertEqual(s.status_label(self.directory, source, self.config), "Stopped (last reported)")
                self.assertFalse(s.lock_held(directory))
            except Exception as err:
                errors.append(err)
        thread = threading.Thread(target=client)
        thread.start()
        with patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input", return_value="START"), patch.object(s.sync_linear, "read_hidden_token", side_effect=["fictional-linear", "github_pat_fictional"]), patch.object(s, "fetch_for", return_value=lambda: {}), patch.object(s.poll, "watch", side_effect=watch):
            self.assertEqual(s.run_services(self.args(), self.directory, self.config, None), 0)
        thread.join(10)
        self.assertFalse(thread.is_alive())
        self.assertEqual(errors, [])
        self.assertEqual(outcomes, [True])

    @unittest.skipUnless(s.local_control_supported(), "Requires non-root Linux file lock")
    def test_stop_client_success_and_unconfirmed_exit(self):
        for clean, expected in ((True, 0), (False, 1)):
            errors = []
            ready = threading.Event()
            def server():
                try:
                    with s.control_run(self.home) as control:
                        ready.set()
                        for _ in range(100):
                            if s.stop_requested(control):
                                break
                            time.sleep(.02)
                        else:
                            raise AssertionError("Stop request missing")
                    s.complete_control(control, clean)
                except Exception as err:
                    errors.append(err)
            thread = threading.Thread(target=server)
            thread.start()
            self.assertTrue(ready.wait(3))
            with patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input", return_value="STOP"):
                self.assertEqual(s.stop_console(self.home), expected)
            thread.join(4)
            self.assertFalse(thread.is_alive())
            self.assertEqual(errors, [])

    def test_bridge_preflight_and_signal_are_scoped_to_owned_process(self):
        with patch.object(s, "bridge_running", return_value=True):
            with self.assertRaises(SyncError):
                s.check_bridge_idle(18765)
        with patch.object(s, "bridge_running", return_value=False), patch.object(s, "bridge_listening", return_value=True):
            with self.assertRaises(SyncError):
                s.check_bridge_idle(18765)
        child = Mock()
        child.poll.return_value = None
        child.wait.return_value = 0
        self.assertTrue(s.stop_bridge(child))
        child.send_signal.assert_called_once_with(s.signal.SIGINT)
        child.kill.assert_not_called()

    def test_explicit_bridge_receipt_contains_only_reduced_observations(self):
        with patch.object(s, "bridge_running", return_value=True) as process, \
                patch.object(s, "bridge_listening", return_value=False) as listener:
            result = s.record_bridge_observation(self.directory, 18765, "example-request")
            listener.assert_called_once_with(18765)
            process.assert_called_once_with()
        receipt = json.loads((self.directory / s.BRIDGE_HEALTH_FILE).read_text())
        self.assertEqual(receipt, result)
        self.assertEqual(set(receipt), {"version", "requestId", "observedAt", "listener", "process"})
        self.assertIs(receipt["listener"], False)
        self.assertIs(receipt["process"], True)
        with patch.object(s, "bridge_running", side_effect=OSError("fabricated-private-path")), \
                patch.object(s, "bridge_listening", side_effect=OSError("fabricated-private-error")):
            result = s.record_bridge_observation(self.directory, 18765, "new-request")
        self.assertIsNone(result["listener"])
        self.assertIsNone(result["process"])
        self.assertNotIn("fabricated-private", json.dumps(result))
        with self.assertRaises(s.PreflightError):
            s.record_bridge_observation(self.directory, 18765, "../invalid")
        self.assertEqual(json.loads((self.directory / s.BRIDGE_HEALTH_FILE).read_text()), result)

    def test_diagnostic_flag_is_rejected_for_start_stop_and_desktop_only_status(self):
        for action in ("start", "stop", "status"):
            with self.subTest(action=action), patch.object(sys, "argv", ["services.py", "--home", str(self.home),
                    "--diagnostic-id", "example", action]), patch.object(s, "run_services") as start, \
                    patch.object(s, "stop_console") as stop, patch.object(s, "record_bridge_observation") as record:
                self.assertEqual(s.main(), 1)
                start.assert_not_called()
                stop.assert_not_called()
                record.assert_not_called()

    def test_diagnostic_status_records_without_service_lifecycle_changes(self):
        args = ["services.py", "--home", str(self.home), "--bridge-repo", str(self.home),
                "--diagnostic-id", "example-request", "status"]
        with patch.object(sys, "argv", args), patch.object(s, "bridge_command", return_value=["example"]), \
                patch.object(s, "bridge_running", return_value=True), patch.object(s, "bridge_listening", return_value=True), \
                patch.object(s, "run_services") as start, patch.object(s, "stop_console") as stop:
            self.assertEqual(s.main(), 0)
            start.assert_not_called()
            stop.assert_not_called()
        receipt = json.loads((self.directory / s.BRIDGE_HEALTH_FILE).read_text())
        self.assertEqual(receipt["requestId"], "example-request")
        self.assertTrue(receipt["listener"])

    def test_owner_interrupt_stops_owned_workers_and_reports_clean_exit(self):
        started = threading.Barrier(2)
        handlers = {}
        def install(sig, handler):
            old = handlers.get(sig)
            handlers[sig] = handler
            return old
        def watch(directory, source, config, fetch, interval, sleep, stop_requested):
            leader = started.wait(timeout=3)
            if leader == 0:
                handlers[s.signal.SIGINT]()
            sleep(3)
            self.assertTrue(stop_requested())
            p.status(directory, source, config, "stopped")
        with patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input", return_value="START"), patch.object(s.sync_linear, "read_hidden_token", side_effect=["fictional-linear", "github_pat_fictional"]), patch.object(s, "fetch_for", return_value=lambda: {}), patch.object(s.poll, "watch", side_effect=watch), patch.object(s.signal, "signal", side_effect=install):
            result = s.run_services(self.args(), self.directory, self.config, None)
            self.assertEqual(result, 0)
        for source in ("linear", "github"):
            with sync_lock(self.directory / s.LOCKS[source]):
                self.assertEqual(s.status_label(self.directory, source, self.config), "Stopped (last reported)")

    def test_provider_console_gracefully_stops_both_with_mock_network(self):
        started = threading.Barrier(2)
        def watch(directory, source, config, fetch, interval, sleep, stop_requested):
            started.wait(timeout=3)
            fetch()
            # An actual scope change is not eligible for automatic recovery.
            atomic_write(directory / "integration-config.json", {**config,
                "linear": {"team": "OTHER", "projects": ["Example"]}})
            p.status(directory, source, config, "stopped")
        mock_fetch = Mock(return_value={})
        with patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input", return_value="START"), patch.object(s.sync_linear, "read_hidden_token", side_effect=["fictional-linear", "github_pat_fictional"]), patch.object(s, "fetch_for", return_value=mock_fetch), patch.object(s.poll, "watch", side_effect=watch), patch.object(s.subprocess, "Popen") as spawn:
            result = s.run_services(self.args(), self.directory, self.config, None)
            self.assertEqual(result, 1)  # changed scope requires owner review
            spawn.assert_not_called()
        self.assertEqual(mock_fetch.call_count, 2)
        for source in ("linear", "github"):
            with sync_lock(self.directory / s.LOCKS[source]):
                self.assertEqual(s.read_status(self.directory, source)["phase"], "stopped")

    def test_provider_recovers_its_own_failure_and_respects_stop(self):
        stop = threading.Event()
        failures = []
        calls = []
        def watch(directory, source, config, fetch, interval, sleep, stop_requested):
            calls.append(source)
            if len(calls) == 1:
                raise RuntimeError("fictional private exception")
            stop.set()
            p.status(directory, source, config, "stopped")
        # Use a fake immediate retry wait without tripping the shared stop event.
        with patch.object(s.poll, "watch", side_effect=watch), patch.object(stop, "wait", return_value=False) as wait:
            s.supervise_provider(self.directory, "linear", self.config, Mock(), stop, failures)
        self.assertEqual(calls, ["linear", "linear"])
        wait.assert_called_once_with(s.RECOVERY_INITIAL)
        self.assertEqual(failures, [])
        self.assertEqual(s.read_status(self.directory, "linear")["phase"], "stopped")
        self.assertFalse((self.directory / p.FILES["github"][1]).exists())

    def test_owner_stop_during_provider_retry_wait_prevents_relaunch(self):
        stop = threading.Event()
        failures = []
        def wait(_):
            stop.set()
            return True
        with patch.object(s.poll, "watch", side_effect=RuntimeError("fictional")) as watch, \
                patch.object(stop, "wait", side_effect=wait):
            s.supervise_provider(self.directory, "linear", self.config, Mock(), stop, failures)
        watch.assert_called_once()
        self.assertEqual(failures, [])
        self.assertEqual(s.read_status(self.directory, "linear")["phase"], "stopped")

    def test_provider_does_not_retry_after_scope_change(self):
        stop = threading.Event()
        failures = []
        def watch(*args, **kwargs):
            atomic_write(self.directory / "integration-config.json", {**self.config,
                "linear": {"team": "OTHER", "projects": ["Example"]}})
        with patch.object(s.poll, "watch", side_effect=watch) as watch, patch.object(stop, "wait") as wait:
            s.supervise_provider(self.directory, "linear", self.config, Mock(), stop, failures)
        watch.assert_called_once()
        wait.assert_not_called()
        self.assertTrue(stop.is_set())
        self.assertEqual(failures, ["linear"])

    def test_bridge_supervisor_restarts_only_when_idle_and_after_backoff(self):
        first, second = Mock(), Mock()
        first.poll.side_effect = [None, 1]
        second.poll.return_value = None
        recovery = s.BridgeRecovery(["reviewed-bridge"], 18765)
        with patch.object(s, "check_bridge_idle", side_effect=[None, SyncError("occupied"), None]) as idle, \
                patch.object(s, "start_bridge", side_effect=[first, second]) as start, \
                patch.object(s, "stop_bridge", return_value=True) as stop:
            recovery.tick(100)
            recovery.tick(101)
            recovery.tick(102)
            recovery.tick(103)  # initial backoff
            self.assertEqual(start.call_count, 1)
            recovery.tick(104)  # orphan or other listener found; do not start
            self.assertEqual(start.call_count, 1)
            recovery.tick(107)
            self.assertEqual(start.call_count, 1)
            recovery.tick(108)
            self.assertEqual(start.call_count, 2)
            self.assertEqual(idle.call_count, 3)
            self.assertTrue(recovery.stop())
            stop.assert_called_once_with(second)
        first.send_signal.assert_not_called()
        first.kill.assert_not_called()

    def test_bridge_spawn_failure_does_not_raise_or_stop_providers(self):
        recovery = s.BridgeRecovery(["reviewed-bridge"], 18765)
        with patch.object(s, "check_bridge_idle"), patch.object(s, "start_bridge", side_effect=OSError("fictional")) as start:
            recovery.tick(0)
            recovery.tick(1)
            self.assertEqual(start.call_count, 1)
            recovery.tick(2)
            self.assertEqual(start.call_count, 2)
        self.assertTrue(recovery.stop())

    def test_bridge_status_probe_failure_is_unknown_not_fatal(self):
        with patch.object(s, "bridge_listening", side_effect=OSError("fictional")), \
                patch.object(s, "bridge_running", side_effect=OSError("fictional")):
            labels = s.service_labels(self.directory, self.config, 18765)
        self.assertIn("Loopback check unavailable", labels[-1])
        self.assertIn("process check unavailable", labels[-1])

    def test_tmux_launch_is_explicit_scoped_and_keeps_hidden_prompts_in_console(self):
        repo = self.home / "reviewed checkout"
        args = self.args(bridge_repo=repo, bridge_windows_core=True, bridge_terminal_view=True)
        with patch.object(s, "local_control_supported", return_value=True), \
                patch.object(sys.stdin, "isatty", return_value=True), \
                patch.object(s.shutil, "which", return_value="/fixture/tmux"), \
                patch.dict(s.os.environ, {"TMUX": "fixture"}, clear=True), \
                patch.object(s.subprocess, "run", return_value=Mock(returncode=0)) as run, \
                patch.object(s.sync_linear, "read_hidden_token") as prompt:
            self.assertEqual(s.start_tmux_console(args), 0)
        launch, attach = [call.args[0] for call in run.call_args_list]
        self.assertEqual(launch[:4], ["/fixture/tmux", "new-session", "-d", "-s"])
        self.assertTrue(launch[4].startswith("herdr-ops-services-"))
        self.assertEqual(attach, ["/fixture/tmux", "switch-client", "-t", "=" + launch[4]])
        command = s.shlex.split(launch[-1])
        self.assertIn(str(repo), command)
        self.assertIn("--bridge-terminal-view", command)
        self.assertNotIn("--bridge-approvals", command)
        self.assertNotIn("--tmux", command)
        self.assertIn("--hold-console", command)
        self.assertEqual(command[-1], "start")
        prompt.assert_not_called()

    def test_tmux_existing_session_or_creation_failure_never_attaches_or_kills(self):
        with patch.object(s, "local_control_supported", return_value=True), \
                patch.object(sys.stdin, "isatty", return_value=True), \
                patch.object(s.shutil, "which", return_value="/fixture/tmux"), \
                patch.object(s.subprocess, "run", return_value=Mock(returncode=1)) as run:
            self.assertEqual(s.start_tmux_console(self.args()), 1)
        run.assert_called_once()
        self.assertIn("new-session", run.call_args.args[0])


class VisibleConsoleTests(unittest.TestCase):
    def test_hold_keeps_result_visible_only_on_interactive_request(self):
        with patch.object(s, "main", return_value=1), patch.object(sys, "argv", ["services.py", "--hold-console"]), patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input", return_value="") as prompt:
            self.assertEqual(s.console_entry(), 1)
            prompt.assert_called_once()
        with patch.object(s, "main", return_value=0), patch.object(sys, "argv", ["services.py"]), patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input") as prompt:
            self.assertEqual(s.console_entry(), 0)
            prompt.assert_not_called()
        with patch.object(s, "main", return_value=0), patch.object(sys, "argv", ["services.py", "--hold-console"]), patch.object(sys.stdin, "isatty", return_value=False), patch("builtins.input") as prompt:
            self.assertEqual(s.console_entry(), 0)
            prompt.assert_not_called()
        with patch.object(s, "main", return_value=2), patch.object(sys, "argv", ["services.py", "--hold-console"]), patch.object(sys.stdin, "isatty", return_value=True), patch("builtins.input", side_effect=KeyboardInterrupt):
            self.assertEqual(s.console_entry(), 2)


if __name__ == "__main__":
    unittest.main()
