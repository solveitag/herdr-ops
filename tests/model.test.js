import test from 'node:test';
import assert from 'node:assert/strict';
import { laneFor, ticketKeys, associateAgent, matchAgents, agentRoster, filterIssues, parseSnapshot, freshness, attention, attentionGroups, parseWorkerStatus, workerOnline } from '../mods/engineering-ops/model.js';
import { engineeringTheme, OPS_LIGHT_THEME } from '../mods/engineering-ops/model.js';
test('light mod palette meets text and control contrast targets without mutating the native theme',()=>{
 const native={chrome:'#000000',surface:'#111111',custom:'#123456'};
 assert.equal(engineeringTheme(native,true),native);
 assert.equal(engineeringTheme(native,undefined),native);
 const light=engineeringTheme(native,false);
 assert.equal(light.custom,native.custom);assert.equal(native.surface,'#111111');
 const luminance=hex=>hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);
 const contrast=(a,b)=>{const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (values[0]+0.05)/(values[1]+0.05);};
 for(const bg of ['chrome','surface','raised']){
  for(const fg of ['foreground','muted','dim','accent','blocked','idle'])assert.ok(contrast(OPS_LIGHT_THEME[fg],OPS_LIGHT_THEME[bg])>=4.5,`${fg} on ${bg}`);
  assert.ok(contrast(light.border,light[bg])>=3,`border on ${bg}`);
 }
});
const now=Date.parse('2026-12-15T21:00:00Z');
const issue=(identifier,status,statusType,extra={})=>({identifier,title:identifier,priority:2,updatedAt:new Date(now).toISOString(),completedAt:null,status,statusType,project:'Project Nimbus',...extra});
const snapshot=(issues,extra={})=>({version:1,source:'linear',projects:['Project Nimbus','Project Harbor'],fetchedAt:new Date(now).toISOString(),issues,...extra});
test('maps verified Linear states without treating review as active implementation',()=>{
 for(const [s,t,l] of [['Backlog','backlog','backlog'],['Todo','unstarted','queue'],['In Progress','started','working'],['In Review','started','review'],['Done','completed','done'],['Canceled','canceled',null],['Duplicate','duplicate',null]]) assert.equal(laneFor(issue('DEV-1',s,t)),l);
});
test('agent association requires one explicit key and never matches a prefix',()=>{
 assert.deepEqual(ticketKeys('example/dev-947-test'),['DEV-947']);
 assert.equal(associateAgent({tab_name:'DEV-947',title:'dev-947 build'},{}),'DEV-947');
 assert.equal(associateAgent({tab_name:'DEV-947',title:'DEV-949'},{}),null);
 assert.equal(associateAgent({tab_name:'Project Nimbus'},{branch:'main'}),null);
 assert.equal(associateAgent({}, {branch:'example/dev-947-task'}),'DEV-947');
});
test('multiple agents grouped, all individually selectable',()=>{
 const result=matchAgents([{address:'t1',pane:'p1',title:'DEV-9'},{address:'t2',pane:'p2',title:'DEV-9'},{address:'t3',title:'DEV-90'}],[]);
 assert.equal(result.get('DEV-9').length,2);assert.equal(result.get('DEV-90').length,1);
});
test('project and recent completion filters; priorities correctly sorted',()=>{
 const s=snapshot([issue('DEV-1','Todo','unstarted',{priority:0}),issue('DEV-2','Todo','unstarted',{priority:1}),issue('DEV-3','Done','completed',{completedAt:'2026-12-02T00:00:00Z'}),issue('DEV-4','Done','completed',{completedAt:'2026-12-14T00:00:00Z'}),issue('DEV-5','Todo','unstarted',{project:'Project Harbor'}),issue('DEV-6','Canceled','canceled')]);
 assert.deepEqual(filterIssues(s,'Project Nimbus',now).map(i=>i.identifier),['DEV-2','DEV-4','DEV-1']);
 assert.equal(filterIssues(s,'Project Harbor',now).length,1);
});
test('invalid cache and duplicate IDs fail closed; demo and stale clearly distinct',()=>{
 const i=issue('DEV-1','Todo','unstarted'); const s=snapshot([i]);
 assert.deepEqual(parseSnapshot(JSON.stringify(s)),s); assert.equal(parseSnapshot(null),null);
 assert.throws(()=>parseSnapshot('{}'));assert.throws(()=>parseSnapshot(JSON.stringify(snapshot([i,i]))));
 assert.equal(freshness(s,now).stale,false);assert.equal(freshness(s,now+300000).stale,true);assert.equal(freshness({...s,source:'demo'},now).label,'DEMO DATA');
});
test('attention surfaces blocked agents, review, and coverage gaps without asserting merge readiness',()=>{
 const issues=[issue('DEV-1','In Progress','started'),issue('DEV-2','In Review','started'),issue('DEV-3','In Progress','started')];
 const agents=[{address:'t1',status:'blocked',title:'DEV-1'},{address:'t2',status:'idle',title:'DEV-3'}];
 const items=attention(issues,agents,matchAgents(agents,[]));
 assert.deepEqual(items.map(x=>x.kind),['blocked','review','unmatched']);assert.equal(items[0].address,'t1');
});

test('agent roster shows all sessions and only explicit ticket matches, even without a cache',()=>{
 const list=[
   {address:'t1',program:{name:'Codex'},status:'working',title:'DEV-9 feature',focused:true},
   {address:'t2',program:{name:'Claude Code'},status:'blocked',title:'Review architecture'},
   {address:'t3',status:'idle',title:'DEV-9 and DEV-90'},
   {address:'t4',status:'done',tab_name:'DEV-33'}
 ];
 const matches=matchAgents(list,[]);
 const s=snapshot([issue('DEV-9','In Progress','started',{title:'Ship feature'})]);
 const roster=agentRoster(list,matches,s);
 assert.equal(roster.length,4);
 assert.equal(roster[0].detail,'DEV-9 · Ship feature');assert.equal(roster[0].focused,true);
 assert.equal(roster[1].ticket,null);assert.equal(roster[1].detail,'Review architecture');
 assert.equal(roster[2].ticket,null);assert.equal(roster[3].ticket,'DEV-33');
 assert.equal(agentRoster(list,matches,null).length,4);
 assert.equal(agentRoster(list,matches,null)[0].ticket,'DEV-9');
});

test('worker status distinguishes online, failure, syncing and stale metadata',()=>{
 const status={version:1,phase:'idle',updatedAt:new Date(now).toISOString(),lastSuccessAt:null,requestId:'test-1',message:null};
 assert.deepEqual(parseWorkerStatus(JSON.stringify(status)),status);
 assert.equal(workerOnline(status,now),true);
 assert.equal(workerOnline(status,now+36000),false);
 assert.equal(workerOnline({...status,phase:'syncing'},now+120000),true);
 assert.equal(workerOnline({...status,phase:'syncing'},now+181000),false);
 assert.equal(workerOnline({...status,phase:'stopped'},now),false);
 assert.equal(workerOnline({...status,updatedAt:new Date(now+60000).toISOString()},now),false);
 assert.equal(parseWorkerStatus(null),null);
 assert.throws(()=>parseWorkerStatus(JSON.stringify({...status,requestId:'bad id'})));
});

import { parseGithubSnapshot, githubFreshness, visiblePRs, matchPRs, githubAttention, checkBadge, prCardBadge } from '../mods/engineering-ops/model.js';
const pr=(number,extra={})=>({number,title:'Example',ticketKey:'DEV-1',headSha:'a'.repeat(40),state:'OPEN',draft:false,checks:'SUCCESS',review:'APPROVED',mergeable:'MERGEABLE',updatedAt:new Date(now).toISOString(),closedAt:null,...extra});
const github=(prs,extra={})=>({version:1,source:'github',repository:'example-org/nimbus',project:'Project Nimbus',fetchedAt:new Date(now).toISOString(),prs,...extra});
test('GitHub cache enforces repository, schema and unique IDs',()=>{
 const s=github([pr(12)]);
 assert.deepEqual(parseGithubSnapshot(JSON.stringify(s),{repository:s.repository,project:s.project,team:"DEV"}),s);
 for(const bad of [github([pr(12),pr(12)]),github([pr(12,{checks:'ready'})]),github([pr(0)]),github([pr(12,{headSha:'main'})]),github([pr(12)],{repository:'other/repo'}),github([pr(12)],{project:'Project Harbor'})]) assert.throws(()=>parseGithubSnapshot(JSON.stringify(bad),{repository:s.repository,project:s.project,team:"DEV"}));
});
test('explicit exact PR and project association, no demo or unrelated ticket matches',()=>{
 const i=issue('DEV-1','In Progress','started');
 const g=github([pr(1),pr(2,{ticketKey:'DEV-10'}),pr(3,{ticketKey:null}),pr(4,{state:'MERGED',closedAt:new Date(now-1000).toISOString()})]);
 const s=snapshot([i]);
 assert.deepEqual(matchPRs(i,s,g,now).map(p=>p.number),[1,4]);
 assert.deepEqual(matchPRs({...i,project:'Project Harbor'},s,g,now),[]);
 assert.deepEqual(matchPRs(i,{...s,source:'demo'},g,now),[]);
 assert.deepEqual(visiblePRs(g,'Project Harbor',now),[]);
 assert.deepEqual(visiblePRs(github([pr(1,{state:'CLOSED',closedAt:new Date(now-8*86400000).toISOString()})]),'All',now),[]);
});
test('GitHub failure/offline/stale data never reports current CI success or raises a current alert',()=>{
 const worker={phase:'idle',updatedAt:new Date(now).toISOString()};
 const g=github([pr(1)]);
 assert.equal(githubFreshness(g,worker,'',now).stale,false);
 for(const w of [null,{...worker,phase:'error'},{...worker,phase:'syncing'},{...worker,phase:'stopped'},{...worker,updatedAt:new Date(now-60000).toISOString()}]) assert.equal(githubFreshness(g,w,'',now).stale,true);
 assert.equal(githubFreshness(g,worker,'Unreadable',now).stale,true);
 assert.equal(githubFreshness({...g,fetchedAt:new Date(now-600000).toISOString()},worker,'',now).stale,true);
 assert.equal(checkBadge(pr(1),true).label,'CI cached');
 const failed=[pr(1,{checks:'FAILURE',mergeable:'CONFLICTING'}),pr(2,{review:'CHANGES_REQUESTED'}),pr(3,{checks:'PENDING'}),pr(4,{state:'MERGED',checks:'FAILURE'})];
 assert.equal(githubAttention(failed,false).length,2);
 assert.equal(githubAttention(failed,true).length,0);
 assert.equal(checkBadge(pr(1,{checks:'UNKNOWN'})).label,'CI unknown');
 assert.equal(checkBadge(pr(1,{checks:'NONE'})).label,'No CI reported');
});

