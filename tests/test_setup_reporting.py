import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from setup_reporting import prepare


class SetupReportingTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.parent = Path(self.temp.name)
        self.workspace = self.parent / "disposable"
        self.workspace.mkdir()
        self.out = self.parent / "review"
        self.out.mkdir()

    def prepare(self, agents=("codex", "claude-code"), parent=None):
        return prepare(self.workspace, agents, executable="/usr/bin/python3",
                       hook="/review/assignment_hook.py", output_parent=parent or self.out)

    def test_review_only_preserves_settings_and_creates_both_candidates(self):
        folder = self.workspace / ".claude"
        folder.mkdir()
        path = folder / "settings.local.json"
        original = '{"permissions":{"deny":["Example"]}}'
        path.write_text(original, encoding="utf-8")
        output, inputs = self.prepare()
        self.assertEqual(inputs, [("codex", False), ("claude-code", True)])
        self.assertEqual(path.read_text(encoding="utf-8"), original)
        self.assertFalse((self.workspace / ".codex").exists())
        self.assertEqual({p.name for p in output.iterdir()}, {"codex.json", "claude-code.json"})
        data = json.loads((output / "claude-code.json").read_text(encoding="utf-8"))
        self.assertEqual(data["permissions"], {"deny": ["Example"]})
        self.assertIn("UserPromptSubmit", data["hooks"])
        next_output, _ = self.prepare()
        self.assertNotEqual(output, next_output)

    def test_malformed_second_config_prevents_any_candidate(self):
        folder = self.workspace / ".claude"
        folder.mkdir()
        (folder / "settings.local.json").write_text('{"hooks":[]}', encoding="utf-8")
        with self.assertRaises(ValueError):
            self.prepare()
        self.assertEqual(list(self.out.iterdir()), [])

    def test_reject_output_inside_project_and_duplicate_agent(self):
        with self.assertRaises(ValueError):
            self.prepare(parent=self.workspace)
        with self.assertRaises(ValueError):
            self.prepare(("codex", "codex"))

    def test_symlink_config_is_not_followed(self):
        folder = self.workspace / ".codex"
        folder.mkdir()
        external = self.parent / "other.json"
        external.write_text("{}", encoding="utf-8")
        try:
            (folder / "hooks.json").symlink_to(external)
        except OSError:
            self.skipTest("Symlinks unavailable")
        with self.assertRaises(ValueError):
            self.prepare()
        self.assertEqual(list(self.out.iterdir()), [])
