// Headless view-structure smoke tests. The builder records elements, text and
// click callbacks; it intentionally cannot establish native layout compatibility.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as model from '../mods/engineering-ops/model.js';

function element(kind='div'){
  const node={kind,kids:[],props:{}};
  const proxy=new Proxy(node,{get(target,key){
    if(key in target) return target[key];
    return (...args)=>{
      if(key==='child') target.kids.push(args[0]);
      else if(key==='children') target.kids.push(...args[0]);
      else target.props[key]=key==='on_mouse_down'?args:args[0];
      return proxy;
    };
  }});
  return proxy;
}
const pendingJobs=[];
const cx={notify(){},timer:{every(){}},spawn(fn){const job=Promise.resolve(fn(cx));pendingJobs.push(job);return job;}};
async function drainJobs(){while(pendingJobs.length)await Promise.all(pendingJobs.splice(0));}
const now=new Date().toISOString();
const issue={identifier:'DEV-1',title:'Example issue with a long title that should wrap naturally',priority:2,project:'Project Nimbus',status:'In Review',statusType:'started',updatedAt:now,completedAt:null};
const pr=(number,extra={})=>({number,title:'Example PR',ticketKey:'DEV-1',headSha:'a'.repeat(40),state:'OPEN',draft:false,checks:'SUCCESS',review:'UNKNOWN',mergeable:'MERGEABLE',updatedAt:now,closedAt:null,...extra});
const github={version:1,source:'github',repository:'example-org/nimbus',project:'Project Nimbus',fetchedAt:now,prs:[pr(1,{draft:true,checks:'FAILURE'}),pr(2,{review:'REVIEW_REQUIRED'}),pr(3,{state:'MERGED',closedAt:now})]};
const list=[{address:'t1',pane:'p1',title:'DEV-2 work',tab_name:'DEV-1',pane_name:'Example QA',space_name:'Example Workspace',status:'working',program:{name:'Codex'},focused:true}];
const theme=new Proxy({},{get:(_,p)=>String(p)});
function view({nativeLink=true,modName='engineering-ops',props=undefined,agentList=list,sharedState=new Map(),sharedAvailable=true,terminalList=[],localFiles=null,appearance={dark:true}}={}){
  const calls=[];let checking=true;
  const kit={View:class{},div:()=>element()};
  const base={h_flex:()=>element('row'),v_flex:()=>element('column'),
    InputState:{new:({value='',placeholder})=>{let current=value;const handlers={};return {placeholder,focused:false,focus(){this.focused=true;},value:()=>current,on:(event,fn)=>{handlers[event]=fn;},set_value:v=>{current=v;handlers.change?.({},cx);}};}},
    Input:{new:state=>element('input').state(state)},
    TextView:{markdown:(id,md)=>element('markdown').id(id).child(md)}};
  if(nativeLink) base.Link={new:id=>element('link').id(id)};
  const herdr={agents:()=>agentList,terminals:()=>terminalList,panes:()=>[{pane:'p1',branch:'main'}],appHome:()=>'/fabricated',readTextFile(path){if(localFiles)return localFiles.get(path)??null;throw new Error('Unexpected file read');},writeTextFile(path,value,expected){if(!localFiles)throw new Error('Unexpected file write');if((localFiles.get(path)??null)!==expected)throw new Error('Conflict');localFiles.set(path,value);},checking:()=>checking,theme:()=>theme,settings:()=>appearance,commands:()=>[{name:'layout.resize'},{name:'pane.rename'}],run:(name,args)=>calls.push([name,args])};
  if(sharedAvailable){herdr.shared=key=>sharedState.get(key);herdr.setShared=(key,value)=>{sharedState.set(key,value);};}
  const src=fs.readFileSync(new URL(`../mods/${modName}/main.js`,import.meta.url),'utf8')
    .replace(/^import .*;\n/gm,'')
    .replace(/export default class (EngineeringOps|AgentRail)/,'class TestView');
  const decl=`const herdrApi=herdr;const {View,div}=kit;const {h_flex,v_flex}=base;const {agents,panes,appHome,readTextFile,writeTextFile,checking,run,theme,settings,commands}=herdr;const {${Object.keys(model).join(',')}}=model;`;
  const C=new Function('kit','base','herdr','model',decl+src+'\nreturn TestView;')(kit,base,herdr,model);
  const instance=new C();
  instance.init(props,cx);
  instance.snapshot={version:1,source:'linear',fetchedAt:now,projects:['Project Nimbus','Project Harbor'],issues:[issue]};
  instance.githubSnapshot=github;
  instance.config={version:1,linear:{team:'DEV',projects:['Project Nimbus','Project Harbor']},github:{repository:'example-org/nimbus',project:'Project Nimbus'}};
  instance.worker=instance.githubWorker={phase:'idle',updatedAt:now,lastSuccessAt:now};
  // Real native check mode never performs resize or file operations. The
  // callbacks below use a separate stub with checking disabled.
  checking=false;
  instance.initSearch?.();
  return {instance,calls};
}
function flatten(el){
  return typeof el==='string'?[el]:[el,...(el?.kids||[]).flatMap(flatten)];
}
function id(el,key){return flatten(el).find(n=>typeof n!=='string'&&n.props?.id===key);}
function strings(el){return flatten(el).filter(n=>typeof n==='string').join(' | ');}
function click(el,key){const n=id(el,key);assert.ok(n,key);return n.props.on_click({},cx);}

test('wide PR rows, filter counts, native link and focused PR from Attention',()=>{
 const {instance:v}=view();
 v.showPRs(null,cx);
 let tree=v.render(cx);
 assert.equal(id(tree,'github-pr-1').kind,'row');
 assert.equal(id(tree,'github-pr-3').kind,'row');
 assert.equal(id(tree,'pr-link-1').props.href,'https://github.com/example-org/nimbus/pull/1');
 assert.match(strings(tree),/Open PRs/);
 assert.match(strings(tree),/Merged or closed/);
 assert.match(strings(tree),/1 CI failed/);
 click(tree,'pr-filter-draft');
 tree=v.render(cx);
 assert.ok(id(tree,'github-pr-1'));assert.ok(!id(tree,'github-pr-2'));assert.ok(!id(tree,'github-pr-3'));
 click(tree,'ops-inbox');
 tree=v.render(cx);
 const attentionButton=flatten(tree).find(n=>typeof n!=='string'&&n.props?.id?.startsWith('attention-pr-'));
 assert.ok(attentionButton);attentionButton.props.on_click({},cx);
 tree=v.render(cx);
 assert.ok(id(tree,'github-pr-1'));assert.ok(!id(tree,'github-pr-2'));
 click(tree,'all-prs');
 assert.ok(id(v.render(cx),'github-pr-2'));
});
test('narrow rows wrap, older runtime retains safe Markdown links and stale failure filters hide counts',()=>{
 const {instance:v}=view({nativeLink:false});
 v.width=650;
 v.showPRs(null,cx);
 let tree=v.render(cx);
 assert.equal(id(tree,'github-pr-1').kind,'column');
 assert.match(strings(id(tree,'github-pr-link-1')),/https:\/\/github\.com\/example-org\/nimbus\/pull\/1/);
 v.githubWorker={phase:'error',updatedAt:now,message:'Test failure'};
 tree=v.render(cx);
 assert.match(strings(tree),/CI cached/);
 assert.match(strings(tree),/CI: unknown/);
 assert.doesNotMatch(strings(tree),/CI passed/);
 click(tree,'pr-filter-failed');
 assert.match(strings(v.render(cx)),/Refresh GitHub to use this filter/);
});
test('board title wraps and conflicting agent metadata does not claim a ticket',()=>{
 const {instance:v}=view();
 click(v.render(cx),'ops-toggle-review');
 let tree=v.render(cx);
 const card=id(tree,'issue-DEV-1');
 assert.ok(flatten(card).some(n=>typeof n!=='string'&&n.props&&'whitespace_normal' in n.props));
 const agent=id(view({modName:'engineering-ops-agents'}).instance.render(cx),'ops-agent-t1');
 assert.match(strings(agent),/Example QA/);
 assert.match(strings(agent),/Conflicting session hints/);
 assert.match(strings(agent),/DEV-2/);
 click(tree,'project-2');
 tree=v.render(cx);
 assert.match(strings(tree),/GitHub not configured/);
 assert.doesNotMatch(strings(tree),/0 CI failed/);
});

