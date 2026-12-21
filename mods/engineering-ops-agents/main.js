import { View, div } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import * as base from 'gpui-base';
import * as kit from 'gpui-kit';
import * as herdrApi from 'herdr';
import { agents, panes, appHome, readTextFile, checking, run, theme, settings, commands } from 'herdr';
import { trackedAgentRoster, describeTrackedContext, sharedSearch, matchesAgentSearch, linearIssueUrl, isActiveAgent, agentAttentionOrder, trackingState, liveTerminalRecords, reportedTicket, trackingIdentity, sameTrackingIdentity, trackingChoices, updateTracking, trackedTicket, TRACKING_KEY, laneFor, freshness, workerOnline, parseIntegrationConfig, parsePortableBoard, parseScopedWorker } from './model.js';

// Solid semantic accents with separate dark/light foregrounds and surfaces.
const PALETTE={
  backlog:['#AABBD0','#303C50','#202733','#405675','#DCE6F1','#F1F5FA'],
  queue:['#C4B5FD','#382C58','#282238','#6543B2','#E9DFFF','#F5F1FC'],
  working:['#7DD3FC','#153E59','#172C3D','#075985','#D6EDFC','#EEF7FC'],
  review:['#FCD34D','#48341C','#30281E','#854D0E','#FCEBC4','#FDF7E9'],
  done:['#6EE7B7','#164B3A','#17332C','#047857','#D4F3E2','#ECF8F1'],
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
    this.snapshot=null;this.worker=null;this.error='';this.loading=false;this.visibleSync='';this.layoutError='';this.picker=null;this.pickerGroup='active';this.trackingError='';this.saving=false;
    if(checking()) return;
    this.refresh(cx);
    cx.timer.every(10000,cx=>this.refresh(cx));
  }
  refresh(cx){
    if(this.loading||checking())return;
    this.loading=true;
    cx.spawn(async cx=>{
      const dir=`${appHome()}/data/engineering-ops`;
      let board=null,worker=null,error='';
      try{
        const raw=await readTextFile(`${dir}/integration-config.json`);
        const config=parseIntegrationConfig(raw);
        if(config){
          board=parsePortableBoard(await readTextFile(`${dir}/portable-board.json`),config);
          worker=parseScopedWorker(await readTextFile(`${dir}/portable-linear-status.json`),config,board);
          if(await readTextFile(`${dir}/integration-config.json`)!==raw)throw new Error('Scope changed');
        }
      }catch(_){board=null;worker=null;error='Scoped Linear data unavailable';}
      this.snapshot=board;this.worker=worker;this.error=error;this.loading=false;cx.notify();
    });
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
    if(!address||checking()) return;
    await run('layout.select',{stack:this.stackId,child:'ops-agent'});
    await run('agent.focus',{terminal:address});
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
  agentRail(roster,t,dark,linearCurrent,tracked){
    const active=roster.filter(a=>a.status==='working').length, blocked=roster.filter(a=>a.needsYou||a.decision).length, approvals=roster.filter(a=>a.needsYou?.approval).length, decisions=roster.filter(a=>a.decision).length;
    const query=sharedSearch(herdrApi),filtered=roster.filter(a=>matchesAgentSearch(a,query)).sort((a,b)=>agentAttentionOrder(a)-agentAttentionOrder(b));
    return v_flex().id('ops-agent-rail-root').size_full().bg(t.chrome).p(8).gap(6)
      .child(h_flex().h(28).flex_none().items_center().gap(5)
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child(query?`Agents (${filtered.length}/${roster.length})`:`Agents (${roster.length})`))
        .child(div().flex_1()).child(button('ops-workspace-view','Workspace',false,t,()=>run('layout.select',{stack:this.stackId,child:'ops-workspace'}))))
      .child(h_flex().gap(5).flex_wrap().flex_none().items_center()
        .child(badge(`${active} working`,tone(active?'working':'backlog',dark))).child(badge(`${blocked} need you`,tone(blocked?'blocked':'backlog',dark))).children(approvals?[badge(`${approvals} approval${approvals===1?'':'s'}`,tone('blocked',dark))]:[]).children(decisions?[badge(`${decisions} decision${decisions===1?'':'s'}`,tone('review',dark))]:[]))
      .children(query?[text('Filtered by board search',t.muted,10).flex_none()]:[])
      .children(this.layoutError||!tracked.available?[text(this.layoutError||tracked.error,t.blocked,10).whitespace_normal().flex_none()]:[])
      .child(v_flex().id('ops-agent-rail-scroll').flex_1().min_h(0).overflow_y_scrollbar().gap(6)
        .children(filtered.length?filtered.map(a=>{
          const c=agentTone(a.status,dark), context=describeTrackedContext(a,linearCurrent);
          return v_flex().id(`ops-agent-${a.address}`).w_full().min_w(0).flex_none().gap(4).p(6).rounded(6).border(1)
            .border_color(a.needsYou?c.ink:a.decision?tone('review',dark).ink:a.focused?t.accent:t.border)
            .bg(a.focused?t.raised:t.surface)
            .on_mouse_down('right',(_,cx)=>{cx.stop_propagation?.();this.renameAgent(a,cx);})
            .child(h_flex().id(`ops-open-agent-${a.address}`).w_full().min_w(0).gap(5).items_center().cursor_pointer().hover(s=>s.bg(t.raised)).on_click(()=>this.focus(a.address))
              .child(dot(c.ink))
              .child(div().flex_1().min_w(0).child(div().text_size(12).font_semibold().text_color(t.foreground).whitespace_normal().child(a.displayName)))
              .child(text(a.needsYou?.label||a.status||'unknown',c.ink,10).flex_none()))
            .child(h_flex().gap(4).items_center().flex_wrap().child(this.ticketLink(a,context,t,dark)).child(text(a.program,t.dim,10)).child(div().flex_1())
              .children(tracked.available&&a.canTrack?[button(`ops-set-ticket-${a.address}`,a.assignment?'Change':'Set ticket',false,t,(_,cx)=>this.chooseTicket(a,cx)).h(22).px(5)]:[]))
            .child(v_flex().id(`ops-agent-detail-${a.address}`).w_full().min_w(0).gap(3).cursor_pointer().on_click(()=>this.focus(a.address))
              .child(text(context.detail,t.muted,11).whitespace_normal())
              .children(a.issueStatusType==='completed'&&isActiveAgent(a)?[text('Active agent on completed ticket',tone('review',dark).ink,10).whitespace_normal()]:[])
              .children(a.needsYou?[text(a.needsYou.detail,c.ink,10).whitespace_normal()]:[])
              .children(a.decision?[h_flex().gap(4).flex_wrap().child(badge('Decision needed',tone('review',dark))).child(text('Open to review',t.muted,10))]:[]));
        }):[text(query?'No matching agents':'No live agents',t.muted,11)]))
      .child(text('Right-click an agent to name its pane',t.dim,10).whitespace_normal().flex_none());
  }
  render(){
    const t=theme(),dark=settings().dark,list=agents(),paneList=panes();
    const tracked=trackingState(herdrApi),roster=trackedAgentRoster(list,this.snapshot,paneList,tracked.state,liveTerminalRecords(herdrApi));
    return this.picker?this.ticketPicker(roster,t,dark,this.current(),tracked):this.agentRail(roster,t,dark,this.current(),tracked);
  }
}
