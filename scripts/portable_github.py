#!/usr/bin/env python3
"""Visible read-only GitHub discovery, snapshot and foreground polling."""
import argparse
import getpass
import json
import pathlib
import sys

from integration_config import ConfigError, parse_integration_config
from portable_linear import load_config, protect_live
from sync_linear import SyncError, atomic_write, iso, utc_now, sync_lock
from sync_github import request_page, snapshot

from portable_poll import watch, status, refresh

CATALOG = 'github-catalog.json'
CACHE = 'portable-github.json'
DEMO_REPO = 'example-org/atlas-demo'


def validate_repository(repository):
    # Reuse the shared configuration contract, including URL-safe slug rules.
    config = {'version': 1, 'linear': {'team': 'ENG', 'projects': ['Example']},
              'github': {'repository': repository, 'project': 'Example'}}
    return parse_integration_config(json.dumps(config))['github']['repository']


def discover(token, repository, fetch=request_page):
    repository = validate_repository(repository)
    # The existing read-only query verifies nameWithOwner and repository access.
    # Discard all PR rows; only the verified repository name is retained.
    fetch(token, ['OPEN'], None, repository)
    return {'version': 1, 'source': 'github', 'repository': repository,
            'fetchedAt': iso(utc_now())}


def configured_snapshot(token, config, fetch=snapshot):
    mapping = config['github']
    if mapping is None:
        raise ConfigError('Choose a GitHub repository and project first')
    data = fetch(token, repository=mapping['repository'], project=mapping['project'],
                 team=config['linear']['team'])
    return dict(data, scope=config, team=config['linear']['team'])


def demo_catalog():
    return {'version': 1, 'source': 'demo', 'repository': DEMO_REPO,
            'fetchedAt': iso(utc_now())}


def demo_snapshot(config):
    mapping = config['github']
    if not mapping or mapping['repository'] != DEMO_REPO:
        raise ConfigError('Choose the fictional demo repository first')
    now = iso(utc_now())
    return {'version': 1, 'source': 'demo', 'repository': DEMO_REPO,
            'project': mapping['project'], 'team': config['linear']['team'],
            'scope': config, 'fetchedAt': now, 'prs': [
                {'number': 1, 'title': 'Example feature', 'ticketKey': None,
                 'headSha': 'a' * 40, 'state': 'OPEN', 'draft': True,
                 'review': 'UNKNOWN', 'mergeable': 'UNKNOWN', 'checks': 'PENDING',
                 'updatedAt': now, 'closedAt': None}]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--home', type=pathlib.Path, required=True,
                        help='Explicit Herdr desktop app home; validate in an isolated profile first.')
    parser.add_argument('action', choices=['demo-catalog', 'demo-sync', 'discover', 'sync', 'watch'])
    parser.add_argument('--repository', help='Explicit owner/repo for discovery')
    parser.add_argument('--interval', type=int, default=180, help='Foreground polling interval in seconds')
    args = parser.parse_args()
    if args.interval < 60: parser.error('Minimum interval is 60 seconds')
    if bool(args.repository) != (args.action == 'discover'):
        parser.error('--repository is required only for discover')
    directory = args.home.expanduser().resolve() / 'data' / 'engineering-ops'
    try:
        with sync_lock(directory / 'portable-github-worker'):
            if args.action == 'demo-catalog':
                protect_live(directory / CATALOG)
                atomic_write(directory / CATALOG, demo_catalog())
            else:
                config = load_config(directory) if args.action in ('sync', 'watch', 'demo-sync') else None
                if config is not None and config['github'] is None:
                    raise ConfigError('Choose a GitHub repository and project first')
                if args.action == 'demo-sync':
                    protect_live(directory / CACHE)
                    data = demo_snapshot(config)
                else:
                    if args.action == 'discover':
                        validate_repository(args.repository)
                    else:
                        with (directory / CATALOG).open('rb') as file:
                            catalog = json.loads(file.read(16385))
                        if (catalog.get('source') != 'github' or
                                catalog.get('repository') != config['github']['repository']):
                            raise SyncError('Discover the selected repository before syncing')
                    if not sys.stdin.isatty():
                        raise SyncError('An interactive terminal is required')
                    token = getpass.getpass('Fine-grained READ-ONLY GitHub token (hidden): ').strip()
                    if not token.startswith('github_pat_') or any(c.isspace() for c in token):
                        raise SyncError('A dedicated fine-grained GitHub token is required')
                    if args.action == 'discover':
                        atomic_write(directory / CATALOG, discover(token, args.repository))
                        print('Local repository catalog saved.')
                        return 0
                    fetch = lambda: configured_snapshot(token, config)
                    if args.action == 'watch':
                        print('GitHub foreground sync running. Ctrl+C to stop.', flush=True)
                        watch(directory, 'github', config, fetch, args.interval)
                    else:
                        status(directory, 'github', config, 'stopped')
                        refresh(directory, 'github', config, fetch)
                    return 0
                if load_config(directory) != config:
                    raise SyncError('Configuration changed; no snapshot written')
                data['fetchedAt'] = iso(utc_now())
                atomic_write(directory / CACHE, data)
        print('Local GitHub preview data saved.')
        return 0
    except (ConfigError, SyncError, OSError, ValueError, TypeError, KeyError, AttributeError) as e:
        print(str(e) if isinstance(e, (ConfigError, SyncError)) else
              'Portable GitHub operation failed; existing data retained.', file=sys.stderr)
        return 1


if __name__ == '__main__':
    try: sys.exit(main())
    except KeyboardInterrupt: print('\nGitHub sync stopped.'); sys.exit(0)