test('resize presets only use native size commands after an explicit click',async()=>{
 const {instance:v,calls}=view();
 const tree=v.render(cx);
 assert.deepEqual(calls,[]);
 await click(tree,'ops-size-terminal');
 assert.deepEqual(calls,[['layout.resize',{id:'ops-board',weight:1}],['layout.resize',{id:'ops-work',weight:5}]]);
 await click(tree,'ops-size-split');
 assert.deepEqual(calls.slice(2),[['layout.resize',{id:'ops-board',weight:3}],['layout.resize',{id:'ops-work',weight:2}]]);
});

test('right-click asks native Herdr to name the exact pane, without specifying a new name',()=>{
 const {instance:v,calls}=view({modName:'engineering-ops-agents'});
 const agent=id(v.render(cx),'ops-agent-t1');
 assert.equal(agent.props.on_mouse_down[0],'right');
 agent.props.on_mouse_down[1]({},cx);
 assert.deepEqual(calls,[['pane.rename',{pane:'p1'}]]);
});

// A horizontal scrollbar must never be a flexible-height sibling of the
// board/PR content. The mock cannot measure native rendering; it verifies the
// structural constraint on both the viewport and its scrollable child.
function assertBoundedToolbar(tree,key){
  const host=id(tree,key);
  const scroll=id(tree,key+'-scroll');
  assert.ok(host&&scroll,key);
  assert.equal(host.props.h,34,key+' fixed viewport height');
  assert.ok('flex_none' in host.props,key+' viewport cannot grow');
  assert.ok('overflow_hidden' in host.props,key+' viewport clips excess');
  assert.equal(scroll.props.h,34,key+' fixed scroll height');
  assert.ok('flex_none' in scroll.props,key+' scroll row cannot grow');
  assert.ok('overflow_x_scrollbar' in scroll.props,key+' retains horizontal scroll');
  assert.equal(host.kids[0],scroll,key+' scroll stays inside viewport');
  assert.ok(!('overflow_x_scrollbar' in host.props),key+' viewport is not the scroll wrapper');
}
test('compact fixed-height headers leave the remaining vertical space to content at all widths',()=>{
  for(const width of [650,1199,1200,1600]){
    const {instance:v}=view();
    v.width=width;
    for(const mode of ['board','prs','inbox']){
      v.mode=mode;
      const tree=v.render(cx);
      const wide=width>=1200;
      const rows=wide?['ops-title-row','ops-project-row']:['ops-title-row','ops-nav-row','ops-project-row'];
      for(const key of rows) assertBoundedToolbar(tree,key);
      if(wide) assert.ok(!id(tree,'ops-nav-row'),'wide header uses reclaimed third row');
      const body=tree.kids[rows.length];
      assert.ok('flex_1' in body.props,mode+' content grows');
      assert.equal(body.props.min_h,0,mode+' content can shrink');
      assert.equal(tree.kids.length,rows.length+1,'no horizontal agent strip');
      assert.ok(!id(tree,'ops-agent-t1'));
      if(mode==='prs'){
        assertBoundedToolbar(tree,'ops-pr-meta');
        assertBoundedToolbar(tree,'ops-pr-filters');
        assert.ok('flex_1' in id(tree,'ops-pr-scroll').props);
      }
      if(mode==='board'&&width<1040){
        assertBoundedToolbar(tree,'ops-lane-picker');
      }
    }
  }
});

test('backlog and review collapse independently, with current review still counted in Attention',()=>{
 const {instance:v}=view();
 const backlog={...issue,identifier:'DEV-30',status:'Backlog',statusType:'backlog'};
 v.snapshot.issues=[backlog];
 v.githubSnapshot={...github,prs:[]};
 let tree=v.render(cx);
 assert.ok(!id(tree,'lane-column-backlog'));
 assert.ok(!id(tree,'lane-column-review'));
 assert.match(strings(tree),/Show backlog \(1\)/);
 assert.match(strings(tree),/Show review \(0\)/);
 click(tree,'ops-toggle-backlog');
 tree=v.render(cx);
 assert.ok(id(tree,'issue-DEV-30'));
 assert.equal(id(tree,'issue-DEV-30').props.p,5);
 assert.doesNotMatch(strings(id(tree,'issue-DEV-30')),/No assigned agent/);
 click(tree,'ops-toggle-review');
 tree=v.render(cx);
 assert.ok(id(tree,'lane-column-review'));
 click(tree,'ops-toggle-review');
 v.snapshot.issues.push(issue);
 tree=v.render(cx);
 assert.ok(!id(tree,'lane-column-review'));
 assert.match(strings(tree),/Show review \(1\)/);
 assert.match(strings(id(tree,'ops-inbox')),/Attention \(1\)/);
 click(tree,'ops-toggle-review');
 tree=v.render(cx);
 assert.ok(id(tree,'lane-column-review'));
 assert.match(strings(id(tree,'issue-DEV-1')),/No assigned agent/);
 click(tree,'ops-toggle-review');
 v.worker={phase:'error',updatedAt:now};
 tree=v.render(cx);
 assert.ok(!id(tree,'lane-column-review'),'stale populated review stays collapsed');
 assert.match(strings(tree),/Show review \(unknown\)/);
 click(tree,'ops-toggle-review');
 tree=v.render(cx);
 assert.ok(id(tree,'issue-DEV-1'),'cached reviews are accessible on demand');
 assert.match(strings(id(tree,'lane-column-review')),/1 cached/);
 assert.match(strings(tree),/Hide review \(unknown\)/);
 click(tree,'ops-toggle-review');
 v.snapshot.issues=[backlog];
 tree=v.render(cx);
 assert.ok(!id(tree,'lane-column-review'),'unknown empty review stays collapsed');
 click(tree,'ops-toggle-review');
 tree=v.render(cx);
 assert.match(strings(id(tree,'lane-column-review')),/0 cached/);
 assert.match(strings(id(tree,'lane-column-review')),/No cached tickets/);
 click(tree,'ops-toggle-review');
 assert.ok(!id(v.render(cx),'lane-column-review'));

});
test('narrow board can open or close backlog and review without losing the active lane',()=>{
 const {instance:v}=view();
 v.width=650;
 v.snapshot.issues=[{...issue,status:'Backlog',statusType:'backlog'}];
 let tree=v.render(cx);
 assert.ok(id(tree,'lane-column-working'));
 click(tree,'ops-toggle-backlog');
 tree=v.render(cx);
 assert.ok(id(tree,'lane-column-backlog'));
 click(tree,'ops-toggle-backlog');
 tree=v.render(cx);
 assert.ok(id(tree,'lane-column-working'));
 click(tree,'ops-toggle-review');
 tree=v.render(cx);
 assert.ok(id(tree,'lane-column-review'));
 click(tree,'ops-toggle-review');
 assert.ok(id(v.render(cx),'lane-column-working'));
 v.worker=null;
 tree=v.render(cx);
 assert.match(strings(tree),/Show review \(unknown\)/);
 click(tree,'ops-toggle-review');
 tree=v.render(cx);
 assert.ok(id(tree,'lane-column-review'));
 assert.match(strings(id(tree,'lane-review')),/In Review \(unknown\)/);
 click(tree,'ops-toggle-review');
 tree=v.render(cx);
 assert.ok(id(tree,'lane-column-working'));
 assert.ok(!id(tree,'lane-review'));
});

