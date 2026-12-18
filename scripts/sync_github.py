#!/usr/bin/env python3
"""Read-only GitHub PR/check metadata. Independent of the Linear worker."""
import datetime as dt, json, pathlib, re, sys, time, urllib.request, urllib.error

# Resolve the reviewed sibling provider relative to this script.
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from sync_linear import SyncError, NoRedirect, utc_now, iso

ENDPOINT='https://api.github.com/graphql'
QUERY='''query EngineeringOpsPRs($owner: String!, $name: String!, $states: [PullRequestState!]!, $after: String) {
  repository(owner:$owner, name:$name) {
    nameWithOwner
    pullRequests(first:50, after:$after, states:$states, orderBy:{field:UPDATED_AT,direction:DESC}) {
      nodes {
        number title headRefName headRefOid state isDraft reviewDecision mergeable updatedAt closedAt
        commits(last:1) { nodes { commit { oid statusCheckRollup { state } } } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}'''
MAX_PAGES=10
CHECKS={'SUCCESS','FAILURE','ERROR','PENDING','EXPECTED'}
REVIEWS={'APPROVED','CHANGES_REQUESTED','REVIEW_REQUIRED'}
MERGEABLE={'MERGEABLE','CONFLICTING','UNKNOWN'}
STATES={'OPEN','MERGED','CLOSED'}
ISSUE_RE=re.compile(r'\b[A-Z][A-Z0-9]{1,11}-[0-9]+\b',re.IGNORECASE|re.ASCII)
SHA_RE=re.compile(r'[0-9a-f]{40}')


def issue_key(title,branch,team):
    keys={key.upper() for value in (title,branch) for key in ISSUE_RE.findall(value)}
    return next(iter(keys)) if len(keys)==1 and next(iter(keys)).startswith(team+"-") else None


def parse_time(value):
    if not isinstance(value,str): raise SyncError('GitHub returned invalid PR timestamps')
    try:
        parsed=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
        if parsed.tzinfo is None: raise ValueError()
        return parsed
    except ValueError: raise SyncError('GitHub returned invalid PR timestamps') from None


def request_page(token,states,after,repository):
    owner,name=repository.split('/')
    payload=json.dumps({'query':QUERY,'variables':{'owner':owner,'name':name,'states':states,'after':after}}).encode()
    req=urllib.request.Request(ENDPOINT,data=payload,headers={
        'Content-Type':'application/json','Authorization':'Bearer '+token,
        'User-Agent':'Herdr-Engineering-Ops'},method='POST')
    try:
        with urllib.request.build_opener(NoRedirect).open(req,timeout=30) as r:
            raw=r.read(4_000_001)
            if len(raw)>4_000_000: raise SyncError('GitHub response exceeded safety limit')
            obj=json.loads(raw)
    except urllib.error.HTTPError as e:
        raise SyncError(f'GitHub HTTP {e.code}; verify fine-grained read permissions or rate limit') from None
    except (urllib.error.URLError,TimeoutError,ValueError):
        raise SyncError('Could not read GitHub response; check network and API availability') from None
    try:
        if obj.get('errors'): raise SyncError('GitHub GraphQL query returned errors; verify read permissions')
        repo=obj['data']['repository']
        if repo is None or repo['nameWithOwner'].lower()!=repository:
            raise SyncError('Configured GitHub repository unavailable; verify token repository access')
        return repo['pullRequests']
    except (KeyError,TypeError,AttributeError):
        raise SyncError('Unexpected GitHub response structure') from None


def normalize(node,team):
    number=node['number']; title=node['title']; branch=node['headRefName']; head=node['headRefOid']
    if (type(number) is not int or number<1 or number>2**53-1 or not isinstance(title,str)
        or not isinstance(branch,str) or not isinstance(head,str) or not SHA_RE.fullmatch(head)
        or node['state'] not in STATES or type(node['isDraft']) is not bool):
        raise SyncError('Invalid GitHub PR metadata')
    parse_time(node['updatedAt'])
    if node['closedAt'] is not None: parse_time(node['closedAt'])
    if node['state']!='OPEN' and node['closedAt'] is None: raise SyncError('Closed PR missing closure time')
    commits=node.get('commits',{}).get('nodes',[])
    checks='UNKNOWN'
    if len(commits)==1 and commits[0] and (commits[0].get('commit') or {}).get('oid')==head:
        rollup=commits[0]['commit'].get('statusCheckRollup')
        if rollup is None and 'statusCheckRollup' in commits[0]['commit']: checks='NONE'
        elif isinstance(rollup,dict) and rollup.get('state') in CHECKS: checks=rollup['state']
    review=node.get('reviewDecision')
    if review not in REVIEWS: review='UNKNOWN'
    mergeable=node.get('mergeable')
    if mergeable not in MERGEABLE: mergeable='UNKNOWN'
    return {'number':number,'title':title[:240],'ticketKey':issue_key(title,branch,team),
            'headSha':head,'state':node['state'],'draft':node['isDraft'],
            'review':review,'mergeable':mergeable,'checks':checks,
            'updatedAt':node['updatedAt'],'closedAt':node['closedAt']}


def fetch_prs(token,states,page_fn,cutoff=None,*,team):
    seen=set(); cursor=None; results=[]
    for _ in range(MAX_PAGES):
        page=page_fn(token,states,cursor)
        nodes=page['nodes']
        if not isinstance(nodes,list): raise SyncError('Invalid GitHub PR page')
        for node in nodes:
            updated=parse_time(node['updatedAt'])
            # The provider orders by updatedAt DESC. Older updated PRs cannot
            # have closed within the requested seven-day window.
            if cutoff is not None and updated<cutoff: return results
            pr=normalize(node,team)
            if pr['state'] not in states: raise SyncError('Unexpected GitHub PR state')
            if cutoff is None or parse_time(pr['closedAt'])>=cutoff:
                results.append(pr)
        info=page['pageInfo']
        if not info['hasNextPage']: return results
        cursor=info['endCursor']
        if not isinstance(cursor,str) or not cursor or cursor in seen: raise SyncError('Invalid GitHub pagination cursor')
        seen.add(cursor)
    raise SyncError('GitHub pagination limit reached; no partial cache written')


def snapshot(token,page_fn=None,now=None,*,repository,project,team):
    if page_fn is None:
        page_fn=lambda token,states,after: request_page(token,states,after,repository)
    now=now or utc_now()
    started=time.monotonic()
    def bounded_page(*args):
        if time.monotonic()-started>120:
            raise SyncError('GitHub refresh exceeded time budget; last good cache retained')
        return page_fn(*args)
    opened=fetch_prs(token,['OPEN'],bounded_page,team=team)
    recent=fetch_prs(token,['MERGED','CLOSED'],bounded_page,now-dt.timedelta(days=7),team=team)
    # Duplicates can happen when a PR closes between the two queries.
    # Prefer the later closure observation; never claim a check for a new head.
    result={p['number']:p for p in opened+recent}
    return {'version':1,'source':'github','repository':repository,'project':project,
            'fetchedAt':iso(now),'prs':list(result.values())}


if __name__=='__main__':
    sys.exit('Use portable_github.py with an explicit --home and discover, sync or watch.')
