"""Keep the Herdr gallery bundle identical to the installed layout and mod sources."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
ENTRY = ROOT / "engineering-ops"


class GalleryBundleTests(unittest.TestCase):
    def test_gallery_files_match_installed_mods(self):
        for name in ("engineering-ops", "engineering-ops-agents"):
            source = ROOT / "mods" / name
            bundled = ENTRY / "mods" / name
            expected = sorted(p.relative_to(source) for p in source.rglob("*") if p.is_file())
            actual = sorted(p.relative_to(bundled) for p in bundled.rglob("*") if p.is_file())
            self.assertEqual(actual, expected)
            for path in expected:
                self.assertEqual((source / path).read_bytes(), (bundled / path).read_bytes())

    def test_gallery_entry_assets(self):
        self.assertTrue((ENTRY / "RECIPE.md").read_text(encoding="utf-8").startswith("# Engineering Ops"))
        self.assertEqual((ENTRY / "preview.png").read_bytes()[:8], b"\x89PNG\r\n\x1a\n")
        layout = Path("layouts/engineering-ops.json")
        self.assertEqual((ENTRY / layout).read_bytes(), (ROOT / layout).read_bytes())
        self.assertFalse((ENTRY / "keys.json").exists())