test('native layout nests a resizable agent rail beside the existing terminal stack',async()=>{
 const layout=JSON.parse(fs.readFileSync(new URL('../layouts/engineering-ops.json',import.meta.url),'utf8'));
 const [board,lower]=layout.children;
 assert.equal(lower.id,'ops-work');assert.equal(lower.type,'row');
 const [stack,rail]=lower.children;
 assert.equal(stack.id,'ops-terminal-stack');assert.equal(stack.type,'stack');
 assert.equal(stack.active,'ops-workspace');
 assert.equal(stack.children[1].content.agent,'focused');
 assert.equal(stack.children[0].children[0].content.mod,'sheet-tabs');
 assert.equal(board.content.mod,'engineering-ops');assert.equal(rail.content.mod,'engineering-ops-agents');
 assert.equal(board.content.props,undefined);assert.equal(rail.content.props,undefined);
 assert.equal(rail.size.px,280);
 const b=view({modName:board.content.mod});
 assert.ok(!id(b.instance.render(cx),'ops-agent-t1'),'board no longer spends height on agent strip');
 await b.instance.focus('t1');
 assert.deepEqual(b.calls,[['layout.select',{stack:'ops-terminal-stack',child:'ops-agent'}],['agent.focus',{terminal:'t1'}]]);
 const {instance:v,calls}=view({modName:rail.content.mod});
 const tree=v.render(cx);
 assert.equal(tree.props.id,'ops-agent-rail-root');
 assert.ok('overflow_y_scrollbar' in id(tree,'ops-agent-rail-scroll').props);
 assert.ok(id(tree,'ops-agent-t1'));
 assert.match(strings(tree),/Example QA.*Conflicting session hints.*DEV-1/);
 assert.ok(!id(tree,'ops-refresh'));
 assert.ok(!id(tree,'engineering-ops-root'));
 assert.ok(!id(tree,'ops-agent-strip'));
 assert.doesNotMatch(strings(tree),/Engineering Ops/);
 await click(tree,'ops-open-agent-t1');
 click(tree,'ops-workspace-view');
 const agent=id(tree,'ops-agent-t1');agent.props.on_mouse_down[1]({},cx);
 assert.deepEqual(calls,[['layout.select',{stack:'ops-terminal-stack',child:'ops-agent'}],['agent.focus',{terminal:'t1'}],['layout.select',{stack:'ops-terminal-stack',child:'ops-workspace'}],['pane.rename',{pane:'p1'}]]);
});
test('unmatched in-progress work is visible as coverage but excluded from Attention count',()=>{
 const {instance:v}=view();
 v.snapshot.issues=[{...issue,identifier:'DEV-99',status:'In Progress',statusType:'started'}];
 v.githubSnapshot={...github,prs:[]};
 let tree=v.render(cx);
 assert.match(strings(id(tree,'ops-inbox')),/Attention \(0\)/);
 click(tree,'ops-inbox');tree=v.render(cx);
 assert.match(strings(tree),/Agent coverage/);assert.match(strings(tree),/DEV-99/);
 assert.match(strings(tree),/Informational only/);
 v.worker={phase:'error',updatedAt:now};
 tree=v.render(cx);
 assert.doesNotMatch(strings(tree),/DEV-99/);
 assert.match(strings(tree),/Some sources are unavailable or stale/);
 assert.match(strings(id(tree,'ops-inbox')),/partial/);
});

test('both standalone mods render in their native check path without any props',()=>{
 const roster=Array.from({length:4},(_,i)=>({...list[0],address:`t${i+1}`,pane:`p${i+1}`,pane_name:`Role ${i+1}`,focused:i===0}));
 const tree=view({modName:'engineering-ops-agents',agentList:roster}).instance.render(cx);
 assert.equal(tree.props.id,'ops-agent-rail-root');
 assert.match(strings(tree),/Agents \(4\)/);
 for(const a of roster) assert.ok(id(tree,`ops-agent-${a.address}`));
 for(const key of ['ops-title-row','ops-project-row','ops-nav-row','ops-agent-strip','engineering-ops-root']) assert.ok(!id(tree,key));
 const board=view({agentList:roster}).instance.render(cx);
 assert.equal(board.props.id,'engineering-ops-root');
 for(const a of roster) assert.ok(!id(board,`ops-agent-${a.address}`));
});
test('isolated agent and board models have identical pure logic',()=>{
 const board=fs.readFileSync(new URL('../mods/engineering-ops/model.js',import.meta.url));
 const rail=fs.readFileSync(new URL('../mods/engineering-ops-agents/model.js',import.meta.url));
 assert.deepEqual(rail,board,'copy the shared model into both isolated mod folders whenever it changes');
});

