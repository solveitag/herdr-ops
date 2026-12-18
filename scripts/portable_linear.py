#!/usr/bin/env python3
"""Visible read-only Linear discovery, snapshot and foreground polling."""
import argparse
import collections
import getpass
import json
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request

from integration_config import ConfigError, parse_integration_config, _project
from sync_linear import (ENDPOINT, NoRedirect, SyncError, atomic_write,
                         iso, utc_now, snapshot, sync_lock)

from portable_poll import watch, status, refresh

CATALOG = 'linear-catalog.json'
CONFIG = 'integration-config.json'
BOARD = 'portable-board.json'
TEAM_QUERY = '''query OpsTeams($after: String) {
  teams(first: 100, after: $after) {
    nodes { id key name } pageInfo { hasNextPage endCursor }
  }
}'''
PROJECT_QUERY = '''query OpsProjects($id: String!, $after: String) {
  team(id: $id) {
    id key
    projects(first: 100, after: $after) {
      nodes { id name } pageInfo { hasNextPage endCursor }
    }
  }
}'''


def request_data(token, query, variables):
    body = json.dumps({'query': query, 'variables': variables}).encode()
    request = urllib.request.Request(ENDPOINT, data=body, method='POST',
        headers={'Content-Type': 'application/json', 'Authorization': token})
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=20) as response:
            raw = response.read(4_000_001)
        if len(raw) > 4_000_000:
            raise SyncError('Linear catalog response exceeds limit')
        result = json.loads(raw)
        if result.get('errors') or not isinstance(result.get('data'), dict):
            raise SyncError('Linear catalog query failed; verify schema and read permissions')
        return result['data']
    except urllib.error.HTTPError as e:
        raise SyncError(f'Linear HTTP {e.code}; verify read-only key and scope') from None
    except (OSError, ValueError, TypeError, AttributeError):
        raise SyncError('Linear catalog response unavailable or invalid') from None


def bounded_request(request):
    start = time.monotonic()
    calls = 0
    def get(*args):
        nonlocal calls
        calls += 1
        if calls > 60 or time.monotonic() - start > 120:
            raise SyncError('Linear catalog discovery limit reached; no partial catalog written')
        return request(*args)
    return get


def pages(page):
    nodes, seen = [], set()
    after = None
    for _ in range(20):
        data = page(after)
        if not isinstance(data['nodes'], list) or type(data['pageInfo']['hasNextPage']) is not bool:
            raise SyncError('Invalid Linear catalog page')
        nodes.extend(data['nodes'])
        if not data['pageInfo']['hasNextPage']:
            return nodes
        after = data['pageInfo']['endCursor']
        if not isinstance(after, str) or not after or after in seen:
            raise SyncError('Invalid Linear catalog cursor')
        seen.add(after)
    raise SyncError('Linear catalog pagination limit reached')


def valid_id(value):
    return isinstance(value, str) and re.fullmatch(r'[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}', value) is not None


def teams(token, request):
    rows = pages(lambda after: request(token, TEAM_QUERY, {'after': after})['teams'])
    result = {}
    for row in rows:
        key = row['key']
        if not isinstance(key, str) or not re.fullmatch(r'[A-Z][A-Z0-9]{1,11}', key):
            continue
        if not _project(row['name']) or not valid_id(row['id']) or key in result:
            raise SyncError('Invalid or ambiguous Linear team metadata')
        result[key] = {'id': row['id'], 'name': row['name']}
    return result


def projects(token, request, key, team_id):
    def page(after):
        team = request(token, PROJECT_QUERY, {'id': team_id, 'after': after})['team']
        if not team or team['id'] != team_id or team['key'] != key:
            raise SyncError('Linear team changed during discovery')
        return team['projects']
    rows = pages(page)
    names = collections.Counter(row['name'] for row in rows)
    result = {}
    ids = set()
    excluded = 0
    for row in rows:
        name, project_id = row['name'], row['id']
        if not valid_id(project_id) or project_id in ids:
            raise SyncError('Invalid or duplicate Linear project identity')
        ids.add(project_id)
        if not _project(name) or names[name] != 1:
            excluded += 1
        else:
            result[name] = project_id
    return result, excluded


def discover(token, request=request_data):
    request = bounded_request(request)
    result = []
    for key, team in sorted(teams(token, request).items()):
        choices, excluded = projects(token, request, key, team['id'])
        result.append({'key': key, 'name': team['name'],
                       'projects': sorted(choices), 'excluded': excluded})
    return {'version': 1, 'source': 'linear', 'fetchedAt': iso(utc_now()), 'teams': result}


def demo_catalog():
    return {'version': 1, 'source': 'demo', 'fetchedAt': iso(utc_now()), 'teams': [
        {'key': 'ENG', 'name': 'Engineering', 'projects': ['Project Atlas', 'Project Horizon'], 'excluded': 0},
        {'key': 'OPS', 'name': 'Operations', 'projects': ['Project Cedar'], 'excluded': 0}]}


