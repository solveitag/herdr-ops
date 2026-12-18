import datetime as dt, json, pathlib, subprocess, sys, tempfile, unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
import sync_linear as s

class SyncTests(unittest.TestCase):
    def test_query_read_only_and_project_scoped(self):
        calls=[]
        def fake(token,filters,cursor):
            calls.append((filters,cursor))
            status='completed' if filters['state']['type'].get('eq') else 'started'
            node={'identifier':'DEV-1' if status=='started' else 'DEV-2','title':'Example','priority':2,'updatedAt':'2026-12-15T00:00:00Z','completedAt':'2026-12-15T00:00:00Z' if status=='completed' else None,'state':{'name':'Done' if status=='completed' else 'In Progress','type':status},'project':{'name':'Project Nimbus'}}
            return {'nodes':[node,dict(node,identifier='OTHER-1')],'pageInfo':{'hasNextPage':False,'endCursor':None}}
        result=s.snapshot('secret','DEV',['Project Nimbus'],fake,dt.datetime(2026,12,15,tzinfo=dt.timezone.utc))
        self.assertEqual(len(result['issues']),2);self.assertEqual(len(calls),2);self.assertEqual(calls[1][0]['completedAt']['gte'],'2026-11-15T00:00:00Z');self.assertNotIn('secret',json.dumps(result));self.assertTrue(s.QUERY.startswith('query '));self.assertNotIn('mutation ',s.QUERY)
    def test_provider_issue_urls_allow_exact_linear_link_only(self):
        valid='https://linear.app/example/issue/DEV-1/example'
        def snapshot_for(url):
            node={'identifier':'DEV-1','title':'Example','url':url,'priority':2,
                  'updatedAt':'2026-12-15T00:00:00Z','state':{'name':'Todo','type':'unstarted'},'project':{'name':'Project Nimbus'}}
            def fake(_token,filters,_cursor):
                return {'nodes':[] if filters['state']['type'].get('eq') else [node],'pageInfo':{'hasNextPage':False,'endCursor':None}}
            return s.snapshot('fabricated','DEV',['Project Nimbus'],fake)['issues'][0]
        self.assertIn('identifier title url',s.QUERY)
        self.assertEqual(snapshot_for(valid)['url'],valid)
        for bad in [None,valid+'\n',valid+'?x=1',valid.replace('DEV-1','DEV-10'),valid.replace('linear.app','linear.app.evil.test'),'javascript:alert(1)']:
            self.assertNotIn('url',snapshot_for(bad))
    def test_pagination(self):
        def page(token,filters,cursor):return {'nodes':[cursor or 'first'],'pageInfo':{'hasNextPage':not cursor,'endCursor':'next' if not cursor else None}}
        self.assertEqual(s.fetch_all('secret',{},page),['first','next'])
    def test_bad_cursor(self):
        with self.assertRaises(s.SyncError):s.fetch_all('secret',{},lambda *_:{'nodes':[],'pageInfo':{'hasNextPage':True,'endCursor':None}})
    def test_atomic_write(self):
        with tempfile.TemporaryDirectory() as d:
            path=pathlib.Path(d)/'data'/'board.json';s.atomic_write(path,{'data':'old'});s.atomic_write(path,{'data':'new'});self.assertEqual(json.loads(path.read_text()),{'data':'new'})
            with self.assertRaises(s.SyncError):s.atomic_write(path,{'data':'x'*900000})
            self.assertEqual(json.loads(path.read_text()),{'data':'new'})
    def test_demo(self):self.assertEqual(s.demo(['Project Nimbus'])['source'],'demo')

    def test_duplicate_sync_lock(self):
        with tempfile.TemporaryDirectory() as d:
            directory=pathlib.Path(d)
            with s.sync_lock(directory):
                with self.assertRaises(s.SyncError):
                    with s.sync_lock(directory): pass
            with s.sync_lock(directory): pass

if __name__=='__main__':unittest.main()
