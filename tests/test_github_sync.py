import datetime as dt, json, pathlib, sys, tempfile, unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
import sync_github as g
import sync_linear as l

NOW=dt.datetime(2026,12,16,tzinfo=dt.timezone.utc)
HEAD='a'*40
def node(number=1,**kwargs):
    return dict({'number':number,'title':'DEV-1 example','headRefName':'work/dev-1-example','headRefOid':HEAD,
        'state':'OPEN','isDraft':False,'reviewDecision':'APPROVED','mergeable':'MERGEABLE','updatedAt':g.iso(NOW),
        'closedAt':None,'commits':{'nodes':[{'commit':{'oid':HEAD,'statusCheckRollup':{'state':'SUCCESS'}}}]}},**kwargs)
def page(nodes,next_cursor=None):
    return {'nodes':nodes,'pageInfo':{'hasNextPage':next_cursor is not None,'endCursor':next_cursor}}

class GithubSyncTests(unittest.TestCase):
    def test_exact_keys_and_ambiguity(self):
        self.assertEqual(g.issue_key('DEV-1 example','feature/dev-1','DEV'), 'DEV-1')
        self.assertIsNone(g.issue_key('DEV-1 example','feature/DEV-10','DEV'))
        self.assertIsNone(g.issue_key('Example','main','DEV'))
        self.assertIsNone(g.issue_key('XDEV-1','main','DEV'))
        self.assertEqual(g.issue_key('DEV-10','main','DEV'),'DEV-10')
    def test_rollup_requires_same_head(self):
        self.assertEqual(g.normalize(node(),'DEV')['checks'],'SUCCESS')
        self.assertEqual(g.normalize(node(headRefOid='b'*40),'DEV')['checks'],'UNKNOWN')
        self.assertEqual(g.normalize(node(commits={'nodes':[{'commit':{'oid':HEAD,'statusCheckRollup':None}}]}),'DEV')['checks'],'NONE')
        self.assertEqual(g.normalize(node(commits={'nodes':[{'commit':{'oid':HEAD}}]}),'DEV')['checks'],'UNKNOWN')
        self.assertEqual(g.normalize(node(commits={'nodes':[{'commit':None}]}),'DEV')['checks'],'UNKNOWN')
        self.assertEqual(g.normalize(node(reviewDecision=None,mergeable=None),'DEV')['review'],'UNKNOWN')
    def test_scope_pagination_and_recent_only(self):
        calls=[]
        def fetch(token,states,cursor):
            calls.append((states,cursor))
            if states==['OPEN']:
                return page([node(2)] if cursor else [node(1)],None if cursor else 'next')
            return page([node(3,state='MERGED',closedAt=g.iso(NOW)),node(4,state='CLOSED',updatedAt=g.iso(NOW-dt.timedelta(days=8)),closedAt=g.iso(NOW-dt.timedelta(days=8)))])
        result=g.snapshot('fabricated',fetch,NOW,repository='example-org/nimbus',project='Project Nimbus',team='DEV')
        self.assertEqual([p['number'] for p in result['prs']],[1,2,3])
        self.assertEqual(result['repository'],'example-org/nimbus')
        self.assertEqual(len(calls),3)
        self.assertNotIn('fabricated',json.dumps(result))
        self.assertNotIn('headRefName',json.dumps(result))
        self.assertTrue(g.QUERY.startswith('query '))
        self.assertNotIn('mutation ',g.QUERY)
    def test_pagination_limits_and_duplicate_cursors(self):
        with self.assertRaises(g.SyncError):
            g.fetch_prs('test',['OPEN'],lambda *_:page([],'same'),team='DEV')
        count=[0]
        def fetch(*_):
            count[0]+=1
            return page([],str(count[0]))
        with self.assertRaises(g.SyncError):
            g.fetch_prs('test',['OPEN'],fetch,team='DEV')
        self.assertEqual(count[0],g.MAX_PAGES)
    def test_separate_locks(self):
        with tempfile.TemporaryDirectory() as d:
            directory=pathlib.Path(d)
            with l.sync_lock(directory),l.sync_lock(directory/'github-worker'):
                with self.assertRaises(g.SyncError):
                    with l.sync_lock(directory/'github-worker'): pass


class PortableGithubTests(unittest.TestCase):
    def test_discovery_and_scope_without_legacy_defaults(self):
        import portable_github as p
        config={'version':1,'linear':{'team':'ENG','projects':['Example','Other']},
                'github':{'repository':'example-org/example','project':'Example'}}
        calls=[]
        def discovery(token,states,cursor,repo):
            calls.append((states,cursor,repo))
            return page([node(title='Private example')])
        cat=p.discover('fabricated','example-org/example',discovery)
        self.assertEqual(calls,[(['OPEN'],None,'example-org/example')])
        self.assertNotIn('Private example',json.dumps(cat))
        self.assertNotIn('fabricated',json.dumps(cat))
        with self.assertRaises(ValueError):
            p.discover('fabricated','https://example.org/example',discovery)
        def fetch(token,**kwargs):
            self.assertEqual(kwargs,{'repository':'example-org/example','project':'Example','team':'ENG'})
            return g.snapshot(token,lambda _,states,after:page([node(title='ENG-12 example',headRefName='work/eng-12')] if states==['OPEN'] else []),NOW,**kwargs)
        result=p.configured_snapshot('fabricated',config,fetch)
        self.assertEqual(result['scope'],config)
        self.assertEqual(result['repository'],'example-org/example')
        self.assertEqual(result['prs'][0]['ticketKey'],'ENG-12')
        self.assertEqual(result['team'],'ENG')
        self.assertIsNone(g.issue_key('ENG-12','OPS-8','ENG'))
        self.assertIsNone(g.issue_key('OPS-12','main','ENG'))
        self.assertIsNone(g.issue_key('XENG-12','main','ENG'))
        self.assertEqual(g.issue_key('eng-12','main','ENG'),'ENG-12')

    def test_fake_preview_cannot_replace_live_data(self):
        import portable_github as p
        with tempfile.TemporaryDirectory() as tmp:
            directory=pathlib.Path(tmp)
            cache=directory/p.CACHE
            l.atomic_write(cache,{'source':'github','data':'live'})
            with self.assertRaises(g.SyncError):
                p.protect_live(cache)
            self.assertEqual(json.loads(cache.read_text()),{'source':'github','data':'live'})
            with self.assertRaises(ValueError):
                p.demo_snapshot({'github':{'repository':'example-org/live'}})

if __name__=='__main__':unittest.main()
