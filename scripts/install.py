#!/usr/bin/env python3
"""Install a new separate Herdr desktop layout, without touching existing files."""
import argparse, pathlib, shutil, sys
from sync_linear import app_home
ROOT=pathlib.Path(__file__).resolve().parent.parent
FILES=[pathlib.Path('layouts/engineering-ops.json'),pathlib.Path('mods/engineering-ops/mod.json'),pathlib.Path('mods/engineering-ops/model.js'),pathlib.Path('mods/engineering-ops/main.js'),pathlib.Path('mods/engineering-ops-agents/mod.json'),pathlib.Path('mods/engineering-ops-agents/model.js'),pathlib.Path('mods/engineering-ops-agents/main.js')]

def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument('--home',type=pathlib.Path,default=app_home());p.add_argument('--dry-run',action='store_true'); a=p.parse_args(); home=a.home.expanduser().resolve()
    if not (home/'AGENTS.md').is_file():p.error('No Herdr desktop app AGENTS.md in the requested home; stop and identify the correct app host and version')
    if not (home/'mods'/'sheet-tabs'/'mod.json').is_file():p.error('Expected shipped sheet-tabs mod not found; stop and adapt to the installed app version')
    for rel in FILES:
        target=home/rel
        if home not in target.resolve().parents: p.error(f'Path escapes Herdr home: {rel}')
        if target.exists() and target.read_bytes()!=(ROOT/rel).read_bytes():p.error(f'Existing different file at {rel}; no files copied')
    for rel in FILES:
        src=ROOT/rel; dst=home/rel
        print(('Would install' if a.dry_run else 'Install')+f' {rel}'+(' (already identical)' if dst.exists() else ''))
        if not a.dry_run and not dst.exists():
            dst.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(src,dst)
    print('Existing layout, settings, keys and agents were not changed.')
    return 0
if __name__=='__main__':sys.exit(main())
