import importlib.util
from pathlib import Path
import shlex
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("recovery_plan", Path(__file__).resolve().parents[1] / "scripts/recovery_plan.py")
plan = importlib.util.module_from_spec(spec)
spec.loader.exec_module(plan)
SESSION = "12345678-abcd-4abc-8def-123456789abc"


class RecoveryPlanTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.profile = self.root / "Example agent's profile"
        self.profile.mkdir()
        self.checkout = self.root / "Example checkout"
        self.checkout.mkdir()
        self.exe = self.root / "agent"
        self.exe.write_text("not executed")
        self.exe.chmod(0o700)

    def codex_record(self, folder="2026/12/21"):
        d = self.profile / "sessions" / folder
        d.mkdir(parents=True)
        p = d / ("rollout-example-" + SESSION + ".jsonl")
        p.write_text("fictional record, must not read")
        return p

    def make(self, program="codex", mode=None, session=SESSION):
        return plan.recovery_command(program, self.profile, self.exe, session, self.checkout, mode)

    def test_codex_profile_id_and_cwd_quoted(self):
        self.codex_record()
        self.assertEqual(shlex.split(self.make()), ["cd", "--", str(self.checkout), "&&", "env",
            "CODEX_HOME=" + str(self.profile.resolve()), str(self.exe), "resume", SESSION])

    def test_claude_preserves_explicit_plan_mode(self):
        d = self.profile / "projects" / "fictional-folder"
        d.mkdir(parents=True)
        (d / (SESSION + ".jsonl")).touch()
        with self.assertRaises(ValueError):
            self.make("claude")
        self.assertEqual(shlex.split(self.make("claude", "plan"))[-4:],
                         ["--permission-mode", "plan", "--resume", SESSION])

    def test_missing_duplicate_invalid_records_and_permission_mode_fail(self):
        with self.assertRaises(ValueError):
            self.make()
        self.codex_record()
        with self.assertRaises(ValueError):
            self.make(session="../../another")
        with self.assertRaises(ValueError):
            self.make(mode="plan")
        self.codex_record("2026/12/22")
        with self.assertRaises(ValueError):
            self.make()

    def test_missing_executable_or_checkout(self):
        self.codex_record()
        self.exe.unlink()
        with self.assertRaises(ValueError):
            self.make()

    def test_symlink_record_out_of_profile_is_rejected(self):
        if not hasattr(Path, 'symlink_to'):
            self.skipTest("symlinks unsupported")
        p = self.codex_record()
        p.unlink()
        target = self.root / "other.jsonl"
        target.touch()
        try:
            p.symlink_to(target)
        except OSError:
            self.skipTest("symlinks unavailable for this user")
        with self.assertRaises(ValueError):
            self.make()
