import { View, div } from 'gpui-kit';
import { engineeringTheme } from './model.js';
import { h_flex, v_flex } from 'gpui-base';
import * as base from 'gpui-base';
import * as kit from 'gpui-kit';
import * as herdrApi from 'herdr';
import { agents, panes, appHome, readTextFile, checking, run, theme, settings, commands } from 'herdr';
import { trackedAgentRoster, describeTrackedContext, sharedSearch, matchesAgentSearch, linearIssueUrl, isActiveAgent, agentAttentionOrder, trackingState, liveTerminalRecords, includeBackgroundAgents, reportedTicket, trackingIdentity, sameTrackingIdentity, trackingChoices, updateTracking, trackedTicket, TRACKING_KEY, laneFor, freshness, workerOnline, parseIntegrationConfig, parsePortableBoard, parseScopedWorker } from './model.js';

// Solid semantic accents with separate dark/light foregrounds and surfaces.
const PALETTE={
  backlog:['#AABBD0','#303C50','#202733','#374C65','#DCE6F1','#F1F5FA'],
  queue:['#C4B5FD','#382C58','#282238','#6543B2','#E9DFFF','#F5F1FC'],
  working:['#7DD3FC','#153E59','#172C3D','#075985','#D6EDFC','#EEF7FC'],
  review:['#FCD34D','#48341C','#30281E','#854D0E','#FCEBC4','#FDF7E9'],
  done:['#6EE7B7','#164B3A','#17332C','#086448','#D4F3E2','#ECF8F1'],
  blocked:['#FCA5A5','#54292D','#312125','#991B1B','#FCE1E1','#FDF2F2'],
  high:['#FDBA74','#4C3120','#30251D','#9A3412','#FFEDD5','#FFF7ED']
};
const tone=(name,dark)=>{
  const c=PALETTE[name]||PALETTE.backlog;
  const n=dark?0:3;
  return {ink:c[n],fill:c[n+1],wash:c[n+2]};
};
const dot=(color)=>div().size(7).rounded(4).bg(color).flex_none();
const text=(value,color,size=12)=>div().text_size(size).text_color(color).child(String(value));
const badge=(label,c)=>h_flex().h(20).px(7).rounded(4).bg(c.fill).items_center().flex_none().child(text(label,c.ink,10));
const button=(id,label,selected,t,onClick)=>h_flex().id(id).h(28).px(9).items_center().flex_none().rounded(5).border(1)
 .border_color(selected?t.accent:t.border).bg(selected?t.raised:t.surface).cursor_pointer().hover(s=>s.bg(t.raised))
 .on_click(onClick).child(text(label,selected?t.foreground:t.muted,11));
