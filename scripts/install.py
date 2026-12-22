#!/usr/bin/env python3
"""Install a new separate Herdr desktop layout, without touching existing files."""
import argparse, json, pathlib, re, sys
from sync_linear import app_home
ROOT=pathlib.Path(__file__).resolve().parent.parent
MODS=('engineering-ops','engineering-ops-agents')
LAYOUT=pathlib.Path('layouts/engineering-ops.json')

def install_files(side_by_side):
    version=json.loads((ROOT/'package.json').read_text(encoding='utf-8'))['version']
    if not isinstance(version,str) or not re.fullmatch(r'\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?',version):
        raise ValueError('Unexpected package version')
    suffix='-v'+version.replace('.','-') if side_by_side else ''
    names={name:name+suffix for name in MODS}
    files=[]
    for name in MODS:
        # Register code before the mod manifest and both mods before the layout.
        for filename in ('main.js','model.js','mod.json'):
            src=pathlib.Path('mods')/name/filename
            files.append((pathlib.Path('mods')/names[name]/filename,(ROOT/src).read_bytes()))
    layout=(ROOT/LAYOUT).read_bytes()
    if side_by_side:
        seen=set()
        def rename(node):
            if isinstance(node,dict):
                for key,value in node.items():
                    if key=='mod' and isinstance(value,str) and value in names:
                        seen.add(value); node[key]=names[value]
                    else: rename(value)
            elif isinstance(node,list):
                for item in node: rename(item)
        document=json.loads(layout)
        rename(document)
        if seen != set(MODS): raise ValueError('Layout does not reference both expected mods')
        layout=(json.dumps(document,ensure_ascii=False,indent=2)+'\n').encode('utf-8')
    files.append((pathlib.Path('layouts')/(names[MODS[0]]+'.json'),layout))
    return files

def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument('--home',type=pathlib.Path,default=app_home());p.add_argument('--dry-run',action='store_true');p.add_argument('--side-by-side',action='store_true',help='Install version-named mods and layout without overwriting a previous version'); a=p.parse_args(); home=a.home.expanduser().resolve()
    if not (home/'AGENTS.md').is_file():p.error('No Herdr desktop app AGENTS.md in the requested home; stop and identify the correct app host and version')
    if not (home/'mods'/'sheet-tabs'/'mod.json').is_file():p.error('Expected shipped sheet-tabs mod not found; stop and adapt to the installed app version')
    try: files=install_files(a.side_by_side)
    except (ValueError,OSError,KeyError):p.error('Unable to validate the source package')
    for rel,content in files:
        target=home/rel
        if home not in target.resolve().parents: p.error(f'Path escapes Herdr home: {rel}')
        if target.is_symlink() or target.exists() and (not target.is_file() or target.read_bytes()!=content):p.error(f'Existing different file at {rel}; no files copied')
    for rel,content in files:
        dst=home/rel
        print(('Would install' if a.dry_run else 'Install')+f' {rel}'+(' (already identical)' if dst.exists() else ''))
        if not a.dry_run and not dst.exists():
            dst.parent.mkdir(parents=True,exist_ok=True)
            if home not in dst.resolve().parents:p.error(f'Path escapes Herdr home: {rel}')
            # Exclusive creation also refuses a collision after preflight.
            with dst.open('xb') as output: output.write(content)
        elif dst.exists() and (dst.is_symlink() or not dst.is_file() or dst.read_bytes()!=content):
            p.error(f'Destination changed: {rel}; stop and inspect')
    print('Existing layout, settings, keys and agents were not changed.')
    return 0
if __name__=='__main__':sys.exit(main())