test('explicit ticket selection updates both views without terminal input or Linear mutation',async()=>{
 const sharedState=new Map();
 const {instance:rail,calls}=view({modName:'engineering-ops-agents',sharedState});
 const {instance:board}=view({sharedState});
 click(board.render(cx),'ops-toggle-review');
 const initial=rail.render(cx);
 assert.match(strings(initial),/No current ticket/);
 assert.match(strings(initial),/Conflicting session hints/);
 click(initial,'ops-set-ticket-t1');
 let picker=rail.render(cx);
 assert.equal(picker.props.id,'ops-ticket-picker');
 assert.match(strings(picker),/does not send a task or change Linear/);
 await click(picker,'ops-track-ticket-DEV-1');
 const state=sharedState.get(model.TRACKING_KEY);
 assert.equal(state.records[0].ticket,'DEV-1');
 assert.deepEqual(calls,[],'selection does not send input or commands');
 assert.match(strings(rail.render(cx)),/Assigned · In Review/);
 assert.match(strings(id(board.render(cx),'issue-DEV-1')),/Example QA · working/);
 click(rail.render(cx),'ops-set-ticket-t1');
 await click(rail.render(cx),'ops-ticket-clear');
 assert.equal(sharedState.get(model.TRACKING_KEY).records.length,0);
 assert.match(strings(rail.render(cx)),/No current ticket/);
 assert.match(strings(id(board.render(cx),'issue-DEV-1')),/No assigned agent/);
});
test('blocked cards show needs you and link to terminal without treating all blockers as approvals',async()=>{
 const {instance:v,calls}=view({modName:'engineering-ops-agents',agentList:[{...list[0],status:'blocked'}]});
 const tree=v.render(cx);
 assert.match(strings(tree),/1 need you/);
 assert.match(strings(tree),/Needs you/);
 assert.match(strings(tree),/approval or input/i);
 assert.doesNotMatch(strings(tree),/Awaiting approval/);
 await click(tree,'ops-open-agent-t1');
 assert.deepEqual(calls,[['layout.select',{stack:'ops-terminal-stack',child:'ops-agent'}],['agent.focus',{terminal:'t1'}]]);
});
test('invalid shared state or no API fails closed without assignment controls',()=>{
 for(const opts of [{sharedAvailable:false},{sharedState:new Map([[model.TRACKING_KEY,{version:999}]])}]){
   const {instance:v}=view({modName:'engineering-ops-agents',...opts});
   const tree=v.render(cx);
   assert.match(strings(tree),/Ticket tracking unavailable/);
   assert.ok(!id(tree,'ops-set-ticket-t1'));
 }
});
test('ticket selection refuses stale cache and changed identity',async()=>{
 const agents=[{...list[0]}], sharedState=new Map();
 const {instance:v}=view({modName:'engineering-ops-agents',agentList:agents,sharedState});
 click(v.render(cx),'ops-set-ticket-t1');
 let picker=v.render(cx);
 v.worker={phase:'error',updatedAt:now};
 await click(picker,'ops-track-ticket-DEV-1');
 assert.match(strings(v.render(cx)),/Refresh Linear/);
 assert.equal(sharedState.size,0);
 v.worker={phase:'idle',updatedAt:now};
 picker=v.render(cx);agents[0]={...agents[0],pane:'different'};
 await click(picker,'ops-track-ticket-DEV-1');
 assert.match(strings(v.render(cx)),/Agent changed/);
 assert.equal(sharedState.size,0);
});

test('native label changes override old owner assignment and surface approval across both views',async()=>{
 const a={...list[0],status:'blocked'}, terminalList=[{address:a.address,state:'live',status:'blocked',report:{state:'blocked',kind:'permission'},labels:{[model.REPORTED_TICKET_LABEL]:'DEV-1'}}];
 const sharedState=new Map([[model.TRACKING_KEY,model.updateTracking(model.parseTracking(null),a,'DEV-2')]]);
 const {instance:rail,calls}=view({modName:'engineering-ops-agents',agentList:[a],terminalList,sharedState});
 const {instance:board}=view({agentList:[a],terminalList,sharedState});
 click(board.render(cx),'ops-toggle-review');
 let tree=rail.render(cx);
 assert.match(strings(tree),/1 approval/);
 assert.match(strings(tree),/Approval requested/);
 assert.match(strings(tree),/Agent-reported · In Review/);
 assert.ok(!id(tree,'ops-set-ticket-t1'));
 assert.match(strings(id(board.render(cx),'issue-DEV-1')),/Approval requested/);
 click(board.render(cx),'ops-inbox');
 assert.match(strings(board.render(cx)),/Native permission request/);
 await click(tree,'ops-open-agent-t1');
 assert.deepEqual(calls,[['layout.select',{stack:'ops-terminal-stack',child:'ops-agent'}],['agent.focus',{terminal:'t1'}]]);
 terminalList[0]={...terminalList[0],labels:{[model.REPORTED_TICKET_LABEL]:'none'},report:{state:'blocked',kind:'question'}};
 tree=rail.render(cx);
 assert.match(strings(tree),/Agent-reported no current ticket/);
 assert.match(strings(tree),/Question/);
 assert.doesNotMatch(strings(tree),/1 approval|Approval requested/);
 assert.ok(!id(tree,'ops-set-ticket-t1'));
 assert.equal(sharedState.get(model.TRACKING_KEY).records[0].ticket,'DEV-2','reading never overwrites local records');
});
test('a ticket report arriving while the picker is open prevents a conflicting write',async()=>{
 const a={...list[0]}, terminalList=[], sharedState=new Map();
 const {instance:v}=view({modName:'engineering-ops-agents',agentList:[a],terminalList,sharedState});
 click(v.render(cx),'ops-set-ticket-t1');
 const picker=v.render(cx);
 terminalList.push({address:a.address,state:'live',labels:{[model.REPORTED_TICKET_LABEL]:'DEV-2'}});
 await click(picker,'ops-track-ticket-DEV-1');
 assert.match(strings(v.render(cx)),/Agent now reports its own ticket/);
 assert.equal(sharedState.size,0);
});

test('owner decision badge on an idle agent, linked card and Attention clears when reported cleared',async()=>{
 const a={...list[0],status:'idle'}, terminalList=[{address:a.address,state:'live',status:'idle',labels:{[model.REPORTED_TICKET_LABEL]:'DEV-1',[model.DECISION_LABEL]:'DEV-1'}}];
 const {instance:rail,calls}=view({modName:'engineering-ops-agents',agentList:[a],terminalList});
 const {instance:board,calls:boardCalls}=view({agentList:[a],terminalList});
 board.snapshot.issues=[{...issue,status:'In Progress'}];board.githubSnapshot={...github,prs:[]};
 let tree=rail.render(cx);
 assert.match(strings(tree),/1 decision/);
 assert.match(strings(tree),/Example QA.*idle/);
 assert.match(strings(tree),/Decision needed/);
 assert.doesNotMatch(strings(tree),/Approval requested/);
 const boardTree=board.render(cx);
 assert.match(strings(id(boardTree,'issue-DEV-1')),/Decision needed/);
 assert.match(strings(id(boardTree,'ops-inbox')),/Attention \(1\)/);
 click(boardTree,'ops-inbox');
 const inbox=board.render(cx);
 assert.match(strings(inbox),/Agent reports a pending owner decision/);
 await click(inbox,'attention-open-0');
 assert.deepEqual(boardCalls,[['layout.select',{stack:'ops-terminal-stack',child:'ops-agent'}],['agent.focus',{terminal:'t1'}]]);
 assert.deepEqual(calls,[],'label display performs no commands');
 terminalList[0]={...terminalList[0],labels:{[model.REPORTED_TICKET_LABEL]:'DEV-1',[model.DECISION_LABEL]:'none'}};
 assert.doesNotMatch(strings(rail.render(cx)),/Decision needed|1 decision/);
 assert.match(strings(id(board.render(cx),'ops-inbox')),/Attention \(0\)/);
});
test('unassigned coordinator decision remains visible even when ticket and PR data are unavailable',()=>{
 const a={...list[0],status:'done'}, terminalList=[{address:a.address,state:'live',status:'done',labels:{[model.REPORTED_TICKET_LABEL]:'none',[model.DECISION_LABEL]:'unlinked'}}];
 const {instance:rail}=view({modName:'engineering-ops-agents',agentList:[a],terminalList});
 const {instance:board}=view({agentList:[a],terminalList});
 rail.snapshot=board.snapshot=null;board.githubSnapshot=null;
 assert.match(strings(rail.render(cx)),/No current ticket.*Decision needed/);
 click(board.render(cx),'ops-inbox');
 assert.match(strings(board.render(cx)),/Decision needed/);
});