test('card summary never represents multiple PRs as one passed check',()=>{
 assert.equal(prCardBadge([pr(1),pr(2,{checks:'FAILURE'})],false).label,'CI failure');
 assert.equal(prCardBadge([pr(1),pr(2)],false).label,'Multiple PRs');
 assert.equal(prCardBadge([pr(1,{state:'MERGED'})],false).label,'PR merged');
 assert.equal(prCardBadge([pr(1)],true).label,'PR cached');
});

import { agentTicketKeys, filterPRs, prCounts, prFilterNeedsLive, SPLIT_PRESETS } from '../mods/engineering-ops/model.js';
test('PR filters separate drafts, explicitly required review, current failures, and recent history',()=>{
 const all=[
   pr(1,{draft:true,review:'REVIEW_REQUIRED'}), pr(2,{review:'REVIEW_REQUIRED'}),
   pr(3,{review:'UNKNOWN',checks:'FAILURE'}),pr(4,{checks:'ERROR',review:'CHANGES_REQUESTED'}),
   pr(5,{state:'MERGED',checks:'FAILURE'}),pr(6,{state:'CLOSED',review:'REVIEW_REQUIRED'})
 ];
 const ids=(key,stale=false)=>filterPRs(all,key,stale).map(p=>p.number);
 assert.deepEqual(ids('open'),[1,2,3,4]);
 assert.deepEqual(ids('draft'),[1]);
 assert.deepEqual(ids('review'),[2]);
 assert.deepEqual(ids('failed'),[3,4]);
 assert.deepEqual(ids('merged'),[5]);
 assert.deepEqual(ids('closed'),[6]);
 assert.deepEqual(ids('review',true),[]);
 assert.deepEqual(ids('failed',true),[]);
 assert.deepEqual(ids('merged',true),[5]);
 assert.equal(prFilterNeedsLive('failed'),true);
 assert.equal(prCounts(all,false).failed,2);
 assert.equal(prCounts(all,false).review,1);
 assert.ok(Object.values(prCounts(all,true)).every(n=>n===null));
 assert.deepEqual(filterPRs(all,'invalid'),[]);
});
test('session metadata changes are re-evaluated without guessing from terminal output',()=>{
 const a={address:'t1',pane:'p1',title:'DEV-22 build',tab_name:'DEV-11',status:'working',space_name:'Example'};
 const panes=[{pane:'p1',name:'DEV-11',title:'DEV-22 build',branch:'main'}];
 const matches=matchAgents([a],panes);
 assert.equal(matches.size,0);
 assert.deepEqual(agentTicketKeys(a,panes[0]).sort(),['DEV-11','DEV-22']);
 const roster=agentRoster([a],matches,null,panes);
 assert.equal(roster[0].ticket,null);
 assert.equal(roster[0].sessionTitle,'DEV-22 build');
 assert.equal(roster[0].conflictingKeys.length,2);
 const updated={...a,tab_name:'DEV-22'};
 const updatedPanes=[{...panes[0],name:'DEV-22'}];
 assert.equal(agentRoster([updated],matchAgents([updated],updatedPanes),null,updatedPanes)[0].ticket,'DEV-22');
});
test('split presets keep both panels present and preserve the existing balanced ratio',()=>{
 assert.deepEqual(SPLIT_PRESETS.map(p=>[p.board,p.terminal]),[[5,1],[3,2],[1,5]]);
 assert.ok(SPLIT_PRESETS.every(p=>p.board>0&&p.terminal>0));
});

test('stable names come from explicit non-ticket pane labels or workspace, not old conversation titles',()=>{
 const list=[
   {address:'t1',pane:'p1',pane_name:'Engineering Lead',space_name:'Example Core',title:'DEV-1 old task',program:{name:'Codex'}},
   {address:'t2',pane:'p2',pane_name:'DEV-2',space_name:'Example MCP',title:'DEV-2 work',program:{name:'Codex'}},
   {address:'t3',pane:'p3',space_name:'Example MCP',title:'Other task',program:{name:'Claude Code'}}
 ];
 const s=snapshot([issue('DEV-1','In Progress','started',{title:'Real ticket title'})]);
 const roster=agentRoster(list,matchAgents(list,[]),s);
 assert.equal(roster[0].displayName,'Engineering Lead');
 assert.equal(roster[0].issueTitle,'Real ticket title');
 assert.equal(roster[0].ticket,'DEV-1');
 assert.equal(roster[1].displayName,'Example MCP (t2)');
 assert.equal(roster[2].displayName,'Example MCP (t3)');
 assert.equal(roster[2].ticket,null);
});

import {describeAgentContext,visibleBoardLanes} from '../mods/engineering-ops/model.js';
test('historical ticket labels remain readable but never enter the current Done lane',()=>{
 const list=[{address:'t1',title:'DEV-1 old conversation',status:'idle'},{address:'t2',title:'DEV-2 current session',status:'working'},{address:'t3',title:'Coordinate engineers',status:'idle'}];
 const old=issue('DEV-1','Done','completed',{title:'Completed feature',completedAt:'2026-11-30T00:00:00Z'});
 const s=snapshot([old]);
 const roster=agentRoster(list,matchAgents(list,[]),s);
 assert.equal(filterIssues(s,'All',now).length,0);
 assert.deepEqual(describeAgentContext(roster[0],true),{label:'DEV-1',detail:'Done · Completed feature',tone:'done'});
 assert.deepEqual(describeAgentContext(roster[0],false),{label:'DEV-1',detail:'Cached · Done · Completed feature',tone:'queue'});
 assert.deepEqual(describeAgentContext(roster[1],true),{label:'DEV-2',detail:'Session: DEV-2 current session',tone:'queue'});
 assert.deepEqual(describeAgentContext(roster[2],true),{label:'Unlinked',detail:'Session: Coordinate engineers',tone:'backlog'});
 assert.equal(roster[0].status,'idle');
 assert.equal(roster[1].status,'working');
});
test('backlog and review visibility are independent, collapsed by default',()=>{
 const keys=options=>visibleBoardLanes(options).map(l=>l.key);
 assert.deepEqual(keys(),['queue','working','done']);
 assert.deepEqual(keys({showBacklog:true}),['backlog','queue','working','done']);
 assert.deepEqual(keys({showReview:true}),['queue','working','review','done']);
 assert.deepEqual(keys({showBacklog:true,showReview:true}),['backlog','queue','working','review','done']);
});

test('attention groups only explicit current blockers and reviews as actionable',()=>{
 const issues=[issue('DEV-1','In Progress','started'),issue('DEV-2','In Review','started'),issue('DEV-3','In Progress','started')];
 const agents=[{address:'t1',title:'DEV-1',status:'blocked'}];
 const matches=matchAgents(agents,[]);
 const prs=[pr(7,{review:'REVIEW_REQUIRED'}),pr(8,{draft:true,review:'REVIEW_REQUIRED'}),pr(9,{checks:'FAILURE',review:'REVIEW_REQUIRED'}),pr(10,{state:'MERGED',review:'REVIEW_REQUIRED'})];
 const groups=attentionGroups(issues,agents,matches,true,prs,false);
 assert.deepEqual(groups.actionable.map(i=>i.kind),['blocked','github','review','review']);
 assert.deepEqual(groups.actionable.filter(i=>i.pr).map(i=>i.pr),[9,7]);
 assert.equal(groups.coverage.length,1);
 assert.match(groups.coverage[0].title,/DEV-3/);
 const stale=attentionGroups(issues,agents,matches,false,prs,true);
 assert.deepEqual(stale.actionable.map(i=>i.kind),['blocked']);
 assert.deepEqual(stale.coverage,[]);
});

