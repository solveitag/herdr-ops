import test from 'node:test';
import assert from 'node:assert/strict';
import { laneFor, ticketKeys, associateAgent, matchAgents, agentRoster, filterIssues, parseSnapshot, freshness, attention, attentionGroups, parseWorkerStatus, workerOnline } from '../mods/engineering-ops/model.js';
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
 const t={address:a.address,state:'live',labels:{'engineering-ops.ticket':'DEV-3'}};
 assert.ok(matchTrackedAgents([a],state,[t]).has('DEV-3'));
 assert.ok(matchTrackedAgents([a],state,[{...t,address:'elsewhere/t1'}]).has('DEV-2'));
 assert.ok(matchTrackedAgents([a],state,[{...t,state:'dead'}]).has('DEV-2'));
 assert.ok(matchTrackedAgents([a],state,[t,t]).has('DEV-2'));
 assert.ok(matchTrackedAgents([a],state,[{...t,labels:{'engineering-ops.ticket':'DEV-3 DEV-4'}}]).has('DEV-2'));
 assert.equal(matchTrackedAgents([a],state,[{...t,labels:{'engineering-ops.ticket':'none'}}]).size,0);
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
 const t={address:a.address,state:'live',status:'idle',labels:{[REPORTED_TICKET_LABEL]:'DEV-1',[DECISION_LABEL]:'DEV-1'}};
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
 assert.equal(attentionGroups(issues,[a],matches,true,[],false,[{...t,labels:{[REPORTED_TICKET_LABEL]:'DEV-1'}}]).actionable.length,0);
});

import { syncHealth } from '../mods/engineering-ops/model.js';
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
