import json
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from integration_config import ConfigError, parse_integration_config


class IntegrationConfigTests(unittest.TestCase):
    def test_shared_contract_cases(self):
        cases = json.loads((ROOT / 'tests/fixtures/integration-config-cases.json').read_text())
        for case in cases:
            with self.subTest(case=case['name']):
                raw = case['raw']
                if case['valid']:
                    self.assertEqual(parse_integration_config(raw),
                                     None if raw is None else json.loads(raw))
                else:
                    with self.assertRaisesRegex(ConfigError, '^Invalid integration configuration$'):
                        parse_integration_config(raw)

    def test_size_and_example(self):
        with self.assertRaises(ConfigError):
            parse_integration_config(' ' * 16385)
        sample = (ROOT / 'examples/integration-config.example.json').read_text()
        self.assertIsNone(parse_integration_config(sample)['github'])