import { parseTracking, trackingIdentity, updateTracking, trackedTicket, matchTrackedAgents, trackedAgentRoster, describeTrackedContext, agentAttention, trackingChoices } from '../mods/engineering-ops/model.js';
test('explicit assignments override old session hints without relying on status or guessing',()=>{
 const a={address:'t1',pane:'p1',space:'space1',tab:'tab1',program:{name:'Codex'},title:'DEV-1 old',status:'working'};
 const s=snapshot([issue('DEV-2','In Progress','started',{title:'Actual assignment'})]);
 const empty=parseTracking(null);
 assert.equal(matchTrackedAgents([a],empty).size,0);
 assert.match(describeTrackedContext(trackedAgentRoster([a],s,[],empty)[0],true).detail,/Session hint: DEV-1/);
 const state=updateTracking(empty,a,'DEV-2',now);
 assert.equal(trackedTicket(a,state).ticket,'DEV-2');
 assert.equal(matchTrackedAgents([a],state).get('DEV-2')[0],a);
 assert.deepEqual(describeTrackedContext(trackedAgentRoster([a],s,[],state)[0],true),{label:'DEV-2',detail:'Assigned · In Progress · Actual assignment',tone:'queue'});
 assert.equal(trackedTicket({...a,pane:'p2'},state),null);
 assert.equal(trackedTicket({...a,program:{name:'Claude Code'}},state),null);
 assert.equal(trackedTicket({...a,tab:'other'},state),null);
 assert.equal(trackedTicket({...a,title:'DEV-99 different title',status:'idle'},state).ticket,'DEV-2');
 assert.equal(updateTracking(state,a,null).records.length,0);
 assert.throws(()=>updateTracking(state,a,'DEV-2 extra'));
 assert.throws(()=>updateTracking(state,{...a,pane:null},'DEV-2'));
 assert.throws(()=>parseTracking({version:1,records:[state.records[0],state.records[0]]}));
 assert.equal(trackingIdentity({...a,pane:null}),null);
});
test('ticket choices include active, backlog and recent completed context independently',()=>{
 const s=snapshot([issue('DEV-1','Backlog','backlog'),issue('DEV-2','Todo','unstarted'),issue('DEV-3','Done','completed'),issue('DEV-4','In Progress','started'),issue('DEV-5','Canceled','canceled')]);
 assert.deepEqual(trackingChoices(s).map(i=>i.identifier),['DEV-4','DEV-2']);
 assert.deepEqual(trackingChoices(s,'backlog').map(i=>i.identifier),['DEV-1']);
 assert.deepEqual(trackingChoices(s,'done').map(i=>i.identifier),['DEV-3']);
});
test('agent blocked is a needs-you signal and not confirmed approval',()=>{
 assert.equal(agentAttention({status:'blocked'}).label,'Needs you');
 assert.match(agentAttention({status:'blocked'}).detail,/Approval or input may be needed/);
 for(const status of ['working','done','idle','unknown',null]) assert.equal(agentAttention({status}),null);
});

test('explicit live labels supersede owner assignments, never trust other or dead terminals',()=>{
 const a={address:'machine/t1',pane:'p1',program:{name:'Codex'},title:'DEV-9',status:'working'};
 const state=updateTracking(parseTracking(null),a,'DEV-2');
 const t={address:a.address,state:'live',turn:4,labels:{'engineering-ops.assignment':'v1:4:DEV-3'}};
 assert.ok(matchTrackedAgents([a],state,[t]).has('DEV-3'));
 assert.ok(matchTrackedAgents([a],state,[{...t,address:'elsewhere/t1'}]).has('DEV-2'));
 assert.ok(matchTrackedAgents([a],state,[{...t,state:'dead'}]).has('DEV-2'));
 assert.ok(matchTrackedAgents([a],state,[t,t]).has('DEV-2'));
 assert.ok(matchTrackedAgents([a],state,[{...t,labels:{'engineering-ops.assignment':'invalid'}}]).has('DEV-2'));
 assert.equal(matchTrackedAgents([a],state,[{...t,labels:{'engineering-ops.assignment':'v1:4:none'}}]).size,0);
});
test('permission, question, auth and generic blockers are distinct and clear on status change',()=>{
 const a={address:'host/t1',status:'blocked'};
 const t={address:a.address,state:'live',status:'blocked',report:{state:'blocked',kind:'permission'}};
 assert.equal(agentAttention(a,[t]).label,'Approval requested');
 assert.equal(agentAttention(a,[t]).approval,true);
 assert.equal(agentAttention(a,[{...t,report:{state:'blocked',kind:'question'}}]).label,'Question');
 assert.equal(agentAttention(a,[{...t,report:{state:'blocked',kind:'auth'}}]).label,'Auth needed');
 for(const stale of [{...t,address:'other/t1'},{...t,state:'dead'},{...t,status:'working'},{...t,report:{state:'done',kind:'permission'}},{...t,report:{state:'blocked',kind:'unknown'}}]){
   assert.equal(agentAttention(a,[stale]).label,'Needs you');
   assert.equal(agentAttention(a,[stale]).approval,false);
 }
 assert.equal(agentAttention({...a,status:'working'},[t]),null);
});

import { DECISION_LABEL, REPORTED_TICKET_LABEL, reportedDecision } from '../mods/engineering-ops/model.js';
test('business decisions require an explicit matching live assignment and remain independent of agent state',()=>{
 const a={address:'host/t1',status:'idle',title:'DEV-7 old'};
 const t={address:a.address,state:'live',status:'idle',labels:{[REPORTED_TICKET_LABEL]:'DEV-1',[DECISION_LABEL]:'DEV-1'}};
 for(const state of ['idle','working','done','blocked']) assert.equal(reportedDecision({...a,status:state},[t]).ticket,'DEV-1');
 const withLabels=(ticket,decision)=>({...t,labels:{[REPORTED_TICKET_LABEL]:ticket,[DECISION_LABEL]:decision}});
 for(const bad of [withLabels('DEV-2','DEV-1'),withLabels('DEV-1','none'),withLabels('DEV-1','please approve'),withLabels('DEV-1','unlinked'),withLabels('none','DEV-1'),withLabels(undefined,'DEV-1'),{...t,address:'other/t1'},{...t,state:'dead'}]) assert.equal(reportedDecision(a,[bad]),null);
 assert.equal(reportedDecision(a,[t,t]),null);
 assert.deepEqual(reportedDecision(a,[withLabels('none','unlinked')]).ticket,null);
 assert.equal(agentAttention(a,[t]),null);
});
test('a decision is actionable without Linear or GitHub and never double-counts a native blocker',()=>{
 const a={address:'t1',status:'idle'};
 const t={address:a.address,state:'live',turn:1,status:'idle',labels:{'engineering-ops.assignment':'v1:1:DEV-1',[DECISION_LABEL]:'DEV-1'}};
 const issues=[issue('DEV-1','In Progress','started')], matches=matchTrackedAgents([a],parseTracking(null),[t]);
 const group=attentionGroups(issues,[a],matches,true,[],false,[t]);
 assert.equal(group.actionable.length,1);
 assert.equal(group.actionable[0].kind,'decision');
 assert.equal(group.coverage.length,0);
 const stale=attentionGroups(issues,[a],matches,false,[],true,[t]);
 assert.equal(stale.actionable.length,1);
 const blocked={...a,status:'blocked'}, permission={...t,status:'blocked',report:{state:'blocked',kind:'permission'}};
 const both=attentionGroups(issues,[blocked],matches,true,[],false,[permission]);
 assert.equal(both.actionable.length,1);
 assert.equal(both.actionable[0].kind,'blocked');
 assert.match(both.actionable[0].detail,/Approval requested.*Decision needed/);
 assert.equal(attentionGroups(issues,[a],matches,true,[],false,[{...t,labels:{'engineering-ops.assignment':'v1:1:DEV-1'}}]).actionable.length,0);
});

import { syncHealth } from '../mods/engineering-ops/model.js';
import { nativeCoreHealth, providerHealthState, bridgeHealth, readBridgeObservation, reducedIntegrationHealth, BRIDGE_HEALTH_TTL } from '../mods/engineering-ops/model.js';

test('native Core health distinguishes ready, partial, unavailable and empty reports without exposing identities',()=>{
 const machines=[{name:null,layout:'ready'},{name:'fabricated-private-host',layout:'ready'}];
 const spaces=[{id:'fabricated-private-space',machine:null},{id:'example-space',machine:machines[1].name}];
 const ready=nativeCoreHealth({machines,spaces,agents:[],now});
 assert.equal(ready.state,'current');assert.equal(ready.label,'Layout ready');
 assert.deepEqual(ready.facts.slice(0,3),[['Machines ready','2 / 2'],['Spaces reported','2'],['Agent reports','0']]);
 assert.doesNotMatch(JSON.stringify(ready),/fabricated-private/);
 const partial=nativeCoreHealth({machines:[machines[0],{...machines[1],layout:'unavailable'}],spaces,agents:[],now});
 assert.equal(partial.state,'partial');assert.match(partial.detail,/incomplete/);
 for(const invalid of [{machines:null,spaces,agents:[]},{machines,spaces:[...spaces,spaces[0]],agents:[]},{machines:[],spaces:[],agents:[]}]){
   const h=nativeCoreHealth({...invalid,now});assert.equal(h.state,'unavailable');assert.equal(h.facts[1][1],'Unknown');
 }
 assert.equal(nativeCoreHealth({machines:[machines[0]],spaces,agents:[],now}).state,'partial');
});

test('provider state retains cached data independently of worker status and omits detail in reduced contract',()=>{
 const worker={phase:'idle',updatedAt:new Date(now).toISOString(),lastSuccessAt:new Date(now).toISOString()};
 const recent=snapshot([]);
 const current=syncHealth('Linear',{snapshot:recent,worker,now});
 const cached=syncHealth('Linear',{snapshot:recent,worker:{...worker,phase:'error',message:'fabricated-private-string'},now});
 const demo=syncHealth('Linear',{snapshot:{...recent,source:'demo'},worker,now});
 assert.equal(providerHealthState(current),'current');assert.equal(providerHealthState(cached),'cached');
 assert.equal(providerHealthState(demo),'demo');assert.equal(providerHealthState(syncHealth('Linear',{now})),'unavailable');
 assert.deepEqual(reducedIntegrationHealth([current,cached,demo,bridgeHealth({setup:'configured'})]),[
   {source:'Linear',state:'current'},{source:'Linear',state:'cached'},{source:'Linear',state:'demo'},{source:'Android bridge',state:'unknown'}]);
});