const agentTone=(status,dark)=>tone((status==='blocked'||status==='error')?'blocked':status==='working'?'working':status==='done'?'done':'backlog',dark);
export default class AgentRail extends View {
  init(_p,cx){
    this.stackId='ops-terminal-stack';
    this.railMode=null;this.openingSpace=false;
    this.snapshot=null;this.worker=null;this.error='';this.loading=false;this.refreshEpoch=0;this.refreshStartedAt=null;this.refreshTask=null;this.visibleSync='';this.layoutError='';this.picker=null;this.pickerGroup='active';this.trackingError='';this.saving=false;
    if(checking()) return;
    this.refresh(cx);
    cx.timer.every(10000,cx=>this.refresh(cx));
  }
  refresh(cx){
    if(checking())return;
    if(this.loading){
      let done=false;
      try{done=Boolean(this.refreshTask?.is_done?.());}catch(_){}
      const elapsed=Date.now()-this.refreshStartedAt;
      if(!done&&elapsed<30000&&elapsed>=-1000)return;
      ++this.refreshEpoch;
      try{this.refreshTask?.cancel?.();}catch(_){}
      this.snapshot=null;this.worker=null;this.error='Local ticket refresh delayed; retrying.';
      cx.notify();
    }
    this.loading=true;this.refreshStartedAt=Date.now();this.refreshTask=null;
    const epoch=++this.refreshEpoch;
    try{
      const task=cx.spawn(async cx=>{
        let board=null,worker=null,error='';
        try{
          const dir=`${appHome()}/data/engineering-ops`;
        const raw=await readTextFile(`${dir}/integration-config.json`);
        const config=parseIntegrationConfig(raw);
        if(config){
          board=parsePortableBoard(await readTextFile(`${dir}/portable-board.json`),config);
          worker=parseScopedWorker(await readTextFile(`${dir}/portable-linear-status.json`),config,board);
          if(await readTextFile(`${dir}/integration-config.json`)!==raw)throw new Error('Scope changed');
        }
        }catch(_){board=null;worker=null;error='Scoped Linear data unavailable';}
        finally{
          if(epoch===this.refreshEpoch){
            this.snapshot=board;this.worker=worker;this.error=error;
            this.loading=false;this.refreshTask=null;this.refreshStartedAt=null;cx.notify();
          }
        }
      });
      if(epoch===this.refreshEpoch&&this.loading)this.refreshTask=task;
    }catch(_){
      if(epoch===this.refreshEpoch){
        this.snapshot=null;this.worker=null;this.error='Unable to refresh local ticket evidence';
        this.loading=false;this.refreshTask=null;this.refreshStartedAt=null;cx.notify();
      }
    }
  }
  current(){
    return this.snapshot?.source==='linear'&&!freshness(this.snapshot).stale&&!this.error&&workerOnline(this.worker)&&this.worker?.phase==='idle';
  }
  renameAgent(a,cx){
    if(!a.pane||checking()) return;
    this.layoutError='';
    try{
      if(!commands().some(c=>c.name==='pane.rename')) throw new Error('Rename unavailable');
      // Explicit user action: the native dialog asks for the new name.
      // Never rename panes automatically or send anything to their terminals.
      run('pane.rename',{pane:a.pane});
    } catch (_) {this.layoutError='Rename unavailable; use Herdr pane controls.';}
    cx.notify();
  }
  async focus(address){
    if(!address||checking()||!agents().some(a=>a.address===address&&a.pane)) return;
    await run('layout.select',{stack:this.stackId,child:'ops-agent'});
    if(agents().some(a=>a.address===address&&a.pane))await run('agent.focus',{terminal:address});
  }
  chooseTicket(a,cx){
    if(checking()) return;
    const live=agents().find(x=>x.address===a.address);
    if(reportedTicket(live,liveTerminalRecords(herdrApi))) return;
    this.picker=trackingIdentity(live);
    this.pickerGroup='active';this.trackingError='';cx.notify();
  }
  async saveTicket(ticket,cx){
    if(checking()||this.saving||!this.picker) return;
    const live=agents().find(a=>sameTrackingIdentity(trackingIdentity(a),this.picker));
    const {state,available,error}=trackingState(herdrApi);
    if(!live||!available){this.trackingError=error||'Agent changed; cancel and select it again.';cx.notify();return;}
    if(reportedTicket(live,liveTerminalRecords(herdrApi))){this.trackingError='Agent now reports its own ticket; cancel to view it.';cx.notify();return;}
    if(ticket!==null&&(!this.current()||!this.snapshot.issues.some(i=>i.identifier===ticket&&laneFor(i)!==null))){
      this.trackingError='Refresh Linear before selecting a ticket.';cx.notify();return;
    }
    this.saving=true;this.trackingError='';cx.notify();
    try{
      const next=updateTracking(state,live,ticket);
      await herdrApi.setShared(TRACKING_KEY,next);
      const confirmed=trackingState(herdrApi);
      if(!confirmed.available||(trackedTicket(live,confirmed.state)?.ticket??null)!==ticket) throw new Error('Not confirmed');
      this.picker=null;
    }catch(_){this.trackingError='Assignment change not confirmed; check again before retrying.';}
    this.saving=false;cx.notify();
  }
  ticketPicker(roster,t,dark,linearCurrent,tracked){
    // Roster fields are presentation-only; re-resolve identity from live data.
    const live=agents().find(a=>sameTrackingIdentity(trackingIdentity(a),this.picker));
    const display=roster.find(a=>a.address===live?.address);
    const choices=trackingChoices(this.snapshot,this.pickerGroup);
    return v_flex().id('ops-ticket-picker').size_full().bg(t.chrome).p(8).gap(6)
      .child(h_flex().items_center().gap(5).flex_none().child(text('Set current ticket',t.foreground,13).flex_1()).child(button('ops-ticket-cancel','Cancel',false,t,(_,cx)=>{if(!this.saving){this.picker=null;this.trackingError='';cx.notify();}})))
      .child(text(display?.displayName||'Agent no longer available',t.muted,11).whitespace_normal().flex_none())
      .child(text('Records the assignment only; does not send a task or change Linear.',t.muted,10).whitespace_normal().flex_none())
      .children(this.trackingError||!tracked.available?[text(this.trackingError||tracked.error,t.blocked,11).whitespace_normal().flex_none()]:[])
      .children(live&&tracked.available&&trackedTicket(live,tracked.state)?[button('ops-ticket-clear','Clear assignment',false,t,(_,cx)=>this.saveTicket(null,cx))]:[])
      .children(linearCurrent&&live&&tracked.available?[
        h_flex().gap(4).flex_wrap().flex_none().children([['active','Active'],['backlog','Backlog'],['done','Done']].map(([key,label])=>button(`ops-ticket-group-${key}`,label,this.pickerGroup===key,t,(_,cx)=>{this.pickerGroup=key;cx.notify();}))),
        v_flex().id('ops-ticket-choices').flex_1().min_h(0).overflow_y_scrollbar().gap(4)
          .children(choices.length?choices.map(i=>v_flex().id(`ops-track-ticket-${i.identifier}`).w_full().min_w(0).flex_none().p(6).gap(3).rounded(5).border(1).border_color(t.border).bg(t.surface).cursor_pointer().hover(s=>s.bg(t.raised))
            .on_click((_,cx)=>this.saveTicket(i.identifier,cx))
            .child(h_flex().items_center().gap(5).flex_wrap().child(text(i.identifier,t.accent,11)).child(text(i.status,t.muted,10)))
            .child(text(i.title,t.foreground,11).whitespace_normal())
            .child(text(i.project,t.dim,10))):[text('No tickets in this group',t.muted,11)])
      ]:[text('Current Linear data and a live agent are required. Reload the board or cancel.',t.muted,11).whitespace_normal()]);
  }
  ticketLink(a,context,t,dark){
    const identifier=a.assignment?.ticket;
    const url=linearIssueUrl(this.snapshot,identifier);
    if(!url)return badge(context.label,tone(context.tone,dark));
    const Link=base.Link||kit.Link;
    if(Link?.new){
      const link=Link.new(`agent-linear-link-${a.address}`);
      if(typeof link.href==='function')return link.href(url).text_size(11).child(identifier+' ↗');
    }
    const md=(base.TextView||kit.TextView)?.markdown?.(`agent-linear-link-${a.address}`,`[${identifier}](${url})`);
    return md?.raw_html?md.raw_html(false):badge(context.label,tone(context.tone,dark));
  }
  spaceInventory(list,paneList){
    // Native layout documents are the source of truth, independent of agent reports.
    // Older or unavailable runtimes must not look like an empty machine.
    if(typeof herdrApi.spaces!=='function'||typeof herdrApi.machines!=='function')return null;
    try{
      const sp=herdrApi.spaces(),machines=herdrApi.machines();
      if(!Array.isArray(sp)||!Array.isArray(machines))return null;
      const groups=new Map();
      for(const m of machines){
        if(!m||!(m.name===null||typeof m.name==='string')||groups.has(m.name))return null;
        groups.set(m.name,{name:m.name,state:['ready','loading','unavailable'].includes(m.layout)?m.layout:'unknown',rows:[]});
      }
      const bySpace=new Map(),byTab=new Map(),seen=new Set();
      for(const a of list){
        if(typeof a.space!=='string')continue;
        if(!bySpace.has(a.space))bySpace.set(a.space,[]);
        bySpace.get(a.space).push(a);
      }
      for(const p of paneList){
        if(typeof p.tab!=='string')continue;
        if(!byTab.has(p.tab))byTab.set(p.tab,[]);
        byTab.get(p.tab).push(p);
      }
      for(const s of sp){
        if(!s||typeof s.id!=='string'||!s.id||seen.has(s.id)||!(s.machine===null||typeof s.machine==='string'))return null;
        seen.add(s.id);
        const machine=s.machine;
        if(!groups.has(machine))groups.set(machine,{name:machine,state:'unknown',rows:[]});
        const group=groups.get(machine),reported=bySpace.get(s.id)||[];
        const tabs=Array.isArray(s.tabs)?s.tabs:null;
        const terminals=(tabs||[]).flatMap(tab=>byTab.get(tab?.id)||[]).filter(p=>p.terminal);
        const complete=tabs!==null&&tabs.every(tab=>Number.isInteger(tab?.panes)&&tab.panes===(byTab.get(tab.id)||[]).length);
        const shellOnly=group.state==='ready'&&!reported.length&&s.status===null&&complete&&terminals.length>0&&terminals.every(p=>p.program?.shell===true&&!p.status);
        group.rows.push({id:s.id,name:s.name||'Unnamed space',branch:s.branch||'',active:s.active===true,
          tabs:tabs?.length??null,reported:reported.length,working:reported.filter(a=>a.status==='working').length,
          blocked:reported.filter(a=>a.status==='blocked').length,shellOnly});
      }
      const partial=!groups.size||Array.from(groups.values()).some(g=>g.state!=='ready');
      return {groups:Array.from(groups.values()),count:sp.length,partial};
    }catch(_){return null;}
  }
  async selectSpace(id,cx){
    if(checking()||this.openingSpace)return;
    this.layoutError='';
    // A click may refer to a space removed or disconnected since render.
    const ready=()=>this.spaceInventory(agents(),panes())?.groups.some(g=>g.state==='ready'&&g.rows.some(s=>s.id===id));
    if(!ready()){this.layoutError='Space is no longer available. Check its machine connection.';cx.notify();return;}
    this.openingSpace=true;
    try{
      const supported=commands().map(c=>c.name);
      if(!supported.includes('space.select')||!supported.includes('layout.select'))throw new Error('Unavailable');
      await run('layout.select',{stack:this.stackId,child:'ops-workspace'});
      if(!ready())throw new Error('Space changed');
      await run('space.select',{id});
    }catch(_){this.layoutError='Could not open space. Use the native Herdr workspace controls.';}
    finally{this.openingSpace=false;cx.notify();}
  }
  terminalStackChild(){
    try {
      const find=(node,depth=0)=>{
        if(!node||depth>20)return null;
        if(node.id===this.stackId&&node.type==='stack')return node.active;
        for(const child of Array.isArray(node.children)?node.children:[]){
          const found=find(child,depth+1);if(found)return found;
        }
        return null;
      };
      return find(herdrApi.layout?.());
    } catch (_) {return null;}
  }
  async backToSpace(cx){
    if(checking())return;
    try{
      if(!commands().some(c=>c.name==='layout.select'))throw new Error('Unavailable');
      await run('layout.select',{stack:this.stackId,child:'ops-workspace'});
      this.layoutError='';
    }catch(_){this.layoutError='Could not return to space; use native layout controls.';}
    cx.notify();
  }
  railHeader(t,inventory,agentLabel,mode){
    const child=this.terminalStackChild();
    // Unknown on older runtimes: retain the escape hatch instead of trapping a focused agent.
    return v_flex().gap(4).flex_none()
      .child(h_flex().items_center().gap(5).flex_wrap()
        .child(button('ops-rail-spaces',inventory?'Spaces ('+inventory.count+(inventory.partial?'+':'')+')':'Spaces',mode==='spaces',t,(_,cx)=>{this.railMode='spaces';this.layoutError='';cx.notify();}))
        .child(button('ops-rail-agents',agentLabel,mode==='agents',t,(_,cx)=>{this.railMode='agents';this.layoutError='';cx.notify();})))
      .children(child!=='ops-workspace'?[h_flex().child(button('ops-workspace-view','Back to space',false,t,(_,cx)=>this.backToSpace(cx)).h(24))]:[]);
  }
  spacesRail(inventory,roster,t,dark){
    const root=v_flex().id('ops-spaces-rail-root').size_full().bg(t.chrome).p(6).gap(4)
      .child(this.railHeader(t,inventory,'Agents ('+roster.length+')','spaces'))
      .children(this.layoutError?[text(this.layoutError,t.blocked,11).whitespace_normal().flex_none()]:[]);
    const scroll=v_flex().id('ops-spaces-scroll').flex_1().min_h(0).overflow_y_scrollbar().gap(4);
    if(!inventory)scroll.child(text('Space inventory unavailable in this Herdr runtime. Use the native layout to open spaces.',t.muted,11).whitespace_normal());
    else if(!inventory.groups.length)scroll.child(text('Waiting for machine layout information.',t.muted,11).whitespace_normal());
    else for(const [index,g] of inventory.groups.entries()){
      const ready=g.state==='ready';
      const label=g.state==='ready'?'Ready':g.state==='loading'?'Loading':g.state==='unavailable'?'Unavailable':'Unknown';
      const group=v_flex().id('ops-space-machine-'+index).gap(3).flex_none()
        .child(h_flex().items_center().gap(5).flex_wrap()
          .child(text((g.name===null?'This computer':g.name)+(ready&&!g.rows.length?' · No spaces':''),t.foreground,11).font_semibold().flex_1().min_w(0).truncate())
          .child(badge(label,tone(ready?'done':'review',dark))));
      if(!g.rows.length&&!ready)group.child(text('Space list not confirmed',t.muted,10).whitespace_normal());
      for(const r of g.rows){
        const status=!ready?'Connection not ready':r.reported?r.reported+' live agent'+(r.reported===1?'':'s'):r.shellOnly?'Shell only · check recovery':'No agent reporting';
        const c=tone(!ready?'review':r.blocked?'blocked':r.working?'working':r.reported?'done':r.shellOnly?'review':'backlog',dark);
        const row=v_flex().id('ops-space-'+r.id).w_full().min_w(0).gap(2).p(5).rounded(5).border(1)
          .border_color(r.active?t.accent:t.border).bg(r.active?t.raised:t.surface).flex_none()
          .child(h_flex().gap(5).items_center().child(dot(c.ink))
            .child(text(r.name,t.foreground,12).font_semibold().truncate().min_w(0).flex_1())
            .children(r.active?[text('Selected',t.accent,10).flex_none()]:[]))
          .child(h_flex().gap(4).items_center().min_w(0)
            .child(text(status,c.ink,10).min_w(0).flex_1().truncate()).children(r.tabs===null?[]:[text('· '+r.tabs+' tab'+(r.tabs===1?'':'s'),t.dim,10).flex_none()]))
          .children(r.branch&&r.active?[text(r.branch,t.dim,10).truncate()]:[]);
        if(ready)row.cursor_pointer().hover(s=>s.bg(t.raised)).on_click((_,cx)=>this.selectSpace(r.id,cx));
        group.child(row);
      }
      scroll.child(group);
    }
    return root.child(scroll);
  }
  agentRail(roster,t,dark,linearCurrent,tracked,inventory){
    const approvals=roster.filter(a=>a.needsYou?.approval).length, decisions=roster.filter(a=>a.decision).length;
    const query=sharedSearch(herdrApi),filtered=roster.filter(a=>matchesAgentSearch(a,query)).sort((a,b)=>agentAttentionOrder(a)-agentAttentionOrder(b));
    return v_flex().id('ops-agent-rail-root').size_full().bg(t.chrome).p(8).gap(6)
      .child(this.railHeader(t,inventory,query?`Agents (${filtered.length}/${roster.length})`:`Agents (${roster.length})`,'agents'))
      .children(approvals||decisions?[h_flex().gap(5).flex_wrap().flex_none().items_center()
        .children(approvals?[badge(`${approvals} approval${approvals===1?'':'s'}`,tone('blocked',dark))]:[]).children(decisions?[badge(`${decisions} decision${decisions===1?'':'s'}`,tone('review',dark))]:[])]:[])
      .children(query?[text('Filtered by board search',t.muted,10).flex_none()]:[])
      .children(this.layoutError||!tracked.available?[text(this.layoutError||tracked.error,t.blocked,10).whitespace_normal().flex_none()]:[])
      .child(v_flex().id('ops-agent-rail-scroll').flex_1().min_h(0).overflow_y_scrollbar().gap(6)
        .children(filtered.length?filtered.map(a=>{
          const c=agentTone(a.status,dark), context=describeTrackedContext(a,linearCurrent);
          const heading=h_flex().id(`ops-open-agent-${a.address}`).w_full().min_w(0).gap(5).items_center();
          const detail=v_flex().id(`ops-agent-detail-${a.address}`).w_full().min_w(0).gap(3);
          if(!a.background){
            heading.cursor_pointer().hover(s=>s.bg(t.raised)).on_click(()=>this.focus(a.address));
            detail.cursor_pointer().on_click(()=>this.focus(a.address));
          }
          return v_flex().id(`ops-agent-${a.address}`).w_full().min_w(0).flex_none().gap(4).p(6).rounded(6).border(1)
            .border_color(a.needsYou?c.ink:a.decision?tone('review',dark).ink:a.focused?t.accent:t.border)
            .bg(a.focused?t.raised:t.surface)
            .on_mouse_down('right',(_,cx)=>{if(!a.background){cx.stop_propagation?.();this.renameAgent(a,cx);}})
            .child(heading
              .child(dot(c.ink))
              .child(div().flex_1().min_w(0).child(div().text_size(12).font_semibold().text_color(t.foreground).whitespace_normal().child(a.displayName)))
              .child(text(a.needsYou?.label||a.status||'unknown',c.ink,10).flex_none()))
            .child(h_flex().gap(4).items_center().flex_wrap().child(this.ticketLink(a,context,t,dark)).child(text(a.program,t.dim,10)).child(div().flex_1())
              .children(tracked.available&&a.canTrack?[button(`ops-set-ticket-${a.address}`,a.assignment?'Change':'Set ticket',false,t,(_,cx)=>this.chooseTicket(a,cx)).h(22).px(5)]:[]))
            .child(detail
              .children(a.background?[text("Background agent · no attached pane",t.dim,10).whitespace_normal()]:[])
              .child(text(context.detail,t.muted,11).whitespace_normal())
              .children(a.issueStatusType==='completed'&&isActiveAgent(a)?[text('Active agent on completed ticket',tone('review',dark).ink,10).whitespace_normal()]:[])
              .children(a.needsYou?[text(a.needsYou.detail,c.ink,10).whitespace_normal()]:[])
              .children(a.decision?[h_flex().gap(4).flex_wrap().child(badge('Decision needed',tone('review',dark))).child(text(a.background?'Review in Core':'Open to review',t.muted,10))]:[]));
        }):[text(query?'No matching agents':'No live agents',t.muted,11)]))
      .child(text('Right-click an agent to name its pane',t.dim,10).whitespace_normal().flex_none());
  }
  render(){
    const dark=settings().dark,t=engineeringTheme(theme(),dark),list=agents(),paneList=panes();
    const terminals=liveTerminalRecords(herdrApi),tracked=trackingState(herdrApi),roster=trackedAgentRoster(includeBackgroundAgents(list,terminals),this.snapshot,paneList,tracked.state,terminals);
    const inventory=this.spaceInventory(list,paneList);
    const mode=this.railMode||(inventory&&!roster.length?'spaces':'agents');
    if(!checking()&&(inventory||roster.length))this.railMode=mode;
    return this.picker?this.ticketPicker(roster,t,dark,this.current(),tracked):mode==='spaces'?this.spacesRail(inventory,roster,t,dark):this.agentRail(roster,t,dark,this.current(),tracked,inventory);
  }
}
