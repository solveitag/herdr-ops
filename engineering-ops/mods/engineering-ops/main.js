import { View, div } from 'gpui-kit';
import * as kit from 'gpui-kit';
import * as base from 'gpui-base';
import { h_flex, v_flex } from 'gpui-base';
import * as herdrApi from 'herdr';
import { agents, panes, appHome, readTextFile, writeTextFile, checking, run, theme, settings, commands } from 'herdr';
import { laneFor, SEARCH_KEY, normalizeSearch, sharedSearch, searchedIssues, hiddenActiveTickets, isActiveAgent, linearIssueUrl, matchTrackedAgents, trackedAgentRoster, trackingState, liveTerminalRecords, visibleBoardLanes, filterIssues, freshness, attentionGroups, attentionAgentContext, resolveAttentionAgent, workerOnline, syncHealth, githubFreshness, visiblePRs, indexPRsForTickets, checkBadge, prCardBadge, PR_FILTERS, filterPRs, prCounts, prFilterNeedsLive, SPLIT_PRESETS, parseIntegrationConfig, parseLinearCatalog, catalogCurrent, selectedConfig, parsePortableBoard, parseGithubCatalog, withGithubMapping, parsePortableGithub, parseScopedWorker, sameScope, ActivityTimeline, activitySamples, filteredActivity, activityContext, activityContextLookup, boundedPage, activityHeadline, activityTime, activityAttentionCurrent, APP_VERSION, HISTORY_DAYS, HISTORY_LIMIT, HISTORY_FILE, HISTORY_OFF, historyPayload, readHistory, engineeringReport } from './model.js';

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
const priorityLabel=['No priority','Urgent','High','Medium','Low'];
const priorityTone=['backlog','blocked','high','working','backlog'];
const dot=(color)=>div().size(7).rounded(4).bg(color).flex_none();
const text=(value,color,size=12)=>div().text_size(size).text_color(color).child(String(value));
const badge=(label,c)=>h_flex().h(20).px(7).rounded(4).bg(c.fill).items_center().flex_none().child(text(label,c.ink,10));
const button=(id,label,selected,t,onClick)=>h_flex().id(id).h(28).px(9).items_center().flex_none().rounded(5).border(1)
 .border_color(selected?t.accent:t.border).bg(selected?t.raised:t.surface).cursor_pointer().hover(s=>s.bg(t.raised))
 .on_click(onClick).child(text(label,selected?t.foreground:t.muted,11));
const agentTone=(status,dark)=>tone((status==='blocked'||status==='error')?'blocked':status==='working'?'working':status==='done'?'done':'backlog',dark);
// Native horizontal scrollbar wrappers can expand on the cross axis. Keep each
// toolbar inside a vertically bounded, non-growing viewport, independent of
// the scrollbar's own layout. The board/PR list gets the remaining height.
const toolbarRow=(id,row)=>v_flex().id(id).w_full().h(34).flex_none().overflow_hidden()
  .child(row.id(`${id}-scroll`).w_full().h(34).flex_none().overflow_x_scrollbar());


export default class EngineeringOps extends View {
  init(_p,cx) {
    this.stackId='ops-terminal-stack';
    this.snapshot=null; this.error=''; this.loading=false; this.refreshEpoch=0; this.project='All'; this.mode='board'; this.lane='working'; this.width=1200; this.showBacklog=false; this.showReview=false;
    this.worker=null; this.githubWorker=null; this.workerStatusError=false; this.githubStatusError=false; this.githubSnapshot=null; this.githubError=''; this.prTicket=null; this.prNumber=null; this.prFilter='all'; this.layoutError=''; this.pending=null; this.requestError='';  this.visibleSync='';
    this.config=null;this.activeRaw=null;this.catalog=null;this.catalogRaw=null;this.configRaw=null;
    this.timeline=new ActivityTimeline();this.activitySource='All';this.activityExpanded=null;this.activityPage=0;this.activityPageKey='';this.lanePages=new Map();this.boardPageKey='';
    this.helpReturn='board';this.helpTopic='overview';this.helpQuery='';this.helpSearchInput=null;this.reportPeriod='today';this.reportPage=0;this.reportPageKey='';this.historyDays=0;this.historyScope=null;this.historyRaw=null;this.historyReady=false;this.historyBusy=false;this.historyError='';this.historySavedCount=0;
    this.searchInput=null;this.searchError='';this.attentionSelection=null;this.attentionNotice='';
    this.integrationError='';this.integrationNote='';this.setupLoading=false;this.setupSaving=false;this.draftTeam=null;this.draftProjects=[];this.setupPrevious=null;this.githubCatalog=null;this.githubCatalogRaw=null;this.draftGithub=undefined;
    if (checking()) return;
    this.initSearch();
    cx.timer.every(10000,cx=>this.refresh(cx));
    this.refresh(cx);
  }
  initSearch(){
    if(!base.InputState?.new||!base.Input?.new)return;
    this.searchInput=base.InputState.new({placeholder:'Ticket ID or agent',value:sharedSearch(herdrApi)});
    this.searchInput.on('change',(_,cx)=>this.setSearch(this.searchInput.value(),cx));
    this.helpSearchInput=base.InputState.new({placeholder:'Search help',value:this.helpQuery});
    this.helpSearchInput.on('change',(_,cx)=>{
      this.helpQuery=String(this.helpSearchInput.value()??'').slice(0,120);cx.notify();
    });
  }
  setSearch(value,cx){
    const query=normalizeSearch(value);
    try{
      if(typeof herdrApi.setShared!=='function')throw new Error('Unavailable');
      if(query!==sharedSearch(herdrApi))herdrApi.setShared(SEARCH_KEY,query);
      this.searchError='';
    }catch(_){this.searchError='Local search unavailable';}
    cx.notify();
  }
  clearSearch(cx){
    this.searchInput?.set_value('');
    this.setSearch('',cx);
  }
  searchField(t,query){
    // gpui-base inputs are unstyled; this native frame remains identifiable
    // when empty and inherits the host's light or dark appearance.
    return h_flex().id('ops-search-field').w(238).h(30).px(7).gap(6).items_center().flex_none()
      .rounded(5).border(1).border_color(query?t.accent:t.muted).bg(t.raised)
      .child(text('Search',t.foreground,11).id('ops-search-label').flex_none().cursor_pointer().on_click(()=>this.searchInput.focus?.()))
      .child(base.Input.new(this.searchInput).id('ops-ticket-search').w(170).h(26).flex_none());
  }
  ticketLink(identifier,id,t){
    const url=linearIssueUrl(this.snapshot,identifier);
    if(!url)return text(identifier,t.accent,11);
    const Link=base.Link||kit.Link;
    if(Link?.new){
      const link=Link.new(id);
      if(typeof link.href==='function')return link.href(url).text_size(11).child(identifier+' ↗');
    }
    const md=(base.TextView||kit.TextView)?.markdown?.(id,`[${identifier}](${url})`);
    return md?.raw_html?md.raw_html(false):text(identifier,t.accent,11);
  }
  hiddenActiveRow(groups,t,dark,linearCurrent){
    return toolbarRow('ops-hidden-active',h_flex().items_center().gap(6)
      .child(text('Active outside visible columns',t.muted,11).flex_none())
      .children(groups.map(({ticket,issue,agents})=>h_flex().id(`hidden-active-${ticket}`).gap(5).items_center().rounded(5).bg(t.surface).border(1).border_color(t.border).px(7).h(28).flex_none()
        .child(this.ticketLink(ticket,`hidden-linear-link-${ticket}`,t))
        .child(badge(issue?(linearCurrent?'':'Cached: ')+issue.status:'Not in Linear cache',tone(issue&&laneFor(issue)||'backlog',dark)))
        .children(agents.map(a=>button(`hidden-focus-${a.address}`,a.displayName,false,t,()=>this.focus(a.address)))))));
  }
  refresh(cx) {
    if(this.loading||this.setupSaving||this.historyBusy||checking())return;
    this.loading=true;
    const epoch=++this.refreshEpoch;
    try{
      cx.spawn(async cx=>{
        const dir=`${appHome()}/data/engineering-ops`;
        let config=null,raw=null,board=null,github=null,linear=null,ghWorker=null;
        let linearError='',githubError='',linearStatusError=false,githubStatusError=false;
        try {
          raw=await readTextFile(`${dir}/integration-config.json`);
          config=parseIntegrationConfig(raw);
          if(config){
            try{board=parsePortableBoard(await readTextFile(`${dir}/portable-board.json`),config);}
            catch(_){linearError='Snapshot does not match selected projects';}
            try{linear=parseScopedWorker(await readTextFile(`${dir}/portable-linear-status.json`),config,board);}
            catch(_){linearStatusError=true;}
            if(config.github){
              try{github=parsePortableGithub(await readTextFile(`${dir}/portable-github.json`),config);}
              catch(_){githubError='GitHub snapshot does not match selected mapping';}
              try{ghWorker=parseScopedWorker(await readTextFile(`${dir}/portable-github-status.json`),config,github);}
              catch(_){githubStatusError=true;}
            }
            if(await readTextFile(`${dir}/integration-config.json`)!==raw)throw new Error('Scope changed');
          }
        }catch(_){
          config=null;raw=null;board=null;github=null;linear=null;ghWorker=null;
          linearError='Configuration unavailable or changed';githubError=linearError;
        }
        // Saving preferences may supersede this read. Never publish old-scope
        // data or clear the loading flag of a newer refresh.
        if(epoch!==this.refreshEpoch)return;
        if(!sameScope(this.config,config)){
          this.pending=null;this.requestError='';this.project='All';this.prTicket=null;this.prNumber=null;this.prFilter='all';this.activityExpanded=null;
        }
        this.config=config;this.activeRaw=raw;this.snapshot=board;this.githubSnapshot=github;
        this.worker=linear;this.githubWorker=ghWorker;this.error=linearError;this.githubError=githubError;
        this.workerStatusError=linearStatusError;this.githubStatusError=githubStatusError;
        await this.prepareHistory(config,raw,epoch);
        if(epoch!==this.refreshEpoch)return;
        this.observeActivity();
        await this.flushHistory(config,raw,epoch);
        if(epoch!==this.refreshEpoch)return;
        if(this.pending?.targets){
          for(const [key,worker] of [['linear',linear],['github',ghWorker]]){
            if(this.pending.targets.includes(key)&&worker?.requestId===this.pending.id&&worker.phase!=='syncing'){
              if(worker.phase!=='idle')this.requestError='Refresh reported an error; see Sync health';
              this.pending.targets=this.pending.targets.filter(k=>k!==key);
            }
          }
          if(!this.pending.targets.length)this.pending=null;
          else if(Date.now()-this.pending.started>180000){this.requestError='Refresh not confirmed';this.pending=null;}
        }
        this.loading=false;cx.notify();
      });
    }catch(_){
      this.loading=false;this.error='Unable to refresh local snapshots';
      this.githubError=this.error;this.timeline.gap();cx.notify();
    }
  }