test('manual bridge receipt must match exact request and stay fresh; phone remains unverified',()=>{
 const receipt={version:1,requestId:'example-123',observedAt:new Date(now).toISOString(),listener:true,process:false};
 const observation=readBridgeObservation(JSON.stringify(receipt),receipt.requestId);
 assert.equal(readBridgeObservation(JSON.stringify(receipt),'other-request'),null);
 assert.throws(()=>readBridgeObservation(JSON.stringify({...receipt,extra:'private'}),receipt.requestId));
 assert.throws(()=>readBridgeObservation(JSON.stringify({...receipt,listener:'yes'}),receipt.requestId));
 assert.throws(()=>readBridgeObservation('x'.repeat(1025),receipt.requestId));
 const h=(overrides={})=>bridgeHealth({setup:'configured',observation,requestedAt:now,now,...overrides});
 assert.equal(h().label,'Listener observed');assert.equal(h().state,'observed');
 assert.deepEqual(h().facts.find(x=>x[0]==='Phone connection'),['Phone connection','Not verified by desktop']);
 assert.doesNotMatch(JSON.stringify(h()),/example-123/);
 assert.equal(h({now:now+BRIDGE_HEALTH_TTL+1}).label,'Observation expired');
 assert.equal(h({requestedAt:now+2000}).label,'Invalid observation');
 assert.equal(h({observation:{...observation,observedAt:new Date(now+11000).toISOString()}}).label,'Invalid observation');
 assert.equal(h({observation:{...observation,listener:null}}).label,'Listener check unavailable');
 assert.equal(h({observation:{...observation,listener:false}}).label,'No listener observed');
 assert.equal(h({observation:null}).label,'Check pending');
 assert.equal(h({setup:'optional'}).label,'Optional / not checked');
 assert.equal(h({setup:'unknown'}).state,'unavailable');
 assert.equal(h({readError:true}).label,'Check unavailable');
});
test('sync health separates heartbeat, last success, cache age and record count',()=>{
 const stamp=new Date(now).toISOString(), worker={phase:'idle',updatedAt:stamp,lastSuccessAt:stamp};
 const cache=snapshot([]);
 const h=(overrides={})=>syncHealth('Linear',{snapshot:cache,worker,now,...overrides});
 assert.equal(h().label,'Current');assert.equal(h().records,0);
 assert.equal(h().worker,'Polling');assert.equal(h().cache,'Recent');
 assert.match(h().lastSuccess,/just now.*UTC/);
 assert.equal(h({worker:null}).label,'Offline');
 assert.equal(h({worker:null}).records,0);
 assert.equal(h({snapshot:null}).records,null);
 assert.equal(h({snapshot:null}).label,'No cache');
 assert.equal(h({worker:{...worker,phase:'stopped'}}).label,'Stopped');
 assert.equal(h({worker:{...worker,updatedAt:new Date(now-35001).toISOString()}}).worker,'Heartbeat expired');
 assert.equal(h({snapshot:{...cache,fetchedAt:new Date(now-300000).toISOString()}}).label,'Stale');
 assert.equal(h({snapshot:{...cache,fetchedAt:new Date(now+61000).toISOString()}}).label,'Time invalid');
 assert.equal(h({worker:{...worker,updatedAt:new Date(now+11000).toISOString()}}).label,'Time invalid');
 assert.equal(h({statusError:true}).label,'Status unavailable');
 assert.equal(h({cacheError:true}).label,'Cache error');
 assert.equal(h({snapshot:{...cache,source:'demo'}}).label,'Demo');
 assert.equal(h({requested:true}).label,'Syncing');
 assert.equal(h({worker:{...worker,phase:'syncing'}}).label,'Syncing');
 assert.equal(h({worker:{...worker,lastSuccessAt:null}}).lastSuccess,'Not reported');
 const old=github([],{fetchedAt:new Date(now-599999).toISOString()});
 assert.equal(syncHealth('GitHub',{snapshot:old,worker,now}).label,'Current');
 assert.equal(syncHealth('GitHub',{snapshot:{...old,fetchedAt:new Date(now-600000).toISOString()},worker,now}).label,'Stale');
});
test('sync health classifies current error without exposing arbitrary worker message',()=>{
 const w={phase:'error',updatedAt:new Date(now).toISOString(),lastSuccessAt:null};
 const err=(message)=>syncHealth('GitHub',{snapshot:github([]),worker:{...w,message},now});
 assert.equal(err('GitHub HTTP 401; verify permissions').label,'Error');
 assert.match(err('GitHub HTTP 401; private-value').detail,/authentication rejected/);
 assert.match(err('GitHub HTTP 403; verify scopes').detail,/permissions or rate limit/);
 assert.match(err('GitHub HTTP 429; verify scopes').detail,/rate limited/);
 assert.match(err('Could not read GitHub response; check network and API availability').detail,/connectivity/);
 assert.doesNotMatch(JSON.stringify(err('GitHub HTTP 401; fabricated-private-value')),/fabricated-private-value/);
 assert.doesNotMatch(JSON.stringify(err('arbitrary fabricated-private-value')),/fabricated-private-value/);
 assert.equal(syncHealth('GitHub',{snapshot:github([]),worker:{...w,updatedAt:new Date(now-36000).toISOString()},now}).label,'Offline');
});

import fs from 'node:fs';
import { parseIntegrationConfig } from '../mods/engineering-ops/model.js';
import { parseIntegrationConfig as parseRailConfig } from '../mods/engineering-ops-agents/model.js';
const configCases=JSON.parse(fs.readFileSync(new URL('./fixtures/integration-config-cases.json',import.meta.url),'utf8'));
test('both mod models agree on the portable configuration contract',()=>{
  for(const parse of [parseIntegrationConfig,parseRailConfig]){
    for(const c of configCases){
      if(c.valid) assert.deepEqual(parse(c.raw),c.raw===null?null:JSON.parse(c.raw),c.name);
      else assert.throws(()=>parse(c.raw),{message:'Invalid integration configuration'},c.name);
    }
    assert.throws(()=>parse(' '.repeat(16385)),/Invalid integration configuration/);
    const sample=fs.readFileSync(new URL('../examples/integration-config.example.json',import.meta.url),'utf8');
    assert.equal(parse(sample).github,null);
  }
});

import {parseLinearCatalog,selectedConfig,parsePortableBoard} from '../mods/engineering-ops/model.js';
test('portable catalog selection validates one team, project membership and freshness',()=>{
  const cat={version:1,source:'demo',fetchedAt:new Date(now).toISOString(),teams:[
    {key:'ENG',name:'Engineering',projects:['Project Atlas','Project Horizon'],excluded:0},
    {key:'OPS',name:'Operations',projects:['Project Cedar'],excluded:0}
  ]};
  assert.deepEqual(parseLinearCatalog(JSON.stringify(cat)),cat);
  const config=selectedConfig(cat,'ENG',['Project Horizon','Project Atlas'],null,now);
  assert.deepEqual(config.linear.projects,['Project Atlas','Project Horizon']);
  assert.throws(()=>selectedConfig(cat,'ENG',['Project Cedar'],null,now));
  assert.throws(()=>selectedConfig(cat,'ENG',[],null,now));
  assert.throws(()=>selectedConfig(cat,'ENG',['Project Atlas'],null,now+86400000));
  const previous={...config,github:{repository:'example-org/example',project:'Project Atlas'}};
  assert.deepEqual(selectedConfig(cat,'ENG',['Project Atlas'],previous,now).github,previous.github);
  assert.equal(selectedConfig(cat,'ENG',['Project Horizon'],previous,now).github,null);
  assert.equal(selectedConfig(cat,'OPS',['Project Cedar'],previous,now).github,null);
  assert.throws(()=>parseLinearCatalog(JSON.stringify({...cat,teams:[cat.teams[0],cat.teams[0]]})));
  const board={version:1,source:'linear',team:'ENG',projects:config.linear.projects,fetchedAt:new Date(now).toISOString(),
    scope:config,issues:[issue('ENG-1','Todo','unstarted',{project:'Project Atlas'})]};
  assert.equal(parsePortableBoard(JSON.stringify(board),config).issues.length,1);
  assert.throws(()=>parsePortableBoard(JSON.stringify(board),selectedConfig(cat,'ENG',['Project Horizon'],null,now)));
  assert.throws(()=>parsePortableBoard(JSON.stringify({...board,issues:[issue('OPS-1','Todo','unstarted',{project:'Project Atlas'})]}),config));
  assert.throws(()=>parsePortableBoard(JSON.stringify({...board,issues:[issue('ENG-1','Todo','unstarted',{project:'Project Cedar'})]}),config));
  assert.throws(()=>parsePortableBoard(JSON.stringify({...board,scope:undefined}),config));
});

import {parseGithubCatalog,withGithubMapping,parsePortableGithub} from '../mods/engineering-ops/model.js';
test('portable GitHub mapping and cache are limited to the selected full scope',()=>{
 const cfg={version:1,linear:{team:'ENG',projects:['Project Atlas','Project Horizon']},github:null};
 const gh={version:1,source:'github',repository:'example-org/example',fetchedAt:new Date(now).toISOString()};
 assert.deepEqual(parseGithubCatalog(JSON.stringify(gh)),gh);
 const config=withGithubMapping(cfg,gh,'Project Atlas',now);
 assert.deepEqual(config.github,{repository:gh.repository,project:'Project Atlas'});
 assert.equal(withGithubMapping(config,null,null,now).github,null);
 assert.throws(()=>withGithubMapping(cfg,gh,'Other',now));
 assert.throws(()=>withGithubMapping(cfg,gh,'Project Atlas',now+86400000));
 assert.throws(()=>parseGithubCatalog(JSON.stringify({...gh,repository:'https://example.com/a'})));
 const data={...github([]),...gh,project:'Project Atlas',scope:config,team:'ENG'};
 assert.deepEqual(parsePortableGithub(JSON.stringify(data),config),data);
 assert.equal(parsePortableGithub(JSON.stringify(data),cfg),null);
 assert.throws(()=>parsePortableGithub(JSON.stringify({...data,repository:'another-org/repo'}),config));
 assert.throws(()=>parsePortableGithub(JSON.stringify({...data,team:'OPS'}),config));
 assert.throws(()=>parsePortableGithub(JSON.stringify({...data,scope:undefined}),config));
 assert.throws(()=>parsePortableGithub(JSON.stringify(data),withGithubMapping(cfg,gh,'Project Horizon',now)));
 assert.equal(githubFreshness(data,null,'',now).stale,true);
});