test('wide toolbar combines navigation and layout controls, retaining all controls exactly once at narrow widths',()=>{
 const {instance:v}=view();
 for(const width of [650,1199,1200,1600]){
   v.width=width;
   const tree=v.render(cx);
   for(const control of ['ops-board','ops-prs','ops-inbox','ops-size-board','ops-size-split','ops-size-terminal','ops-settings','ops-refresh','project-0','project-1','project-2','ops-toggle-backlog','ops-toggle-review']){
     assert.equal(flatten(tree).filter(n=>typeof n!=='string'&&n.props?.id===control).length,1,control);
   }
   if(width>=1200){
     assert.ok(id(id(tree,'ops-title-row'),'ops-board'));
     assert.ok(id(id(tree,'ops-title-row'),'ops-settings'));
     assert.ok(id(id(tree,'ops-project-row'),'ops-refresh'));
     assert.match(strings(id(tree,'ops-project-row')),/Linear.*GitHub/);
   }
 }
});

test('clicking either source opens read-only sync health, with no extra header row',()=>{
 const {instance:v,calls}=view();
 for(const width of [650,1600]){
   v.width=width;
   const initial=v.render(cx);
   click(initial,'ops-health-linear');
   const panel=v.render(cx);
   assert.ok(id(panel,'ops-health'));
   assert.ok(id(panel,'sync-health-linear'));assert.ok(id(panel,'sync-health-github'));
   assert.match(strings(panel),/Last heartbeat/);
   assert.match(strings(panel),/Last worker success/);
   assert.match(strings(panel),/Snapshot time/);
   assert.match(strings(panel),/Cached records/);
   assert.match(strings(panel),/Local status and cache evidence only/);
   assert.equal(flatten(panel).filter(n=>typeof n!=='string'&&n.props?.id==='ops-health-linear').length,1);
   assert.ok(!id(panel,'issue-DEV-1'));
   assert.equal(calls.length,0);
   click(panel,'ops-board');
   assert.ok(!id(v.render(cx),'ops-health'));
   click(v.render(cx),'ops-health-github');
   assert.ok(id(v.render(cx),'ops-health'));
   click(v.render(cx),'ops-board');
 }
});
test('sync health explains errors and stale data without reading secret files or running commands',()=>{
 const {instance:v,calls}=view();
 v.worker=null;v.snapshot=null;v.workerStatusError=true;
 v.githubWorker={phase:'error',updatedAt:now,message:'GitHub HTTP 403; fabricated-private-string'};
 v.requestError='Refresh not confirmed: github';
 let tree=v.render(cx);
 assert.match(strings(tree),/Linear · Status unavailable/);
 assert.match(strings(tree),/GitHub · Error/);
 assert.match(strings(tree),/Reload failed/);
 click(tree,'ops-health-github');tree=v.render(cx);
 assert.match(strings(id(tree,'sync-health-linear')),/No cache/);
 assert.match(strings(id(tree,'sync-health-linear')),/Unknown/);
 assert.match(strings(id(tree,'sync-health-github')),/HTTP 403/);
 assert.match(strings(tree),/Refresh not confirmed/);
 assert.doesNotMatch(strings(tree),/fabricated-private-string/);
 assert.equal(calls.length,0);
});

test('Integrations selects one team, saves multiple projects and rejects stale catalog changes',async()=>{
  const prefix='/fabricated/data/engineering-ops/';
  const cat={version:1,source:'demo',fetchedAt:now,teams:[
    {key:'ENG',name:'Engineering',projects:['Project Atlas','Project Horizon'],excluded:0},
    {key:'OPS',name:'Operations',projects:['Project Cedar'],excluded:0}
  ]};
  const files=new Map([[prefix+'linear-catalog.json',JSON.stringify(cat)]]);
  const {instance:v,calls}=view({localFiles:files});
  click(v.render(cx),'ops-integrations');
  await drainJobs();
  click(v.render(cx),'ops-choose-team-0');
  click(v.render(cx),'ops-choose-project-0');
  click(v.render(cx),'ops-choose-project-1');
  assert.match(strings(v.render(cx)),/Projects \(2 selected\)/);
  click(v.render(cx),'ops-choose-team-1');
  assert.match(strings(v.render(cx)),/Projects \(0 selected\)/);
  assert.ok(!id(v.render(cx),'ops-save-integrations'));
  click(v.render(cx),'ops-choose-team-0');
  click(v.render(cx),'ops-choose-project-0');
  click(v.render(cx),'ops-choose-project-1');
  await click(v.render(cx),'ops-save-integrations');
  await drainJobs();
  assert.deepEqual(JSON.parse(files.get(prefix+'integration-config.json')),{version:1,linear:{team:'ENG',projects:['Project Atlas','Project Horizon']},github:null});
  assert.equal(v.snapshot,null);
  assert.equal(v.githubSnapshot,null);
  assert.equal(v.worker,null);
  assert.deepEqual(calls,[]);
  assert.ok(!files.has(prefix+'portable-sync-request.json'));
  click(v.render(cx),'ops-board');
  assert.ok(id(v.render(cx),'project-1'));
  assert.ok(id(v.render(cx),'project-2'));
  assert.doesNotMatch(strings(v.render(cx)),/Project Nimbus/);
  click(v.render(cx),'ops-integrations');
  await drainJobs();
  click(v.render(cx),'ops-choose-project-0');
  // A concurrent catalog update cannot silently save an earlier choice.
  files.set(prefix+'linear-catalog.json',JSON.stringify({...cat,fetchedAt:new Date(Date.parse(now)-1000).toISOString()}));
  await click(v.render(cx),'ops-save-integrations');await drainJobs();
  assert.match(strings(v.render(cx)),/Preferences not confirmed/);
  assert.deepEqual(JSON.parse(files.get(prefix+'integration-config.json')).linear.projects,['Project Atlas','Project Horizon']);
});