def load_config(directory):
    with (directory / CONFIG).open('rb') as file:
        raw = file.read(65537)
    if len(raw) > 65536:
        raise ConfigError('Invalid integration configuration')
    config = parse_integration_config(raw.decode('utf-8'))
    if config is None:
        raise ConfigError('Choose one Linear team and projects first')
    return config


def configured_board(token, config, request=request_data, fetch=snapshot):
    """Re-resolve names within the selected team; query only selected project IDs."""
    request = bounded_request(request)
    key = config['linear']['team']
    selected = config['linear']['projects']
    team = teams(token, request).get(key)
    if not team:
        raise SyncError('Selected Linear team is no longer accessible')
    available, _ = projects(token, request, key, team['id'])
    if not all(name in available for name in selected):
        raise SyncError('Selected Linear project is missing or ambiguous; refresh discovery')
    data = fetch(token, key, selected, team_id=team['id'],
                 project_ids={name: available[name] for name in selected})
    return dict(data, scope=config)


def demo_board(config):
    catalog = demo_catalog()
    selection = config['linear']
    team = next((t for t in catalog['teams'] if t['key'] == selection['team']), None)
    if not team or not all(p in team['projects'] for p in selection['projects']):
        raise SyncError('Demo board requires a fictional demo selection')
    now = iso(utc_now())
    rows = []
    for project in selection['projects']:
        for title, status, kind in [('Plan feature', 'Todo', 'unstarted'),
                                    ('Implement feature', 'In Progress', 'started'),
                                    ('Verify changes', 'In Review', 'started'),
                                    ('Complete example', 'Done', 'completed')]:
            rows.append({'identifier': f'DEMO-{len(rows)+1}', 'title': title,
                         'priority': 2, 'status': status, 'statusType': kind,
                         'updatedAt': now, 'completedAt': now if kind == 'completed' else None,
                         'project': project})
    return {'version': 1, 'source': 'demo', 'team': 'DEMO', 'projects': selection['projects'],
            'fetchedAt': now, 'issues': rows, 'scope': config}


def protect_live(path):
    if path.exists():
        with path.open('rb') as file:
            obj = json.loads(file.read(850001))
        if obj.get('source') != 'demo':
            raise SyncError('Refusing to replace live preview data with demo data; use another test home')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--home', type=pathlib.Path, required=True,
                        help='Explicit Herdr desktop app home; validate in an isolated profile first.')
    parser.add_argument('action', choices=['demo-catalog', 'demo-board', 'discover', 'sync', 'watch'])
    parser.add_argument('--interval', type=int, default=120, help='Foreground polling interval in seconds')
    args = parser.parse_args()
    if args.interval < 60: parser.error('Minimum interval is 60 seconds')
    directory = args.home.expanduser().resolve() / 'data' / 'engineering-ops'
    try:
        # Isolate each provider's lock and scoped data files.
        with sync_lock(directory / 'portable-worker'):
            if args.action == 'demo-catalog':
                protect_live(directory / CATALOG)
                atomic_write(directory / CATALOG, demo_catalog())
            elif args.action == 'demo-board':
                config = load_config(directory)
                protect_live(directory / BOARD)
                result = demo_board(config)
                if load_config(directory) != config:
                    raise SyncError('Configuration changed; no snapshot written')
                atomic_write(directory / BOARD, result)
            else:
                # No stored credentials, environment token fallback, or automatic
                # execution. Live discovery requires an explicit visible invocation.
                if not sys.stdin.isatty():
                    raise SyncError('An interactive terminal is required')
                config = load_config(directory) if args.action in ('sync', 'watch') else None
                if args.action in ('sync', 'watch'):
                    with (directory / CATALOG).open('rb') as f:
                        data = json.loads(f.read(850001))
                    if data.get('source') != 'linear':
                        raise SyncError('Run live discovery before a live sync')
                token = getpass.getpass('Read-only Linear API key (hidden): ').strip()
                if not token or any(c.isspace() for c in token):
                    raise SyncError('Invalid key entry')
                if args.action == 'discover':
                    atomic_write(directory / CATALOG, discover(token))
                else:
                    fetch = lambda: configured_board(token, config)
                    if args.action == 'watch':
                        print('Linear foreground sync running. Ctrl+C to stop.', flush=True)
                        watch(directory, 'linear', config, fetch, args.interval)
                    else:
                        status(directory, 'linear', config, 'stopped')
                        refresh(directory, 'linear', config, fetch)
        print('Local preview data saved.')
        return 0
    except (ConfigError, SyncError, OSError, ValueError, TypeError, KeyError, AttributeError) as e:
        print(str(e) if isinstance(e, (ConfigError, SyncError)) else
              'Portable Linear operation failed; existing data retained.', file=sys.stderr)
        return 1


if __name__ == '__main__':
    try: sys.exit(main())
    except KeyboardInterrupt: print('\nLinear sync stopped.'); sys.exit(0)