import {parseScopedWorker} from '../mods/engineering-ops/model.js';
test('worker must match exact configured scope and successful snapshot timestamp',()=>{
 const config={version:1,linear:{team:'ENG',projects:['Project Atlas']},github:null};
 const stamp=new Date(now).toISOString();
 const data={source:'linear',fetchedAt:stamp};
 const status={version:1,scope:config,phase:'idle',updatedAt:stamp,lastSuccessAt:stamp,requestId:null,message:null};
 const parse=(s=status,c=config,d=data)=>parseScopedWorker(JSON.stringify(s),c,d);
 assert.deepEqual(parse(),status);
 assert.equal(parse({...status,scope:{...config,linear:{team:'OPS',projects:['Project Atlas']}}}),null);
 assert.equal(parse({...status,lastSuccessAt:new Date(now-1).toISOString()}),null);
 assert.equal(parse(status,config,{...data,source:'demo'}),null);
 assert.equal(parse(status,null),null);
 assert.equal(parse({...status,scope:undefined}),null);
 assert.equal(parse({...status,phase:'error'}).phase,'error');
 assert.throws(()=>parseGithubSnapshot(JSON.stringify(github([]))),/scope required/);
});

import {searchedIssues, hiddenActiveTickets, matchesAgentSearch, linearIssueUrl, sharedSearch, SEARCH_KEY} from '../mods/engineering-ops/model.js';
test('search includes hidden lanes and older cached completions, with exact complete ticket IDs',()=>{
 const rows=[issue('DEV-1','In Review','started',{title:'Improve widget'}),issue('DEV-10','Todo','unstarted',{title:'Widget followup'}),issue('DEV-2','Done','completed',{completedAt:'2026-12-01T00:00:00Z',title:'Older work'}),issue('DEV-3','Todo','unstarted',{project:'Project Harbor',title:'Widget'})];
 const r=[{assignment:{ticket:'DEV-1'},displayName:'Review Agent',status:'working'}];
 const s=snapshot(rows);
 assert.deepEqual(searchedIssues(s,'All','dev-1',r,now).map(i=>i.identifier),['DEV-1']);
 assert.deepEqual(searchedIssues(s,'Project Nimbus','widget',r,now).map(i=>i.identifier),['DEV-1','DEV-10']);
 assert.deepEqual(searchedIssues(s,'All','older',r,now).map(i=>i.identifier),['DEV-2']);
 assert.deepEqual(searchedIssues(s,'All','review agent',r,now).map(i=>i.identifier),['DEV-1']);
 assert.equal(matchesAgentSearch({...r[0],issueTitle:'Improve widget'},'widget'),true);
 assert.equal(matchesAgentSearch({...r[0],issueTitle:'Improve widget'},'DEV-10'),false);
 assert.equal(matchesAgentSearch({...r[0],sessionHints:['DEV-10']},'DEV-10'),false);
 assert.deepEqual(searchedIssues(s,'All','',r,now).map(i=>i.identifier),['DEV-1','DEV-10','DEV-3']);
 assert.equal(sharedSearch({shared:key=>key===SEARCH_KEY?'  DEV-1  ':null}),'DEV-1');
 assert.equal(sharedSearch({shared(){throw Error('missing')}}),'');
});
test('active exceptions remain scoped, use explicit assignments, and never invent ticket metadata',()=>{
 const rows=[issue('DEV-1','In Review','started'),issue('DEV-2','Done','completed',{completedAt:'2026-12-01T00:00:00Z'}),issue('DEV-3','Todo','unstarted',{project:'Project Harbor'})];
 const r=[
  {address:'a',assignment:{ticket:'DEV-1'},status:'working',displayName:'Agent A'},
  {address:'b',assignment:{ticket:'DEV-1'},status:'blocked',displayName:'Agent B'},
  {address:'c',assignment:{ticket:'DEV-2'},status:'working'},
  {address:'d',assignment:{ticket:'DEV-3'},status:'working'},
  {address:'e',assignment:{ticket:'DEV-4'},status:'working'},
  {address:'f',assignment:{ticket:'DEV-5'},status:'idle'},
  {address:'g',sessionHints:['DEV-6'],status:'working'}
 ];
 const s=snapshot(rows);
 let found=hiddenActiveTickets(s,'All',r,[rows[2]]);
 assert.deepEqual(found.map(x=>x.ticket),['DEV-1','DEV-2','DEV-4']);
 assert.equal(found[0].agents.length,2);
 assert.equal(found[1].issue.status,'Done');
 assert.equal(found[2].issue,null);
 assert.deepEqual(hiddenActiveTickets(s,'Project Nimbus',r,[]).map(x=>x.ticket),['DEV-1','DEV-2']);
 assert.deepEqual(hiddenActiveTickets(s,'All',r,[],'DEV-4').map(x=>x.ticket),['DEV-4']);
});
test('Linear links accept only scoped provider URLs for exactly the requested ticket',()=>{
 const valid='https://linear.app/example/issue/DEV-1/fix-widget';
 const s=snapshot([issue('DEV-1','Todo','unstarted',{url:valid})]);
 assert.equal(linearIssueUrl(s,'DEV-1'),valid);
 assert.equal(linearIssueUrl({...s,source:'demo'},'DEV-1'),null);
 assert.equal(linearIssueUrl(s,'DEV-2'),null);
 for(const url of [valid+'\n',valid+'?x=1',valid.replace('/DEV-1/','/DEV-10/'),valid.replace('https:','http:'),valid.replace('linear.app','linear.app.evil.test'),valid.replace('linear.app','user@linear.app'), 'javascript:alert(1)']){
  assert.equal(linearIssueUrl(snapshot([issue('DEV-1','Todo','unstarted',{url})]),'DEV-1'),null);
 }
});

import {attentionAgentTarget,resolveAttentionAgent,attentionAgentContext,agentAttentionOrder} from '../mods/engineering-ops/model.js';
test('Attention explicitly prioritizes native permissions, questions, auth, error, blocked, decisions and PR signals',()=>{
 const agent=(address,status)=>({address,pane:'p-'+address,space:'s',tab:'tab',program:{name:'Codex'},status,pane_name:address});
 const list=[agent('generic','blocked'),agent('decision','idle'),agent('error','error'),agent('auth','blocked'),agent('permission','blocked'),agent('question','blocked')];
 const terms=list.map(a=>({address:a.address,state:'live',turn:1,status:a.status,report:{state:a.status,kind:a.address},labels:
   a.address==='decision'?{[REPORTED_TICKET_LABEL]:'none',[DECISION_LABEL]:'unlinked'}:{}}));
 const prs=[pr(10,{review:'REVIEW_REQUIRED'}),pr(11,{review:'CHANGES_REQUESTED'}),pr(12,{mergeable:'CONFLICTING'}),pr(13,{draft:true,review:'REVIEW_REQUIRED'})];
 const rows=attentionGroups([issue('DEV-1','In Review','started')],list,new Map(),true,prs,false,terms).actionable;
 assert.deepEqual(rows.map(r=>r.rank),[1,2,2,3,4,5,6,7,8,9]);
 assert.deepEqual(rows.filter(r=>r.address).map(r=>r.address),['permission','auth','question','error','generic','decision']);
 assert.match(rows.find(r=>r.address==='error').detail,/Agent error/);
 assert.doesNotMatch(rows.find(r=>r.address==='error').detail,/Approval requested/);
 const roster=trackedAgentRoster(list,null,[],parseTracking(null),terms);
 assert.deepEqual([...roster].sort((a,b)=>agentAttentionOrder(a)-agentAttentionOrder(b)).map(a=>a.address),['permission','auth','question','error','generic','decision']);
 assert.equal(attentionGroups([],list,new Map(),false,prs,true,terms).actionable.length,6);
});

test('Attention target is unique and bound to native identity and current turn, not an address alone',()=>{
 const a={address:'t1',pane:'p1',tab:'tab1',space:'s1',program:{name:'Codex'},status:'blocked'};
 const term={address:'t1',state:'live',turn:5,status:'blocked',report:{state:'blocked',kind:'permission'}};
 const target=attentionAgentTarget(a,[a],[term]);
 assert.ok(target);assert.equal(resolveAttentionAgent(target,[a],[term]),a);
 assert.equal(resolveAttentionAgent(target,[{...a,pane:'other'}],[term]),null);
 assert.equal(resolveAttentionAgent(target,[a],[{...term,turn:6}]),null);
 assert.equal(resolveAttentionAgent(target,[{...a,status:'working'}],[term]),null);
 assert.equal(resolveAttentionAgent(target,[a,a],[term]),null);
 assert.equal(resolveAttentionAgent(target,[a],[term,term]),null);
 assert.equal(resolveAttentionAgent(target,[a],[{...term,state:'dead'}]),null);
 assert.equal(attentionAgentTarget({...a,pane:null},[a],[term]),null);
 const rows=attentionGroups([], [a,a], new Map(),false,[],true,[term]).actionable;
 assert.equal(rows.length,1);assert.equal(rows[0].target,null);
});