test('saving integrations supersedes an in-flight board refresh without publishing stale scope',async()=>{
 const prefix='/fabricated/data/engineering-ops/';
 const config={version:1,linear:{team:'ENG',projects:['Project Atlas']},github:null};
 const cat={version:1,source:'linear',fetchedAt:now,teams:[{key:'ENG',name:'Engineering',projects:['Project Atlas','Project Horizon'],excluded:0}]};
 const board={version:1,source:'linear',team:'ENG',fetchedAt:now,scope:config,projects:['Project Atlas'],
   issues:[{...issue,identifier:'ENG-1',project:'Project Atlas'}]};
 const configPath=prefix+'integration-config.json';
 const files=new Map([[configPath,JSON.stringify(config)],[prefix+'linear-catalog.json',JSON.stringify(cat)],
   [prefix+'portable-board.json',JSON.stringify(board)]]);
 const {instance:v}=view({localFiles:files});
 v.refresh(cx);await drainJobs();
 assert.ok(v.snapshot);
 click(v.render(cx),'ops-integrations');await drainJobs();
 click(v.render(cx),'ops-choose-project-1');
 // Hold the last read of the old config, after its snapshot has been read.
 const get=files.get.bind(files);
 let reads=0,release,entered;
 const waiting=new Promise(resolve=>{entered=resolve;});
 files.get=path=>{
   const value=get(path);
   if(path===configPath&&++reads===2){
     return new Promise(resolve=>{release=()=>resolve(value);entered();});
   }
   return value;
 };
 v.refresh(cx);
 await waiting;
 try{
   assert.equal(v.loading,true);
   await click(v.render(cx),'ops-save-integrations');
   assert.match(strings(v.render(cx)),/Preferences saved/);
   assert.deepEqual(JSON.parse(get(configPath)).linear.projects,['Project Atlas','Project Horizon']);
 }finally{
   release();
   await drainJobs();
 }
 assert.equal(v.loading,false);
 assert.deepEqual(v.config.linear.projects,['Project Atlas','Project Horizon']);
 assert.equal(v.snapshot,null);
 assert.equal(v.githubSnapshot,null);
});

test('save uses a task context and the next refresh accepts both newly scoped snapshots',async()=>{
 const prefix='/fabricated/data/engineering-ops/';
 const config={version:1,linear:{team:'ENG',projects:['Project Atlas']},github:null};
 const cat={version:1,source:'linear',fetchedAt:now,teams:[{key:'ENG',name:'Engineering',projects:config.linear.projects,excluded:0}]};
 const discovery={version:1,source:'github',fetchedAt:now,repository:'example-org/atlas'};
 const files=new Map([[prefix+'integration-config.json',JSON.stringify(config)],
   [prefix+'linear-catalog.json',JSON.stringify(cat)],[prefix+'github-catalog.json',JSON.stringify(discovery)]]);
 const {instance:v}=view({localFiles:files});
 v.refresh(cx);await drainJobs();
 click(v.render(cx),'ops-integrations');await drainJobs();
 click(v.render(cx),'ops-map-github-0');
 // A native click context belongs to the synchronous callback only.
 let active=true;
 const eventCx={notify(){assert.ok(active,'expired click context');},
   spawn(fn){assert.ok(active,'expired click context');return cx.spawn(fn);}};
 const save=id(v.render(cx),'ops-save-integrations').props.on_click({},eventCx);
 active=false;
 await save;await drainJobs();
 assert.match(strings(v.render(cx)),/Preferences saved/);
 assert.equal(v.loading,false);
 const next=JSON.parse(files.get(prefix+'integration-config.json'));
 assert.deepEqual(next.github,{repository:discovery.repository,project:'Project Atlas'});
 const board={version:1,source:'linear',team:'ENG',fetchedAt:now,scope:next,projects:next.linear.projects,
   issues:[{...issue,identifier:'ENG-1',project:'Project Atlas'}]};
 const gh={...github,team:'ENG',scope:next,repository:next.github.repository,project:next.github.project,prs:[pr(1,{ticketKey:'ENG-1'})]};
 const status={version:1,scope:next,phase:'idle',updatedAt:now,lastSuccessAt:now,requestId:null,message:null};
 files.set(prefix+'portable-board.json',JSON.stringify(board));
 files.set(prefix+'portable-github.json',JSON.stringify(gh));
 for(const source of ['linear','github'])files.set(prefix+'portable-'+source+'-status.json',JSON.stringify(status));
 // Exercise the periodic refresh after the newly configured workers publish.
 v.refresh(cx);await drainJobs();
 click(v.render(cx),'ops-board');
 assert.equal(v.snapshot.issues.length,1);
 assert.equal(v.githubSnapshot.prs.length,1);
 assert.match(strings(v.render(cx)),/Linear · Current/);
 assert.match(strings(v.render(cx)),/GitHub · Current/);
});

test('a rejected native refresh launch does not lock later refreshes',async()=>{
 const prefix='/fabricated/data/engineering-ops/';
 const config={version:1,linear:{team:'ENG',projects:['Project Atlas']},github:null};
 const files=new Map([[prefix+'integration-config.json',JSON.stringify(config)]]);
 const {instance:v}=view({localFiles:files});
 const rejected={notify(){},spawn(){throw new Error('Native task unavailable');}};
 assert.doesNotThrow(()=>v.refresh(rejected));
 assert.equal(v.loading,false);
 v.refresh(cx);await drainJobs();
 assert.deepEqual(v.config,config);
 assert.equal(v.loading,false);
});

test('Integrations uses responsive provider cards and a save bar outside the scroll area',async()=>{
 const prefix='/fabricated/data/engineering-ops/';
 const longProject='A very long project name to make sure the native choice can wrap rather than overflow its panel';
 const config={version:1,linear:{team:'ENG',projects:['Project Atlas',longProject]},github:{repository:'example-org/atlas-demo',project:'Project Atlas'}};
 const cat={version:1,source:'demo',fetchedAt:now,teams:[{key:'ENG',name:'Engineering',projects:config.linear.projects,excluded:0},
   {key:'OPS',name:'Operations',projects:['Project Cedar'],excluded:0}]};
 const discovery={version:1,source:'demo',fetchedAt:now,repository:config.github.repository};
 const files=new Map([[prefix+'integration-config.json',JSON.stringify(config)],[prefix+'linear-catalog.json',JSON.stringify(cat)],
   [prefix+'github-catalog.json',JSON.stringify(discovery)]]);
 const {instance:v,calls}=view({localFiles:files});
 click(v.render(cx),'ops-integrations');await drainJobs();
 for(const [width,kind] of [[1500,'row'],[850,'column']]){
   v.width=width;const tree=v.render(cx);
   const scroll=id(tree,'ops-integration-scroll'),footer=id(tree,'ops-integration-footer');
   assert.equal(id(tree,'ops-integration-cards').kind,kind);
   assert.ok(id(scroll,'ops-linear-setup'));
   assert.ok(id(scroll,'ops-github-setup'));
   assert.ok(!id(scroll,'ops-save-integrations'));
   assert.ok(id(footer,'ops-save-integrations'));
   assert.ok(id(tree,'ops-catalog-reload'));
   assert.equal(id(tree,'ops-project-choices').kids.length,width>=1200?1:2);
   assert.equal(id(tree,'ops-map-github-0').props.border_color,'#7DD3FC');
   assert.equal(id(tree,'ops-github-disable').props.border_color,'border');
   assert.ok(flatten(id(tree,'ops-choose-project-1')).some(n=>n?.props&&'whitespace_normal' in n.props));
   assert.match(strings(tree),/Demo/);
   assert.match(strings(tree),/Projects \(2 selected\)/);
 }
 click(v.render(cx),'ops-github-disable');
 assert.equal(id(v.render(cx),'ops-github-disable').props.border_color,'#7DD3FC');
 click(v.render(cx),'ops-map-github-1');
 await click(v.render(cx),'ops-save-integrations');await drainJobs();
 assert.match(strings(id(v.render(cx),'ops-integration-footer')),/Preferences saved/);
 assert.deepEqual(JSON.parse(files.get(prefix+'integration-config.json')).github,{repository:discovery.repository,project:longProject});
 assert.deepEqual(calls,[]);
 assert.ok(!files.has(prefix+'portable-sync-request.json'));
});

