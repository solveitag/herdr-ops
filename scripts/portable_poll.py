"""Foreground polling for an explicitly selected integration scope."""
import datetime as dt
import json
import re
import sys
import time

from integration_config import ConfigError, parse_integration_config
from sync_linear import SyncError, atomic_write, iso, utc_now

REQUEST = 'portable-sync-request.json'
FILES = {'linear': ('portable-board.json', 'portable-linear-status.json'),
         'github': ('portable-github.json', 'portable-github-status.json')}


def load_scope(directory):
    with (directory / 'integration-config.json').open('rb') as file:
        raw = file.read(65537)
    if len(raw) > 65536:
        raise ConfigError('Invalid integration configuration')
    config = parse_integration_config(raw.decode('utf-8'))
    if config is None:
        raise ConfigError('Select a Linear team and projects first')
    return config


def scope_matches(directory, config):
    try:
        return load_scope(directory) == config
    except (ConfigError, OSError, ValueError):
        return False


def read_request(directory, config, now=None):
    try:
        with (directory / REQUEST).open('rb') as file:
            raw = file.read(65537)
        if len(raw) > 65536:
            return None
        req = json.loads(raw)
        if (set(req) != {'version', 'scope', 'id', 'createdAt'} or req['version'] != 1
                or parse_integration_config(json.dumps(req['scope'])) != config
                or not isinstance(req['id'], str)
                or not re.fullmatch(r'[a-zA-Z0-9-]{1,64}', req['id'])):
            return None
        stamp = dt.datetime.fromisoformat(req['createdAt'].replace('Z', '+00:00'))
        age = ((now or utc_now()) - stamp).total_seconds()
        return req['id'] if -10 <= age <= 180 else None
    except (OSError, ValueError, TypeError, AttributeError, KeyError):
        return None


def status(directory, source, config, phase, success=None, request=None, message=None):
    atomic_write(directory / FILES[source][1], {'version': 1, 'scope': config,
        'phase': phase, 'updatedAt': iso(utc_now()), 'lastSuccessAt': success,
        'requestId': request, 'message': message})


def refresh(directory, source, config, fetch):
    if not scope_matches(directory, config):
        raise SyncError('Selection changed; stop and restart with the new scope')
    data = fetch()
    if data.get('scope') != config or data.get('source') != source:
        raise SyncError('Returned snapshot does not match configured integration')
    if not scope_matches(directory, config):
        raise SyncError('Selection changed; no snapshot written')
    data['fetchedAt'] = iso(utc_now())
    atomic_write(directory / FILES[source][0], data)
    return data['fetchedAt']


def watch(directory, source, config, fetch, interval=120, sleep=time.sleep, clock=time.monotonic, stop_requested=lambda: False):
    """Only a foreground invocation enters this loop. Scope is fixed for its life."""
    if interval < 60:
        raise SyncError('Minimum interval is 60 seconds')
    phase = 'idle'
    success = request = message = None
    next_sync = next_heartbeat = clock()
    try:
        while not stop_requested() and scope_matches(directory, config):
            now = clock()
            incoming = read_request(directory, config)
            if now >= next_sync or (incoming and incoming != request and now >= next_sync - interval + 10):
                request = incoming or request
                status(directory, source, config, 'syncing', success, request)
                try:
                    success = refresh(directory, source, config, fetch)
                    phase, message = 'idle', None
                except (SyncError, OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
                    if stop_requested():
                        break
                    phase = 'error'
                    message = str(exc)[:200] if isinstance(exc, SyncError) else 'Sync failed; previous cache retained'
                    print(message, file=sys.stderr, flush=True)
                if stop_requested() or not scope_matches(directory, config):
                    break
                status(directory, source, config, phase, success, request, message)
                next_sync, next_heartbeat = clock() + interval, clock() + 10
            elif now >= next_heartbeat:
                status(directory, source, config, phase, success, request, message)
                next_heartbeat = now + 10
            sleep(1)
    finally:
        status(directory, source, config, 'stopped', success, request)