test('Agent attention detail links only explicit current scoped project/ticket and open PRs',()=>{
 const a={address:'t1',pane:'p1',program:{name:'Codex'},status:'blocked',title:'DEV-3 unrelated old task'};
 const term={address:a.address,state:'live',turn:8,status:'blocked',report:{state:'blocked',kind:'question'},labels:{'engineering-ops.assignment':'v1:8:DEV-1'}};
 const list=[a],terms=[term],target=attentionAgentTarget(a,list,terms);
 const i=issue('DEV-1','In Progress','started',{project:'Project Nimbus',title:'Fictional feature'});
 const s=snapshot([i]);const empty=parseTracking(null);
 const github={source:'github',project:'Project Nimbus',prs:[pr(1,{ticketKey:'DEV-1'}),pr(2,{ticketKey:'DEV-2'}),pr(3,{ticketKey:'DEV-1',state:'MERGED'})]};
 const context=(overrides={},board=s,gh=github,t=terms)=>attentionAgentContext(target,list,[],empty,t,board,gh,{linearCurrent:true,githubCurrent:true,...overrides});
 const detail=context();assert.equal(detail.ticket,'DEV-1');assert.equal(detail.issue.title,'Fictional feature');assert.equal(detail.signal.label,'Question');
 assert.deepEqual(detail.related.map(p=>p.number),[1]);
 assert.equal(context({linearCurrent:false}).linearCurrent,false);
 assert.equal(context({linearCurrent:false}).related.length,0);
 assert.equal(context({githubCurrent:false}).related.length,0);
 assert.equal(context({project:'Project Harbor'}).issue,null);
 assert.equal(context({},s,{...github,project:'Project Harbor'}).related.length,0);
 assert.equal(context({},snapshot([i,i])).issue,null);
 assert.equal(context({},s,github,[{...term,labels:{}}]).ticket,null,'never uses old titles');
 assert.equal(context({},s,github,[{...term,turn:9}]),null);
});

test('activity baseline, dedup, source gap, scope reset and bounded newest-first observations',async()=>{
 const {ActivityTimeline,filteredActivity}=await import('../mods/engineering-ops/model.js');
 const t=new ActivityTimeline(), row=(status)=>({key:'DEV-1',label:'DEV-1',project:'Atlas',ticket:'DEV-1',fields:{Status:status}});
 const sample=status=>({Linear:[row(status)]});
 t.observe('A',sample('Queue'),'1');assert.equal(t.events.length,0);
 t.observe('A',sample('Active'),'2');assert.equal(t.events[0].before,'Queue');assert.equal(t.events[0].after,'Active');assert.equal(t.events[0].observedAt,'2');
 t.observe('A',sample('Active'),'3');assert.equal(t.events.length,1);
 t.observe('A',{},'4');t.observe('A',sample('Done'),'5');assert.equal(t.events.length,1);
 t.observe('A',{Linear:[row('Queue'),row('Queue')]},'6');t.observe('A',sample('Queue'),'7');assert.equal(t.events.length,1);
 t.observe('B',sample('Done'),'8');assert.equal(t.events.length,0);
 for(let i=0;i<100;i++)t.observe('B',sample(String(i)),String(i));
 assert.equal(t.events.length,80);assert.equal(t.events[0].after,'99');
 assert.equal(filteredActivity(t.events,'Linear','Atlas','DEV-1').length,80);
 assert.equal(filteredActivity(t.events,'Core','Atlas','DEV-1').length,0);
 t.observe(null,{},'10');assert.equal(t.events.length,0);
});
test('activity only samples current sources and sanitized fields',async()=>{
 const {activitySamples}=await import('../mods/engineering-ops/model.js');
 const board={issues:[{identifier:'DEV-1',project:'Atlas',status:'Done',title:'private title'}]};
 const github={project:'Atlas',prs:[{number:1,ticketKey:'DEV-1',state:'OPEN',checks:'SUCCESS',draft:false,review:'UNKNOWN',mergeable:'UNKNOWN',title:'private PR'}]};
 const agentList=[{address:'t1',pane:'p1',program:{name:'Codex'},title:'private prompt'}];
 const roster=[{address:'t1',displayName:'QA',ticket:'DEV-1',status:'blocked',needsYou:{label:'Approval requested',detail:'private details'}}];
 const samples=activitySamples({board,github,linearCurrent:false,githubCurrent:true,agentList,roster});
 assert.deepEqual(Object.keys(samples).sort(),['Core','GitHub']);
 assert.equal(samples.Core[0].project,null);assert.equal(samples.Core[0].fields.Attention,'Approval requested');
 assert.ok(!JSON.stringify(samples).includes('private'));
});

test('native Core-only observations retain provider baselines; turn resets produce no invented event', async()=>{
 const {ActivityTimeline,activityContext,activityHeadline}=await import('../mods/engineering-ops/model.js');
 const t=new ActivityTimeline(), core=(status,turn)=>({key:'a',label:'QA',project:'Atlas',ticket:'DEV-1',fields:{Status:status,'Turn counter':String(turn)}});
 const linear=status=>({key:'DEV-1',label:'DEV-1',project:'Atlas',ticket:'DEV-1',fields:{Status:status}});
 t.observe('scope',{Core:[core('idle',2)],Linear:[linear('Queue')]},'1');
 t.observe('scope',{Core:[core('working',3)]},'2','Core');
 t.observe('scope',{Core:[core('done',3)]},'3','Core');
 assert.equal(activityHeadline(t.events[0]),'QA finished working');
 t.observe('scope',{Core:[core('done',1)],Linear:[linear('Done')]},'4');
 assert.equal(t.events[0].source,'Linear');assert.equal(t.events.length,4);
 const event=t.events[1];
 const board={issues:[{identifier:'DEV-1',project:'Atlas',title:'Feature',status:'Done'}]};
 const github={project:'Atlas',prs:[{number:9,ticketKey:'DEV-1',checks:'SUCCESS'},{number:10,ticketKey:'DEV-2'}]};
 assert.equal(activityContext(event,board,github,true,true).issue.title,'Feature');
 assert.equal(activityContext(event,board,github,true,true).pulls.length,1);
 assert.equal(activityContext(event,board,github,false,true).issue,null);
 assert.equal(activityContext(event,board,github,true,false).pulls.length,0);
});

test('opt-in history persists reduced scoped events, never raw Core identities or context',async()=>{
 const {ActivityTimeline,historyPayload,readHistory,HISTORY_OFF}=await import('../mods/engineering-ops/model.js');
 const cfg={version:1,linear:{team:'DEV',projects:['Atlas']},github:{repository:'example/atlas',project:'Atlas'}};
 const now=Date.now(),at=new Date(now).toISOString();
 const e={source:'Core',key:'secret native address',label:'Agent secret native address',historyLabel:'Example QA',project:'Atlas',ticket:'DEV-1',field:'Status',before:'working',after:'done',observedAt:at,title:'Private title',details:'Private prompt'};
 const ticket={...e,source:'Linear',key:'DEV-1',label:'DEV-1',before:'In Progress',after:'Done'};
 const record=historyPayload(cfg,7,[e,ticket,{...e,project:'Other'},{...e,observedAt:new Date(now-8*86400000).toISOString()},{...e,after:'raw terminal output'}],now);
 assert.doesNotMatch(record,/secret native address|Private title|Private prompt|raw terminal output|Other/);
 const loaded=readHistory(record,cfg,now);
 assert.equal(loaded.days,7);assert.equal(loaded.events.length,2);
 assert.equal(loaded.events[0].key,null);assert.equal(loaded.events[0].label,'Example QA');assert.equal(loaded.events[0].archived,true);
 assert.equal(loaded.events[1].key,'DEV-1');
 assert.deepEqual(readHistory(record,{...cfg,github:null},now),{days:0,events:[],mismatch:true});
 assert.deepEqual(readHistory(HISTORY_OFF,cfg,now),{days:0,events:[],mismatch:false});
 assert.throws(()=>readHistory('not JSON',cfg,now));
 assert.equal(readHistory(record,cfg,now+8*86400000).events.length,0);
 const t=new ActivityTimeline();t.scope=JSON.stringify(cfg);t.events=loaded.events;
 t.observe(t.scope,{Core:[{key:'new address',label:'Example QA',project:'Atlas',ticket:'DEV-1',fields:{Status:'idle'}}]},at);
 assert.equal(t.events.length,2,'restart creates a fresh baseline, not an inferred event');
 const capped=historyPayload(cfg,30,Array.from({length:600},()=>ticket),now);
 assert.equal(readHistory(capped,cfg,now).events.length,500);
});

test('activity display uses local dates and times, handles midnight and invalid values',async()=>{
 const {activityTime,activityAttentionCurrent}=await import('../mods/engineering-ops/model.js');
 const date=(day,h,m,s=0)=>new Date(2026,11,day,h,m,s);
 const now=date(19,16,30).getTime();
 assert.deepEqual(activityTime(date(19,0,5,8).toISOString(),now),{day:'2026-12-19',label:'Today · Dec 19, 2026',time:'12:05 AM',detail:'Dec 19, 2026 12:05:08 AM (local)'});
 assert.equal(activityTime(date(18,12,0).toISOString(),now).time,'12:00 PM');
 assert.equal(activityTime(date(18,12,0).toISOString(),now).label,'Yesterday · Dec 18, 2026');
 assert.equal(activityTime('bad',now).label,'Unknown date');
 assert.equal(activityAttentionCurrent({fields:{Status:'working',Attention:'Not reported'}}),false);
 assert.equal(activityAttentionCurrent({fields:{Status:'idle','Decision needed':'Reported'}}),true);
});