test('portable board and rail refuse previous private caches when selection changes',async()=>{
  const prefix='/fabricated/data/engineering-ops/';
  const config={version:1,linear:{team:'ENG',projects:['Project Atlas']},github:null};
  const data={version:1,source:'demo',team:'DEMO',fetchedAt:now,scope:config,projects:['Project Atlas'],
    issues:[{...issue,identifier:'DEMO-1',project:'Project Atlas'}]};
  const files=new Map([[prefix+'integration-config.json',JSON.stringify(config)],
    [prefix+'portable-board.json',JSON.stringify(data)],[prefix+'board.json',JSON.stringify({version:1,source:'linear',team:'DEV',projects:['Project Nimbus'],fetchedAt:now,issues:[issue]})]]);
  const {instance:v}=view({localFiles:files});
  const {instance:rail}=view({localFiles:files,modName:'engineering-ops-agents'});
  v.refresh(cx,true);rail.refresh(cx);await drainJobs();
  assert.equal(v.snapshot.source,'demo');
  assert.equal(rail.snapshot.source,'demo');
  files.set(prefix+'integration-config.json',JSON.stringify({...config,linear:{team:'OPS',projects:['Project Cedar']}}));
  v.refresh(cx,true);rail.refresh(cx);await drainJobs();
  assert.equal(v.snapshot,null);
  assert.equal(rail.snapshot,null);
  assert.equal(v.githubSnapshot,null);
  assert.equal(rail.worker,null);
  click(v.render(cx),'ops-refresh');await drainJobs();
  assert.ok(!files.has(prefix+'portable-sync-request.json'));
});

test('optional GitHub mapping is saved locally and never borrows legacy CI or repository links',async()=>{
 const prefix='/fabricated/data/engineering-ops/';
 const config={version:1,linear:{team:'ENG',projects:['Project Atlas','Project Horizon']},github:null};
 const cat={version:1,source:'linear',fetchedAt:now,teams:[{key:'ENG',name:'Engineering',projects:config.linear.projects,excluded:0}]};
 const discovery={version:1,source:'github',fetchedAt:now,repository:'example-org/example'};
 const files=new Map([[prefix+'integration-config.json',JSON.stringify(config)],[prefix+'linear-catalog.json',JSON.stringify(cat)],
   [prefix+'github-catalog.json',JSON.stringify(discovery)],[prefix+'github.json',JSON.stringify(github)]]);
 const {instance:v,calls}=view({localFiles:files});
 v.refresh(cx,true);await drainJobs();
 assert.equal(v.githubSnapshot,null);
 click(v.render(cx),'ops-integrations');await drainJobs();
 click(v.render(cx),'ops-map-github-0');
 await click(v.render(cx),'ops-save-integrations');await drainJobs();
 const mapped=JSON.parse(files.get(prefix+'integration-config.json'));
 assert.deepEqual(mapped.github,{repository:discovery.repository,project:'Project Atlas'});
 const data={...github,repository:discovery.repository,project:'Project Atlas',scope:mapped,team:'ENG',prs:[pr(1,{ticketKey:'ENG-1'})]};
 files.set(prefix+'portable-github.json',JSON.stringify(data));
 v.refresh(cx,true);await drainJobs();
 v.showPRs(null,cx);
 const tree=v.render(cx);
 assert.equal(id(tree,'pr-link-1').props.href,'https://github.com/example-org/example/pull/1');
 assert.match(strings(tree),/CI cached/);
 assert.match(strings(tree),/GitHub · Manual snapshot/);
 assert.doesNotMatch(strings(tree),/CI passed|example-org\/nimbus/);
 click(tree,'project-2');
 assert.ok(!id(v.render(cx),'github-pr-1'));
 click(v.render(cx),'ops-integrations');await drainJobs();
 click(v.render(cx),'ops-github-disable');
 await click(v.render(cx),'ops-save-integrations');await drainJobs();
 assert.equal(JSON.parse(files.get(prefix+'integration-config.json')).github,null);
 assert.equal(v.githubSnapshot,null);
 assert.deepEqual(calls,[]);
 assert.ok(!files.has(prefix+'portable-sync-request.json'));
});

test('missing or invalid configuration never reads legacy cache or heartbeat; live agents remain',async()=>{
 const prefix='/fabricated/data/engineering-ops/';
 const files=new Map([[prefix+'board.json',JSON.stringify({version:1,source:'linear',projects:['Project Nimbus'],issues:[issue],fetchedAt:now})],
 [prefix+'github.json',JSON.stringify(github)],[prefix+'sync-status.json',JSON.stringify({version:1,phase:'idle',updatedAt:now,lastSuccessAt:now,requestId:null,message:null})]]);
 const {instance:v}=view({localFiles:files}),{instance:rail}=view({localFiles:files,modName:'engineering-ops-agents'});
 for(const config of [null,'invalid']){
   if(config===null)files.delete(prefix+'integration-config.json');
   else files.set(prefix+'integration-config.json',config);
   v.refresh(cx);rail.refresh(cx);await drainJobs();
   assert.equal(v.snapshot,null);assert.equal(v.githubSnapshot,null);assert.equal(rail.snapshot,null);
   assert.equal(v.worker,null);assert.equal(rail.worker,null);
   assert.ok(id(rail.render(cx),'ops-agent-t1'));
   assert.ok(!id(v.render(cx),'issue-DEV-1'));
 }
});