  historyPath(){return `${appHome()}/data/engineering-ops/${HISTORY_FILE}`;}
  historyUnavailable(message){
    this.historyDays=0;this.timeline.limit=80;this.historyReady=false;this.historySavedCount=0;
    this.timeline.events=this.timeline.events.filter(e=>!e.archived).slice(0,80);
    this.historyError=message;
  }
  async prepareHistory(config,raw,epoch){
    if(!config||this.snapshot?.source==='demo'||this.githubSnapshot?.source==='demo'){
      if(this.historyScope!==null)this.timeline.reset();
      this.historyUnavailable('');this.historyScope=null;return;
    }
    const scope=JSON.stringify(config);
    if(this.historyScope===scope)return;
    this.historyScope=scope;this.historyReady=false;this.historyDays=0;this.historyError='';this.historyBusy=true;this.historySavedCount=0;
    this.timeline.reset();this.timeline.scope=scope;this.timeline.limit=80;
    try{
      const stored=await readTextFile(this.historyPath());
      if(await readTextFile(`${appHome()}/data/engineering-ops/integration-config.json`)!==raw||epoch!==this.refreshEpoch)return;
      const data=readHistory(stored,config);
      this.historyRaw=stored;
      // On a verified scope change, invalidate the prior saved log and require
      // a fresh opt-in. Never restore a different scope's historical rows.
      if(data.mismatch){
        await writeTextFile(this.historyPath(),HISTORY_OFF,stored);
        if(await readTextFile(this.historyPath())!==HISTORY_OFF)throw new Error('Not confirmed');
        this.historyRaw=HISTORY_OFF;
      }
      if(epoch!==this.refreshEpoch)return;
      this.historyDays=data.days;this.timeline.limit=data.days?HISTORY_LIMIT:80;
      this.timeline.events=data.events;this.historyReady=true;this.historySavedCount=data.events.length;
    }catch(_){this.historyUnavailable('Saved history unavailable. Reopen the view to retry.');}
    finally{this.historyBusy=false;}
  }
  async flushHistory(config,raw,epoch){
    if(!config||!this.historyReady||!this.historyDays||this.historyScope!==JSON.stringify(config))return;
    this.historyBusy=true;
    try{
      const payload=historyPayload(config,this.historyDays,this.timeline.events);
      if(await readTextFile(`${appHome()}/data/engineering-ops/integration-config.json`)!==raw||epoch!==this.refreshEpoch)return;
      if(await readTextFile(this.historyPath())!==this.historyRaw)throw new Error('History changed');
      if(payload!==this.historyRaw){
        await writeTextFile(this.historyPath(),payload,this.historyRaw);
        if(await readTextFile(this.historyPath())!==payload)throw new Error('Not confirmed');
        this.historyRaw=payload;
      }
      this.historySavedCount=JSON.parse(payload).events.length;
      // Age out both current and restored rows on the regular refresh.
      const cutoff=Date.now()-this.historyDays*86400000;
      this.timeline.events=this.timeline.events.filter(e=>Date.parse(e.observedAt)>=cutoff).slice(0,HISTORY_LIMIT);
    }catch(_){this.historyUnavailable('Saved history paused: local file changed or could not be written.');}
    finally{this.historyBusy=false;}
  }
  changeHistory(days,cx,clear=false){
    if(checking()||!this.config||!this.historyReady||this.historyBusy||this.loading||this.setupSaving||(!HISTORY_DAYS.includes(days)&&days!==0))return;
    const config=this.config,raw=this.activeRaw,scope=JSON.stringify(config);
    if(scope!==this.historyScope)return;
    this.historyBusy=true;this.historyError='';cx.notify();
    cx.spawn(async cx=>{
      try{
        const expected=this.historyRaw;
        if(await readTextFile(`${appHome()}/data/engineering-ops/integration-config.json`)!==raw||await readTextFile(this.historyPath())!==expected)throw new Error('Changed');
        // Enabling stores the reduced current observations too. Disable clears the
        // persisted file contents, while clear keeps the chosen retention setting.
        const payload=days?historyPayload(config,days,clear?[]:this.timeline.events):HISTORY_OFF;
        await writeTextFile(this.historyPath(),payload,expected);
        if(await readTextFile(this.historyPath())!==payload)throw new Error('Not confirmed');
        this.historyRaw=payload;this.historyDays=days;this.historySavedCount=days?JSON.parse(payload).events.length:0;this.timeline.limit=days?HISTORY_LIMIT:80;
        if(clear||!days){this.timeline.events=[];this.timeline.gap();this.activityExpanded=null;}
        else this.timeline.events=this.timeline.events.filter(e=>Date.parse(e.observedAt)>=Date.now()-days*86400000).slice(0,HISTORY_LIMIT);
      }catch(_){this.historyUnavailable('History change not confirmed. Reopen the view to retry.');}
      this.historyBusy=false;cx.notify();
    });
  }
  activityCurrent(){
    const linearCurrent=Boolean(this.snapshot)&&!freshness(this.snapshot).stale&&!this.error&&!this.workerStatusError&&this.snapshot.source==='linear'&&workerOnline(this.worker)&&this.worker?.phase==='idle';
    const githubCurrent=Boolean(this.config?.github&&this.githubSnapshot)&&!this.githubStatusError&&!githubFreshness(this.githubSnapshot,this.githubWorker,this.githubError).stale;
    let list=null,roster=null,terminals=[];
    try{
      const reported=agents();
      if(Array.isArray(reported)){
        terminals=liveTerminalRecords(herdrApi);
        const next=trackedAgentRoster(reported,this.snapshot,panes(),trackingState(herdrApi).state,terminals);
        list=reported;roster=next;
      }
    }catch(_){}
    return activitySamples({board:this.snapshot,github:this.githubSnapshot,linearCurrent,githubCurrent,agentList:list,roster,terminals});
  }
  observeActivity(){
    const scope=this.config?JSON.stringify(this.config):null;
    this.timeline.observe(scope,this.activityCurrent(),new Date().toISOString());
  }
  activityPanel(t,dark,query){
    const available=this.activityCurrent();
    const filtered=filteredActivity(this.timeline.events,this.activitySource,this.project,query);
    const pageKey=JSON.stringify([this.timeline.scope,this.activitySource,this.project,query]);
    if(this.activityPageKey!==pageKey){this.activityPageKey=pageKey;this.activityPage=0;this.activityExpanded=null;}
    const paged=boundedPage(filtered,this.activityPage,30),events=paged.items;this.activityPage=paged.page;
    if(!events.includes(this.activityExpanded))this.activityExpanded=null;
    const sources=[['All','All'],['Core','Agents'],['Linear','Tickets'],['GitHub','PRs']];
    const wide=this.width>=900;
    const sourceLabel={Core:'Agent',Linear:'Ticket',GitHub:'PR'};
    const currentRow=(event,samples)=>{
      if(event.archived&&event.source==='Core'||this.timeline.scope!==JSON.stringify(this.config))return null;
      const rows=samples[event.source]?.filter(r=>r.key===event.key)||[];
      return rows.length===1?rows[0]:null;
    };
    
    const context=activityContextLookup(this.snapshot,this.githubSnapshot,Boolean(available.Linear),Boolean(available.GitHub));
    const currentBySource=new Map(Object.entries(available).map(([source,rows])=>{
      const index=new Map();for(const row of rows||[])index.set(row.key,index.has(row.key)?null:row);return [source,index];
    }));
    const liveScope=this.timeline.scope===JSON.stringify(this.config);
    const currentForRender=e=>liveScope&&!(e.archived&&e.source==='Core')?currentBySource.get(e.source)?.get(e.key):null;
    const open=(event,cx)=>{
      const latest=this.activityCurrent(),r=currentRow(event,latest);
      if(!r||(event.source==='Core'&&!activityAttentionCurrent(r)))return;
      this.project=r.project||'All';
      if(event.source==='GitHub')this.showPRs(null,cx,Number(event.key));
      else if(event.source==='Linear'){
        this.mode='board';this.searchInput?.set_value(event.ticket);this.setSearch(event.ticket,cx);cx.notify();
      }else{
        this.mode='inbox';this.attentionSelection=null;this.attentionNotice='';cx.notify();
      }
    };
    const activeColor=e=>{
      const v=String(e.after).toLowerCase();
      if(['blocked','error','failure','failing','conflicting','changes_requested','approval requested','needs you','question','auth needed','agent error'].includes(v))return 'blocked';
      if(['done','merged','success','approved','completed'].includes(v))return 'done';
      if(['working','in progress','pending','open'].includes(v))return 'working';
      if(['review_required','in review','reported'].includes(v))return 'review';
      return 'backlog';
    };
    const filters=()=>sources.map(([key,label])=>button('activity-source-'+key,label,this.activitySource===key,t,(_,cx)=>{this.activitySource=key;this.activityExpanded=null;cx.notify();}));
    const retention=()=>[text('Retention',t.muted,10).flex_none(),
      ...[0,...HISTORY_DAYS].map(days=>button('history-days-'+days,days?`${days}d`:'Off / clear',this.historyDays===days,t,(_,cx)=>{if(this.historyDays!==days)this.changeHistory(days,cx);})),
      ...(this.historyDays?[button('history-clear','Clear history',false,t,(_,cx)=>this.changeHistory(this.historyDays,cx,true))]:[])];
    const partial=!available.Core||!available.Linear||this.config?.github&&!available.GitHub;
    const status=this.historyDays?`Local history · ${this.historyDays}d · ${this.historySavedCount}/${HISTORY_LIMIT} saved`:'Session only';
    const note=status+(this.historyBusy?' · Saving/checking…':'')+' · Observed local times · Gaps possible'+(partial?' · Partial sync':'')+(this.historyReady?' · No terminal output saved':'');
    const controls=h_flex().gap(5).items_center().child(text('Recent activity',t.foreground,13).flex_none())
      .child(text(paged.total+' changes',t.muted,11).flex_none()).children(filters());
    if(wide&&this.historyReady)controls.child(div().flex_1()).children(retention());
    const openLabel=e=>e.source==='Core'?'Attention':e.source==='Linear'?'Board':'View PR';
    const rows=[];
    let lastDay=null;
    events.forEach((e,i)=>{
      const linked=context(e),stamp=activityTime(e.observedAt),expanded=this.activityExpanded===e,c=tone(activeColor(e),dark);
      if(stamp.day!==lastDay){
        rows.push(h_flex().id('activity-day-'+i).items_center().gap(8).px(6).py(3).flex_none()
          .child(text(stamp.label,t.muted,11).font_semibold()).child(div().flex_1().h(1).bg(t.border)));
        lastDay=stamp.day;
      }
      const metadata=[e.project,e.ticket===e.label?null:e.ticket].filter(Boolean).join(' · ');
      const title=linked.currentPull?.title||linked.issue?.title||'';
      const contextLabel=linked.currentPull?'PR now: '+linked.currentPull.state:linked.issue?'Ticket now: '+linked.issue.status:'';
      const delta=e.field+': '+e.before+' → '+e.after;
      const when=v_flex().gap(2).flex_none().w(77).child(text(stamp.time,t.foreground,11))
        .children(e.archived?[text('Saved',t.muted,10)]:[]);
      const summary=v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().gap(6).items_center().child(dot(c.ink)).child(text(activityHeadline(e),t.foreground,12).flex_1().min_w(0).truncate()))
        .child(h_flex().gap(6).items_center().child(text(delta,c.ink,11).flex_1().min_w(0).truncate()))
        .children(!wide&&metadata?[text(metadata,t.muted,10).truncate()]:[]);
      const current=currentForRender(e);
      const actions=h_flex().gap(5).items_center().flex_none()
        .children(linked.issue?[this.ticketLink(linked.issue.identifier,'activity-ticket-'+i,t)]:[])
        .children(current&&(e.source!=='Core'||activityAttentionCurrent(current))?[button('activity-open-'+i,openLabel(e),false,t,(_,cx)=>open(e,cx))]:[])
        .child(button('activity-details-'+i,expanded?'Less':'Details',expanded,t,(_,cx)=>{this.activityExpanded=expanded?null:e;cx.notify();}));
      const row=h_flex().id('activity-summary-'+i).gap(10).items_center().w_full().min_w(0).flex_none()
        .child(when).child(badge(sourceLabel[e.source]||e.source,tone('backlog',dark))).child(summary)
        .children(wide?[v_flex().flex_1().min_w(0).gap(2)
          .child(text([metadata,contextLabel].filter(Boolean).join(' · ')||'Context unavailable',t.muted,10).truncate())
          .children(title?[text(title,t.foreground,11).truncate()]:[]),actions]:[]);
      const detail=()=>v_flex().id('activity-detail-'+i).w_full().min_w(0).gap(4).px(8).py(6).bg(t.raised).rounded(4)
        .child(text(activityHeadline(e),t.foreground,12).whitespace_normal())
        .child(text(delta,t.foreground,11).whitespace_normal())
        .child(text((e.archived?'Saved · observed ':'Observed ')+stamp.detail,t.muted,10).whitespace_normal())
        .children(metadata?[text(metadata,t.muted,11).whitespace_normal()]:[])
        .children(e.source==='Core'&&(e.field==='Turn counter'||e.field==='Status'&&e.after==='done')?[text('Agent-reported state; task outcome not verified.',t.muted,10).whitespace_normal()]:[])
        .children(linked.issue?[text('Linked ticket now: '+linked.issue.title,t.foreground,11).whitespace_normal(),text('Linear: '+linked.issue.status,t.muted,10)]:[])
        .children(linked.currentPull?[text('PR now: '+linked.currentPull.title,t.foreground,11).whitespace_normal()]:[])
        .children(linked.pulls.filter(p=>p.number!==linked.currentPull?.number).map(p=>h_flex().gap(5).flex_wrap().items_center()
          .child(text('Related PR #'+p.number+' · '+p.state+' · CI '+p.checks+' · Review '+p.review,t.muted,10).whitespace_normal())
          .child(button('activity-pr-'+i+'-'+p.number,'View PR',false,t,(_,cx)=>{
            const now=this.activityCurrent(),fresh=activityContext(e,this.snapshot,this.githubSnapshot,Boolean(now.Linear),Boolean(now.GitHub));
            if(fresh.pulls.some(x=>x.number===p.number)){this.project=fresh.issue.project;this.showPRs(null,cx,p.number);}
          }))));
      // Details are explicit, never a large expanded card for every observation.
      rows.push(v_flex().id('activity-event-'+i).w_full().min_w(0).flex_none().rounded(4)
        .border(1).border_color(expanded?t.accent:t.border).bg(t.surface).px(8).py(5).gap(4)
        .child(row)
        .children(!wide?[v_flex().min_w(0).gap(3)
          .children(title?[text(contextLabel+' · '+title,t.muted,11).truncate()]:[])
          .child(actions.flex_wrap())]:[])
        .children(expanded?[detail()]:[]));
    });
    return v_flex().id('ops-activity-panel').flex_1().min_h(0).gap(4)
      .child(toolbarRow('ops-activity-filters',controls))
      .children(!wide&&this.historyReady?[toolbarRow('ops-history-controls',h_flex().gap(5).items_center().children(retention()))]:[])
      .child(text(note,t.muted,10).whitespace_normal().flex_none())
      .children(this.historyError?[text(this.historyError,t.blocked,11).whitespace_normal().flex_none()]:[])
      .children(paged.pageCount>1?[toolbarRow('ops-activity-pages',h_flex().gap(5).items_center()
        .child(text(`Page ${paged.page+1} of ${paged.pageCount}`,t.muted,10).flex_none())
        .children(paged.page>0?[button('activity-prev','Previous',false,t,(_,cx)=>{this.activityPage--;this.activityExpanded=null;cx.notify();})]:[])
        .children(paged.page+1<paged.pageCount?[button('activity-next','Next',false,t,(_,cx)=>{this.activityPage++;this.activityExpanded=null;cx.notify();})]:[]))]:[])
      .child(v_flex().id('ops-activity-scroll').flex_1().min_h(0).overflow_y_scrollbar().gap(3)
        .children(rows.length?rows:[text('No observed changes in this view yet.',t.muted,11).p(6)]));
  }
  health(now=Date.now()){
    const describe=(source,configured,snapshot,worker,error,statusError)=>{
      const h=syncHealth(source,{snapshot,worker,cacheError:Boolean(error),statusError,requested:this.pending?.targets?.includes(source.toLowerCase()),now});
      if(!configured&&!error)return {...h,label:'Not configured',tone:'backlog',detail:'Choose a scope in Integrations.'};
      if(snapshot&&!worker&&!error&&!statusError&&snapshot.source!=='demo')return {...h,label:'Manual snapshot',tone:'review',detail:'Cached snapshot. Start foreground sync to establish current status.'};
      if(!snapshot&&!worker&&!error&&!statusError)return {...h,label:'Awaiting snapshot',tone:'review',detail:'Run a read-only sync in a terminal.'};
      return h;
    };
    return [describe('Linear',this.config,this.snapshot,this.worker,this.error,this.workerStatusError),
      describe('GitHub',this.config?.github,this.githubSnapshot,this.githubWorker,this.githubError,this.githubStatusError)];
  }
  healthPanel(t,dark,health){
    const line=(label,value)=>v_flex().min_w(0).gap(2)
      .child(text(label,t.muted,10)).child(text(value,t.foreground,11).whitespace_normal());
    const wide=this.width>=900;
    const card=h=>{
      const color=tone(h.tone,dark);
      const facts=[['Worker',h.worker],['Cache',h.cache],['Last heartbeat',h.heartbeat],['Last worker success',h.lastSuccess],['Snapshot time',h.cacheTime],
        ['Cached records',h.records===null?'Unknown':String(h.records)]];
      const pairs=[];
      for(let i=0;i<facts.length;i+=2){
        pairs.push(h_flex().gap(10).children(facts.slice(i,i+2).map(([label,value])=>div().flex_1().min_w(0).child(line(label,value)))));
      }
      const box=v_flex().id(`sync-health-${h.source.toLowerCase()}`);
      return (wide?box.flex_1():box.w_full().flex_none()).min_w(0).gap(7).p(9).rounded(6).border(1).border_color(t.border).bg(t.surface)
        .child(h_flex().items_center().gap(6).child(dot(color.ink)).child(text(h.source,t.foreground,14)).child(div().flex_1()).child(badge(h.label,color)))
        .child(text(h.detail,color.ink,11).whitespace_normal())
        .child(text(`Cache freshness limit: ${h.freshnessLimit}`,t.muted,10)).children(pairs);
    };
    const layout=wide?h_flex().gap(8):v_flex().gap(8);
    return v_flex().id('ops-health').flex_1().min_h(0).gap(7).overflow_y_scrollbar()
      .child(text('Sync health',t.foreground,14).flex_none())
      .child(text('Local status and cache evidence only. Start foreground sync from a terminal.',t.muted,11).whitespace_normal())
      .children(this.requestError?[text(this.requestError,tone('review',dark).ink,11).whitespace_normal()]:[])
      .child(layout.flex_none().children(health.map(card)));
  }
  requestSync(cx){
    if(checking()||this.pending||this.loading||this.setupSaving)return;
    const config=this.config,raw=this.activeRaw;
    const targets=[['linear',this.worker],['github',this.githubWorker]].filter(([,w])=>workerOnline(w)).map(([name])=>name);
    if(!config||!targets.length){this.refresh(cx);return;}
    this.requestError='';
    const started=Date.now(),id=`${started}-${Math.random().toString(36).slice(2,12)}`;
    this.pending={id,started,targets};cx.notify();
    cx.spawn(async cx=>{
      const dir=`${appHome()}/data/engineering-ops`,path=`${dir}/portable-sync-request.json`;
      try{
        const expected=await readTextFile(path);
        if(await readTextFile(`${dir}/integration-config.json`)!==raw||!sameScope(config,this.config))throw new Error('Scope changed');
        await writeTextFile(path,JSON.stringify({version:1,scope:config,id,createdAt:new Date(started).toISOString()}),expected);
      }catch(_){this.pending=null;this.requestError='Unable to request sync. Try again.';}
      // The regular timer reads worker acknowledgements. Do not launch a nested refresh.
      cx.notify();
    });
  }
  openIntegrations(cx){
    if(this.setupLoading||this.setupSaving) return;
    this.mode='integrations';this.integrationError='';this.integrationNote='';this.setupLoading=true;
    this.catalog=null;this.githubCatalog=null;this.githubCatalogRaw=null;this.draftGithub=undefined;this.draftTeam=null;this.draftProjects=[];cx.notify();
    cx.spawn(async cx=>{
      const dir=`${appHome()}/data/engineering-ops`;
      try{
        this.catalogRaw=await readTextFile(`${dir}/linear-catalog.json`);
        this.configRaw=await readTextFile(`${dir}/integration-config.json`);
        this.catalog=parseLinearCatalog(this.catalogRaw);
        try {
          this.githubCatalogRaw=await readTextFile(`${dir}/github-catalog.json`);
          this.githubCatalog=parseGithubCatalog(this.githubCatalogRaw);
        }catch(_){this.githubCatalog=null;}
        const prior=parseIntegrationConfig(this.configRaw);this.setupPrevious=prior;
        const team=this.catalog?.teams.find(t=>t.key===prior?.linear.team);
        if(team){
          this.draftTeam=team.key;
          this.draftProjects=team.projects.filter(p=>prior.linear.projects.includes(p));
        }
      }catch(_){this.catalog=null;this.integrationError='Cannot read setup data. Review the local catalog or configuration.';}
      this.setupLoading=false;cx.notify();
    });
  }
  saveIntegrations(cx){
    if(checking()||this.setupSaving||this.setupLoading||this.historyBusy) return;
    if(this.pending){this.integrationError='Wait for the current refresh before saving.';cx.notify();return;}
    this.setupSaving=true;
    // Local cache reads need not block an explicit save. Invalidate any
    // in-flight read; the compare-and-write checks below still protect setup.
    ++this.refreshEpoch;this.loading=false;
    this.integrationError='';this.integrationNote='';cx.notify();
    // The click context expires at the end of the synchronous event. Use
    // the task context for all asynchronous work and notifications.
    try{
      return cx.spawn(async cx=>{
        try{
          const dir=`${appHome()}/data/engineering-ops`,path=`${dir}/integration-config.json`;
          // Require the same reviewed catalog and config, including missing-file state.
          const current=await readTextFile(path);
          const catalog=await readTextFile(`${dir}/linear-catalog.json`);
          if(current!==this.configRaw||catalog!==this.catalogRaw) throw new Error('Setup changed');
          let next=selectedConfig(parseLinearCatalog(catalog),this.draftTeam,this.draftProjects,parseIntegrationConfig(current));
          if(this.draftGithub===null)next=withGithubMapping(next,null,null);
          else if(this.draftGithub!==undefined){
            const ghCatalog=await readTextFile(`${dir}/github-catalog.json`);
            if(ghCatalog!==this.githubCatalogRaw)throw new Error('GitHub catalog changed');
            next=withGithubMapping(next,parseGithubCatalog(ghCatalog),this.draftGithub);
          }
          const payload=JSON.stringify(next);
          const oldConfig=parseIntegrationConfig(current);
          if(oldConfig&&!sameScope(oldConfig,next)){
            const saved=await readTextFile(this.historyPath());
            if(saved!=null&&saved!==HISTORY_OFF){
              // Clear only a recognized history envelope, using the native
              // compare-and-write contract, before changing its scope.
              readHistory(saved,oldConfig);
              await writeTextFile(this.historyPath(),HISTORY_OFF,saved);
              if(await readTextFile(this.historyPath())!==HISTORY_OFF)throw new Error('History clear not confirmed');
              this.timeline.reset();this.historyScope=null;this.historyReady=false;this.historyDays=0;this.historySavedCount=0;
            }
          }
          await writeTextFile(path,payload,current);
          if(await readTextFile(path)!==payload) throw new Error('Save not confirmed');
          this.timeline.reset();this.historyScope=null;this.historyDays=0;this.historyReady=false;this.historySavedCount=0;this.timeline.limit=80;this.configRaw=payload;this.config=next;this.setupPrevious=next;this.draftGithub=undefined;
          this.snapshot=null;this.githubSnapshot=null;this.worker=null;this.githubWorker=null;this.pending=null;
          this.project='All';this.prTicket=null;this.prNumber=null;this.prFilter='all';
          this.integrationNote='Preferences saved. Refresh the portable snapshot to load these projects.';
        }catch(_){this.integrationError='Preferences not confirmed. Reopen Integrations and check the selection.';}
        this.setupSaving=false;cx.notify();
      });
    }catch(_){
      this.setupSaving=false;this.integrationError='Unable to start preference save. Try again.';cx.notify();
    }
    // The periodic refresh uses its own live timer context.
  }
  integrationsPanel(t,dark){
    const team=this.catalog?.teams.find(x=>x.key===this.draftTeam);
    const recent=catalogCurrent(this.catalog);
    const ready=recent&&!this.setupLoading&&!this.setupSaving;
    const canSave=ready&&team&&this.draftProjects.length>0&&this.draftProjects.length<=20;
    const old=this.setupPrevious;
    const disables=old?.github&&(old.linear.team!==this.draftTeam||!this.draftProjects.includes(old.github.project));
    const wide=this.width>=900;
    const section=v_flex().id('ops-integrations-panel').flex_1().min_h(0).gap(6);
    const messages=()=>{
      const list=[];
      if(this.integrationError)list.push(text(this.integrationError,t.blocked,11).whitespace_normal().flex_none());
      if(this.integrationNote)list.push(text(this.integrationNote,t.foreground,11).whitespace_normal().flex_none());
      return list;
    };
    if(this.setupLoading)return section.child(text('Loading local catalog…',t.muted,11).flex_none());
    if(!this.catalog)return section.children(messages()).child(text('No team/project catalog. Prepare a demo or discovered catalog with the read-only setup command.',t.muted,11).whitespace_normal().flex_none());
    const selected=tone('working',dark);
    const card=(id,title,tag,tagTone)=>{
      const panel=v_flex().id(id);
      return (wide?panel.flex_1():panel.w_full().flex_none()).min_w(0).gap(7).p(10).rounded(7)
        .border(1).border_color(t.border).bg(t.surface)
        .child(h_flex().gap(5).items_center().flex_none()
          .child(div().text_size(14).font_semibold().text_color(t.foreground).child(title)).child(div().flex_1())
          .child(badge(tag,tone(tagTone,dark))));
    };
    // Preserve long catalog labels without allowing a single choice to widen
    // the panel. Two choices share a row only when the board has enough width.
    const choice=(id,label,chosen,multiple,onClick)=>h_flex().id(id).min_w(0).gap(6).items_center().p(5).rounded(5).border(1)
      .border_color(chosen?selected.ink:t.border).bg(chosen?selected.wash:t.chrome).cursor_pointer()
      .hover(s=>s.bg(chosen?selected.fill:t.raised)).on_click(onClick)
      .child(text(multiple?(chosen?'☑':'☐'):(chosen?'●':'○'),chosen?selected.ink:t.muted,12).flex_none())
      .child(text(label,chosen?t.foreground:t.muted,11).flex_1().min_w(0).whitespace_normal());
    const choices=(id,items,twoColumns)=>{
      const list=v_flex().id(id).w_full().min_w(0).gap(4).flex_none();
      for(let i=0;i<items.length;i+=twoColumns?2:1){
        const row=h_flex().gap(5).flex_none().items_center();
        for(const item of items.slice(i,i+(twoColumns?2:1)))row.child(item.flex_1());
        if(twoColumns&&i===items.length-1)row.child(div().flex_1());
        list.child(row);
      }
      return list;
    };
    const catalogTag=!recent?'Catalog expired':this.catalog.source==='demo'?'Demo':'Discovered';
    const linear=card('ops-linear-setup','Linear',catalogTag,!recent?'review':'backlog')
      .children(!recent?[text('Refresh discovery before saving.',tone('review',dark).ink,11).whitespace_normal().flex_none()]:[])
      .child(text('Team (select one)',t.foreground,11).flex_none())
      .child(choices('ops-team-choices',this.catalog.teams.map((item,idx)=>choice(
        `ops-choose-team-${idx}`,`${item.name} (${item.key})`,this.draftTeam===item.key,false,(_,cx)=>{
          if(!ready||this.draftTeam===item.key)return;this.draftTeam=item.key;this.draftProjects=[];this.draftGithub=undefined;this.integrationNote='';cx.notify();
        })),this.width>=1200));
    if(team){
      linear.child(h_flex().items_center().gap(5).flex_none()
        .child(text(`Projects (${this.draftProjects.length} selected)`,t.foreground,11))
        .child(div().flex_1()).child(text('Up to 20',t.muted,10)))
        .child(choices('ops-project-choices',team.projects.map((name,idx)=>{
          const chosen=this.draftProjects.includes(name);
          return choice(`ops-choose-project-${idx}`,name,chosen,true,(_,cx)=>{
            if(!ready)return;
            if(chosen){this.draftProjects=this.draftProjects.filter(p=>p!==name);if(this.draftGithub===name)this.draftGithub=undefined;}
            else if(this.draftProjects.length<20)this.draftProjects=[...this.draftProjects,name];
            this.integrationNote='';cx.notify();
          });
        }),this.width>=1200))
        .children(team.excluded?[text(`${team.excluded} unsupported or ambiguous project names omitted.`,t.muted,10).whitespace_normal().flex_none()]:[])
        .children(!team.projects.length?[text('No selectable projects for this team.',t.muted,11).flex_none()]:[]);
    }else linear.child(text('Select a team to see its projects.',t.muted,11).whitespace_normal().flex_none());
    const priorMapping=this.draftGithub===undefined&&!disables?old?.github:null;
    const ghRecent=catalogCurrent(this.githubCatalog);
    const mapping=priorMapping||(this.draftGithub?{repository:this.githubCatalog.repository,project:this.draftGithub}:null);
    const github=card('ops-github-setup','GitHub (optional)',mapping?'Mapped':'Not mapped',mapping?'working':'backlog')
      .child(text('Repository',t.muted,10).flex_none())
      .child(text((ghRecent?this.githubCatalog?.repository:mapping?.repository)||this.githubCatalog?.repository||'No repository discovered',t.foreground,12).whitespace_normal().flex_none());
    if(mapping&&(!ghRecent||mapping.repository!==this.githubCatalog.repository)){
      github.child(text(`Current mapping: ${mapping.repository} → ${mapping.project}`,t.foreground,11).whitespace_normal().flex_none());
    }
    if(!ghRecent)github.child(text('Discover a repository to enable mapping.',t.muted,11).whitespace_normal().flex_none());
    else github.child(text('Link to one selected Linear project',t.foreground,11).flex_none());
    const githubChoices=[choice('ops-github-disable','No GitHub repository',!mapping,false,(_,cx)=>{
      if(ready){this.draftGithub=null;this.integrationNote='';cx.notify();}
    })];
    if(ghRecent)githubChoices.push(...this.draftProjects.map((project,idx)=>choice(`ops-map-github-${idx}`,
      project,mapping?.repository===this.githubCatalog.repository&&mapping?.project===project,false,(_,cx)=>{
        if(ready){this.draftGithub=project;this.integrationNote='';cx.notify();}
      })));
    github.child(choices('ops-github-choices',githubChoices,false));
    if(disables&&this.draftGithub===undefined)github.child(text('Saving this selection disables the previous GitHub mapping.',t.blocked,11).whitespace_normal().flex_none());
    const cards=(wide?h_flex():v_flex()).id('ops-integration-cards').w_full().min_w(0).flex_none().gap(10)
      .child(linear).child(github);
    // Keep the action bar outside the scrollable area so even large catalogs
    // do not push the save action below the viewport.
    section.child(v_flex().id('ops-integration-scroll').flex_1().min_h(0).overflow_y_scrollbar()
      .child(cards));
    const footer=v_flex().id('ops-integration-footer').w_full().flex_none().gap(4).p(6).rounded(5).bg(t.surface)
      .children(messages());
    const actions=(wide?h_flex().items_center():v_flex()).gap(6).flex_none();
    const help=text('Local preferences only. Restart any running sync after changing scope.',t.muted,10).whitespace_normal().min_w(0);
    actions.child(wide?help.flex_1():help.flex_none());
    actions.children(canSave?[button('ops-save-integrations','Save preferences',true,t,(_,cx)=>this.saveIntegrations(cx))]:
      [text(this.setupSaving?'Saving…':'Choose one team and 1 to 20 projects to save.',t.muted,11).whitespace_normal().flex_none()]);
    return section.child(footer.child(actions));
  }
  showPRs(ticket,cx,number=null){
    this.mode='prs';this.prTicket=ticket;this.prNumber=number;this.prFilter='all';cx.notify();
  }
  // Use the native layout action; never edit saved layout files or hide the
  // agent switcher. The existing divider remains draggable.
  async resizeSplit(preset,cx){
    this.layoutError='';
    try{
      if(checking()||!commands().some(c=>c.name==='layout.resize')) throw new Error('Resize unavailable');
      await run('layout.resize',{id:'ops-board',weight:preset.board});
      await run('layout.resize',{id:'ops-work',weight:preset.terminal});
    } catch (_) {this.layoutError='Use the divider to resize your panels.';}
    cx.notify();
  }
  prLink(p,t){
    const repository=this.config?.github?.repository;
    if(!repository||this.githubSnapshot?.source==='demo')return text(`#${p.number}`,t.muted,11);
    const url=`https://github.com/${repository}/pull/${p.number}`;
    const Link=base.Link||kit.Link;
    if(Link?.new){
      const link=Link.new(`pr-link-${p.number}`);
      if(typeof link.href==='function') return link.href(url).text_size(11).child(`#${p.number} ↗`);
    }
    // Keep the proven Markdown link for older native runtimes.
    const TextView=base.TextView||kit.TextView;
    const md=TextView?.markdown?TextView.markdown(`github-pr-link-${p.number}`,`[#${p.number}](${url})`):null;
    return md?.raw_html?md.raw_html(false):text(`#${p.number}`,t.accent,11);
  }
  prPanel(t,dark,stale){
    if(!this.config?.github)return v_flex().flex_1().p(8).child(text('No GitHub repository configured. Choose one in Integrations.',t.muted,12));
    const all=visiblePRs(this.githubSnapshot,this.project).filter(p=>(!this.prTicket||p.ticketKey===this.prTicket)&&(!this.prNumber||p.number===this.prNumber));
    const counts=prCounts(all,stale);
    const prs=filterPRs(all,this.prFilter,stale);
    const matched=new Set((this.snapshot?.source==='linear'?this.snapshot.issues:[]).filter(i=>i.project===this.githubSnapshot?.project).map(i=>i.identifier));
    const reviewLabels={APPROVED:'Approved',CHANGES_REQUESTED:'Changes requested',REVIEW_REQUIRED:'Review required',UNKNOWN:'Unknown'};
    const wide=this.width>=1000;
    const col=(w,child)=>div().w(w).min_w(0).flex_none().child(child);
    const cell=(w,label)=>col(w,text(label,t.muted,10).truncate());
    let panel=v_flex().flex_1().min_h(0).gap(5)
      .child(toolbarRow('ops-pr-meta',h_flex().gap(7).items_center().child(text(this.config.github.repository,t.foreground,11).flex_none()).child(text('Last 7d + open',t.muted,10).flex_none())
        .child(div().flex_1()).children(this.prTicket||this.prNumber?[button('all-prs',`Clear ${this.prTicket||'#'+this.prNumber}`,false,t,(_,cx)=>{this.prTicket=null;this.prNumber=null;this.prFilter='all';cx.notify();})]:[])))
      .child(toolbarRow('ops-pr-filters',h_flex().items_center().gap(4).children(PR_FILTERS.map(f=>button(`pr-filter-${f.key}`,counts[f.key]===null?f.label:`${f.label} (${counts[f.key]})`,this.prFilter===f.key,t,(_,cx)=>{this.prFilter=f.key;cx.notify();})))))
      .child(text(stale?'Cached or unavailable data. Verify in GitHub.':'CI reflects reported head-commit checks, not merge approval.',t.muted,10).flex_none());
    if(wide) panel=panel.child(h_flex().px(8).h(20).items_center().gap(8).flex_none()
      .child(cell(86,'PR')).child(cell(82,'Ticket')).child(div().flex_1().min_w(0).child(text('Title',t.muted,10)))
      .child(cell(90,'State')).child(cell(105,'CI')).child(cell(122,'Review')).child(cell(120,'Conflicts')).child(cell(64,'Head')));
    const empty=this.project!=='All'&&this.project!==this.config?.github?.project?'GitHub is not configured for this project.':!this.githubSnapshot?'GitHub PR data not available yet.':stale&&prFilterNeedsLive(this.prFilter)?'Refresh GitHub to use this filter.':'No PRs in this view.';
    const row=p=>{
        const ci=checkBadge(p,stale);
        const state=p.state==='OPEN'?(p.draft?'Draft':'Open'):p.state==='MERGED'?'Merged':'Closed';
        const stateTone=stale?'backlog':p.state==='MERGED'?'done':p.state==='OPEN'?'working':'backlog';
        const link=this.prLink(p,t);
        const hasTicket=matched.has(p.ticketKey);
        const title=(!hasTicket&&p.ticketKey?`[${p.ticketKey}] `:'')+p.title;
        const stateBadge=badge(stale?`${state} cached`:state,tone(stateTone,dark));
        const ciBadge=badge(ci.label,tone(ci.tone,dark));
        const review=p.state==='OPEN'?badge(stale?'Cached':reviewLabels[p.review],tone(stale?'backlog':p.review==='CHANGES_REQUESTED'?'blocked':p.review==='APPROVED'?'done':p.review==='REVIEW_REQUIRED'?'review':'backlog',dark)):text('n/a',t.dim,10);
        const conflict=p.state==='OPEN'?badge(stale?'Cached':p.mergeable==='CONFLICTING'?'Conflict':p.mergeable==='MERGEABLE'?'None reported':'Unknown',tone(!stale&&p.mergeable==='CONFLICTING'?'blocked':'backlog',dark)):text('n/a',t.dim,10);
        const ticket=text(hasTicket?p.ticketKey:'Unlinked',hasTicket?t.accent:t.muted,11).truncate();
        if(wide) return h_flex().id(`github-pr-${p.number}`).min_h(33).px(8).gap(8).items_center().rounded(5).border(1).border_color(t.border).bg(t.surface).flex_none()
          .child(col(86,link)).child(col(82,ticket)).child(div().flex_1().min_w(0).child(text(title,t.foreground,11).truncate()))
          .child(col(90,stateBadge)).child(col(105,ciBadge)).child(col(122,review)).child(col(120,conflict)).child(col(64,text(p.headSha.slice(0,8),t.muted,10)));
        return v_flex().id(`github-pr-${p.number}`).gap(4).p(7).rounded(5).border(1).border_color(t.border).bg(t.surface).flex_none().min_w(0)
          .child(h_flex().gap(6).items_center().flex_wrap().child(link).child(ticket).child(stateBadge).child(ciBadge).child(div().flex_1()).child(text(p.headSha.slice(0,8),t.muted,10)))
          .child(text(title,t.foreground,11).w_full().min_w(0).whitespace_normal())
          .children(p.state==='OPEN'?[h_flex().gap(4).flex_wrap().items_center().child(text('Review',t.muted,10)).child(review).child(text('Conflicts',t.muted,10)).child(conflict)]:[]);
    };
    const grouped=this.prFilter==='all'&&!this.prNumber;
    const rows=grouped?[
      {label:'Open PRs',items:prs.filter(p=>p.state==='OPEN')},
      {label:'Merged or closed · 7d',items:prs.filter(p=>p.state!=='OPEN')}
    ].flatMap(g=>g.items.length?[text(g.label,t.muted,10).px(8),...g.items.map(row)]:[]):prs.map(row);
    return panel.child(v_flex().id('ops-pr-scroll').flex_1().min_h(0).overflow_y_scrollbar().gap(3)
      .children(rows.length?rows:[text(empty,t.muted,12)]));
  }
  async focus(address){
    if(!address||checking()) return;
    await run('layout.select',{stack:this.stackId,child:'ops-agent'});
    await run('agent.focus',{terminal:address});
  }
  currentAttentionContext(target){
    const list=agents(), terminals=liveTerminalRecords(herdrApi), tracked=trackingState(herdrApi);
    const linearCurrent=Boolean(this.snapshot)&&this.snapshot.source==='linear'&&!freshness(this.snapshot).stale&&!this.error&&workerOnline(this.worker)&&this.worker?.phase==='idle';
    const githubCurrent=Boolean(this.config?.github&&this.githubSnapshot?.repository===this.config.github.repository&&this.githubSnapshot?.project===this.config.github.project&&(this.project==='All'||this.project===this.config.github.project))&&!githubFreshness(this.githubSnapshot,this.githubWorker,this.githubError).stale;
    return attentionAgentContext(target,list,panes(),tracked.state,terminals,this.snapshot,this.githubSnapshot,{linearCurrent,githubCurrent,project:this.project});
  }
  selectAttention(target,cx){
    this.attentionSelection=this.currentAttentionContext(target)?target:null;
    this.attentionNotice=this.attentionSelection?'':'That request is no longer current. Review the current Attention list.';
    cx.notify();
  }
  async openAttentionTerminal(target,cx){
    const current=()=>resolveAttentionAgent(target,agents(),liveTerminalRecords(herdrApi));
    const unavailable=()=>{this.attentionSelection=null;this.attentionNotice='Agent or request changed. Review the current Attention list.';cx.notify();};
    if(checking()||!current())return unavailable();
    try{
      await run('layout.select',{stack:this.stackId,child:'ops-agent'});
      // Native layout selection is asynchronous; verify the same identity
      // and optional turn again immediately before focusing.
      const a=current();
      if(!a)return unavailable();
      await run('agent.focus',{terminal:a.address});
    }catch(_){this.attentionNotice='Could not focus the terminal. Open the agent in Herdr.';cx.notify();}
  }
  attentionDetail(detail,t,dark,cx){
    const c=agentTone(detail.status,dark), issue=detail.issue;
    const card=v_flex().id('ops-attention-detail').w_full().min_w(0).flex_none().gap(7).p(12).rounded(7).bg(t.surface).border(1).border_color(t.border)
      .child(h_flex().items_center().gap(7).child(dot(c.ink)).child(text(detail.name,t.foreground,16).whitespace_normal()).child(div().flex_1()).child(badge(detail.status,c)))
      .child(text(detail.program,t.muted,11))
      .children([detail.signal,detail.decision].filter(Boolean).map(signal=>v_flex().gap(3)
        .child(h_flex().child(badge(signal.label,tone(signal.tone,dark))))
        .child(text(signal.detail,t.foreground,12).whitespace_normal())))
      .child(text('Ticket context',t.foreground,12))
      .children(detail.ticket?[h_flex().gap(5).items_center().flex_wrap()
          .child(detail.linearCurrent?this.ticketLink(detail.ticket,'attention-ticket-link',t):text(detail.ticket,t.muted,12))
          .child(badge(detail.assignmentSource==='reported'?'Agent-reported':'Owner-assigned',tone('queue',dark)))
          .children(issue?[badge((detail.linearCurrent?'':'Cached: ')+issue.status,tone(laneFor(issue)||'backlog',dark))]:[badge('Not in selected snapshot',tone('backlog',dark))]),
        ...(issue?[text(issue.title,t.foreground,12).whitespace_normal(),text(issue.project,t.muted,11)]:[])]
        :[text(detail.assignmentSource==='reported'?'No current ticket reported by agent':'No explicit assignment recorded',t.muted,11)])
      .child(h_flex().gap(6).flex_wrap().items_center()
        .child(button('attention-detail-open-terminal','Open terminal',false,t,(_,context)=>this.openAttentionTerminal(detail.target,context)))
        .child(text('Review or respond in the existing Herdr terminal.',t.muted,11).whitespace_normal()));
    return v_flex().id('ops-attention-detail-scroll').flex_1().min_h(0).overflow_y_scrollbar().gap(8)
      .child(h_flex().gap(7).items_center().flex_none()
        .child(button('attention-back','Back to Attention',false,t,(_,context)=>{this.attentionSelection=null;this.attentionNotice='';context.notify();}))
        .child(text('Attention details',t.foreground,13)))
      .children(this.attentionNotice?[text(this.attentionNotice,t.blocked,11).whitespace_normal()]:[])
      .child(card)
      .children(detail.related.length?[text('Related open pull requests',t.foreground,12),
        ...detail.related.map(p=>{
          const ci=checkBadge(p);
          return h_flex().id(`attention-related-pr-${p.number}`).gap(7).p(8).items_center().flex_wrap().rounded(5).bg(t.surface).border(1).border_color(t.border)
            .child(text(`#${p.number} · ${p.title}`,t.foreground,12).whitespace_normal())
            .child(badge(ci.label,tone(ci.tone,dark)))
            .child(button(`attention-related-open-${p.number}`,'View PR',false,t,(_,context)=>{
              const latest=this.currentAttentionContext(detail.target);
              if(latest?.related.some(x=>x.number===p.number&&x.headSha===p.headSha))this.showPRs(null,context,p.number);
              else{this.attentionNotice='PR context changed or is unavailable.';context.notify();}
            }));
        })]:[text('No verified related open PRs. Current Linear and GitHub context are required.',t.muted,11).whitespace_normal()]);
  }
  card(i, matches, t, dark, names, relatedPRs, githubStale){
    const aList=matches.get(i.identifier)||[];
    const status=aList.length===0?'No assigned agent':aList.length>1?`${aList.length} assigned agents`:`${names.get(aList[0].address)?.displayName||aList[0].program?.name||'Agent'} · ${names.get(aList[0].address)?.needsYou?.label||aList[0].status}`;
    const state=aList.some(a=>a.status==='blocked')?'blocked':aList.some(a=>a.status==='working')?'working':aList.length&&aList.every(a=>a.status==='done')?'done':'idle';
    const c=agentTone(state,dark);
    const decisions=aList.filter(a=>names.get(a.address)?.decision).length;
    const needsCoverage=laneFor(i)==='working'||laneFor(i)==='review';
    const meta=[this.project==='All'?i.project:null,aList.length||needsCoverage?status:null].filter(Boolean).join(' · ');
    let card=v_flex().id(`issue-${i.identifier}`).w_full().min_w(0).gap(3).p(5).rounded(6).border(1).border_color(state==='blocked'?c.ink:decisions?tone('review',dark).ink:t.border).bg(t.surface).flex_none()
      .child(h_flex().gap(6).items_center().child(this.ticketLink(i.identifier,`linear-link-${i.identifier}`,t)).child(div().flex_1()).child(badge(priorityLabel[i.priority]||'No priority',tone(priorityTone[i.priority],dark))))
      .child(div().text_size(12).font_semibold().text_color(t.foreground).w_full().min_w(0).whitespace_normal().child(i.title))
      .children(meta?[h_flex().gap(4).items_center().min_w(0).children(aList.length||needsCoverage?[dot(aList.length?c.ink:t.idle)]:[]).child(text(meta,aList.length?c.ink:t.muted,10).truncate())]:[]);
    if(i.statusType==='completed'&&aList.some(a=>isActiveAgent(names.get(a.address))))card=card.child(badge('Agent active on completed ticket',tone('review',dark)));
    const approvals=aList.filter(a=>names.get(a.address)?.needsYou?.approval).length;
    if(approvals||decisions) card=card.child(h_flex().items_center().gap(4).flex_wrap()
      .children(approvals?[badge(approvals===1?'Approval requested':`${approvals} approvals requested`,tone('blocked',dark))]:[])
      .children(decisions?[badge(decisions===1?'Decision needed':`${decisions} decisions needed`,tone('review',dark))]:[]));
    const prs=relatedPRs(i);
    if(prs.length){
      const ci=prCardBadge(prs,githubStale);
      const prLabel=`#${prs[0].number}${prs.length>1?` +${prs.length-1}`:''}`;
      card=card.child(h_flex().gap(4).items_center().min_w(0)
        .child(button(`pr-card-${i.identifier}`,prLabel,false,t,(_,cx)=>this.showPRs(i.identifier,cx)))
        .child(badge(ci.label,tone(ci.tone,dark))));
    }
    for(const a of aList) card=card.child(button(`focus-${i.identifier}-${a.address}`,`Open ${names.get(a.address)?.displayName||a.program?.name||'agent'}`,false,t,()=>this.focus(a.address)));
    return card;
  }
  laneColumn(lane, page, matches,t,dark,names,linearCurrent,relatedPRs,githubStale,cx){
    const list=page.items;
    const c=tone(lane.key,dark);
    const cachedReview=lane.key==='review'&&!linearCurrent;
    return v_flex().id(`lane-column-${lane.key}`).min_w(0).flex_1().h_full().gap(5).rounded(7).bg(c.wash).p(5)
      .child(h_flex().h(30).flex_none().px(7).rounded(5).bg(c.fill).items_center().gap(7).child(dot(c.ink)).child(div().text_size(12).font_semibold().text_color(c.ink).child(lane.label)).child(div().flex_1()).child(text(cachedReview?`${page.total} cached`:page.total,c.ink,12)))
       .children(page.pageCount>1?[h_flex().gap(4).items_center().flex_none()
        .child(text(`${page.page+1}/${page.pageCount}`,c.ink,10))
        .child(div().flex_1())
        .children(page.page>0?[button(`lane-prev-${lane.key}`,'Prev',false,t,(_,context)=>{this.lanePages.set(lane.key,page.page-1);context.notify();})]:[])
        .children(page.page+1<page.pageCount?[button(`lane-next-${lane.key}`,'Next',false,t,(_,context)=>{this.lanePages.set(lane.key,page.page+1);context.notify();})]:[])]:[])
      .child(v_flex().id(`scroll-${lane.key}`).flex_1().min_h(0).overflow_y_scrollbar().gap(5)
        .children(list.length?list.map(i=>this.card(i,matches,t,dark,names,relatedPRs,githubStale)):[text(cachedReview?'No cached tickets':'No tickets',t.muted,11)]));
  }
  reportPanel(t,dark,roster,linearCurrent,githubCurrent,cx){
    const report=engineeringReport({config:this.config,board:this.snapshot,github:this.githubSnapshot,
      linearCurrent:linearCurrent&&!this.workerStatusError,githubCurrent:githubCurrent&&!this.githubStatusError,
      coreCurrent:Array.isArray(roster),roster,events:this.timeline.scope===JSON.stringify(this.config)?this.timeline.events:[],
      project:this.project,period:this.reportPeriod});
    const digest=this.mode==='digest';
    const period=this.reportPeriod==='today'?'Today':'Last 7 days';
    // Width is the native view width, not the screen resolution.
    const usable=Math.max(180,this.width-48);
    const wide=usable>=1000;
    const leftWidth=Math.floor(usable*.38);
    const normalColumns=usable>=400?2:1;
    const attentionColumns=wide?(usable>=1480?5:3):normalColumns;
    const pair=(id,left,right,weighted=false)=>wide
      ?h_flex().id(id).w_full().items_start().gap(7).flex_none()
        .child(weighted?left.w(leftWidth).flex_none():left.flex_1()).child(right.flex_1())
      :v_flex().w_full().gap(6).flex_none().child(left.w_full()).child(right.w_full());
    const metric=(label,value,kind,health)=>{const active=value!==null&&value>0,c=tone(kind,dark);
      return v_flex().min_w(0).min_h(52).flex_1().gap(2).p(6).rounded(5).bg(active?c.wash:t.raised)
        .child(h_flex().items_center().gap(5).children(active?[dot(c.ink)]:[])
          .child(text(value===null?health:String(value),value===null?t.muted:active?c.ink:t.foreground,value===null?11:20).font_semibold().whitespace_normal()))
        .child(text(label,t.muted,11).whitespace_normal());};
    const card=(title,children)=>v_flex().min_w(0).gap(6).p(8).rounded(6).border(1).border_color(t.border).bg(t.surface)
      .child(text(title,t.foreground,14).font_semibold().whitespace_normal()).children(children);
    const tiles=(items,columns=normalColumns)=>{
      // Explicit rows: paired tiles stretch together, and a lone tile takes
      // the remaining full row. Avoid fixed heights that clip wrapped labels.
      const rows=[];
      for(let i=0;i<items.length;i+=columns)rows.push(h_flex().w_full().items_stretch().gap(6).flex_none()
        .children(items.slice(i,i+columns)));
      return v_flex().w_full().gap(6).children(rows);
    };
    const label=s=>text(s,t.muted,11).font_semibold().whitespace_normal();
    const line=()=>div().w_full().h(1).bg(t.border).flex_none();
    const flow=(lanes,health,i,panelWidth)=>{
      const names={backlog:'Backlog',queue:'Queue',working:'In progress',review:'In review'};
      const max=Math.max(1,...lanes.map(l=>l.count??0));
      const width=Math.max(32,Math.floor(panelWidth-182));
      return v_flex().id('report-flow-'+i).w_full().gap(5).children(lanes.map(l=>{
        const c=tone(l.key,dark);
        const row=h_flex().items_center().gap(6).flex_wrap()
          .child(h_flex().w(105).items_center().gap(5).flex_none().child(dot(c.ink)).child(text(names[l.key],t.foreground,11)));
        if(l.count!==null)row.child(h_flex().w(width).h(7).rounded(3).bg(t.raised).flex_none()
          .children(l.count>0?[div().w(width*l.count/max).h(7).rounded(3).bg(c.ink).flex_none()]:[]));
        return row.child(text(l.count===null?health:l.count,l.count===null?t.muted:t.foreground,12).font_semibold().flex_none());
      }));
    };
    const m=report.summary;
    const dateHealth=h=>h==='Current'?'Unavailable':h;
    const delivery=r=>tiles([metric('Tickets completed',r.completed,'done',dateHealth(r.linear)),metric('PRs merged',r.merged,'done',dateHealth(r.github))],wide?2:normalColumns);
    const currentMetrics=r=>[metric('Open PRs',r.open,'working',r.github),metric('Failing CI now',r.failed,'blocked',r.github),
      metric('PRs needing review / action',r.actionable,'review',r.github),metric('Linked agents working',r.working,'working',r.core),
      metric('Linked agents needing attention',r.attention,'blocked',r.core)];
    const recent=(rows,isPR)=>rows.map((r,i)=>v_flex().gap(4).flex_none()
      .children(i?[line()]:[]).child(h_flex().gap(7).items_center().flex_wrap()
        .child(text(isPR?'#'+r.number:r.identifier,t.accent,11).font_semibold().flex_none())
        .child(text(r.title,t.foreground,11).whitespace_normal().min_w(0).flex_1())));
    const pane=v_flex().id('ops-report').flex_1().min_h(0).overflow_y_scrollbar().gap(7)
      .child(h_flex().gap(6).items_center().flex_wrap().flex_none().child(text(digest?'Daily digest':'Project dashboard',t.foreground,16).font_semibold())
        .child(button('report-today','Today',this.reportPeriod==='today',t,(_,c)=>{this.reportPeriod='today';c.notify();}))
        .child(button('report-week','Last 7 days',this.reportPeriod==='7d',t,(_,c)=>{this.reportPeriod='7d';c.notify();})))
      .child(text('Current scoped snapshots only. '+period+' uses local time; reopened tickets and missing observations are not counted.',t.muted,10).whitespace_normal().flex_none());
    if(!report.groups.length)return pane.child(text('Choose your Linear projects in Integrations.',t.muted,12).flex_none());
    if(digest){
      const delivered=card('Delivery · '+period,[delivery(m),line(),
        h_flex().gap(6).items_center().child(v_flex().gap(2).flex_1().min_w(0)
          .child(text('Observed agent status changes',t.foreground,11).whitespace_normal())
          .child(text('Agent observations are bounded by configured history and do not indicate completed work.',t.muted,10).whitespace_normal()))
          .child(text(report.observed,t.foreground,18).font_semibold().flex_none())]).id('report-delivery-card');
      const attention=card('Current attention',[tiles(currentMetrics(m),attentionColumns)]).id('report-attention-card');
      pane.child(pair('report-summary-row',delivered,attention,true));
      const completed=card('Recently completed tickets',[...(m.completedRows.length?recent(m.completedRows,false):[text(m.completed===null?dateHealth(m.linear):'No completed tickets in this period',t.muted,11)]),
        ...(m.completed!==null&&m.completed>m.completedRows.length?[text('Showing 8 of '+m.completed,t.muted,10)]:[])]).id('report-completed-card');
      const merged=card('Recently merged PRs',[...(m.mergedRows.length?recent(m.mergedRows,true):[text(m.merged===null?dateHealth(m.github):'No merged PRs in this period',t.muted,11)]),
        ...(m.merged!==null&&m.merged>m.mergedRows.length?[text('Showing 8 of '+m.merged,t.muted,10)]:[])]).id('report-merged-card');
      pane.child(pair('report-recents-row',completed,merged));
    }else{
      const pageKey=JSON.stringify([this.config,this.project]);
      if(this.reportPageKey!==pageKey){this.reportPageKey=pageKey;this.reportPage=0;}
      const page=boundedPage(report.groups,this.reportPage,5);this.reportPage=page.page;
      if(page.pageCount>1)pane.child(toolbarRow('report-pages',h_flex().gap(5).items_center()
        .child(button('report-prev','Previous',false,t,(_,c)=>{this.reportPage=Math.max(0,this.reportPage-1);c.notify();}))
        .child(text('Page '+(page.page+1)+' of '+page.pageCount+' · '+page.total+' projects',t.muted,11).flex_none())
        .child(button('report-next','Next',false,t,(_,c)=>{this.reportPage=Math.min(page.pageCount-1,this.reportPage+1);c.notify();}))));
      page.items.forEach((r,i)=>{
        const flowPanel=v_flex().min_w(0).gap(5)
          .child(label('Ticket flow · Now')).child(flow(r.lanes,r.linear,i,wide?leftWidth-16:usable-16));
        const detailPanel=v_flex().min_w(0).gap(5)
          .child(label('Delivery · '+period)).child(delivery(r)).child(line())
          .child(label('Current attention and activity')).child(tiles(currentMetrics(r),attentionColumns));
        pane.child(card(r.name,[
          pair('report-project-main-'+i,flowPanel,detailPanel,true),line(),
          h_flex().gap(5).flex_wrap().child(button('report-board-'+i,'Open board',false,t,(_,c)=>{this.project=r.name;this.mode='board';this.clearSearch(c);c.notify();}))
            .children(r.github!=='Not configured'?[button('report-prs-'+i,'Open PRs',false,t,(_,c)=>{this.project=r.name;this.showPRs(null,c);})]:[])
        ]).w_full().flex_none());
      });
      if(report.unassigned!==null)pane.child(text(report.unassigned+' roster agents without an exact current ticket in selected projects; excluded from project counts.',t.muted,10).whitespace_normal().flex_none());
    }
    return pane;
  }
  selectHelpTopic(topic,cx){
    this.helpTopic=topic;
    this.helpQuery='';
    this.helpSearchInput?.set_value('');
    cx.notify();
  }
  helpPanel(t){
    // Topics and passages are static, offline and deliberately separate from
    // the operational board's search, provider config and current snapshots.
    const cmd=(label,command)=>({label,command});
    const topics=[
      {key:'overview',label:'Overview',title:'Using Engineering Ops',intro:'A desktop workspace for tickets, pull requests and agent activity.',sections:[
        {title:'Board and pull requests',parts:['Board shows Linear tickets by status. PRs shows pull requests, CI and review. Use the project filter to scope your work.']},
        {title:'Attention and agents',parts:['Attention shows current requests and blockers. Open the native agent terminal to respond. The agent roster can link agents to exact current tickets.']},
        {title:'Digest and Projects',parts:['Delivery and current flow for selected projects. Today and Last 7 days affect dated totals, not current work.']},
        {title:'Activity',parts:['Observed agent, ticket and PR transitions. These are not proof of task completion or an audit log.']},
        {title:'About this installation',parts:['Engineering Ops is a standalone Herdr desktop mod. Version '+APP_VERSION+' is the installed mod version, not the Herdr core version.']}
      ]},
      {key:'integrations',label:'Linear & GitHub',title:'Connect Linear and GitHub',intro:'Connect read-only data sources and select the projects to monitor.',sections:[
        {title:'Discover your data sources',parts:[
          'In the desktop repository, use Python 3. Replace /path/to/app-home with your actual Herdr home. Use dedicated read-only credentials at the hidden prompts.',
          cmd('Linear discovery','python3 scripts/portable_linear.py --home /path/to/app-home discover'),
          cmd('GitHub discovery','python3 scripts/portable_github.py --home /path/to/app-home discover --repository owner/repo')]},
        {title:'Choose a team and projects',parts:['Open Integrations, choose a team and projects, optionally map one GitHub repository, then save.'],action:'integrations'},
        {title:'Start and refresh watchers',parts:[
          cmd('Linear watcher','python3 scripts/portable_linear.py --home /path/to/app-home watch'),
          cmd('GitHub watcher','python3 scripts/portable_github.py --home /path/to/app-home watch'),
          'On Windows PowerShell use py instead of python3 and the Windows app-home path. Ctrl+C stops a foreground watcher. Reload asks running workers to refresh. Click a sync status to diagnose cached or unavailable sources.']}
      ]},
      {key:'history',label:'Activity & privacy',title:'Local activity and privacy',intro:'Choose whether to retain reduced activity observations on your computer.',sections:[
        {title:'Enable and clear activity history',parts:['History is off by default. Choose 1d, 7d or 30d in Activity to save up to 500 reduced observations locally. Clear history empties the saved entries; Off / clear also disables retention.'],action:'activity'},
        {title:'What is saved',parts:['The local plaintext history file is data/engineering-ops/activity-history.json under the Herdr app home. It stores reduced scoped observations, not terminal output, prompts or credentials.']},
        {title:'Coverage and limitations',parts:['The desktop view must be running to observe changes. Missed samples cannot be reconstructed. Stale sources show unavailable counts rather than zero.']}
      ]},
      {key:'mobile',label:'Android & bridge',title:'Connect the Android companion',intro:'The separate Android companion and bridge are not included in this desktop release. If you already have compatible companion and bridge software, pair your phone once through an authenticated SSH tunnel.',sections:[
        {title:'Start the desktop bridge',parts:[
          'In the mobile repository in WSL, run as your normal Linux user. Example for Windows-native Herdr (replace YOUR_WINDOWS_USER). Check for an existing bridge before starting another.',
          cmd('Check whether the bridge is running',"pgrep -af 'bridge/(supervise|server)\\.py'"),
          cmd('Start the supervised bridge','bash bridge/run-supervised.sh --home /mnt/c/Users/YOUR_WINDOWS_USER/.config/herdr-app --windows-core --enable-activity-events')]},
        {title:'Configure your SSH forward',parts:['In Termius, forward phone loopback 127.0.0.1:18765 to bridge loopback 127.0.0.1:18765 over authenticated SSH. Do not expose the bridge port to the internet.']},
        {title:'Pair a trusted phone',parts:[
          cmd('Generate a one-time enrollment code','python3 bridge/pairing.py enroll'),
          'In Android Connection settings, enter the local port, remember this phone, and pair once with the one-time code. Keep the code private.',
          cmd('Check trusted device status','python3 bridge/pairing.py status')]},
        {title:'Reconnect and recover',parts:['A trusted phone should reconnect after normal tunnel or bridge restarts. Open Help & setup in Android for optional features, recovery and device revocation. Keep the host awake and the forward active.']}
      ]},
      {key:'support',label:'Troubleshooting',title:'Updates and troubleshooting',intro:'Check connectivity, validate a new layout and report errors safely.',sections:[
        {title:'Validate a desktop update',parts:['Use a reviewed checkout and follow its README. Run both native mod checks in an interactive desktop shell before switching to a separate test layout. Keep the previous layout available.',
          cmd('Board mod','herdr-app check /path/to/staged/mods/engineering-ops'),
          cmd('Agent mod','herdr-app check /path/to/staged/mods/engineering-ops-agents')]},
        {title:'Connection or sync is unavailable',parts:['If a source is not current, check its sync status and foreground worker. If Android cannot connect, check the SSH forward and bridge first. Do not re-enroll just because the tunnel dropped.']},
        {title:'Request support safely',parts:['Report the Engineering Ops version, affected view and sanitized error. Never share enrollment codes, API keys, private terminal content or trust files. See README.md and docs/ in your reviewed checkout for more detail.']}
      ]}
    ];
    const topic=topics.find(x=>x.key===this.helpTopic)||topics[0];
    const query=this.helpQuery.trim().toLowerCase();
    const words=query.split(/\s+/).filter(Boolean);
    const paragraph=s=>text(s,t.foreground,12).min_w(0).whitespace_normal();
    const command=p=>v_flex().w_full().min_w(0).gap(4).flex_none()
      .child(text(p.label,t.muted,11).font_semibold().whitespace_normal())
      .child(div().w_full().min_w(0).p(8).rounded(5).bg(t.raised).text_size(12).text_color(t.foreground).whitespace_normal().child(p.command));
    const line=()=>div().w_full().h(1).bg(t.border).flex_none();
    const section=(part,prefix)=>v_flex().id(prefix).w_full().min_w(0).gap(7).flex_none()
      .child(text(part.title,t.foreground,14).font_semibold().whitespace_normal())
      .children(part.parts.map(p=>typeof p==='string'?paragraph(p):command(p)))
      .children(part.action==='integrations'?[h_flex().child(button(prefix+'-open','Open integrations',false,t,(_,c)=>this.openIntegrations(c)))]
        :part.action==='activity'?[h_flex().child(button(prefix+'-open','Open activity',false,t,(_,c)=>{this.mode='activity';c.notify();}))]:[]);
    const wide=this.width>=760;
    const nav=wide?v_flex().id('help-topic-menu').w(180).h_full().min_h(0).gap(5).overflow_y_scrollbar().flex_none()
      :h_flex().id('help-topic-menu').w_full().items_start().flex_wrap().gap(5).flex_none();
    for(const entry of topics){
      const item=button('help-topic-'+entry.key,entry.label,!query&&topic.key===entry.key,t,(_,c)=>this.selectHelpTopic(entry.key,c)).h(32);
      nav.child(wide?item.w_full():item);
    }
    const search=h_flex().id('help-search-box').h(32).gap(6).items_center().px(7).rounded(5).border(1).border_color(t.border).bg(t.raised).min_w(0);
    if(this.helpSearchInput)search.child(base.Input.new(this.helpSearchInput).id('help-search-input').flex_1().min_w(0).h(26))
      .children(query?[button('help-clear-search','Clear',false,t,(_,c)=>this.selectHelpTopic(topic.key,c))]:[]);
    const header=h_flex().id('help-header').w_full().items_center().flex_wrap().gap(8).flex_none()
      .child(text('Help & About',t.foreground,16).font_semibold())
      .child(text('Engineering Ops v'+APP_VERSION,t.muted,11))
      .child(div().flex_1());
    if(wide&&this.helpSearchInput)header.child(search.w(260).flex_none());
    header.child(button('help-back','Back',false,t,(_,c)=>{this.mode=this.helpReturn||'board';c.notify();}));
    const article=v_flex().id('help-article').w_full().max_w(860).min_w(0).gap(13).p(12).flex_none();
    if(words.length){
      const results=topics.flatMap(entry=>entry.sections.map((part,i)=>({entry,part,i})).filter(({entry,part})=>{
        const corpus=[entry.label,entry.title,part.title,...part.parts.flatMap(p=>typeof p==='string'?[p]:[p.label,p.command])].join(' ').toLowerCase();
        return words.every(word=>corpus.includes(word));
      }));
      article.child(text('Search results',t.foreground,18).font_semibold())
        .child(text(results.length===0?'No matching help sections. Try another term.':results.length+' matching section'+(results.length===1?'':'s'),t.muted,12));
      results.forEach(({entry,part,i},n)=>{
        if(n)article.child(line());
        article.child(h_flex().items_center().gap(6).flex_wrap().child(text(entry.label,t.muted,11).font_semibold())
          .child(div().flex_1()).child(button('help-result-'+entry.key+'-'+i,'Open topic',false,t,(_,c)=>this.selectHelpTopic(entry.key,c))));
        article.child(section(part,'help-match-'+entry.key+'-'+i));
      });
    }else{
      article.child(text(topic.title,t.foreground,18).font_semibold().whitespace_normal()).child(text(topic.intro,t.muted,12).whitespace_normal());
      topic.sections.forEach((part,i)=>{if(i)article.child(line());article.child(section(part,'help-section-'+topic.key+'-'+i));});
    }
    const scroll=v_flex().id('help-scroll-'+(query?'results':topic.key)).flex_1().min_h(0).min_w(0).overflow_y_scrollbar()
      .bg(t.surface).rounded(6).border(1).border_color(t.border).child(article);
    const pane=v_flex().id('ops-help-panel').flex_1().min_h(0).gap(7).child(header);
    if(!wide&&this.helpSearchInput)pane.child(search.w_full().flex_none());
    if(wide)pane.child(h_flex().id('help-columns').w_full().items_stretch().gap(8).flex_1().min_h(0).child(nav).child(scroll));
    else pane.child(nav).child(scroll.w_full());
    return pane;
  }
  render(cx){
    const t=theme(); const dark=settings().dark; const list=agents(); const paneList=panes(); const tracked=trackingState(herdrApi); const terminals=liveTerminalRecords(herdrApi); const matches=matchTrackedAgents(list,tracked.state,terminals);
    const roster=trackedAgentRoster(list,this.snapshot,paneList,tracked.state,terminals);const names=new Map(roster.map(a=>[a.address,a]));
    const query=sharedSearch(herdrApi);const scoped=filterIssues(this.snapshot,this.project);const boardIssues=searchedIssues(this.snapshot,this.project,query,roster);const gh=githubFreshness(this.githubSnapshot,this.githubWorker,this.githubError);const prs=visiblePRs(this.githubSnapshot,this.project);const sync=freshness(this.snapshot);
    const githubInScope=Boolean(this.config?.github&&(this.project==='All'||this.project===this.config.github.project));
    const ghCounts=prCounts(prs,gh.stale||!this.githubSnapshot||!githubInScope);
    const linearCurrent=Boolean(this.snapshot)&&!sync.stale&&!this.error&&this.snapshot?.source==='linear'&&workerOnline(this.worker)&&this.worker?.phase==='idle';
    if(!checking()&&this.config&&!this.setupSaving&&!this.historyBusy){
      const core=activitySamples({board:this.snapshot,linearCurrent:linearCurrent&&!this.workerStatusError,githubCurrent:false,agentList:list,roster,terminals});
      this.timeline.observe(JSON.stringify(this.config),core,new Date().toISOString(),'Core');
    }
    const {actionable:inbox,coverage}=attentionGroups(scoped,list,matches,linearCurrent,prs,gh.stale,terminals);
    const reviewCount=linearCurrent?boardIssues.filter(i=>laneFor(i)==='review').length:null;
    const backlogCount=boardIssues.filter(i=>laneFor(i)==='backlog').length;
    const lanes=visibleBoardLanes({
      showBacklog:this.showBacklog||Boolean(query&&backlogCount),
      showReview:this.showReview||Boolean(query&&boardIssues.some(i=>laneFor(i)==='review'))
    }).map(l=>query&&l.key==='done'?{...l,label:'Done · cached'}:l);
    const selectedLane=lanes.find(l=>l.key===this.lane)||lanes.find(l=>l.key==='working');
    const activeLane=query&&!boardIssues.some(i=>laneFor(i)===selectedLane.key)?lanes.find(l=>boardIssues.some(i=>laneFor(i)===l.key))||selectedLane:selectedLane;
    const visibleKeys=this.width<1040?[activeLane.key]:lanes.map(l=>l.key);
    const boardKey=JSON.stringify([this.config,this.project,query]);
    if(this.boardPageKey!==boardKey){this.boardPageKey=boardKey;this.lanePages.clear();}
    const pages=new Map(this.mode==='board'?lanes.map(l=>[l.key,boundedPage(boardIssues.filter(i=>laneFor(i)===l.key),this.lanePages.get(l.key),30)]):[]);
    for(const [key,page] of pages)this.lanePages.set(key,page.page);
    const relatedPRs=this.mode==='board'?indexPRsForTickets(this.snapshot,this.githubSnapshot,prs):()=>[];
    const hiddenActive=this.mode==='board'?hiddenActiveTickets(this.snapshot,this.project,roster,visibleKeys.flatMap(k=>pages.get(k)?.items||[]),query):[];
    const toggleBacklog=button('ops-toggle-backlog',`${this.showBacklog?'Hide':'Show'} backlog (${backlogCount})`,this.showBacklog,t,(_,cx)=>{
      this.showBacklog=!this.showBacklog;
      if(this.width<1040&&this.showBacklog) this.lane='backlog';
      else if(!this.showBacklog&&this.lane==='backlog') this.lane='working';
      cx.notify();
    });
    const reviewControl=this.mode==='board'&&this.snapshot
      ?button('ops-toggle-review',`${this.showReview?'Hide':'Show'} review (${reviewCount??'unknown'})`,this.showReview,t,(_,cx)=>{
        this.showReview=!this.showReview;
        if(this.width<1040&&this.showReview) this.lane='review';
        else if(!this.showReview&&this.lane==='review') this.lane='working';
        cx.notify();
      })
      :badge(reviewCount===null?'Review: unknown':`${reviewCount} in review`,tone(reviewCount?'review':'backlog',dark));
    const syncing=Boolean(this.pending)||(workerOnline(this.worker)&&this.worker.phase==='syncing')||(workerOnline(this.githubWorker)&&this.githubWorker.phase==='syncing');
    const health=this.health();
    const working=list.filter(a=>a.status==='working').length, blocked=roster.filter(a=>a.needsYou||a.decision).length, approvals=roster.filter(a=>a.needsYou?.approval).length, decisions=roster.filter(a=>a.decision).length;
    // On desktop widths, use the horizontal space instead of a third header
    // row. Keep all buttons and sync indicators, with the same fixed-height
    // scroll viewports and a narrow fallback to avoid clipped controls.
    const title=div().text_size(16).font_semibold().text_color(t.foreground).flex_none().child('Engineering Ops');
    const version=text('v'+APP_VERSION,t.muted,10).id('ops-app-version').flex_none();
    const statusChip=(h,outOfScope=false)=>{
      const color=tone(outOfScope?'backlog':h.tone,dark);
      return h_flex().id(`ops-health-${h.source.toLowerCase()}`).h(28).px(7).gap(5).items_center().flex_none().rounded(5).border(1)
        .border_color(this.mode==='health'?t.accent:t.border).bg(t.surface).cursor_pointer().hover(s=>s.bg(t.raised))
        .on_click((_,cx)=>{this.mode='health';cx.notify();})
        .child(dot(color.ink)).child(text(outOfScope?'GitHub not configured':`${h.source} · ${h.label}`,color.ink,10));
    };
    const linearStatus=statusChip(health[0]);
    const githubStatus=statusChip(health[1],!githubInScope&&this.mode!=='health');
    const ciStatus=badge(!githubInScope?'CI: n/a':ghCounts.failed===null?'CI: unknown':`${ghCounts.failed} CI failed`,tone(ghCounts.failed?'blocked':'backlog',dark));
    const nav=[
      button('ops-board','Board',this.mode==='board',t,(_,cx)=>{this.mode='board';cx.notify();}),
      button('ops-prs',ghCounts.open===null?'PRs':`PRs (${ghCounts.open})`,this.mode==='prs',t,(_,cx)=>this.showPRs(null,cx)),
      button('ops-activity','Activity',this.mode==='activity',t,(_,cx)=>{this.mode='activity';cx.notify();}),
      button('ops-digest','Digest',this.mode==='digest',t,(_,cx)=>{this.mode='digest';cx.notify();}),
      button('ops-projects','Projects',this.mode==='projects',t,(_,cx)=>{this.mode='projects';cx.notify();}),
      button('ops-inbox',`Attention (${inbox.length})${!linearCurrent||(githubInScope&&gh.stale)?' · partial':''}`,this.mode==='inbox',t,(_,cx)=>{this.mode='inbox';this.attentionSelection=null;this.attentionNotice='';cx.notify();})
    ];
    const agentStatus=[
      badge(`${working} working`,tone(working?'working':'backlog',dark)),
      badge(`${blocked} need you`,tone(blocked?'blocked':'backlog',dark)),
      ...(approvals?[badge(`${approvals} approval${approvals===1?'':'s'}`,tone('blocked',dark))]:[]),
      ...(decisions?[badge(`${decisions} decision${decisions===1?'':'s'}`,tone('review',dark))]:[])
    ];
    const presets=SPLIT_PRESETS.map(p=>button(`ops-size-${p.key}`,p.label,false,t,(_,cx)=>this.resizeSplit(p,cx)));
    const projects=this.mode==='help'?[]:this.mode==='integrations'?[button('ops-catalog-reload','Reload catalog',false,t,(_,cx)=>{if(!this.setupSaving)this.openIntegrations(cx);})]:this.mode==='health'?[text('All integrations',t.muted,11).flex_none()]:['All',...(this.config?.linear.projects||[])].map((p,idx)=>button(`project-${idx}`,p,this.project===p,t,(_,cx)=>{this.project=p;this.prTicket=null;this.prNumber=null;this.prFilter='all';this.attentionSelection=null;this.attentionNotice='';cx.notify();}));
    const backlog=this.mode==='board'&&this.snapshot&&!query?[toggleBacklog]:[];
    const reviews=['digest','projects','activity','help'].includes(this.mode)||this.mode==='health'||this.mode==='integrations'||(this.mode==='board'&&query)?[]:[reviewControl];
    const ci=this.mode==='health'||this.mode==='integrations'?[]:[ciStatus];
    const reload=button('ops-refresh',syncing?'Refreshing…':this.requestError?'Reload failed':workerOnline(this.worker)||workerOnline(this.githubWorker)?'Reload':'Refresh view',syncing,t,(_,cx)=>this.requestSync(cx));
    const integrationButton=button('ops-integrations','Integrations',this.mode==='integrations',t,(_,cx)=>this.openIntegrations(cx));
    const helpButton=button('ops-help','Help',this.mode==='help',t,(_,cx)=>{
      if(this.mode==='help')this.mode=this.helpReturn||'board';
      else{this.helpReturn=this.mode;this.mode='help';}
      cx.notify();
    });
    const settingsButton=button('ops-settings','⚙ Settings',false,t,()=>run('app.settings',{section:'look'}));
    const searchControls=['board','activity'].includes(this.mode)?[
      ...(this.searchInput?[this.searchField(t,query)]:[]),
      ...(query?[button('ops-search-clear','Clear',false,t,(_,cx)=>this.clearSearch(cx)),text(this.mode==='activity'?'Filtering activity':`${boardIssues.length} tickets`,t.muted,11).flex_none()]:[])
    ]:[];
    const row=()=>h_flex().items_center().gap(6);
    const header=this.width>=1200?[
      toolbarRow('ops-title-row',row().child(title).child(version).children(nav).child(div().flex_1()).children(agentStatus).children(presets).child(integrationButton).child(settingsButton).child(helpButton)),
      toolbarRow('ops-project-row',row().children(searchControls).children(projects).children(backlog).children(reviews).child(div().flex_1()).children(ci).child(linearStatus).child(githubStatus).child(reload))
    ]:[
      toolbarRow('ops-title-row',row().child(title).child(version).child(div().flex_1()).children(presets).child(linearStatus).child(helpButton)),
      toolbarRow('ops-nav-row',row().children(nav).child(div().flex_1()).children(agentStatus).child(reload).child(integrationButton).child(settingsButton)),
      toolbarRow('ops-project-row',row().children(searchControls).children(projects).children(backlog).child(div().flex_1()).children(reviews).children(ci).child(githubStatus))
    ];
    const root=v_flex().id('engineering-ops-root').on_size_change((size,cx)=>{if(this.width!==size.width){this.width=size.width;cx.notify();}}).size_full().bg(t.chrome).gap(6).p(9).children(header).children(this.mode==='board'&&this.searchError?[text(this.searchError,t.blocked,10).flex_none()]:[]).children(this.mode==='board'&&hiddenActive.length?[this.hiddenActiveRow(hiddenActive,t,dark,linearCurrent)]:[]);
    let body;
    if(this.mode==='help'){
      body=this.helpPanel(t);
    } else if(this.mode==='integrations'){
      body=this.integrationsPanel(t,dark);
    } else if(this.mode==='health'){
      body=this.healthPanel(t,dark,health);
    } else if(['digest','projects'].includes(this.mode)){
      body=this.reportPanel(t,dark,roster,linearCurrent,!gh.stale,cx);
    } else if(this.mode==='activity'){
      body=this.activityPanel(t,dark,query);
    } else if(this.mode==='prs'){
      body=this.prPanel(t,dark,gh.stale);
    } else if(this.mode==='inbox'){
      const detail=this.attentionSelection?this.currentAttentionContext(this.attentionSelection):null;
      if(this.attentionSelection&&!detail){this.attentionSelection=null;this.attentionNotice='That request is no longer current. Review the current Attention list.';}
      if(detail)body=this.attentionDetail(detail,t,dark,cx);
      else{
        const itemRow=(item,idx)=>{
          const c=tone(['blocked','error','github'].includes(item.kind)?'blocked':item.kind==='review'||item.kind==='decision'?'review':'backlog',dark);
          const agent=item.address?names.get(item.address):null;
          return v_flex().id(`attention-${idx}`).w_full().min_w(0).gap(6).p(9).bg(c.wash).rounded(6).border(1).border_color(t.border).flex_none()
            .child(h_flex().items_center().gap(6).flex_wrap().child(dot(c.ink)).child(text(agent?agent.displayName:item.title,t.foreground,13).whitespace_normal())
              .children(agent?[badge(agent.needsYou?.label||agent.status||'Unknown',c),text(agent.program,t.muted,10)]:[]))
            .children(agent?[text(item.title,t.foreground,12).whitespace_normal()]:[])
            .child(text(item.detail,c.ink,11).whitespace_normal())
            .children(item.target?[h_flex().gap(5).items_center().flex_wrap()
              .child(button(`attention-details-${idx}`,'View details',false,t,(_,context)=>this.selectAttention(item.target,context)))
              .child(button(`attention-open-${idx}`,'Open terminal',false,t,(_,context)=>this.openAttentionTerminal(item.target,context)))]
              :item.pr?[h_flex().child(button(`attention-pr-${idx}`,'View PR',false,t,(_,context)=>this.showPRs(null,context,item.pr)))]:[]);
        };
        body=v_flex().id('ops-attention').flex_1().min_h(0).overflow_y_scrollbar().gap(5)
          .child(text('Needs attention',t.foreground,12).flex_none())
          .children(this.attentionNotice?[text(this.attentionNotice,t.blocked,11).whitespace_normal().flex_none()]:[])
          .children(!linearCurrent||githubInScope&&gh.stale?[text('Some sources are unavailable or stale; counts include verified current signals only.',t.blocked,11).whitespace_normal().flex_none()]:[])
          .children(inbox.length?inbox.map(itemRow):[text('No current blockers, decisions or reviews reported.',t.muted,11).flex_none()])
          .child(h_flex().items_center().gap(5).flex_none().child(text('Agent coverage',t.foreground,12)).child(badge(linearCurrent&&tracked.available?String(coverage.length):'Unknown',tone('backlog',dark))))
          .child(text('Informational only. In-progress tickets may be manual work, monitoring, or awaiting an explicit assignment.',t.muted,11).whitespace_normal().flex_none())
          .children(tracked.available?coverage.map((item,idx)=>itemRow(item,`coverage-${idx}`)):[text(tracked.error,t.blocked,11).whitespace_normal()]);
      }
    } else if(!this.snapshot){
      body=v_flex().flex_1().justify_center().items_center().gap(8).child(text(this.error||(this.config?'Awaiting a snapshot':'Choose your Linear team and projects'),t.foreground,14)).child(button('ops-open-setup','Integrations',false,t,(_,cx)=>this.openIntegrations(cx)));
    } else if(this.width<1040){
      body=v_flex().flex_1().min_h(0).gap(8)
        .child(toolbarRow('ops-lane-picker',h_flex().items_center().gap(5).children(lanes.map(l=>button(`lane-${l.key}`,`${l.label} (${l.key==='review'&&reviewCount===null?'unknown':boardIssues.filter(i=>laneFor(i)===l.key).length})`,activeLane.key===l.key,t,(_,cx)=>{this.lane=l.key;cx.notify();})))))
        .child(h_flex().flex_1().min_h(0).child(this.laneColumn(activeLane,pages.get(activeLane.key),matches,t,dark,names,linearCurrent,relatedPRs,gh.stale,cx)));
    } else {
      body=h_flex().flex_1().min_h(0).gap(8).children(lanes.map(l=>this.laneColumn(l,pages.get(l.key),matches,t,dark,names,linearCurrent,relatedPRs,gh.stale,cx)));
    }
    return root.children(this.layoutError?[text(this.layoutError,t.blocked,10).flex_none()]:[]).child(body);
  }
}