test('pre-indexed PR lookup preserves sorted exact project matches at large board size',async()=>{
 const {visiblePRs,indexPRsForTickets,boundedPage,activityContextLookup}=await import('../mods/engineering-ops/model.js');
 const now=Date.now(),timestamp=new Date(now).toISOString();
 const issues=Array.from({length:270},(_,i)=>({identifier:'DEV-'+(i+1),project:'Atlas'}));
 let accesses=0;
 const prs=Array.from({length:1000},(_,i)=>({number:i+1,ticketKey:'DEV-'+(i%270+1),state:'OPEN',get updatedAt(){accesses++;return timestamp;},closedAt:null}));
 const board={source:'linear',issues},gh={project:'Atlas',prs};
 const ordered=visiblePRs(gh,'All',now),lookup=indexPRsForTickets(board,gh,ordered);
 assert.equal(accesses,1000,'dates parsed once per PR');
 for(const i of issues) assert.ok(lookup(i).every(p=>p.ticketKey===i.identifier));
 assert.equal(accesses,1000,'ticket lookups never sort the PR list again');
 assert.deepEqual(lookup({...issues[0],project:'Other'}),[]);
 assert.deepEqual(indexPRsForTickets({...board,source:'demo'},gh,ordered)(issues[0]),[]);
 assert.equal(boundedPage(issues,8).items.length,30);
 assert.equal(boundedPage(issues,999).page,8);
 const get=activityContextLookup(board,gh,true,true);
 assert.equal(get({source:'Linear',ticket:'DEV-1',project:'Atlas'}).pulls.length,3);
 assert.equal(get({source:'Linear',ticket:'DEV-1',project:'Other'}).issue,null);
 assert.equal(activityContextLookup({...board,issues:[issues[0],issues[0]]},gh,true,true)({ticket:'DEV-1',project:'Atlas'}).issue,null);
});

test('Core-only observation cannot advance or invalidate provider baselines',async()=>{
 const {ActivityTimeline}=await import('../mods/engineering-ops/model.js');
 const t=new ActivityTimeline(),linear=status=>({key:'DEV-1',label:'DEV-1',project:'Atlas',ticket:'DEV-1',fields:{Status:status}});
 const core=status=>({key:'test-agent',label:'QA',project:'Atlas',ticket:'DEV-1',fields:{Status:status}});
 t.observe('scope',{Linear:[linear('Queue')],Core:[core('idle')]},'1');
 t.observe('scope',{Linear:[linear('Done')],Core:[core('working')]},'2','Core');
 assert.deepEqual(t.events.map(e=>e.source),['Core']);
 const before=t.events;
 t.observe('scope',{Core:[core('working')]},'3','Core');
 assert.equal(t.events,before,'no unnecessary history array replacement for an unchanged sample');
 t.observe('scope',{Linear:[linear('Done')],Core:[core('working')]},'4');
 assert.equal(t.events[0].source,'Linear');assert.equal(t.events[0].before,'Queue');
});

