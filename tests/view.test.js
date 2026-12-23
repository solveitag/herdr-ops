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
const clipboard=[];
const cx={write_to_clipboard(value){clipboard.push(value);},notify(){},timer:{every(){}},spawn(fn){const job=Promise.resolve(fn(cx));pendingJobs.push(job);return job;}};
async function drainJobs(){while(pendingJobs.length)await Promise.all(pendingJobs.splice(0));}
const now=new Date().toISOString();
const issue={identifier:'DEV-1',title:'Example issue with a long title that should wrap naturally',priority:2,project:'Project Nimbus',status:'In Review',statusType:'started',updatedAt:now,completedAt:null};
const pr=(number,extra={})=>({number,title:'Example PR',ticketKey:'DEV-1',headSha:'a'.repeat(40),state:'OPEN',draft:false,checks:'SUCCESS',review:'UNKNOWN',mergeable:'MERGEABLE',updatedAt:now,closedAt:null,...extra});
const github={version:1,source:'github',repository:'example-org/nimbus',project:'Project Nimbus',fetchedAt:now,prs:[pr(1,{draft:true,checks:'FAILURE'}),pr(2,{review:'REVIEW_REQUIRED'}),pr(3,{state:'MERGED',closedAt:now})]};
const list=[{address:'t1',pane:'p1',title:'DEV-2 work',tab_name:'DEV-1',pane_name:'Example QA',space_name:'Example Workspace',status:'working',program:{name:'Codex'},focused:true}];
const theme=new Proxy({},{get:(_,p)=>String(p)});
function view({nativeLink=true,modName='engineering-ops',props=undefined,agentList=list,sharedState=new Map(),sharedAvailable=true,terminalList=[],localFiles=null,appearance={dark:true},onRun=null,spaceList=null,machineList=null,paneList=null,serviceCommands=true,nativeHome='/fabricated',folderPicker=null}={}){
  const calls=[];let checking=true;let stackChild="ops-workspace";
  const kit={View:class{},div:()=>element()};
  const base={h_flex:()=>element('row'),v_flex:()=>element('column'),
    InputState:{new:({value='',placeholder})=>{let current=value;const handlers={};return {placeholder,focused:false,focus(){this.focused=true;},value:()=>current,on:(event,fn)=>{handlers[event]=fn;},set_value:v=>{current=v;handlers.change?.({},cx);}};}},
    Input:{new:state=>element('input').state(state)},
    TextView:{markdown:(id,md)=>element('markdown').id(id).child(md)}};
  if(nativeLink) base.Link={new:id=>element('link').id(id)};
  const herdr={agents:()=>agentList,terminals:()=>terminalList,panes:()=>paneList??[{pane:'p1',branch:'main'}],appHome:()=>nativeHome,readTextFile(path){if(localFiles)return localFiles.get(path)??null;throw new Error('Unexpected file read');},writeTextFile(path,value,expected){if(!localFiles)throw new Error('Unexpected file write');if((localFiles.get(path)??null)!==expected)throw new Error('Conflict');localFiles.set(path,value);},checking:()=>checking,theme:()=>theme,settings:()=>appearance,commands:()=>[{name:'layout.resize'},{name:'pane.rename'},{name:'layout.select'},{name:'space.select'},...(serviceCommands?[{name:'space.new'}]:[])],layout:()=>({id:'root',type:'column',children:[{id:'ops-terminal-stack',type:'stack',active:stackChild}]}),run:(name,args)=>{calls.push([name,args]);if(name==='layout.select')stackChild=args.child;onRun?.(name,args);}};
  if(folderPicker)herdr.pickFolder=folderPicker;
  if(spaceList!==null)herdr.spaces=()=>spaceList;
  if(machineList!==null)herdr.machines=()=>machineList;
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
 assert.ok(!id(tree,'ops-workspace-view'));
 await click(v.render(cx),'ops-workspace-view');
 assert.ok(!id(v.render(cx),'ops-workspace-view'));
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
 assert.match(strings(tree),/Needs you/);
 assert.doesNotMatch(strings(tree),/1 need you/);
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
 const a={...list[0],status:'blocked'}, terminalList=[{address:a.address,state:'live',turn:1,status:'blocked',report:{state:'blocked',kind:'permission'},labels:{'engineering-ops.assignment':'v1:1:DEV-1'}}];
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
 terminalList[0]={...terminalList[0],labels:{'engineering-ops.assignment':'v1:1:none'},report:{state:'blocked',kind:'question'}};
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
 terminalList.push({address:a.address,state:'live',turn:1,labels:{'engineering-ops.assignment':'v1:1:DEV-2'}});
 await click(picker,'ops-track-ticket-DEV-1');
 assert.match(strings(v.render(cx)),/Agent now reports its own ticket/);
 assert.equal(sharedState.size,0);
});

