import datetime as dt
import json
import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'scripts'))
import portable_poll as p
from sync_linear import SyncError, atomic_write, iso, utc_now


class PollTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.directory = pathlib.Path(self.tmp.name)
        self.config = {'version': 1, 'linear': {'team': 'ENG', 'projects': ['Project Atlas', 'Project Horizon']},
                       'github': {'repository': 'example-org/atlas-demo', 'project': 'Project Atlas'}}
        self.other = {**self.config, 'linear': {'team': 'ENG', 'projects': ['Project Horizon']}, 'github': None}
        atomic_write(self.directory / 'integration-config.json', self.config)

    def data(self, source):
        return {'source': source, 'scope': self.config, 'results': []}

    def read(self, name):
        return json.loads((self.directory / name).read_text())

    def test_scope_bound_request_and_expiry(self):
        now = utc_now()
        req = {'version': 1, 'id': 'request-1', 'createdAt': iso(now), 'scope': self.config}
        atomic_write(self.directory / p.REQUEST, req)
        self.assertEqual(p.read_request(self.directory, self.config, now), 'request-1')
        self.assertIsNone(p.read_request(self.directory, self.other, now))
        self.assertIsNone(p.read_request(self.directory, self.config, now + dt.timedelta(minutes=4)))
        atomic_write(self.directory / p.REQUEST, dict(req, url='https://example.com'))
        self.assertIsNone(p.read_request(self.directory, self.config))

    def test_both_sources_acknowledge_refresh_and_stop_on_scope_change(self):
        for source in ('linear', 'github'):
            with self.subTest(source=source):
                atomic_write(self.directory / 'integration-config.json', self.config)
                (self.directory / p.REQUEST).unlink(missing_ok=True)
                calls = []
                elapsed = [0]
                def fetch():
                    calls.append(elapsed[0])
                    return self.data(source)
                def sleep(_):
                    elapsed[0] += 1
                    if elapsed[0] == 2:
                        atomic_write(self.directory / p.REQUEST,
                            {'version': 1, 'id': 'req-2', 'scope': self.config, 'createdAt': iso(utc_now())})
                    if elapsed[0] == 11:
                        status = self.read(p.FILES[source][1])
                        self.assertEqual(status['requestId'], 'req-2')
                        self.assertEqual(status['phase'], 'idle')
                        self.assertEqual(status['lastSuccessAt'], self.read(p.FILES[source][0])['fetchedAt'])
                    if elapsed[0] == 15:
                        atomic_write(self.directory / 'integration-config.json', self.other)
                p.watch(self.directory, source, self.config, fetch, 120, sleep, lambda: elapsed[0])
                self.assertEqual(calls, [0, 10])
                self.assertEqual(self.read(p.FILES[source][1])['phase'], 'stopped')
                self.assertEqual(self.read(p.FILES[source][1])['scope'], self.config)
        self.assertFalse((self.directory / 'sync-request.json').exists())
        self.assertFalse((self.directory / 'board.json').exists())
        self.assertFalse((self.directory / 'github.json').exists())

    def test_scope_change_while_fetching_does_not_publish(self):
        name = p.FILES['linear'][0]
        atomic_write(self.directory / name, {'old': True})
        def fetch():
            atomic_write(self.directory / 'integration-config.json', self.other)
            return self.data('linear')
        with self.assertRaises(SyncError):
            p.refresh(self.directory, 'linear', self.config, fetch)
        self.assertEqual(self.read(name), {'old': True})

    def test_wrong_source_or_scope_cannot_publish(self):
        with self.assertRaises(SyncError):
            p.refresh(self.directory, 'linear', self.config, lambda: self.data('github'))
        with self.assertRaises(SyncError):
            p.refresh(self.directory, 'linear', self.config, lambda: {'source':'linear','scope':self.other})
        self.assertFalse((self.directory / p.FILES['linear'][0]).exists())

    def test_failed_poll_retains_cache_and_other_status(self):
        atomic_write(self.directory / p.FILES['github'][0], {'old': True})
        atomic_write(self.directory / p.FILES['linear'][1], {'untouched': True})
        def fail():
            raise SyncError('GitHub HTTP 403; verify scope')
        def sleep(_):
            self.assertEqual(self.read(p.FILES['github'][1])['phase'], 'error')
            atomic_write(self.directory / 'integration-config.json', self.other)
        p.watch(self.directory, 'github', self.config, fail, 180, sleep, lambda: 0)
        self.assertEqual(self.read(p.FILES['github'][0]), {'old': True})
        self.assertEqual(self.read(p.FILES['linear'][1]), {'untouched': True})

    def test_missing_config_does_not_fetch(self):
        (self.directory / 'integration-config.json').unlink()
        with self.assertRaises(SyncError):
            p.refresh(self.directory, 'linear', self.config, lambda: self.fail('unexpected fetch'))

if __name__ == '__main__':
    unittest.main()