test('version 1 shared history rejects corrupt rows and preserves valid expired scope semantics',async()=>{
 const {historyPayload,readHistory}=await import('../mods/engineering-ops/model.js');
 const cfg={version:1,linear:{team:'DEV',projects:['Atlas']},github:{repository:'example/atlas',project:'Atlas'}};
 const now=Date.parse('2026-12-19T12:00:00.000Z');
 const events=[
  {source:'Core',key:'fictional address',label:'Example QA',historyLabel:'Example QA',project:'Atlas',ticket:'DEV-1',field:'Status',before:'working',after:'done',observedAt:'2026-12-19T11:59:00.000Z'},
  {source:'Linear',key:'DEV-1',label:'DEV-1',project:'Atlas',ticket:'DEV-1',field:'Status',before:'Queue',after:'In Progress',observedAt:'2026-12-19T11:58:00.000Z'},
  {source:'GitHub',key:'42',label:'PR #42',project:'Atlas',ticket:'DEV-1',field:'CI',before:'PENDING',after:'SUCCESS',observedAt:'2026-12-19T11:57:00.000Z'}
 ];
 const raw=historyPayload(cfg,7,events,now);
 const fixture=fs.readFileSync(new URL('./fixtures/activity-history-v1.json',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(raw),JSON.parse(fixture));
 assert.equal(readHistory(fixture,cfg,now).events.length,3);
 assert.equal(readHistory(fixture,cfg,now+8*86400000).events.length,0);
 const other={version:1,linear:{team:'ENG',projects:['Other']},github:null};
 assert.deepEqual(readHistory(fixture,other,now),{days:0,events:[],mismatch:true});
 for(const mutate of [
  d=>{d.events[0].key='raw address';},
  d=>{d.events[0].output='private content';},
  d=>{d.events[1].project='Other';},
  d=>{d.events[1].observedAt='invalid';},
  d=>{d.events[2].before='arbitrary details';},
  d=>{d.extra='invalid';}
 ]){
  const d=JSON.parse(raw);mutate(d);
  for(const scope of [cfg,other])assert.throws(()=>readHistory(JSON.stringify(d),scope,now),/Invalid activity history/);
 }
});

test('engineering report isolates mapped projects, provider dates, live counts and agent observations',async()=>{
 const {engineeringReport}=await import('../mods/engineering-ops/model.js');
 const config={version:1,linear:{team:'DEV',projects:['Project Nimbus','Project Harbor']},github:{repository:'example-org/nimbus',project:'Project Nimbus'}};
 const clock=new Date(2026,11,15,12).getTime(), stamp=n=>new Date(clock+n*3600000).toISOString();
 const board=snapshot([issue('DEV-1','Done','completed',{completedAt:stamp(-1)}),issue('DEV-2','Done','completed',{completedAt:stamp(-30),project:'Project Harbor'}),
   issue('DEV-3','In Progress','started'),issue('DEV-4','In Review','started'),issue('DEV-5','Done','completed',{completedAt:stamp(1)})],{scope:config});
 const github={source:'github',scope:config,...config.github,prs:[{number:1,state:'MERGED',closedAt:stamp(-1)},{number:2,state:'CLOSED',closedAt:stamp(-1)},
   {number:3,state:'OPEN',checks:'FAILURE',review:'CHANGES_REQUESTED',mergeable:'CONFLICTING'}]};
 const roster=[{ticket:'DEV-3',status:'working'},{ticket:'DEV-4',status:'working',decision:true},{ticket:'DEV-9',status:'working'}];
 const args={config,board,github,linearCurrent:true,githubCurrent:true,coreCurrent:true,roster,now:clock,
   events:[{source:'Core',field:'Status',project:'Project Nimbus',observedAt:stamp(-1)},{source:'Linear',field:'Status',observedAt:stamp(-1)}]};
 const r=engineeringReport(args);
 assert.equal(r.summary.completed,1);assert.equal(r.summary.merged,1);assert.equal(r.summary.failed,1);assert.equal(r.summary.actionable,1);
 assert.equal(r.summary.working,1);assert.equal(r.summary.attention,1);assert.equal(r.unassigned,1);assert.equal(r.observed,1);
 assert.equal(r.groups[1].github,'Not configured');assert.equal(r.groups[1].open,null);
 const week=engineeringReport({...args,period:'7d',project:'Project Harbor'});
 assert.equal(week.summary.completed,1);assert.equal(week.summary.merged,null);assert.equal(week.observed,0);
 const offline=engineeringReport({...args,linearCurrent:false,githubCurrent:false});
 assert.equal(offline.summary.completed,null);assert.equal(offline.summary.working,null);assert.equal(offline.summary.failed,null);assert.equal(offline.observed,1);
 assert.equal(engineeringReport({...args,board:{...board,issues:[issue('DEV-7','Done','completed')]}}).summary.completed,null);
 assert.equal(engineeringReport({...args,board:{...board,scope:null}}).summary.completed,null);
});

test('service setup is local, strict and constructs only a fixed service command',async()=>{
 const m=await import('../mods/engineering-ops/model.js');
 const profile={version:1,mode:'wsl',desktopRepo:'/home/example/desktop',distro:'Ubuntu-24.04',user:'operator',bridgeRepo:'/home/example/mobile',approvals:true,terminalView:true,activityEvents:true};
 const home='C:\\Users\\Example Person\\.config\\herdr-app';
 assert.deepEqual(m.readServiceProfile(JSON.stringify(profile)),profile);
 assert.deepEqual(m.serviceConsoleArgs(profile,home,'start'),['wsl.exe','-d','Ubuntu-24.04','-u','operator','--cd','/home/example/desktop','--','/usr/bin/python3','/home/example/desktop/scripts/services.py','--home','/mnt/c/Users/Example Person/.config/herdr-app','--hold-console','--bridge-repo','/home/example/mobile','--bridge-windows-core','--bridge-approvals','--bridge-terminal-view','--bridge-activity-events','start']);
 const stop=m.serviceConsoleArgs(profile,home,'stop');
 assert.ok(!stop.some(v=>v.startsWith('--bridge')));
 assert.equal(stop.at(-1),'stop');
 assert.equal(m.readServiceProfile('{"version":1,"enabled":false}'),null);
 for(const bad of [
   {...profile,command:'sh'}, {...profile,token:'fictional'}, {...profile,user:'root'},
   {...profile,distro:'--help'}, {...profile,desktopRepo:'/home/example/../bad'},
   {...profile,desktopRepo:'/home/example/$(evil)'}, {...profile,desktopRepo:'/home/example/a;evil'},
   {...profile,bridgeRepo:''}, {...profile,user:'operator\nother'}
 ])assert.throws(()=>m.serviceProfile(bad));
 assert.throws(()=>m.serviceConsoleArgs(profile,'/linux/home','start'));
 assert.throws(()=>m.serviceConsoleArgs(profile,home,'execute'));
 const desktop={...profile,mode:'linux',distro:'',user:'',bridgeRepo:'',approvals:false,terminalView:false,activityEvents:false};
 assert.deepEqual(m.serviceConsoleArgs(desktop,'/home/example/.config/herdr-app','start'),['/usr/bin/python3','/home/example/desktop/scripts/services.py','--home','/home/example/.config/herdr-app','--hold-console','start']);
});

test('folder picker normalizes only selected WSL distro, standard drive mounts or local Linux paths',async()=>{
 const m=await import('../mods/engineering-ops/model.js');
 assert.equal(m.serviceCheckoutFromPicker('wsl','Ubuntu-24.04','\\\\wsl.localhost\\Ubuntu-24.04\\home\\example\\desktop'),'/home/example/desktop');
 assert.equal(m.serviceCheckoutFromPicker('wsl','Ubuntu-24.04','\\\\wsl$\\Ubuntu-24.04\\home\\example\\mobile'),'/home/example/mobile');
 assert.equal(m.serviceCheckoutFromPicker('wsl','Ubuntu-24.04','D:\\Code\\Example Project'),'/mnt/d/Code/Example Project');
 assert.equal(m.serviceCheckoutFromPicker('linux','','/home/example/desktop'),'/home/example/desktop');
 assert.throws(()=>m.serviceCheckoutFromPicker('wsl','Ubuntu-24.04','\\\\wsl.localhost\\Other\\home\\example\\desktop'));
 assert.throws(()=>m.serviceCheckoutFromPicker('wsl','Ubuntu-24.04','\\\\fileserver\\share\\desktop'));
 assert.throws(()=>m.serviceCheckoutFromPicker('wsl','Ubuntu-24.04','C:\\code\\..\\bad'));
});

test('current-turn report switches ticket and title, and old labels remain historical',()=>{
 const a={address:'host/t1',pane:'p1',program:{name:'Codex'},status:'working'};
 const state=parseTracking(null);
 const t={address:a.address,state:'live',turn:2,labels:{'engineering-ops.ticket':'DEV-1','engineering-ops.assignment':'v1:2:DEV-2'}};
 const snap=snapshot([issue('DEV-1','Done','completed',{title:'Old task'}),issue('DEV-2','In Progress','started',{title:'New task'})]);
 const row=(term, snapArg=snap)=>trackedAgentRoster([a],snapArg,[],state,[term])[0];
 assert.equal(row(t).ticket,'DEV-2');
 assert.match(describeTrackedContext(row(t),true).detail,/New task/);
 assert.match(describeTrackedContext(row(t,snapshot([issue('DEV-2','In Progress','started',{title:'Renamed task'})])),true).detail,/Renamed task/);
 assert.equal(row({...t,turn:3}).ticket,null);
 assert.match(describeTrackedContext(row({...t,turn:3}),true).detail,/Last reported: DEV-2/);
 assert.equal(row({...t,labels:{'engineering-ops.ticket':'DEV-1'}}).ticket,null);
 assert.equal(row({...t,labels:{'engineering-ops.assignment':'v1:2:none'}}).ticket,null);
 assert.equal(row({...t,labels:{'engineering-ops.assignment':'v1:02:DEV-2'}}).ticket,null);
 assert.equal(row({...t,labels:{'engineering-ops.assignment':'v1:2:DEV-2\n'}}).ticket,null);
 assert.equal(row({...t,turn:3,labels:{'engineering-ops.assignment':'v1:3:DEV-1'}}).ticket,'DEV-1');
});

test('logical prompt marker preserves ticket and title across approvals and switches on new prompt',()=>{
 const a={address:'host/t2z',pane:'p1',program:{name:'Codex'},status:'working'};
 const expiry=Math.floor(Date.now()/1000)+3600;
 const c='v2:codex:'+ 'a'.repeat(16)+':'+ 'b'.repeat(32)+':'+expiry;
 const n='v2:codex:'+ 'a'.repeat(16)+':'+ 'c'.repeat(32)+':'+expiry;
 const labels={'engineering-ops.assignment-context':c,'engineering-ops.assignment':c+':DEV-2'};
 const t={address:a.address,state:'live',turn:4,labels};
 const snap=snapshot([issue('DEV-1','Done','completed',{title:'Old task'}),issue('DEV-2','In Progress','started',{title:'New task'})]);
 const row=term=>trackedAgentRoster([a],snap,[],parseTracking(null),[term])[0];
 for(const turn of [4,8,99]) {
   assert.equal(row({...t,turn}).ticket,'DEV-2');
   assert.match(describeTrackedContext(row({...t,turn}),true).detail,/New task/);
 }
 assert.equal(row({...t,labels:{...labels,'engineering-ops.assignment-context':n}}).ticket,null);
 assert.equal(row({...t,labels:{...labels,'engineering-ops.assignment-context':n,'engineering-ops.assignment':n+':DEV-1'}}).ticket,'DEV-1');
 assert.equal(row({...t,labels:{...labels,'engineering-ops.assignment':c+':none'}}).ticket,null);
 assert.equal(row({...t,report:{app:'claude-code'}}).ticket,null);
 assert.equal(row({...t,labels:{'engineering-ops.assignment':c+':DEV-2'}}).ticket,null);
 assert.equal(row({...t,labels:{...labels,'engineering-ops.assignment':'v1:4:DEV-2'}}).ticket,null);
 const expired=c.replace(String(expiry),String(Math.floor(Date.now()/1000)-1));
 assert.equal(row({...t,labels:{'engineering-ops.assignment-context':expired,'engineering-ops.assignment':expired+':DEV-2'}}).ticket,null);
});

test('background Core agents are exact live native reports without pane identity',async()=>{
 const {includeBackgroundAgents,assignmentEvidence,attentionGroups}=await import('../mods/engineering-ops/model.js');
 const expiry=Math.floor(Date.now()/1000)+3600;
 const marker='v2:codex:'+'a'.repeat(16)+':'+'b'.repeat(32)+':'+expiry;
 const attached={address:'host/t1',pane:'p1',program:{name:'Codex'},status:'working'};
 const bg={address:'host/t30',state:'live',name:'background-test',status:'working',report:{app:'codex',state:'working'},
   labels:{'engineering-ops.assignment-context':marker,'engineering-ops.assignment':marker+':DEV-2'},turn:8,
   argv:['PRIVATE'],cwd:'/private/path',title:'PRIVATE TITLE'};
 const valid=includeBackgroundAgents([attached],[bg]);
 assert.equal(valid.length,2);assert.equal(valid[1].background,true);assert.equal(valid[1].pane,null);
 assert.equal(valid[1].backgroundName,'background-test');assert.equal(trackingIdentity(valid[1]),null);
 assert.ok(!JSON.stringify(valid).includes('PRIVATE'));assert.ok(!JSON.stringify(valid).includes('/private/path'));
 const snap=snapshot([issue('DEV-2','In Progress','started',{title:'Current task title'})]);
 const roster=trackedAgentRoster(valid,snap,[],parseTracking(null),[bg]);
 assert.equal(roster[1].ticket,'DEV-2');assert.equal(roster[1].issueTitle,'Current task title');
 assert.equal(roster[1].canTrack,false);assert.equal(roster[1].background,true);
 assert.equal(includeBackgroundAgents([attached],[{...bg,address:attached.address}]).length,1);
 for(const r of [{...bg,state:'finished'},{...bg,status:'working',report:{app:'codex',state:'blocked'}},
    {...bg,report:null},{...bg,address:'host/t30\n'},{...bg,agent:'claude-code'},{...bg,report:{app:'codex\n',state:'working'}}])
   assert.equal(includeBackgroundAgents([attached],[r]).length,1);
 assert.equal(includeBackgroundAgents([attached],[bg,bg]).length,1);
 const blocked={...bg,status:'blocked',report:{app:'codex',state:'blocked',kind:'permission'}};
 const all=includeBackgroundAgents([attached],[blocked]);
 const groups=attentionGroups(snap.issues,all,matchTrackedAgents(all,parseTracking(null),[blocked]),true,[],false,[blocked]);
 const request=groups.actionable.find(x=>x.address===bg.address);
 assert.equal(request.target,null);assert.match(request.detail,/Background agent/);
});

import { structuredAgentReports } from '../mods/engineering-ops/model.js';
test('structured reports require exact live current assignment and allowed issue, and reject invalid fields',()=>{
 const at=Date.now(), expiry=Math.floor(at/1000)+3600;
 const context='v2:codex:'+'a'.repeat(16)+':'+'b'.repeat(32)+':'+expiry;
 const assignment=context+':DEV-1';
 const p={question:'Which approach?', options:['Queue','Inline'],recommendation:1,reason:'Timeout risk'};
 const h={recipient:'Review',summary:'Changes ready',verification:'Tests not run',next:'Review'};
 const progress={state:'ready-for-review',summary:'Changes ready',tests:'passed',next:'Review'};
 const encode=data=>JSON.stringify({v:1,assignment,data});
 const t={address:'t1',state:'live',status:'working',report:{app:'codex',state:'working'},labels:{
  'engineering-ops.assignment-context':context,'engineering-ops.assignment':assignment,
  'engineering-ops.report.decision':encode(p),'engineering-ops.report.handoff':encode(h),'engineering-ops.report.progress':encode(progress)}};
 const a=[{address:'t1',app:'codex'}], issues=[{identifier:'DEV-1'}];
 assert.deepEqual(structuredAgentReports(a,[t],issues,true,at).map(r=>r.kind),['decision','progress','handoff']);
 assert.deepEqual(structuredAgentReports(a,[t],issues,false,at),[]);
 assert.deepEqual(structuredAgentReports(a,[t],[],true,at),[]);
 assert.deepEqual(structuredAgentReports(a,[t,t],issues,true,at),[]);
 assert.deepEqual(structuredAgentReports(a,[t],issues,true,at+3600001),[]);
 t.labels['engineering-ops.report.decision']=encode({...p,recommendation:9});
 assert.deepEqual(structuredAgentReports(a,[t],issues,true,at).map(r=>r.kind),['progress','handoff']);
 t.labels['engineering-ops.assignment']=context+':DEV-2';
 assert.deepEqual(structuredAgentReports(a,[t],[...issues,{identifier:'DEV-2'}],true,at),[]);
});