test('owner decision badge on an idle agent, linked card and Attention clears when reported cleared',async()=>{
 const a={...list[0],status:'idle'}, terminalList=[{address:a.address,state:'live',turn:1,status:'idle',labels:{'engineering-ops.assignment':'v1:1:DEV-1',[model.DECISION_LABEL]:'DEV-1'}}];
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
 terminalList[0]={...terminalList[0],labels:{'engineering-ops.assignment':'v1:1:DEV-1',[model.DECISION_LABEL]:'none'}};
 assert.doesNotMatch(strings(rail.render(cx)),/Decision needed|1 decision/);
 assert.match(strings(id(board.render(cx),'ops-inbox')),/Attention \(0\)/);
});
test('unassigned coordinator decision remains visible even when ticket and PR data are unavailable',()=>{
 const a={...list[0],status:'done'}, terminalList=[{address:a.address,state:'live',turn:1,status:'done',labels:{'engineering-ops.assignment':'v1:1:none',[model.DECISION_LABEL]:'unlinked'}}];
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
   assert.doesNotMatch(strings(panel),/Last worker success|Snapshot time|UTC/);
   click(panel,'health-details-linear');const expanded=v.render(cx);
   assert.match(strings(id(expanded,'health-detail-panel')),/Last worker success/);
   assert.match(strings(id(expanded,'health-detail-panel')),/Snapshot time/);
   assert.match(strings(id(expanded,'health-detail-panel')),/UTC/);
   click(expanded,'health-details-linear');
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

test('Health shows four sources in adaptive rows, retains provider evidence and never executes on navigation',()=>{
  const {instance:v,calls}=view({machineList:[{name:null,layout:'ready'}],spaceList:[{id:'private-native-space',machine:null}]});
  for(const width of [650,900,1600]){
    v.width=width;
    click(v.render(cx),'ops-health-nav');const tree=v.render(cx);
    for(const key of ['core','linear','github','bridge'])assert.ok(id(tree,'sync-health-'+key));
    assert.equal(id(tree,'health-row-0').kind,width>=720?'row':'column');
    const columns=width>=1120?4:width>=720?2:1;
    assert.equal(id(tree,'health-row-0').kids.length,columns);
    assert.equal(flatten(tree).filter(n=>typeof n!=='string'&&/^health-row-\d+$/.test(n.props?.id||'')).length,4/columns);
    assert.match(strings(id(tree,'sync-health-core')),/Layout ready/);
    assert.match(strings(id(tree,'sync-health-bridge')),/Not verified by desktop/);
    assert.match(strings(id(tree,'sync-health-linear')),/Current.*Worker.*Polling.*Cache.*Recent/);
    assert.ok(!id(tree,'health-detail-panel'));
    assert.match(strings(tree),/Refresh evidence/);
    assert.doesNotMatch(strings(tree),/private-native-space/);
    assert.equal(calls.length,0);
  }
});

test('Health details open one evidence panel at a time and retain exact timestamps and safe actions',()=>{
  for(const dark of [true,false]){
    const {instance:v,calls}=view({appearance:{dark},machineList:[{name:null,layout:'ready'}],spaceList:[{id:'fabricated',machine:null}]});
    v.width=1500;v.bridgeEvidence={setup:'configured'};
    click(v.render(cx),'ops-health-nav');let tree=v.render(cx);
    assert.doesNotMatch(strings(tree),/UTC/);
    click(tree,'health-details-core');tree=v.render(cx);
    assert.match(strings(id(tree,'health-detail-panel')),/Herdr Core evidence.*Observed.*UTC/);
    click(tree,'health-details-github');tree=v.render(cx);
    assert.match(strings(id(tree,'health-detail-panel')),/GitHub evidence.*Snapshot time.*UTC/);
    assert.ok(id(tree,'health-configure-github'));
    assert.ok(!id(tree,'health-configure-linear'));
    click(tree,'health-details-bridge');tree=v.render(cx);
    assert.match(strings(id(tree,'health-detail-panel')),/Not verified by desktop/);
    assert.ok(id(tree,'health-open-services'));
    click(tree,'health-details-bridge');assert.ok(!id(v.render(cx),'health-detail-panel'));
    assert.deepEqual(calls,[]);
  }
});

test('health refresh uses the local evidence path, not the provider sync request',async()=>{
  const files=new Map();const {instance:v,calls}=view({localFiles:files});
  click(v.render(cx),'ops-health-nav');click(v.render(cx),'ops-refresh');await drainJobs();
  assert.ok(!files.has('/fabricated/data/engineering-ops/portable-sync-request.json'));
  assert.deepEqual(calls,[]);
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
 const state=new Map(),terminalList=[{address:'t1',state:'live',turn:1,labels:{'engineering-ops.assignment':'v1:1:DEV-1'}}];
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
     assert.equal(frame.props.border_color,dark?'muted':model.OPS_LIGHT_THEME.muted);
     assert.equal(frame.props.bg,dark?'raised':model.OPS_LIGHT_THEME.raised);
     assert.equal(frame.props.h,30);
     assert.match(strings(frame),/Search/);
     assert.equal(id(frame,'ops-ticket-search').props.state.placeholder,'Ticket ID or agent');
     frame.kids[0].props.on_click({},cx);
     assert.equal(board.searchInput.focused,true);
     assertBoundedToolbar(tree,'ops-project-row');
     board.searchInput.set_value('DEV-1');
     tree=board.render(cx);
     assert.equal(id(tree,'ops-search-field').props.border_color,dark?'accent':model.OPS_LIGHT_THEME.accent);
     click(tree,'ops-search-clear');
     assert.equal(id(board.render(cx),'ops-search-field').props.border_color,dark?'muted':model.OPS_LIGHT_THEME.muted);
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
 let tree=board.render(cx);
 assert.equal(id(tree,'engineering-ops-root').props.bg,model.OPS_LIGHT_THEME.chrome);
 assert.equal(id(rail.render(cx),'ops-agent-rail-root').props.bg,model.OPS_LIGHT_THEME.chrome);
 click(tree,'ops-health-nav');tree=board.render(cx);
 assert.equal(id(tree,'sync-health-github').props.bg,model.OPS_LIGHT_THEME.surface);
 assert.equal(id(tree,'sync-health-github').props.border_color,model.OPS_LIGHT_THEME.border);
 assert.equal(id(tree,'ops-health-nav').props.bg,model.OPS_LIGHT_THEME.raised);
 click(tree,'ops-board');
 appearance.dark=true;
 assert.equal(id(board.render(cx),'lane-column-working').props.bg,'#172C3D');
 assert.equal(statusColor(),'#7DD3FC');
});
test('active completed tickets retain Done and explicit cache-missing assignments remain visible',()=>{
 const terminalList=[{address:'t1',state:'live',turn:1,labels:{'engineering-ops.assignment':'v1:1:DEV-1'}}];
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

test('Attention details shows verified agent, ticket, status and related PRs; changed turn falls back',async()=>{
 const a={...list[0],status:'blocked'};
 const terminalList=[{address:a.address,state:'live',turn:3,status:'blocked',report:{state:'blocked',kind:'question'},labels:{'engineering-ops.assignment':'v1:3:DEV-1'}}];
 const {instance:v,calls}=view({agentList:[a],terminalList});
 click(v.render(cx),'ops-inbox');
 let tree=v.render(cx);
 assert.match(strings(tree),/Question/);
 click(tree,'attention-details-0');
 tree=v.render(cx);
 const detail=id(tree,'ops-attention-detail');
 assert.ok(detail);assert.match(strings(detail),/Example QA/);assert.match(strings(detail),/Question/);
 assert.match(strings(detail),/DEV-1/);assert.match(strings(detail),/In Review/);
 assert.ok(id(tree,'attention-related-pr-1'));assert.ok(id(tree,'attention-related-pr-2'));
 assert.ok(!id(tree,'attention-related-pr-3'));
 assert.deepEqual(calls,[],'opening details does not interact with the terminal');
 await click(tree,'attention-detail-open-terminal');
 assert.deepEqual(calls,[['layout.select',{stack:'ops-terminal-stack',child:'ops-agent'}],['agent.focus',{terminal:'t1'}]]);
 terminalList[0]={...terminalList[0],turn:4};
 tree=v.render(cx);
 assert.ok(!id(tree,'ops-attention-detail'));assert.match(strings(tree),/no longer current/);
});
test('Attention stale or changed source disables related context and old terminal click cannot focus a replacement',async()=>{
 const a={...list[0],status:'blocked'};
 const agentList=[a],terminalList=[{address:a.address,state:'live',turn:2,status:'blocked',report:{state:'blocked',kind:'permission'},labels:{'engineering-ops.assignment':'v1:2:DEV-1'}}];
 const {instance:v,calls}=view({agentList,terminalList});
 click(v.render(cx),'ops-inbox');
 click(v.render(cx),'attention-details-0');
 let tree=v.render(cx);assert.ok(id(tree,'attention-related-pr-1'));
 v.worker={phase:'error',updatedAt:now};tree=v.render(cx);
 assert.match(strings(tree),/Cached: In Review/);assert.ok(!id(tree,'attention-related-pr-1'));
 const oldTree=tree;
 agentList[0]={...a,pane:'new-pane'};
 await click(oldTree,'attention-detail-open-terminal');
 assert.deepEqual(calls,[]);assert.match(strings(v.render(cx)),/Agent or request changed/);
});


test('Attention revalidates the native turn after selecting the terminal stack',async()=>{
 const a={...list[0],status:'blocked'};
 const terminalList=[{address:a.address,state:'live',turn:1,status:'blocked',report:{state:'blocked',kind:'question'}}];
 const {instance:v,calls}=view({agentList:[a],terminalList,onRun:(name)=>{
  if(name==='layout.select')terminalList[0]={...terminalList[0],turn:2};
 }});
 click(v.render(cx),'ops-inbox');click(v.render(cx),'attention-details-0');
 await click(v.render(cx),'attention-detail-open-terminal');
 assert.deepEqual(calls,[['layout.select',{stack:'ops-terminal-stack',child:'ops-agent'}]]);
 assert.match(strings(v.render(cx)),/Agent or request changed/);
});

test('activity panel filters and safely opens current ticket context',()=>{
 const {instance:v}=view();
 const row={key:'DEV-1',label:'DEV-1',project:'Project Nimbus',ticket:'DEV-1',fields:{Status:'Queue'}};
 const scope=JSON.stringify(v.config);
 v.timeline.observe(scope,{Linear:[row]},'2026-12-19T12:00:00Z');
 v.timeline.observe(scope,{Linear:[{...row,fields:{Status:'In Review'}}]},'2026-12-19T12:01:00Z');
 click(v.render(cx),'ops-activity');
 let tree=v.render(cx);assert.match(strings(tree),/Queue → In Review/);assert.ok(id(tree,'ops-activity-scroll'));
 click(tree,'activity-source-Core');assert.match(strings(v.render(cx)),/No observed changes/);
 click(v.render(cx),'activity-source-Linear');assert.ok(id(v.render(cx),'activity-open-0'));
 click(v.render(cx),'activity-open-0');assert.equal(v.mode,'board');
});

test('desktop version is visible at wide and narrow widths and matches package metadata',()=>{
 const {instance:v}=view();
 const version=JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
 for(const width of [650,1400]){
  v.width=width;assert.equal(strings(id(v.render(cx),'ops-app-version')),'v'+version);
 }
});
test('activity retention opt-in, persistence across view restart, clear and disable',async()=>{
 const prefix='/fabricated/data/engineering-ops/';
 const config={version:1,linear:{team:'DEV',projects:['Project Nimbus']},github:null};
 const files=new Map([[prefix+'integration-config.json',JSON.stringify(config)]]);
 const {instance:v}=view({localFiles:files});
 v.refresh(cx);await drainJobs();assert.ok(v.historyReady);
 assert.equal(v.historyDays,0);assert.ok(!files.has(prefix+'activity-history.json'));
 const row={key:'DEV-1',label:'DEV-1',project:'Project Nimbus',ticket:'DEV-1',fields:{Status:'Queue'}};
 const scope=JSON.stringify(config);
 v.timeline.observe(scope,{Linear:[row]},now);
 v.timeline.observe(scope,{Linear:[{...row,fields:{Status:'In Review'}}]},now);
 click(v.render(cx),'ops-activity');click(v.render(cx),'history-days-7');await drainJobs();
 assert.equal(v.historyDays,7);assert.match(strings(v.render(cx)),/Local history/);
 assert.match(files.get(prefix+'activity-history.json'),/In Review/);
 const {instance:restarted}=view({localFiles:files});
 restarted.refresh(cx);await drainJobs();click(restarted.render(cx),'ops-activity');
 assert.equal(restarted.historyDays,7);assert.match(strings(restarted.render(cx)),/Saved/);
 click(restarted.render(cx),'activity-details-0');assert.match(strings(restarted.render(cx)),/Saved · observed/);
 click(restarted.render(cx),'history-clear');await drainJobs();
 assert.equal(JSON.parse(files.get(prefix+'activity-history.json')).events.length,0);
 assert.equal(restarted.historyDays,7);
 click(restarted.render(cx),'history-days-0');await drainJobs();
 assert.equal(files.get(prefix+'activity-history.json'),model.HISTORY_OFF);
 assert.equal(restarted.historyDays,0);
});
test('history from another configured scope is invalidated without rendering old records',async()=>{
 const prefix='/fabricated/data/engineering-ops/';
 const old={version:1,linear:{team:'DEV',projects:['Project Nimbus']},github:null};
 const next={version:1,linear:{team:'ENG',projects:['Project Harbor']},github:null};
 const record=model.historyPayload(old,7,[{source:'Linear',key:'DEV-1',label:'DEV-1',project:'Project Nimbus',ticket:'DEV-1',field:'Status',before:'Queue',after:'Done',observedAt:now}]);
 const files=new Map([[prefix+'integration-config.json',JSON.stringify(next)],[prefix+'activity-history.json',record]]);
 const {instance:v}=view({localFiles:files});v.refresh(cx);await drainJobs();
 click(v.render(cx),'ops-activity');assert.equal(v.historyDays,0);assert.equal(v.timeline.events.length,0);
 assert.equal(files.get(prefix+'activity-history.json'),model.HISTORY_OFF);
});
test('competing local history writer pauses persistence without overwriting',async()=>{
 const prefix='/fabricated/data/engineering-ops/';
 const config={version:1,linear:{team:'DEV',projects:['Project Nimbus']},github:null};
 const files=new Map([[prefix+'integration-config.json',JSON.stringify(config)]]);
 const {instance:v}=view({localFiles:files});v.refresh(cx);await drainJobs();
 click(v.render(cx),'ops-activity');click(v.render(cx),'history-days-7');await drainJobs();
 files.set(prefix+'activity-history.json','other writer');
 v.refresh(cx);await drainJobs();
 assert.equal(files.get(prefix+'activity-history.json'),'other writer');
 assert.equal(v.historyDays,0);assert.match(strings(v.render(cx)),/Saved history paused/);
});

test('activity uses compact grouped rows, retains narrow controls, and expands only the selected details',()=>{
 const {instance:v}=view();
 const date=new Date(2026,11,19,16,13,37);
 const now=date.toISOString(), earlier=new Date(2026,11,18,9,20).toISOString();
 const e={source:'Linear',key:'DEV-1',label:'DEV-1',project:'Project Nimbus',ticket:'DEV-1',field:'Status',before:'Queue',after:'In Review',observedAt:now};
 v.timeline.scope=JSON.stringify(v.config);
 v.timeline.events=[e,{...e,observedAt:earlier}];
 v.snapshot.issues=[{...issue,url:'https://linear.app/example/issue/DEV-1/example-issue'}];
 v.mode='activity';v.historyReady=true;v.historyDays=7;
 v.width=1400;
 let tree=v.render(cx);
 assertBoundedToolbar(tree,'ops-activity-filters');
 assert.ok(!id(tree,'ops-history-controls'));
 assert.ok(id(tree,'history-days-7'));
 assert.ok(id(tree,'activity-day-0'));assert.ok(id(tree,'activity-day-1'));
 assert.match(strings(tree),/4:13 PM/);assert.match(strings(tree),/9:20 AM/);
 assert.doesNotMatch(strings(tree),/2026-12-19T/);
 assert.ok(!id(tree,'activity-detail-0'));assert.ok(!id(tree,'activity-detail-1'));
 assert.ok(id(tree,'activity-ticket-0'));
 click(tree,'activity-details-0');tree=v.render(cx);
 assert.ok(id(tree,'activity-detail-0'));assert.ok(!id(tree,'activity-detail-1'));
 assert.match(strings(id(tree,'activity-detail-0')),/4:13:37 PM \(local\)/);
 click(tree,'activity-details-1');tree=v.render(cx);
 assert.ok(!id(tree,'activity-detail-0'));assert.ok(id(tree,'activity-detail-1'));
 v.width=650;tree=v.render(cx);
 assertBoundedToolbar(tree,'ops-history-controls');
 assert.ok(id(tree,'activity-summary-0'));assert.ok(id(tree,'activity-details-0'));
 click(tree,'activity-source-Core');
 assert.equal(v.activityExpanded,null);
 assert.match(strings(v.render(cx)),/No observed changes/);
});
test('current agent Attention link is shown only for a current signal and cannot route on a stale click',()=>{
 const {instance:v}=view();
 const event={source:'Core',key:'agent-key',label:'Example QA',project:'Project Nimbus',ticket:'DEV-1',field:'Status',before:'done',after:'working',observedAt:now};
 v.timeline.scope=JSON.stringify(v.config);v.timeline.events=[event];v.mode='activity';
 let fields={Status:'working',Attention:'Not reported','Decision needed':'Not reported'};
 v.activityCurrent=()=>({Core:[{key:event.key,project:event.project,fields}],Linear:[]});
 let tree=v.activityPanel(theme,true,'');
 assert.ok(!id(tree,'activity-open-0'));
 fields={...fields,Status:'blocked',Attention:'Approval requested'};
 tree=v.activityPanel(theme,true,'');
 assert.match(strings(id(tree,'activity-open-0')),/Attention/);
 fields={Status:'working',Attention:'Not reported','Decision needed':'Not reported'};
 click(tree,'activity-open-0');assert.equal(v.mode,'activity');
 fields={...fields,Attention:'Question'};
 tree=v.activityPanel(theme,true,'');click(tree,'activity-open-0');assert.equal(v.mode,'inbox');
 v.timeline.events=[{...event,archived:true}];
 assert.ok(!id(v.activityPanel(theme,true,''),'activity-open-0'));
});

test('large board renders bounded pages with full lane counts and exact PR badges',()=>{
 const {instance:v}=view();
 v.snapshot.issues=Array.from({length:220},(_,i)=>({...issue,identifier:'DEV-'+(i+1),status:'Backlog',statusType:'backlog'}));
 v.githubSnapshot={...github,prs:Array.from({length:1000},(_,i)=>pr(i+1,{ticketKey:'DEV-'+(i%220+1)}))};
 v.showBacklog=true;v.width=1400;
 let tree=v.render(cx);
 const count=()=>flatten(tree).filter(n=>typeof n!=='string'&&n.props?.id?.startsWith('issue-')).length;
 assert.equal(count(),30);
 assert.match(strings(id(tree,'lane-column-backlog')),/220/);
 assert.ok(id(tree,'lane-next-backlog'));
 const old=flatten(tree).filter(n=>typeof n!=='string'&&n.props?.id?.startsWith('issue-')).map(n=>n.props.id);
 click(tree,'lane-next-backlog');tree=v.render(cx);
 assert.equal(count(),30);assert.ok(id(tree,'lane-prev-backlog'));
 assert.ok(old.every(k=>!id(tree,k)));
 assert.ok(flatten(tree).some(n=>typeof n!=='string'&&n.props?.id?.startsWith('pr-card-')));
});
test('activity bounds native rows to 30 while allowing all 500 retained events to be browsed',()=>{
 const {instance:v}=view();
 v.mode='activity';v.width=1400;v.timeline.limit=500;v.historyDays=7;
 v.timeline.scope=JSON.stringify(v.config);
 v.timeline.events=Array.from({length:500},(_,i)=>({source:'Linear',key:'DEV-1',label:'DEV-1',project:'Project Nimbus',ticket:'DEV-1',field:'Status',before:'Queue',after:'Done',observedAt:new Date(Date.now()-i*1000).toISOString()}));
 const count=tree=>flatten(tree).filter(n=>typeof n!=='string'&&/^activity-event-\d+$/.test(n.props?.id||'')).length;
 let tree=v.render(cx);
 assert.equal(count(tree),30);assert.match(strings(tree),/500 changes/);assert.match(strings(tree),/Page 1 of 17/);
 click(tree,'activity-next');tree=v.render(cx);
 assert.equal(count(tree),30);assert.match(strings(tree),/Page 2 of 17/);
 click(tree,'activity-source-Core');tree=v.render(cx);
 assert.equal(count(tree),0);assert.equal(v.activityPage,0);
});

test('history save count is confirmed, and invalid records pause without overwriting the file',async()=>{
 const prefix='/fabricated/data/engineering-ops/';
 const config={version:1,linear:{team:'DEV',projects:['Project Nimbus']},github:null};
 const path=prefix+'activity-history.json';
 const event={source:'Linear',key:'DEV-1',label:'DEV-1',project:'Project Nimbus',ticket:'DEV-1',field:'Status',before:'Queue',after:'Done',observedAt:now};
 const raw=model.historyPayload(config,7,[event]);
 const files=new Map([[prefix+'integration-config.json',JSON.stringify(config)],[path,raw]]);
 const {instance:v}=view({localFiles:files});v.refresh(cx);await drainJobs();
 click(v.render(cx),'ops-activity');
 assert.equal(v.historySavedCount,1);assert.match(strings(v.render(cx)),/1\/500 saved/);
 click(v.render(cx),'history-clear');await drainJobs();
 assert.equal(v.historySavedCount,0);assert.match(strings(v.render(cx)),/0\/500 saved/);
 const damaged=JSON.parse(raw);damaged.events[0].field='Unrecognized';const bad=JSON.stringify(damaged);
 files.set(path,bad);
 const {instance:restarted}=view({localFiles:files});restarted.refresh(cx);await drainJobs();
 click(restarted.render(cx),'ops-activity');
 assert.match(strings(restarted.render(cx)),/Saved history unavailable/);
 assert.equal(restarted.historySavedCount,0);assert.equal(restarted.timeline.events.length,0);
 assert.equal(files.get(path),bad);
});

test('digest and project report navigate in native view stub, preserve source coverage and use scoped counts',()=>{
 const {instance:v}=view();v.snapshot={...v.snapshot,scope:v.config};v.githubSnapshot={...v.githubSnapshot,scope:v.config};
 click(v.render(cx),'ops-digest');
 let tree=v.render(cx);
 assert.match(strings(id(tree,'ops-report')),/Daily digest.*Tickets completed.*PRs merged.*Failing CI now/);
 click(tree,'report-week');
 assert.match(strings(v.render(cx)),/Delivery · Last 7 days/);
 click(v.render(cx),'ops-projects');tree=v.render(cx);
 assert.match(strings(id(tree,'ops-report')),/Project Nimbus.*Project Harbor.*Not configured/);
 const flow=id(tree,'report-flow-0');assert.ok(flow);
 assert.match(strings(flow),/In progress.*1/);
 const tracks=flatten(flow).filter(n=>n?.props?.h===7&&n.kind==='row');
 assert.equal(tracks.length,4);
 assert.ok(tracks.some(n=>n.kids.length===1&&n.kids[0].props.w===n.props.w));
 assert.ok(tracks.some(n=>n.kids.length===0));
 v.worker={phase:'error',updatedAt:now,message:'Test failure'};
 const unavailable=id(v.render(cx),'report-flow-0');
 assert.match(strings(unavailable),/Not current/);
 assert.equal(flatten(unavailable).filter(n=>n?.props?.h===7).length,0);
 v.worker={phase:'idle',updatedAt:now,lastSuccessAt:now};
 click(tree,'report-board-1');assert.equal(v.mode,'board');assert.equal(v.project,'Project Harbor');
 v.width=600;click(v.render(cx),'ops-projects');assert.ok(id(v.render(cx),'ops-report'));
});

test('report metric tiles form responsive rows with no placeholder after the last tile',()=>{
 const {instance:v}=view();
 v.snapshot={...v.snapshot,scope:v.config};v.githubSnapshot={...v.githubSnapshot,scope:v.config};
 v.mode='digest';
 for(const [width,expected] of [[1600,[2,5]],[1200,[2,3,2]],[600,[2,2,2,1]],[320,[1,1,1,1,1,1,1]]]){
   v.width=width;
   const tree=id(v.render(cx),'ops-report');
   const rows=flatten(tree).filter(n=>n?.kind==='row'&&n.kids?.length>0&&n.kids.every(k=>k?.props?.min_h===52));
   assert.deepEqual(rows.map(r=>r.kids.length),expected);
   for(const row of rows){
     assert.equal(row.props.w_full,undefined); // builder records no-arg calls as undefined
     assert.ok(Object.hasOwn(row.props,'w_full'));
     assert.ok(Object.hasOwn(row.props,'items_stretch'));
     assert.ok(row.kids.every(k=>Object.hasOwn(k.props,'flex_1')));
   }
 }
});


test('wide reports pair related panels, expand flow tracks, and retain narrow stacking',()=>{
 const {instance:v}=view();
 v.snapshot={...v.snapshot,scope:v.config};
 v.githubSnapshot={...v.githubSnapshot,scope:v.config};
 v.mode='digest';v.width=1600;
 let tree=v.render(cx);
 for(const [row,left,right] of [
  ['report-summary-row','report-delivery-card','report-attention-card'],
  ['report-recents-row','report-completed-card','report-merged-card']
 ]){
  const panel=id(tree,row);assert.equal(panel.kind,'row');assert.ok(Object.hasOwn(panel.props,'items_start'));
  assert.deepEqual(panel.kids.map(k=>k.props.id),[left,right]);
 }
 v.width=600;tree=v.render(cx);
 assert.ok(!id(tree,'report-summary-row'));assert.ok(!id(tree,'report-recents-row'));
 assert.ok(id(tree,'report-delivery-card'));assert.ok(id(tree,'report-attention-card'));
 v.mode='projects';v.width=320;tree=v.render(cx);
 const trackWidth=tree=>flatten(id(tree,'report-flow-0')).find(n=>n?.props?.h===7&&n.kind==='row').props.w;
 const narrowTrack=trackWidth(tree);
 assert.ok(!id(tree,'report-project-main-0'));
 v.width=1600;tree=v.render(cx);
 assert.equal(id(tree,'report-project-main-0').kind,'row');
 assert.ok(Object.hasOwn(id(tree,'report-project-main-0').props,'items_start'));
 assert.ok(trackWidth(tree)>narrowTrack);
 assert.match(strings(id(tree,'report-flow-0')),/In progress.*1/);
 assert.ok(id(tree,'report-board-0'));assert.ok(id(tree,'report-prs-0'));
});

test('Help & About uses right-side placement, responsive topics and returns to the prior view',()=>{
 const {instance:v,calls}=view();
 v.mode='digest';v.reportPeriod='7d';
 const scope=JSON.stringify(v.config),period=v.reportPeriod;
 for(const width of [1600,600,320]){
   v.width=width;
   const home=v.render(cx);
   const toolbar=id(home,'ops-title-row'),row=toolbar.kids[0];
   assert.equal(row.kids.at(-1).props.id,'ops-help');
   click(home,'ops-help');
   let tree=v.render(cx),help=id(tree,'ops-help-panel');
   assert.ok(help);assert.equal(v.mode,'help');
   assert.match(strings(help),/Help & About/);
   assert.ok(strings(help).includes('Engineering Ops v'+model.APP_VERSION));
   assert.equal(id(help,'help-topic-menu').kind,width>=760?'column':'row');
   assert.equal(Boolean(id(help,'help-columns')),width>=760);
   assert.ok(id(help,'help-search-input'));
   click(tree,'help-topic-integrations');tree=v.render(cx);help=id(tree,'ops-help-panel');
   assert.ok(strings(help).includes('python3 scripts/portable_linear.py --home /path/to/app-home discover'));
   assert.ok(!strings(help).includes('python3 bridge/pairing.py status'));
   click(tree,'help-topic-mobile');tree=v.render(cx);help=id(tree,'ops-help-panel');
   assert.ok(strings(help).includes('python3 bridge/pairing.py status'));
   assert.ok(strings(help).includes('Do not expose the bridge port to the internet.'));
   click(tree,'help-topic-support');tree=v.render(cx);help=id(tree,'ops-help-panel');
   assert.ok(strings(help).includes('herdr-app check /path/to/staged/mods/engineering-ops-agents'));
   assert.ok(!strings(help).includes('/fabricated'));
   assert.equal(JSON.stringify(v.config),scope);
   click(tree,'help-back');
   assert.equal(v.mode,'digest');assert.equal(v.reportPeriod,period);
 }
 click(v.render(cx),'ops-help');click(v.render(cx),'ops-help');
 assert.equal(v.mode,'digest');
 assert.equal(calls.length,0);
 click(v.render(cx),'ops-help');click(v.render(cx),'help-topic-history');
 click(v.render(cx),'help-section-history-0-open');
 assert.equal(v.mode,'activity');
});

test('Help search matches headings, prose and commands without changing shared board search',()=>{
 const sharedState=new Map([[model.SEARCH_KEY,'DEV-1']]);
 const {instance:v,calls}=view({sharedState});
 v.width=1600;v.mode='board';
 click(v.render(cx),'ops-help');
 v.helpSearchInput.set_value('PAIRING.PY STATUS');
 let tree=v.render(cx),help=id(tree,'ops-help-panel');
 assert.match(strings(help),/Search results.*1 matching section/);
 assert.ok(strings(help).includes('python3 bridge/pairing.py status'));
 assert.ok(!strings(help).includes('python3 scripts/portable_linear.py'));
 const result=flatten(help).find(n=>n?.props?.id?.startsWith('help-result-mobile-')&&!n.props.id.endsWith('-open'));
 assert.ok(result);click(tree,result.props.id);
 assert.equal(v.helpTopic,'mobile');assert.equal(v.helpQuery,'');
 assert.ok(strings(id(v.render(cx),'help-article')).includes('Connect the Android companion'));
 v.helpSearchInput.set_value('plaintext history');
 assert.match(strings(id(v.render(cx),'help-article')),/What is saved.*activity-history.json/);
 v.helpSearchInput.set_value('xyz-no-help-section-xyz');
 tree=v.render(cx);assert.match(strings(id(tree,'help-article')),/No matching help sections/);
 click(tree,'help-clear-search');assert.equal(v.helpQuery,'');
 v.helpSearchInput.set_value('github watcher');
 assert.match(strings(id(v.render(cx),'help-article')),/GitHub watcher/);
 click(v.render(cx),'help-topic-overview');assert.equal(v.helpQuery,'');
 assert.equal(sharedState.get(model.SEARCH_KEY),'DEV-1');
 assert.equal(calls.length,0);
 click(v.render(cx),'help-back');assert.equal(v.mode,'board');
});

test('Help changelog presents curated release milestones, links and offline search',()=>{
 const sharedState=new Map([[model.SEARCH_KEY,'DEV-1']]);
 const {instance:v,calls}=view({sharedState});
 v.mode='board';
 for(const width of [1600,600,320]){
   v.width=width;
   click(v.render(cx),'ops-help');
   click(v.render(cx),'help-topic-changelog');
   let tree=v.render(cx),article=id(tree,'help-article');
   const content=strings(article);
   assert.ok(content.includes('What is new'));
   const titles=['v0.4.2: Service recovery','v0.4.1: Structured agent reports','v0.4.0: Guided setup','v0.3.9: Current agent assignments','v0.3.8: Integration health','v0.3.7: Workspaces and service controls','v0.3.6: Delivery and project dashboards','v0.3.5: Local activity history','v0.3.2 to v0.3.4: Attention and activity'];
   let last=-1;
   for(const title of titles){const at=content.indexOf(title);assert.ok(at>last,title);last=at;}
   assert.match(content,/tmux.*host reboot/);
   assert.ok(!content.includes('python3 scripts/services.py'));
   click(tree,'help-section-changelog-0-open');
   assert.equal(v.helpTopic,'recovery');
   assert.ok(strings(id(v.render(cx),'help-article')).includes('--tmux start'));
   v.helpSearchInput.set_value('changelog tmux');
   tree=v.render(cx);
   assert.match(strings(id(tree,'help-article')),/1 matching section.*Changelog.*v0.4.2: Service recovery/);
   click(tree,'help-result-changelog-0');
   assert.equal(v.helpTopic,'changelog');
   assert.equal(v.helpQuery,'');
   click(v.render(cx),'help-back');
   assert.equal(v.mode,'board');
 }
 assert.equal(sharedState.get(model.SEARCH_KEY),'DEV-1');
 assert.deepEqual(calls,[]);
});

test('retained shell spaces appear with zero live agents and exact native selection',async()=>{
 const machines=[{name:null,layout:'ready'},{name:'test-core',layout:'ready'}];
 const spaces=[{id:'test-core/s1',name:'Example Coordinator',machine:'test-core',active:true,status:null,tabs:[{id:'test-core/tab1',panes:1}],branch:'main'},
 {id:'test-core/s2',name:'Example Review',machine:'test-core',status:null,tabs:[{id:'test-core/tab2',panes:1}]}];
 const paneList=[{tab:'test-core/tab1',terminal:'test-core/t1',program:{shell:true},status:null},{tab:'test-core/tab2',terminal:'test-core/t2',program:{shell:true},status:null}];
 const {instance:v,calls}=view({modName:'engineering-ops-agents',agentList:[],spaceList:spaces,machineList:machines,paneList});
 let tree=v.render(cx);
 assert.equal(tree.props.id,'ops-spaces-rail-root');
 assert.match(strings(tree),/Spaces \(2\).*Agents \(0\)/);
 assert.match(strings(id(tree,'ops-space-test-core/s1')),/Example Coordinator.*Selected.*Shell only.*1 tab.*main/);
 assert.match(strings(tree),/This computer.*No spaces.*Ready/);
 assert.deepEqual(calls,[]);
 await click(tree,'ops-space-test-core/s2');
 assert.deepEqual(calls,[['layout.select',{stack:'ops-terminal-stack',child:'ops-workspace'}],['space.select',{id:'test-core/s2'}]]);
 tree=v.render(cx);
 click(tree,'ops-rail-agents');
 assert.match(strings(v.render(cx)),/No live agents/);
 click(v.render(cx),'ops-rail-spaces');
 assert.ok(id(v.render(cx),'ops-space-test-core/s1'));
});
test('live spaces are grouped by native IDs, not names, and board search never hides spaces',()=>{
 const spaceList=[{id:'a/s',name:'Duplicate name',machine:'a',status:'working',tabs:[{id:'a/tab'}]},
 {id:'b/s',name:'Duplicate name',machine:'b',status:null,tabs:[{id:'b/tab'}]}];
 const machineList=[{name:'a',layout:'ready'},{name:'b',layout:'ready'}];
 const sharedState=new Map([[model.SEARCH_KEY,'DOES-NOT-MATCH']]);
 const {instance:v,calls}=view({modName:'engineering-ops-agents',agentList:[{...list[0],space:'a/s'}],spaceList,machineList,sharedState});
 let tree=v.render(cx);
 assert.match(strings(tree),/No matching agents/);
 click(tree,'ops-rail-spaces');tree=v.render(cx);
 assert.match(strings(id(tree,'ops-space-a/s')),/1 live agent/);
 assert.match(strings(id(tree,'ops-space-b/s')),/No agent reporting/);
 assert.deepEqual(calls,[]);
});
test('disconnected, unknown and vanished spaces cannot send commands; missing API is explicit',async()=>{
 const spaceList=[{id:'remote/s1',name:'Retained Space',machine:'remote',status:null,tabs:[]}];
 const machineList=[{name:'remote',layout:'unavailable'},{name:null,layout:'loading'}];
 const {instance:v,calls}=view({modName:'engineering-ops-agents',agentList:[],spaceList,machineList});
 let tree=v.render(cx);
 assert.match(strings(tree),/Spaces \(1\+\).*Unavailable.*Connection not ready.*Loading/);
 assert.equal(id(tree,'ops-space-remote/s1').props.on_click,undefined);
 machineList[0].layout='ready';
 tree=v.render(cx);
 assert.ok(id(tree,'ops-space-remote/s1').props.on_click);
 spaceList.splice(0);
 await click(tree,'ops-space-remote/s1');
 assert.match(strings(v.render(cx)),/Space is no longer available/);
 assert.deepEqual(calls,[]);
 const legacy=view({modName:'engineering-ops-agents',agentList:[]});
 click(legacy.instance.render(cx),'ops-rail-spaces');
 assert.match(strings(legacy.instance.render(cx)),/Space inventory unavailable/);
 assert.deepEqual(legacy.calls,[]);
});
test('recovery help is searchable, static and never executes commands',()=>{
 const {instance:v,calls}=view();
 click(v.render(cx),'ops-help');click(v.render(cx),'help-topic-recovery');
 const article=strings(id(v.render(cx),'help-article'));
 assert.match(article,/Before a full computer restart.*After starting your computer.*Restore a conversation/);
 assert.match(article,/CLAUDE_CONFIG_DIR=.*--permission-mode plan --resume SESSION_ID/);
 assert.match(article,/CODEX_HOME=.*resume SESSION_ID/);
 assert.match(article,/Desktop-only use needs no mobile repository, bridge, SSH or pairing/);
 assert.match(article,/python3 scripts\/services\.py --home \/path\/to\/app-home stop/);
 assert.match(article,/Windows-native or older consoles use Ctrl\+C/);
 v.helpSearchInput.set_value('restore a conversation');
 assert.match(strings(id(v.render(cx),'help-article')),/Restore a conversation/);
 assert.deepEqual(calls,[]);
});

test('space removed between switching terminal stack and selecting space is not opened',async()=>{
 const spaceList=[{id:'remote/s1',name:'Example',machine:'remote',status:null,tabs:[]}];
 const machineList=[{name:'remote',layout:'ready'}];
 const {instance:v,calls}=view({modName:'engineering-ops-agents',agentList:[],spaceList,machineList,onRun:name=>{if(name==='layout.select')spaceList.splice(0);}});
 await click(v.render(cx),'ops-space-remote/s1');
 assert.deepEqual(calls,[['layout.select',{stack:'ops-terminal-stack',child:'ops-workspace'}]]);
 assert.match(strings(v.render(cx)),/Could not open space/);
});

test('Help copy writes only the exact static command on an explicit click, including search results',()=>{
 const {instance:v,calls}=view();
 const start=clipboard.length;
 click(v.render(cx),'ops-help');click(v.render(cx),'help-topic-recovery');
 const tree=v.render(cx);
 assert.equal(clipboard.length,start);
 const copy=flatten(tree).find(n=>n?.props?.id?.startsWith('help-section-recovery-')&&n.props.id.endsWith('-copy'));
 assert.ok(copy);
 click(tree,copy.props.id);
 assert.equal(clipboard.length,start+1);
 assert.ok(clipboard.at(-1).includes('resume SESSION_ID'));
 assert.match(strings(id(v.render(cx),copy.props.id)),/Copied/);
 v.helpSearchInput.set_value('start both configured providers');
 const result=v.render(cx);
 const commandCopy=flatten(result).filter(n=>n?.props?.id?.startsWith('help-match-recovery-')&&n.props.id.endsWith('-copy'));
 assert.ok(commandCopy.length>=2);
 click(result,commandCopy[1].props.id);
 assert.equal(clipboard.at(-1),'python3 scripts/services.py --home /path/to/app-home start');
 assert.deepEqual(calls,[]);
});

const localServiceFile='/fabricated/data/engineering-ops/services-profile.json';
const sampleServiceProfile={version:1,mode:'linux',desktopRepo:'/home/example/reviewed',distro:'',user:'',bridgeRepo:'',approvals:false,terminalView:false,activityEvents:false};
test('Services opens without execution, saves only local fields, then launches fixed argv in new local Space after second click',async()=>{
 const files=new Map();
 const {instance:v,calls}=view({localFiles:files});
 await click(v.render(cx),'ops-services');await drainJobs();
 assert.ok(id(v.render(cx),'services-field-desktopRepo'));
 assert.equal(calls.length,0);
 v.serviceInputs.desktopRepo.set_value('/home/example/reviewed');
 await click(v.render(cx),'services-save');await drainJobs();
 assert.deepEqual(JSON.parse(files.get(localServiceFile)),sampleServiceProfile);
 assert.equal(calls.length,0);
 click(v.render(cx),'services-review-start');
 assert.equal(calls.length,0);
 assert.match(strings(v.render(cx)),/Review start command/);
 await click(v.render(cx),'services-launch');await drainJobs();
 assert.deepEqual(calls,[['layout.select',{stack:'ops-terminal-stack',child:'ops-workspace'}],['space.new',{
  name:'Engineering Ops Services (start)',machine:'',argv:model.serviceConsoleArgs(sampleServiceProfile,'/fabricated','start'),focus:true,folder:'/home/example/reviewed'
 }]]);
 assert.match(strings(v.render(cx)),/terminal requested.*Your agents remain.*Click an agent/);
});
test('Setup guide lives in Help, with a shortcut from Services and no automatic launch or edits',async()=>{
 const profile={...sampleServiceProfile,bridgeRepo:'/home/example/mobile'};
 const raw=JSON.stringify(profile),files=new Map([[localServiceFile,raw]]);
 const {instance:v,calls}=view({localFiles:files});
 await click(v.render(cx),'ops-services');await drainJobs();
 assert.ok(!strings(v.render(cx)).includes('Agent ticket reporting (optional)'));
 click(v.render(cx),'services-setup-guide');
 assert.equal(v.mode,'help');assert.equal(v.helpTopic,'setup');
 for(const [width,columns] of [[1450,3],[1000,2],[600,1]]){
   v.width=width;const tree=v.render(cx);
   assert.equal(id(tree,'help-setup-row-0-0').kids.length,columns);
   assert.equal(flatten(tree).filter(n=>n?.props?.id?.startsWith('help-setup-card-')).length,5);
 }
 click(v.render(cx),'help-section-setup-3-open');
 assert.equal(v.helpTopic,'reporting');
 assert.match(strings(v.render(cx)),/scripts\/setup_reporting.py/);
 click(v.render(cx),'help-back');
 assert.equal(v.mode,'services');
 v.width=1450;assert.ok(id(v.render(cx),'services-operational-grid'));
 v.width=700;assert.ok(!id(v.render(cx),'services-operational-grid'));
 v.width=1450;click(v.render(cx),'services-review-status');
 assert.equal(v.serviceReview.action,'status');
 assert.ok(!id(v.render(cx),'services-operational-grid'));
 assert.ok(id(v.render(cx),'services-launch'));
 assert.equal(files.get(localServiceFile),raw);
 assert.deepEqual(calls,[]);
});
test('Services refuses modified profile, missing native launch capability and invalid local setup',async()=>{
 let files=new Map([[localServiceFile,JSON.stringify(sampleServiceProfile)]]);
 let {instance:v,calls}=view({localFiles:files});
 await click(v.render(cx),'ops-services');await drainJobs();
 click(v.render(cx),'services-review-stop');
 files.set(localServiceFile,JSON.stringify({...sampleServiceProfile,desktopRepo:'/home/example/changed'}));
 await click(v.render(cx),'services-launch');await drainJobs();
 assert.deepEqual(calls,[]);
 assert.match(strings(v.render(cx)),/not confirmed/);
 ({instance:v,calls}=view({localFiles:files,serviceCommands:false}));
 await click(v.render(cx),'ops-services');await drainJobs();
 click(v.render(cx),'services-review-status');
 assert.equal(id(v.render(cx),'services-launch'),undefined);
 assert.deepEqual(calls,[]);
 files=new Map([[localServiceFile,'{"version":1,"token":"fictional"}']]);
 ({instance:v,calls}=view({localFiles:files}));
 await click(v.render(cx),'ops-services');await drainJobs();
 assert.equal(id(v.render(cx),'services-save'),undefined);
 assert.deepEqual(calls,[]);
 assert.equal(files.get(localServiceFile),'{"version":1,"token":"fictional"}');
});
test('explicit bridge status review requests one scoped receipt and ignores a changed profile',async()=>{
  const profile={...sampleServiceProfile,bridgeRepo:'/home/example/mobile'};
  const raw=JSON.stringify(profile),files=new Map([[localServiceFile,raw]]);
  const {instance:v,calls}=view({localFiles:files});
  await click(v.render(cx),'ops-services');await drainJobs();
  click(v.render(cx),'services-review-status');assert.deepEqual(calls,[]);
  assert.ok(!v.serviceReview.argv.includes('--diagnostic-id'));
  click(v.render(cx),'services-review-bridge');assert.deepEqual(calls,[]);
  const requestId=v.serviceReview.diagnosticId;
  assert.ok(/^[A-Za-z0-9-]{1,64}$/.test(requestId));
  assert.deepEqual(v.serviceReview.argv.slice(-3),['--diagnostic-id',requestId,'status']);
  await click(v.render(cx),'services-launch');await drainJobs();
  assert.deepEqual(calls.map(x=>x[0]),['layout.select','space.new']);
  assert.equal(calls[1][1].argv.at(-1),'status');
  assert.ok(!calls[1][1].argv.includes('start'));
  const dir='/fabricated/data/engineering-ops',receipt=dir+'/'+model.BRIDGE_HEALTH_FILE;
  files.set(receipt,JSON.stringify({version:1,requestId:'unrelated',observedAt:new Date().toISOString(),listener:true,process:true}));
  let evidence=await v.readBridgeEvidence(dir,v.bridgeDiagnosticRequest);assert.equal(evidence.observation,null);
  files.set(receipt,JSON.stringify({version:1,requestId,observedAt:new Date().toISOString(),listener:true,process:false}));
  evidence=await v.readBridgeEvidence(dir,v.bridgeDiagnosticRequest);assert.equal(evidence.observation.listener,true);
  v.bridgeEvidence=evidence;v.mode='health';
  assert.match(strings(id(v.render(cx),'sync-health-bridge')),/Listener observed/);
  assert.doesNotMatch(strings(id(v.render(cx),'sync-health-bridge')),new RegExp(requestId));
  files.set(localServiceFile,JSON.stringify({...profile,bridgeRepo:'/home/example/different'}));
  evidence=await v.readBridgeEvidence(dir,v.bridgeDiagnosticRequest);assert.equal(evidence.requestValid,false);
  assert.equal(evidence.observation,undefined);
  assert.equal(calls.length,2);
});
test('reboot preparation and Help navigation never launch or terminate anything',async()=>{
 const files=new Map([[localServiceFile,JSON.stringify(sampleServiceProfile)]]);
 const {instance:v,calls}=view({localFiles:files});
 await click(v.render(cx),'ops-services');await drainJobs();
 click(v.render(cx),'services-reboot');
 assert.match(strings(v.render(cx)),/No OS reboot or agent exit/);
 assert.deepEqual(calls,[]);
 click(v.render(cx),'services-help');
 assert.match(strings(v.render(cx)),/Open Services/);
 assert.deepEqual(calls,[]);
});

test('compact Services fields use two columns on desktop and stack on narrow views',async()=>{
 const {instance:v,calls}=view({localFiles:new Map(),nativeHome:'C:\\Users\\Example\\.config\\herdr-app'});
 await click(v.render(cx),'ops-services');await drainJobs();
 for(const width of [600,760,1600]){
  v.width=width;
  const tree=v.render(cx);
  for(const key of ['services-wsl-fields','services-repo-fields']){
   const fields=id(tree,key);
   assert.equal(fields.kind,width>=760?'row':'column');
   assert.equal(fields.kids.length,2);
  }
  assert.equal(id(tree,'services-status-grid').kids.length,width>=1050?1:width>=620?2:4);
  assert.ok(id(id(tree,'ops-title-row'),'ops-help'));
  assert.ok(!id(id(tree,'ops-title-row'),'ops-size-board'));
 }
 click(v.render(cx),'services-save');assert.match(strings(v.render(cx)),/Enter your existing WSL distribution/);
 v.serviceInputs.distro.set_value('Ubuntu-24.04');
 click(v.render(cx),'services-save');assert.match(strings(v.render(cx)),/Enter your existing WSL non-root username/);
 v.serviceInputs.user.set_value('operator');
 click(v.render(cx),'services-save');assert.match(strings(v.render(cx)),/Enter the absolute path to your reviewed desktop checkout/);
 assert.deepEqual(calls,[]);
});

test('Browse fills only a validated checkout field without saving or starting services',async()=>{
 let pick='\\\\wsl.localhost\\Ubuntu-24.04\\home\\example\\desktop',count=0;
 const files=new Map();
 const {instance:v,calls}=view({localFiles:files,nativeHome:'C:\\Users\\Example\\.config\\herdr-app',folderPicker:()=>{count++;return pick;}});
 await click(v.render(cx),'ops-services');await drainJobs();
 click(v.render(cx),'services-browse-desktopRepo');
 assert.equal(count,0);
 v.serviceInputs.distro.set_value('Ubuntu-24.04');
 await click(v.render(cx),'services-browse-desktopRepo');await drainJobs();
 assert.equal(v.serviceInputs.desktopRepo.value(),'/home/example/desktop');
 pick='\\\\wsl.localhost\\Other\\home\\example\\mobile';
 await click(v.render(cx),'services-browse-bridgeRepo');await drainJobs();
 assert.equal(v.serviceInputs.bridgeRepo.value(),'');
 assert.match(strings(v.render(cx)),/not a supported checkout path/);
 assert.equal(files.has(localServiceFile),false);
 assert.deepEqual(calls,[]);
});

test('Services keeps saved configuration visible and explains setup fields without launching anything',async()=>{
 const files=new Map();
 const {instance:v,calls}=view({localFiles:files,nativeHome:'C:\\Users\\Example\\.config\\herdr-app'});
 await click(v.render(cx),'ops-services');await drainJobs();
 let tree=v.render(cx);
 for(const [field,help] of [['distro','wsl -l -q'],['user','whoami'],['desktopRepo','scripts/services.py'],['bridgeRepo','bridge/run-supervised.sh']]){
  assert.ok(strings(id(tree,'services-input-'+field)).includes(help));
 }
 v.serviceInputs.distro.set_value('Ubuntu-24.04');
 v.serviceInputs.user.set_value('operator');
 v.serviceInputs.desktopRepo.set_value('/home/example/desktop');
 v.serviceInputs.bridgeRepo.set_value('/home/example/mobile');
 click(v.render(cx),'services-flag-approvals');
 click(v.render(cx),'services-flag-activityEvents');
 await click(v.render(cx),'services-save');await drainJobs();
 tree=v.render(cx);
 assert.match(strings(tree),/Setup saved locally.*No service was started/);
 let saved=id(tree,'services-saved-setup');
 for(const value of ['Saved locally','Windows / WSL','Ubuntu-24.04','operator','/home/example/desktop','/home/example/mobile','Approvals, Activity events']){
  assert.ok(strings(saved).includes(value),value);
 }
 assert.equal(id(tree,'services-field-desktopRepo'),undefined);
 for(const width of [600,1000]){
  v.width=width;
  saved=id(v.render(cx),'services-saved-setup');
  assert.equal(id(saved,'services-saved-repos').kind,width>=760?'row':'column');
 }
 const original=files.get(localServiceFile);
 click(v.render(cx),'services-edit');
 assert.equal(v.serviceInputs.desktopRepo.value(),'/home/example/desktop');
 v.serviceInputs.desktopRepo.set_value('/home/example/not-saved');
 await click(v.render(cx),'services-cancel-edit');await drainJobs();
 assert.equal(files.get(localServiceFile),original);
 assert.match(strings(id(v.render(cx),'services-saved-setup')),/\/home\/example\/desktop/);
 assert.deepEqual(calls,[]);
});

test('Services saved desktop-only summary survives reload and shows mobile is optional',async()=>{
 const files=new Map([[localServiceFile,JSON.stringify(sampleServiceProfile)]]);
 const {instance:v,calls}=view({localFiles:files});
 await click(v.render(cx),'ops-services');await drainJobs();
 const saved=id(v.render(cx),'services-saved-setup');
 assert.ok(strings(saved).includes('Not configured (desktop only)'));
 assert.ok(strings(saved).includes('/home/example/reviewed'));
 assert.equal(id(saved,'services-saved-distro'),undefined);
 assert.equal(id(saved,'services-saved-features'),undefined);
 assert.deepEqual(calls,[]);
 click(v.render(cx),'services-help');
 assert.match(strings(v.render(cx)),/wsl -l -q/);
 assert.deepEqual(calls,[]);
});


function refreshFixture(){
 const prefix='/fabricated/data/engineering-ops/';
 const config={version:1,linear:{team:'ENG',projects:['Project Atlas']},github:null};
 const board={version:1,source:'linear',team:'ENG',fetchedAt:new Date().toISOString(),scope:config,projects:['Project Atlas'],issues:[{...issue,identifier:'ENG-1',project:'Project Atlas'}]};
 const status={version:1,scope:config,phase:'idle',updatedAt:new Date().toISOString(),lastSuccessAt:board.fetchedAt,requestId:null,message:null};
 return {prefix,board,files:new Map([[prefix+'integration-config.json',JSON.stringify(config)],[prefix+'portable-board.json',JSON.stringify(board)],[prefix+'portable-linear-status.json',JSON.stringify(status)]])};
}
function refreshContext(){
 const tasks=[];
 const context={notify(){},spawn(fn){
   const task={cancelled:false,done:false,cancel(){this.cancelled=true;},is_done(){return this.done;}};
   task.job=Promise.resolve(fn(context)).finally(()=>{task.done=true;});
   tasks.push(task);return task;
 }};
 return {tasks,context};
}
for(const modName of ['engineering-ops','engineering-ops-agents']){
 test(modName+' retries stalled local reads and ignores a late superseded result',async()=>{
   const {prefix,board,files}=refreshFixture();
   const {instance:v,calls}=view({localFiles:files,modName});
   const {tasks,context}=refreshContext();
   const get=files.get.bind(files);
   let entered,release,held=false;
   const waiting=new Promise(resolve=>{entered=resolve;});
   files.get=path=>{
     const value=get(path);
     if(path===prefix+'portable-board.json'&&!held){
       held=true;return new Promise(resolve=>{release=()=>resolve(value);entered();});
     }
     return value;
   };
   v.refresh(context);await waiting;
   try{
     v.refresh(context);
     assert.equal(tasks.length,1,'healthy in-flight refresh must not overlap');
     files.set(prefix+'portable-board.json',JSON.stringify({...board,issues:[{...board.issues[0],title:'New ticket title'}]}));
     v.refreshStartedAt=Date.now()-31000;
     if(modName==='engineering-ops')v.requestSync(context);
     else v.refresh(context);
     assert.equal(tasks.length,2);
     assert.equal(tasks[0].cancelled,true);
     await tasks[1].job;
     assert.equal(v.loading,false);
     assert.equal(v.snapshot.issues[0].title,'New ticket title');
     assert.equal(v.worker.phase,'idle');
   }finally{release();await tasks[0].job;}
   assert.equal(v.snapshot.issues[0].title,'New ticket title');
   assert.equal(v.loading,false);
   assert.equal(calls.length,0,'recovery must not issue native commands');
   const bad={notify(){},spawn(){throw new Error('Native task unavailable');}};
   assert.doesNotThrow(()=>v.refresh(bad));
   assert.equal(v.loading,false);
   v.refresh(context);await tasks.at(-1).job;
   assert.equal(v.worker.phase,'idle');
 });
}
test('a stalled history read pauses saved history writes but local evidence recovers',async()=>{
 const {prefix,board,files}=refreshFixture();
 const {instance:v}=view({localFiles:files});
 const {tasks,context}=refreshContext();
 const get=files.get.bind(files);
 let entered,release,held=false;
 const waiting=new Promise(resolve=>{entered=resolve;});
 files.get=path=>{
   const value=get(path);
   if(path===v.historyPath()&&!held){
     held=true;return new Promise(resolve=>{release=()=>resolve(value);entered();});
   }
   return value;
 };
 v.refresh(context);await waiting;
 try{
   assert.equal(v.historyBusy,true);
   v.refreshStartedAt=Date.now()-31000;
   v.refresh(context);await tasks[1].job;
   assert.equal(tasks[0].cancelled,true);
   assert.equal(v.historyPausedAfterTimeout,true);
   assert.equal(v.historyBusy,false);
   assert.equal(v.historyReady,false);
   assert.match(v.historyError,/paused after interrupted refresh/);
   assert.equal(v.worker.phase,'idle');
 }finally{release();await tasks[0].job;}
 assert.equal(v.historyReady,false);
 assert.equal(v.historyBusy,false);
 assert.equal(files.has(v.historyPath()),false);
});
test('board releases read lock when an async task fails after launch',async()=>{
 const {files}=refreshFixture();
 const {instance:v}=view({localFiles:files});
 const {tasks,context}=refreshContext();
 const original=v.readBridgeEvidence;
 v.readBridgeEvidence=async()=>{throw new Error('Native read failed');};
 v.refresh(context);await tasks[0].job;
 assert.equal(v.loading,false);
 assert.equal(v.worker,null);
 assert.match(v.refreshNotice,/Unable to refresh local evidence/);
 v.readBridgeEvidence=original;
 v.refresh(context);await tasks[1].job;
 assert.equal(v.worker.phase,'idle');
 assert.equal(v.refreshNotice,'');
});

test('background reports appear on both desktop views without native focus or manual tracking actions',async()=>{
 const expiry=Math.floor(Date.now()/1000)+3600;
 const marker='v2:codex:'+'a'.repeat(16)+':'+'b'.repeat(32)+':'+expiry;
 const bg={address:'host/t30',state:'live',name:'background-test',status:'working',report:{app:'codex',state:'working'},
   labels:{'engineering-ops.assignment-context':marker,'engineering-ops.assignment':marker+':DEV-1'},turn:8,
   argv:['PRIVATE'],cwd:'/private/path',title:'PRIVATE TITLE'};
 const terminalList=[bg];
 const {instance:rail,calls}=view({modName:'engineering-ops-agents',agentList:list,terminalList});
 const {instance:board,calls:boardCalls}=view({agentList:list,terminalList});
 let tree=rail.render(cx);
 assert.match(strings(tree),/Agents \(2\)/);
 assert.match(strings(tree),/background-test/);assert.match(strings(tree),/Background agent/);
 assert.match(strings(tree),/Example issue with a long title/);
 assert.ok(!id(tree,'ops-open-agent-host/t30').props.on_click);
 assert.ok(!id(tree,'ops-agent-detail-host/t30').props.on_click);
 assert.ok(!id(tree,'ops-set-ticket-host/t30'));
 assert.ok(!strings(tree).includes('PRIVATE'));
 await rail.focus(bg.address);assert.equal(calls.length,0);
 click(board.render(cx),'ops-toggle-review');
 tree=board.render(cx);
 assert.match(strings(tree),/2 working/);assert.match(strings(tree),/background-test/);
 assert.ok(!id(tree,'focus-DEV-1-host/t30'));
 await board.focus(bg.address);assert.equal(boardCalls.length,0);
 terminalList.splice(0,1);
 assert.ok(!id(rail.render(cx),'ops-agent-host/t30'));
});

test('structured report view shows scoped requests without launching or changing anything',()=>{
 const expiry=Math.floor(Date.now()/1000)+3600;
 const context='v2:codex:'+'a'.repeat(16)+':'+'b'.repeat(32)+':'+expiry;
 const assignment=context+':DEV-1';
 const data={question:'Which export method?',options:['Queue','Inline'],recommendation:1,reason:'Timeout risk'};
 const terminal={address:'t1',state:'live',status:'working',report:{app:'codex',state:'working'},labels:{
 'engineering-ops.assignment-context':context,'engineering-ops.assignment':assignment,'engineering-ops.report.decision':JSON.stringify({v:1,assignment,data})}};
 const {instance:v,calls}=view({terminalList:[terminal]});
 click(v.render(cx),'ops-structured');
 let tree=v.render(cx);
 assert.match(strings(tree),/Which export method/);
 assert.match(strings(tree),/Recommended option/);
 assert.match(strings(tree),/Agent-reported, read-only/);
 click(tree,'report-kind-progress');
 assert.doesNotMatch(strings(v.render(cx)),/Which export method/);
 click(v.render(cx),'report-kind-all');
 v.project='Project Harbor';
 assert.doesNotMatch(strings(v.render(cx)),/Which export method/);
 assert.equal(calls.length,0);
});
