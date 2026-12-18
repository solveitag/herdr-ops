import datetime as dt
import json
import pathlib
import sys
import tempfile
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
import portable_linear as p
import sync_linear as s

ENG='11111111-1111-1111-1111-111111111111'
OPS='22222222-2222-2222-2222-222222222222'
ATLAS='33333333-3333-3333-3333-333333333333'
HORIZON='44444444-4444-4444-4444-444444444444'
CEDAR='55555555-5555-5555-5555-555555555555'

def page(nodes,next_cursor=None):
    return {'nodes':nodes,'pageInfo':{'hasNextPage':next_cursor is not None,'endCursor':next_cursor}}

class PortableLinearTests(unittest.TestCase):
    def mock(self,token,query,variables):
        self.calls.append((query,variables))
        if query==p.TEAM_QUERY:
            return {'teams':page([{'id':ENG,'key':'ENG','name':'Engineering'}],'next') if
                    variables['after'] is None else page([{'id':OPS,'key':'OPS','name':'Operations'}])}
        self.assertEqual(query,p.PROJECT_QUERY)
        if variables['id']==ENG:
            return {'team':{'id':ENG,'key':'ENG','projects':page(
                [{'id':ATLAS,'name':'Project Atlas'}],'project-next') if variables['after'] is None
                else page([{'id':HORIZON,'name':'Project Horizon'}])}}
        self.assertEqual(variables['id'],OPS)
        return {'team':{'id':OPS,'key':'OPS','projects':page([{'id':CEDAR,'name':'Project Cedar'}])}}

    def setUp(self):
        self.calls=[]
        self.config={'version':1,'linear':{'team':'ENG','projects':['Project Horizon']},'github':None}

    def test_catalog_discovery_paginates_and_contains_only_metadata(self):
        data=p.discover('fabricated',self.mock)
        self.assertEqual(len(self.calls),5)
        self.assertEqual(data['teams'][0]['projects'],['Project Atlas','Project Horizon'])
        self.assertEqual(data['teams'][1]['projects'],['Project Cedar'])
        self.assertNotIn('fabricated',json.dumps(data))
        self.assertNotIn(ATLAS,json.dumps(data))
        self.assertTrue(all(q.startswith('query ') and 'mutation' not in q for q,_ in self.calls))

    def test_selected_scope_resolved_to_ids_no_other_team_project_query(self):
        def fetch(token,key,names,**scope):
            self.assertEqual((key,names),('ENG',['Project Horizon']))
            self.assertEqual(scope,{'team_id':ENG,'project_ids':{'Project Horizon':HORIZON}})
            return {'source':'linear','team':key,'projects':names,'issues':[]}
        result=p.configured_board('fabricated',self.config,self.mock,fetch)
        self.assertEqual(result['scope'],self.config)
        self.assertFalse(any(v.get('id')==OPS for _,v in self.calls))

    def test_ambiguous_names_are_excluded_and_unselectable(self):
        def duplicate(token,query,variables):
            if query==p.TEAM_QUERY:return self.mock(token,query,variables)
            return {'team':{'id':ENG,'key':'ENG','projects':page([
                {'id':ATLAS,'name':'Project Horizon'},{'id':HORIZON,'name':'Project Horizon'}])}}
        self.assertEqual(p.projects('fabricated',duplicate,'ENG',ENG),({},2))
        with self.assertRaisesRegex(s.SyncError,'missing or ambiguous'):
            p.configured_board('fabricated',self.config,duplicate,lambda *a,**kw:self.fail('unexpected ticket fetch'))

    def test_scope_mismatch_and_query_filters(self):
        now=dt.datetime(2026,12,17,tzinfo=dt.timezone.utc)
        issue={'identifier':'ENG-1','title':'Example','priority':2,'updatedAt':s.iso(now),
               'state':{'name':'In Progress','type':'started'},'project':{'id':HORIZON,'name':'Project Horizon'},
               'team':{'id':ENG,'key':'ENG'}}
        def fetch(_,filters,after):
            self.assertEqual(filters['team'],{'id':{'eq':ENG},'key':{'eq':'ENG'}})
            self.assertEqual(filters['project'],{'id':{'in':[HORIZON]}})
            return page([] if 'eq' in filters['state']['type'] else [issue])
        args=dict(team_id=ENG,project_ids={'Project Horizon':HORIZON})
        data=s.snapshot('fabricated','ENG',['Project Horizon'],fetch,now,**args)
        self.assertEqual(len(data['issues']),1)
        issue['project']['id']=ATLAS
        with self.assertRaisesRegex(s.SyncError,'scope mismatch'):
            s.snapshot('fabricated','ENG',['Project Horizon'],fetch,now,**args)

    def test_demo_is_scoped_and_only_fabricated(self):
        data=p.demo_board(self.config)
        self.assertEqual(data['source'],'demo')
        self.assertEqual(set(row['project'] for row in data['issues']),{'Project Horizon'})
        self.assertTrue(all(row['identifier'].startswith('DEMO-') for row in data['issues']))
        self.assertEqual(data['scope'],self.config)
        wrong=dict(self.config,linear={'team':'OPS','projects':['Project Atlas']})
        with self.assertRaises(s.SyncError):p.demo_board(wrong)

    def test_repeated_cursor_and_live_data_protection(self):
        with self.assertRaises(s.SyncError):p.pages(lambda _:page([], 'same'))
        with tempfile.TemporaryDirectory() as d:
            path=pathlib.Path(d)/p.CATALOG
            path.write_text('{"source":"linear"}')
            with self.assertRaises(s.SyncError):p.protect_live(path)

if __name__=='__main__':unittest.main()