test('foreground worker acknowledgements are scoped and stale previous status cannot supply live CI',async()=>{
 const prefix='/fabricated/data/engineering-ops/';
 const config={version:1,linear:{team:'ENG',projects:['Project Atlas']},github:{repository:'example-org/atlas-demo',project:'Project Atlas'}};
 const data={version:1,source:'linear',team:'ENG',projects:config.linear.projects,scope:config,fetchedAt:now,issues:[{...issue,identifier:'ENG-1',project:'Project Atlas'}]};
 const gh={...github,scope:config,team:'ENG',repository:config.github.repository,project:config.github.project,prs:[pr(1,{ticketKey:'ENG-1'})]};
 const status={version:1,scope:config,phase:'idle',updatedAt:now,lastSuccessAt:now,requestId:null,message:null};
 const files=new Map([[prefix+'integration-config.json',JSON.stringify(config)],
 [prefix+'portable-board.json',JSON.stringify(data)],[prefix+'portable-github.json',JSON.stringify(gh)],
 [prefix+'portable-linear-status.json',JSON.stringify(status)],[prefix+'portable-github-status.json',JSON.stringify(status)]]);
 const {instance:v}=view({localFiles:files});v.refresh(cx);await drainJobs();
 assert.ok(v.worker);assert.ok(v.githubWorker);
 v.showPRs(null,cx);assert.match(strings(v.render(cx)),/CI passed/);
 click(v.render(cx),'ops-refresh');await drainJobs();
 const request=JSON.parse(files.get(prefix+'portable-sync-request.json'));
 assert.deepEqual(request.scope,config);assert.equal(v.pending.targets.length,2);
 for(const source of ['linear','github'])files.set(prefix+'portable-'+source+'-status.json',JSON.stringify({...status,requestId:request.id}));
 v.refresh(cx);await drainJobs();assert.equal(v.pending,null);
 files.set(prefix+'portable-github-status.json',JSON.stringify({...status,lastSuccessAt:'2020-01-01T00:00:00Z'}));
 v.refresh(cx);await drainJobs();assert.equal(v.githubWorker,null);
 assert.doesNotMatch(strings(v.render(cx)),/CI passed/);
});

test('board search drives both views, reveals matching review lanes and clears back to defaults',()=>{
 const state=new Map(),terminalList=[{address:'t1',state:'live',labels:{'engineering-ops.ticket':'DEV-1'}}];
 const {instance:board,calls}=view({sharedState:state,terminalList});
 const {instance:rail}=view({modName:'engineering-ops-agents',sharedState:state,terminalList});
 const url='https://linear.app/example/issue/DEV-1/example-issue';
 for(const v of [board,rail])v.snapshot={...v.snapshot,issues:[{...issue,url},{...issue,identifier:'DEV-10',title:'Other issue',status:'Todo',statusType:'unstarted'}]};
 let tree=board.render(cx);
 assert.ok(id(tree,'ops-ticket-search'));
 assert.ok(!id(tree,'issue-DEV-1'),'review stays hidden by default');
 assert.ok(id(tree,'hidden-active-DEV-1'),'active review is surfaced without opening the review lane');
 assert.equal(id(tree,'hidden-linear-link-DEV-1').props.href,url);
 assert.equal(id(rail.render(cx),'agent-linear-link-t1').props.href,url);
 board.searchInput.set_value('DEV-1');
 tree=board.render(cx);
 assert.equal(state.get(model.SEARCH_KEY),'DEV-1');
 assert.ok(id(tree,'issue-DEV-1'));
 assert.ok(!id(tree,'issue-DEV-10'));
 assert.ok(!id(tree,'hidden-active-DEV-1'),'do not duplicate a visible card');
 assert.equal(id(tree,'linear-link-DEV-1').props.href,url);
 assert.match(strings(rail.render(cx)),/Agents \(1\/1\)/);
 board.searchInput.set_value('DEV-10');
 assert.ok(id(board.render(cx),'issue-DEV-10'));
 assert.match(strings(rail.render(cx)),/No matching agents/);
 click(board.render(cx),'ops-search-clear');
 assert.equal(state.get(model.SEARCH_KEY),'');
 assert.ok(id(board.render(cx),'hidden-active-DEV-1'));
 assert.match(strings(rail.render(cx)),/Agents \(1\)/);
 assert.deepEqual(calls,[]);
});
test('search has a visible native field, focus target, active accent and bounded toolbar in both appearances',()=>{
 const appearance={dark:true};
 const {instance:board,calls}=view({appearance});
 for(const dark of [true,false]){
   appearance.dark=dark;
   for(const width of [650,1600]){
     board.width=width;
     let tree=board.render(cx);
     const frame=id(tree,'ops-search-field');
     assert.ok(frame);
     assert.equal(frame.props.border,1);
     assert.equal(frame.props.border_color,'muted');
     assert.equal(frame.props.bg,'raised');
     assert.equal(frame.props.h,30);
     assert.match(strings(frame),/Search/);
     assert.equal(id(frame,'ops-ticket-search').props.state.placeholder,'Ticket ID or agent');
     frame.kids[0].props.on_click({},cx);
     assert.equal(board.searchInput.focused,true);
     assertBoundedToolbar(tree,'ops-project-row');
     board.searchInput.set_value('DEV-1');
     tree=board.render(cx);
     assert.equal(id(tree,'ops-search-field').props.border_color,'accent');
     click(tree,'ops-search-clear');
     assert.equal(id(board.render(cx),'ops-search-field').props.border_color,'muted');
   }
 }
 click(board.render(cx),'ops-settings');
 assert.deepEqual(calls,[['app.settings',{section:'look'}]]);
});
test('board lanes and agent indicators follow the same native appearance on re-render',()=>{
 const appearance={dark:true};
 const {instance:board}=view({appearance});
 const {instance:rail}=view({appearance,modName:'engineering-ops-agents'});
 board.snapshot={...board.snapshot,issues:[{...issue,status:'In Progress',statusType:'started'}]};
 assert.equal(id(board.render(cx),'lane-column-working').props.bg,'#172C3D');
 assert.match(strings(rail.render(cx)),/working/);
 const statusColor=()=>flatten(id(rail.render(cx),'ops-agent-t1')).find(n=>n?.kids?.includes('working'))?.props.text_color;
 assert.equal(statusColor(),'#7DD3FC');
 appearance.dark=false;
 assert.equal(id(board.render(cx),'lane-column-working').props.bg,'#EEF7FC');
 assert.equal(statusColor(),'#075985');
 appearance.dark=true;
 assert.equal(id(board.render(cx),'lane-column-working').props.bg,'#172C3D');
 assert.equal(statusColor(),'#7DD3FC');
});
test('active completed tickets retain Done and explicit cache-missing assignments remain visible',()=>{
 const terminalList=[{address:'t1',state:'live',labels:{'engineering-ops.ticket':'DEV-1'}}];
 const {instance:board}=view({terminalList});
 const {instance:rail}=view({modName:'engineering-ops-agents',terminalList});
 const completed={...issue,status:'Done',statusType:'completed',completedAt:now};
 board.snapshot={...board.snapshot,issues:[completed]};
 rail.snapshot={...rail.snapshot,issues:[completed]};
 assert.match(strings(id(board.render(cx),'issue-DEV-1')),/Agent active on completed ticket/);
 assert.match(strings(rail.render(cx)),/Active agent on completed ticket/);
 board.snapshot={...board.snapshot,issues:[]};
 assert.match(strings(id(board.render(cx),'hidden-active-DEV-1')),/Not in Linear cache/);
 assert.ok(!id(board.render(cx),'hidden-linear-link-DEV-1'));
});
test('search selects a matching narrow lane without leaving the default review pane open',()=>{
 const {instance:board}=view();
 board.width=760;
 board.searchInput.set_value('DEV-1');
 assert.ok(id(board.render(cx),'issue-DEV-1'));
 assert.ok(id(board.render(cx),'lane-column-review'));
 click(board.render(cx),'ops-search-clear');
 assert.ok(!id(board.render(cx),'lane-column-review'));
});
