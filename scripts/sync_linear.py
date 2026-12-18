#!/usr/bin/env python3
"""Read-only Linear GraphQL sync. Local cache only; no dependencies or mutations."""
import datetime as dt, json, os, pathlib, re, sys, tempfile, urllib.request, urllib.error
from contextlib import contextmanager
import getpass
import warnings

ENDPOINT = 'https://api.linear.app/graphql'
QUERY = '''query EngineeringOps($filter: IssueFilter!, $after: String) {
  issues(first: 100, after: $after, filter: $filter, orderBy: updatedAt) {
    nodes { identifier title url priority updatedAt completedAt state {name type} project {id name} team {id key} }
    pageInfo {hasNextPage endCursor}
  }
}'''
COMPLETED_CONTEXT_DAYS = 30  # Only 7 days render in the Kanban Done lane.

class SyncError(Exception): pass


def read_hidden_token(prompt):
    """Refuse credential entry if the terminal cannot suppress echo."""
    if not sys.stdin.isatty():
        raise SyncError('An interactive terminal is required')
    with warnings.catch_warnings():
        warnings.simplefilter('error', getpass.GetPassWarning)
        try:
            return getpass.getpass(prompt).strip()
        except getpass.GetPassWarning:
            raise SyncError('Hidden credential input unavailable; use a terminal that supports it') from None

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def app_home():
    if os.environ.get('HERDR_APP_HOME'): return pathlib.Path(os.environ['HERDR_APP_HOME']).expanduser()
    return pathlib.Path(os.environ.get('XDG_CONFIG_HOME', str(pathlib.Path.home()/'.config'))).expanduser()/'herdr-app'


def utc_now(): return dt.datetime.now(dt.timezone.utc)

def iso(d): return d.isoformat().replace('+00:00','Z')

def request_page(token, filters, after):
    payload=json.dumps({'query':QUERY,'variables':{'filter':filters,'after':after}}).encode()
    req=urllib.request.Request(ENDPOINT,data=payload,headers={'Content-Type':'application/json','Authorization':token},method='POST')
    try:
        with urllib.request.build_opener(NoRedirect).open(req,timeout=30) as r:
            raw=r.read(4_000_001)
            if len(raw)>4_000_000: raise SyncError('Linear response exceeded safety limit')
            obj=json.loads(raw)
    except urllib.error.HTTPError as e:
        raise SyncError(f'Linear HTTP {e.code}; verify read-only key, team permissions or rate limit') from None
    except (urllib.error.URLError,TimeoutError,ValueError):
        raise SyncError('Could not read Linear response; check network and API availability') from None
    if obj.get('errors') or 'data' not in obj:
        raise SyncError('Linear GraphQL query returned errors; verify schema and permissions (no raw response logged)')
    try: return obj['data']['issues']
    except (KeyError,TypeError): raise SyncError('Unexpected Linear response structure') from None


def fetch_all(token, filters, page_fn=request_page):
    nodes=[]; cursor=None; cursors=set()
    for _ in range(30):
        page=page_fn(token,filters,cursor)
        nodes.extend(page['nodes'])
        info=page['pageInfo']
        if not info['hasNextPage']: return nodes
        cursor=info['endCursor']
        if not cursor or cursor in cursors: raise SyncError('Invalid pagination cursor; no cache written')
        cursors.add(cursor)
    raise SyncError('Pagination safety limit reached; narrow project scope')


def snapshot(token, team, projects, page_fn=request_page, now=None, *, team_id=None, project_ids=None):
    now=now or utc_now()
    base={'team':{'key':{'eq':team}},'project':{'name':{'in':projects}}}
    if team_id is not None or project_ids is not None:
        if not team_id or not project_ids or set(project_ids) != set(projects):
            raise SyncError('Invalid configured project scope')
        base={'team':{'id':{'eq':team_id},'key':{'eq':team}},
              'project':{'id':{'in':list(project_ids.values())}}}
    active={**base,'state':{'type':{'in':['backlog','unstarted','started','triage']}}}
    complete={**base,'state':{'type':{'eq':'completed'}},'completedAt':{'gte':iso(now-dt.timedelta(days=COMPLETED_CONTEXT_DAYS))}}
    result={}
    for n in fetch_all(token,active,page_fn)+fetch_all(token,complete,page_fn):
        state=n.get('state') or {}; project=(n.get('project') or {}).get('name')
        identifier=n.get('identifier')
        if not identifier or not identifier.startswith(team+'-') or project not in projects: continue
        if project_ids is not None:
            source_team=n.get('team') or {}
            if source_team.get('id')!=team_id or source_team.get('key')!=team or (n.get('project') or {}).get('id')!=project_ids[project]:
                raise SyncError('Linear response scope mismatch; no cache written')
        url=n.get('url')
        match=re.fullmatch(r'https://linear\.app/[A-Za-z0-9_-]+/issue/([A-Z][A-Z0-9]{1,11}-[0-9]+)(?:/[A-Za-z0-9_-]+)?',url) if isinstance(url,str) and len(url)<=2048 else None
        result[identifier]={'identifier':identifier,'title':str(n['title'])[:240], 'priority':n['priority'], 'updatedAt':n['updatedAt'], 'completedAt':n.get('completedAt'), 'status':state.get('name',''), 'statusType':state.get('type',''), 'project':project}
        if match and match.group(1)==identifier: result[identifier]['url']=url
    return {'version':1,'source':'linear','team':team,'projects':projects,'fetchedAt':iso(now),'issues':list(result.values())}


def demo(projects):
    now=iso(utc_now()); data=[]
    for k,(title,state,typ) in enumerate([('Example: upcoming work','Backlog','backlog'),('Example: implement feature','Todo','unstarted'),('Example: update tests','In Progress','started'),('Example: verify changes','In Review','started'),('Example: completed fix','Done','completed')],1):
        data.append({'identifier':f'DEMO-{k}','title':title,'priority':k%4+1,'updatedAt':now,'completedAt':now if typ=='completed' else None,'status':state,'statusType':typ,'project':projects[0]})
    return {'version':1,'source':'demo','team':'DEMO','projects':projects,'fetchedAt':now,'issues':data}


def atomic_write(path,obj):
    payload=json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode('utf-8')
    if len(payload)>850_000: raise SyncError('Cache exceeds size limit; select fewer projects')
    path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    fd,tmp=tempfile.mkstemp(prefix='.board-',dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as f: f.write(payload); f.flush(); os.fsync(f.fileno())
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)


@contextmanager
def sync_lock(directory):
    """Nonblocking OS lock; releases automatically when the process exits."""
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (directory/'sync.lock').open('a+b') as f:
        try:
            if os.name == 'nt':
                import msvcrt
                f.seek(0, os.SEEK_END)
                if f.tell() == 0:
                    f.write(b'0'); f.flush()
                f.seek(0)
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(f.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            raise SyncError('A sync process already owns this cache; stop it before starting another') from None
        try:
            yield
        finally:
            if os.name == 'nt':
                f.seek(0)
                msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(f.fileno(), fcntl.LOCK_UN)


if __name__=='__main__':
    sys.exit('Use portable_linear.py with an explicit --home and discover, sync or watch.')
