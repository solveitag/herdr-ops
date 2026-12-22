"""Isolated installer regression tests; never touch the user's Herdr home."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
SUFFIX = '-v' + VERSION.replace('.', '-')


class InstallTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.home = Path(self.temp.name)
        (self.home / 'AGENTS.md').write_text('Fabricated test app home', encoding='utf-8')
        shipped = self.home / 'mods/sheet-tabs'
        shipped.mkdir(parents=True)
        (shipped / 'mod.json').write_text('{}', encoding='utf-8')

    def install(self, *args):
        return subprocess.run([sys.executable, str(ROOT/'scripts/install.py'), '--home', str(self.home), *args],
                              capture_output=True, text=True, timeout=15)

    def files(self):
        return {p.relative_to(self.home).as_posix(): p.read_bytes()
                for p in self.home.rglob('*') if p.is_file()}

    def test_dry_run_and_install_side_by_side_keep_previous_files(self):
        older = self.home / 'layouts/engineering-ops.json'
        older.parent.mkdir()
        older.write_text('older layout', encoding='utf-8')
        old_mod = self.home / 'mods/engineering-ops'
        old_mod.mkdir()
        (old_mod / 'main.js').write_text('older mod', encoding='utf-8')
        before = self.files()
        self.assertEqual(self.install('--side-by-side', '--dry-run').returncode, 0)
        self.assertEqual(self.files(), before)
        self.assertNotEqual(self.install().returncode, 0)
        self.assertEqual(self.files(), before)
        result = self.install('--side-by-side')
        self.assertEqual(result.returncode, 0, result.stderr)
        after = self.files()
        self.assertEqual({k: after[k] for k in before}, before)
        board = 'engineering-ops' + SUFFIX
        rail = 'engineering-ops-agents' + SUFFIX
        self.assertEqual(len(set(after)-set(before)), 7)
        layout = json.loads(after[f'layouts/{board}.json'])
        self.assertIn(f'"mod": "{board}"', json.dumps(layout))
        self.assertIn(f'"mod": "{rail}"', json.dumps(layout))
        for name in ('engineering-ops', 'engineering-ops-agents'):
            for filename in ('main.js', 'model.js', 'mod.json'):
                self.assertEqual(after[f'mods/{name+SUFFIX}/{filename}'], (ROOT/'mods'/name/filename).read_bytes())
        self.assertEqual(self.install('--side-by-side').returncode, 0)
        self.assertEqual(self.files(), after)

    def test_partial_collision_refuses_all_writes(self):
        collision = self.home / 'mods' / ('engineering-ops-agents' + SUFFIX) / 'main.js'
        collision.parent.mkdir(parents=True)
        collision.write_text('different content', encoding='utf-8')
        before = self.files()
        result = self.install('--side-by-side')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.files(), before)

    def test_fresh_default_install_keeps_gallery_names(self):
        result = self.install()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.home/'layouts/engineering-ops.json').read_bytes(),
                         (ROOT/'layouts/engineering-ops.json').read_bytes())
