import { View, div } from 'gpui-kit';
import { engineeringTheme, structuredAgentReports } from './model.js';
import { providerHealthState, HEALTH_STATE_LABELS, nativeCoreHealth, bridgeHealth, readBridgeObservation, BRIDGE_HEALTH_FILE } from './model.js';
import * as kit from 'gpui-kit';
import * as base from 'gpui-base';
import { h_flex, v_flex } from 'gpui-base';
import * as herdrApi from 'herdr';
import { agents, panes, appHome, readTextFile, writeTextFile, checking, run, theme, settings, commands } from 'herdr';
import { laneFor, SEARCH_KEY, normalizeSearch, sharedSearch, searchedIssues, hiddenActiveTickets, isActiveAgent, linearIssueUrl, matchTrackedAgents, trackedAgentRoster, trackingState, liveTerminalRecords, includeBackgroundAgents, visibleBoardLanes, filterIssues, freshness, attentionGroups, attentionAgentContext, resolveAttentionAgent, workerOnline, syncHealth, githubFreshness, visiblePRs, indexPRsForTickets, checkBadge, prCardBadge, PR_FILTERS, filterPRs, prCounts, prFilterNeedsLive, SPLIT_PRESETS, parseIntegrationConfig, parseLinearCatalog, catalogCurrent, selectedConfig, parsePortableBoard, parseGithubCatalog, withGithubMapping, parsePortableGithub, parseScopedWorker, sameScope, ActivityTimeline, activitySamples, filteredActivity, activityContext, activityContextLookup, boundedPage, activityHeadline, activityTime, activityAttentionCurrent, APP_VERSION, HISTORY_DAYS, HISTORY_LIMIT, HISTORY_FILE, HISTORY_OFF, historyPayload, readHistory, engineeringReport, SERVICES_PROFILE_FILE, serviceAppHome, serviceProfile, readServiceProfile, serviceConsoleArgs, serviceCheckoutFromPicker } from './model.js';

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
    this.snapshot=null; this.error=''; this.loading=false; this.refreshEpoch=0; this.refreshStartedAt=null; this.refreshTask=null; this.refreshNotice=''; this.historyPausedAfterTimeout=false; this.project='All'; this.mode='board'; this.lane='working'; this.width=1200; this.showBacklog=false; this.showReview=false;
    this.worker=null; this.githubWorker=null; this.workerStatusError=false; this.githubStatusError=false; this.githubSnapshot=null; this.githubError=''; this.prTicket=null; this.prNumber=null; this.prFilter='all'; this.layoutError=''; this.pending=null; this.requestError='';  this.visibleSync='';
    this.config=null;this.activeRaw=null;this.catalog=null;this.catalogRaw=null;this.configRaw=null;
    this.timeline=new ActivityTimeline();this.activitySource='All';this.activityExpanded=null;this.activityPage=0;this.activityPageKey='';this.lanePages=new Map();this.boardPageKey='';
    this.helpCopy=null;this.helpReturn='board';this.helpTopic='overview';this.helpQuery='';this.helpSearchInput=null;this.reportPeriod='today';this.reportPage=0;this.reportPageKey='';this.historyDays=0;this.historyScope=null;this.historyRaw=null;this.historyReady=false;this.historyBusy=false;this.historyError='';this.historySavedCount=0;
    this.structuredKind='all';this.searchInput=null;this.searchError='';this.attentionSelection=null;this.attentionNotice='';
    this.integrationError='';this.integrationNote='';this.setupLoading=false;this.setupSaving=false;this.draftTeam=null;this.draftProjects=[];this.setupPrevious=null;this.githubCatalog=null;this.githubCatalogRaw=null;this.draftGithub=undefined;
    this.serviceBusy=false;this.serviceLoaded=false;this.serviceRaw=null;this.serviceProfile=null;this.serviceError='';this.serviceNote='';this.serviceReview=null;this.serviceEditing=true;this.serviceReboot=false;this.serviceInputs={};
    this.bridgeEvidence={setup:'unknown'};this.bridgeDiagnosticRequest=null;this.healthSelection=null;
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
        .children(agents.map(a=>a.background?text(a.displayName+" (background)",t.muted,10):button(`hidden-focus-${a.address}`,a.displayName,false,t,()=>this.focus(a.address)))))));
  }
  refreshStalled(now=Date.now()){
    if(!this.loading)return false;
    try{if(this.refreshTask?.is_done?.())return true;}catch(_){}
    return this.refreshStartedAt!==null&&(now-this.refreshStartedAt>=30000||now<this.refreshStartedAt-1000);
  }
  invalidateRefresh(){
    ++this.refreshEpoch;
    const task=this.refreshTask;
    this.loading=false;this.refreshTask=null;this.refreshStartedAt=null;
    try{task?.cancel?.();}catch(_){}
  }
  refreshFailed(message){
    this.worker=null;this.githubWorker=null;this.error=message;this.githubError=message;
    this.refreshNotice=message;this.timeline.gap();
  }
  refresh(cx) {
    if(this.setupSaving||checking())return;
    if(this.loading){
      if(!this.refreshStalled())return;
      this.invalidateRefresh();
      // An interrupted history write may still be settling. Do not start
      // another write in this view; never interfere with a separate manual save.
      if(this.historyBusy){
        this.historyPausedAfterTimeout=true;this.historyBusy=false;
        this.historyUnavailable('Saved history paused after interrupted refresh. Reopen the view to retry.');
      }
      this.refreshFailed('Local evidence refresh delayed; retrying.');
      cx.notify();
    }
    if(this.historyBusy)return;
    this.loading=true;this.refreshStartedAt=Date.now();
    const epoch=++this.refreshEpoch;
    try{
      const task=cx.spawn(async cx=>{
        try{
        const dir=`${appHome()}/data/engineering-ops`;
        const bridgeRequest=this.bridgeDiagnosticRequest;
        const bridgeEvidence=await this.readBridgeEvidence(dir,bridgeRequest);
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
        if(bridgeRequest===this.bridgeDiagnosticRequest){
          this.bridgeEvidence=bridgeEvidence;
          if(!bridgeEvidence.requestValid)this.bridgeDiagnosticRequest=null;
        }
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
        this.refreshNotice='';
        }catch(_){
          if(epoch===this.refreshEpoch)this.refreshFailed('Unable to refresh local evidence; retrying.');
        }finally{
          if(epoch===this.refreshEpoch){
            this.loading=false;this.refreshTask=null;this.refreshStartedAt=null;cx.notify();
          }
        }
      });
      if(epoch===this.refreshEpoch&&this.loading)this.refreshTask=task;
    }catch(_){
      if(epoch===this.refreshEpoch){
        this.loading=false;this.refreshTask=null;this.refreshStartedAt=null;
        this.refreshFailed('Unable to refresh local evidence; retrying.');cx.notify();
      }
    }
  }

  historyPath(){return `${appHome()}/data/engineering-ops/${HISTORY_FILE}`;}
  historyUnavailable(message){
    this.historyDays=0;this.timeline.limit=80;this.historyReady=false;this.historySavedCount=0;
    this.timeline.events=this.timeline.events.filter(e=>!e.archived).slice(0,80);
    this.historyError=message;
  }
  async prepareHistory(config,raw,epoch){
    if(this.historyPausedAfterTimeout)return;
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
        if(epoch!==this.refreshEpoch)return;
        if(await readTextFile(this.historyPath())!==HISTORY_OFF)throw new Error('Not confirmed');
        if(epoch!==this.refreshEpoch)return;
        this.historyRaw=HISTORY_OFF;
      }
      if(epoch!==this.refreshEpoch)return;
      this.historyDays=data.days;this.timeline.limit=data.days?HISTORY_LIMIT:80;
      this.timeline.events=data.events;this.historyReady=true;this.historySavedCount=data.events.length;
    }catch(_){if(epoch===this.refreshEpoch)this.historyUnavailable('Saved history unavailable. Reopen the view to retry.');}
    finally{if(epoch===this.refreshEpoch)this.historyBusy=false;}
  }
  async flushHistory(config,raw,epoch){
    if(this.historyPausedAfterTimeout)return;
    if(!config||!this.historyReady||!this.historyDays||this.historyScope!==JSON.stringify(config))return;
    this.historyBusy=true;
    try{
      const payload=historyPayload(config,this.historyDays,this.timeline.events);
      if(await readTextFile(`${appHome()}/data/engineering-ops/integration-config.json`)!==raw||epoch!==this.refreshEpoch)return;
      if(await readTextFile(this.historyPath())!==this.historyRaw)throw new Error('History changed');
      if(epoch!==this.refreshEpoch)return;
      if(payload!==this.historyRaw){
        await writeTextFile(this.historyPath(),payload,this.historyRaw);
        if(epoch!==this.refreshEpoch)return;
        if(await readTextFile(this.historyPath())!==payload)throw new Error('Not confirmed');
        if(epoch!==this.refreshEpoch)return;
        this.historyRaw=payload;
      }
      this.historySavedCount=JSON.parse(payload).events.length;
      // Age out both current and restored rows on the regular refresh.
      const cutoff=Date.now()-this.historyDays*86400000;
      this.timeline.events=this.timeline.events.filter(e=>Date.parse(e.observedAt)>=cutoff).slice(0,HISTORY_LIMIT);
    }catch(_){if(epoch===this.refreshEpoch)this.historyUnavailable('Saved history paused: local file changed or could not be written.');}
    finally{if(epoch===this.refreshEpoch)this.historyBusy=false;}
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
        list=includeBackgroundAgents(reported,terminals);
        roster=trackedAgentRoster(list,this.snapshot,panes(),trackingState(herdrApi).state,terminals);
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
  // Read only the fixed local setup and, for an explicit matching request,
  // the reduced receipt. A different profile or a reloaded view invalidates it.
  async readBridgeEvidence(dir,request){
    try{
      const raw=await readTextFile(`${dir}/${SERVICES_PROFILE_FILE}`),profile=readServiceProfile(raw);
      if(!profile?.bridgeRepo)return {setup:'optional',requestValid:false};
      if(!request||request.raw!==raw)return {setup:'configured',requestValid:false};
      try{
        const receipt=await readTextFile(`${dir}/${BRIDGE_HEALTH_FILE}`);
        const observation=readBridgeObservation(receipt,request.id);
        if(await readTextFile(`${dir}/${SERVICES_PROFILE_FILE}`)!==raw)return {setup:'unknown',requestValid:false};
        return {setup:'configured',requestValid:true,requestedAt:request.started,observation};
      }catch(_){return {setup:'configured',requestValid:true,requestedAt:request.started,readError:true};}
    }catch(_){return {setup:'unknown',requestValid:false};}
  }
  nativeCoreEvidence(list){
    try{return nativeCoreHealth({machines:herdrApi.machines?.(),spaces:herdrApi.spaces?.(),agents:list});}
    catch(_){return nativeCoreHealth();}
  }
  healthPanel(t,dark,health,list){
    const columns=this.width>=1120?4:this.width>=720?2:1;
    const cards=[this.nativeCoreEvidence(list),...health,bridgeHealth(this.bridgeEvidence)];
    const key=h=>h.key||h.source.toLowerCase();
    const age=value=>String(value).split(' · ')[0];
    const fullFacts=h=>h.facts||[['Data state',HEALTH_STATE_LABELS[providerHealthState(h)]],['Worker',h.worker],['Cache',h.cache],['Last heartbeat',h.heartbeat],['Last worker success',h.lastSuccess],['Snapshot time',h.cacheTime],['Cached records',h.records===null?'Unknown':String(h.records)]];
    const compactFacts=h=>{
      if(h.key==='core')return h.facts.slice(0,3);
      if(h.key==='bridge')return h.facts.slice(0,4);
      const state=HEALTH_STATE_LABELS[providerHealthState(h)];
      return [['Worker',h.worker],['Cache',h.cache],...(state!==h.label?[['Data state',state]]:[]),['Cached records',h.records===null?'Unknown':String(h.records)],['Last heartbeat',age(h.heartbeat)]];
    };
    const summaryLine=([label,value])=>h_flex().items_start().gap(5).flex_wrap().min_w(0)
      .child(text(label,t.muted,10).flex_none()).child(text(value,t.foreground,11).min_w(0).whitespace_normal());
    const card=h=>{
      const color=tone(h.tone,dark);
      const id=key(h),selected=this.healthSelection===id;
      const box=v_flex().id(`sync-health-${id}`);
      const note=h.key==='core'&&h.state==='current'?'Reports are not proof of agent liveness or task success.':
        h.key==='bridge'&&h.state==='unknown'?'Check connectivity and trust on the phone.':h.tone!=='done'?h.detail:'';
      return (columns>1?box.flex_1():box.w_full().flex_none()).min_w(0).gap(4).p(7).rounded(6).border(1).border_color(selected?t.accent:t.border).bg(t.surface)
        .child(h_flex().items_center().gap(5).flex_wrap().child(dot(color.ink)).child(text(h.source,t.foreground,13)).child(badge(h.label,color)))
        .children(compactFacts(h).map(summaryLine))
        .children(note?[text(note,h.tone==='done'?t.muted:color.ink,10).whitespace_normal()]:[])
        .children(columns>1?[div().flex_1().min_h(0)]:[])
        .child(h_flex().gap(5).items_center().flex_wrap()
          .child(button(`health-details-${id}`,selected?'Hide details':'Details',selected,t,(_,cx)=>{this.healthSelection=selected?null:id;cx.notify();})));
    };
    const rows=[];for(let i=0;i<cards.length;i+=columns){
      rows.push((columns>1?h_flex().items_stretch():v_flex()).id('health-row-'+i).w_full().gap(6).flex_none().children(cards.slice(i,i+columns).map(card)));
    }
    const selected=cards.find(h=>key(h)===this.healthSelection);
    const detailPanel=h=>{
      const color=tone(h.tone,dark),facts=fullFacts(h),pairs=[];
      for(let i=0;i<facts.length;i+=columns){
        pairs.push((columns>1?h_flex():v_flex()).gap(6).children(facts.slice(i,i+columns).map(([label,value])=>v_flex().flex_1().min_w(0).gap(1)
          .child(text(label,t.muted,10)).child(text(value,t.foreground,11).whitespace_normal()))));
      }
      return v_flex().id('health-detail-panel').w_full().min_w(0).flex_none().gap(5).p(8).rounded(6).border(1).border_color(t.border).bg(t.surface)
        .child(h_flex().items_center().gap(6).flex_wrap().child(text(h.source+' evidence',t.foreground,13)).child(badge(h.label,color)))
        .child(text(h.detail,color.ink,11).whitespace_normal())
        .children(h.freshnessLimit?[text(`Cache freshness limit: ${h.freshnessLimit}`,t.muted,10)]:[]).children(pairs)
        .children(h.key==='bridge'?[h_flex().child(button('health-open-services','Open Services',false,t,(_,cx)=>this.openServices(cx)))]:[])
        .children(!h.key?[h_flex().child(button('health-configure-'+h.source.toLowerCase(),'Integrations',false,t,(_,cx)=>this.openIntegrations(cx)))]:[]);
    };
    return v_flex().id('ops-health').flex_1().min_h(0).gap(5).overflow_y_scrollbar()
      .child(text('Integration health',t.foreground,13).flex_none())
      .child(text('Local status and cache evidence only. Refresh does not sync or restart services. Verify phone connectivity on the phone.',t.muted,10).whitespace_normal())
      .children(this.requestError?[text(this.requestError,tone('review',dark).ink,11).whitespace_normal()]:[])
      .children(rows).children(selected?[detailPanel(selected)]:[]);
  }
  requestSync(cx){
    if(checking()||this.setupSaving)return;
    if(this.loading){if(this.refreshStalled())this.refresh(cx);return;}
    if(this.pending)return;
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
  servicePath(){return `${appHome()}/data/engineering-ops/${SERVICES_PROFILE_FILE}`;}
  async serviceLoad(cx){
    if(checking()||this.serviceBusy)return;
    this.serviceBusy=true;this.serviceError='';this.serviceNote='';this.serviceReview=null;this.serviceLoaded=false;cx.notify();
    try{
      const raw=await readTextFile(this.servicePath());
      const profile=readServiceProfile(raw);
      const mode=profile?.mode||(/^[A-Za-z]:[\\/]/.test(appHome())?'wsl':'linux');
      if(profile)serviceAppHome(mode,appHome());
      this.serviceRaw=raw;this.serviceProfile=profile;this.serviceMode=mode;
      if(this.bridgeDiagnosticRequest?.raw!==raw){this.bridgeDiagnosticRequest=null;this.bridgeEvidence={setup:profile?.bridgeRepo?'configured':'optional'};}
      this.serviceFlags={approvals:profile?.approvals||false,terminalView:profile?.terminalView||false,activityEvents:profile?.activityEvents||false};
      this.serviceInputs={};
      if(base.InputState?.new&&base.Input?.new)for(const [key,placeholder] of [['desktopRepo','/path/to/desktop-checkout'],['distro','e.g. Ubuntu-24.04'],['user','e.g. operator'],['bridgeRepo','/path/to/mobile-checkout (optional)']]){
        const input=base.InputState.new({placeholder,value:profile?.[key]||''});
        input.on('change',(_,c)=>{this.serviceReview=null;c.notify();});
        this.serviceInputs[key]=input;
      }
      this.serviceEditing=!profile;this.serviceLoaded=true;
    }catch(_){this.bridgeDiagnosticRequest=null;this.bridgeEvidence={setup:'unknown'};this.serviceError='Local Services setup could not be read. Review the local services-profile.json file before saving or launching.';}
    finally{this.serviceBusy=false;cx.notify();}
  }
  openServices(cx){
    this.mode='services';this.serviceReboot=false;
    if(checking())return;
    // Event context expires; all asynchronous reads use the task context.
    return cx.spawn(async c=>this.serviceLoad(c));
  }
  pickServiceCheckout(key,cx){
    if(checking()||this.serviceBusy||!this.serviceEditing||!this.serviceLoaded||!['desktopRepo','bridgeRepo'].includes(key)||typeof herdrApi.pickFolder!=='function')return;
    const mode=this.serviceMode,distro=String(this.serviceInputs.distro?.value()??'').trim();
    if(mode==='wsl'&&!distro){this.serviceError='Enter your existing WSL distribution first.';this.serviceInputs.distro?.focus?.();cx.notify();return;}
    this.serviceBusy=true;this.serviceError='';cx.notify();
    return cx.spawn(async c=>{
      try{
        const picked=await herdrApi.pickFolder({prompt:key==='desktopRepo'?'Choose the reviewed desktop repository':'Choose the optional mobile repository'});
        if(picked!=null){
          if(this.mode!=='services'||!this.serviceEditing||this.serviceMode!==mode||String(this.serviceInputs.distro?.value()??'').trim()!==distro)throw new Error('Changed');
          this.serviceInputs[key].set_value(serviceCheckoutFromPicker(mode,distro,picked));
          this.serviceReview=null;
        }
      }catch(_){this.serviceError='That folder is not a supported checkout path for the selected runtime. Enter the absolute Linux path manually.';}
      this.serviceBusy=false;c.notify();
    });
  }
  serviceDraft(){
    const value=key=>String(this.serviceInputs?.[key]?.value()??'').trim();
    const bridgeRepo=value('bridgeRepo');
    if(this.serviceMode==='wsl'&&!value('distro')){this.serviceInputs.distro?.focus?.();throw new Error('Enter your existing WSL distribution.');}
    if(this.serviceMode==='wsl'&&!value('user')){this.serviceInputs.user?.focus?.();throw new Error('Enter your existing WSL non-root username.');}
    if(!value('desktopRepo')){this.serviceInputs.desktopRepo?.focus?.();throw new Error('Enter the absolute path to your reviewed desktop checkout.');}
    const profile=serviceProfile({version:1,mode:this.serviceMode,desktopRepo:value('desktopRepo'),
      distro:this.serviceMode==='wsl'?value('distro'):'',user:this.serviceMode==='wsl'?value('user'):'',
      bridgeRepo,approvals:Boolean(bridgeRepo&&this.serviceFlags.approvals),terminalView:Boolean(bridgeRepo&&this.serviceFlags.terminalView),activityEvents:Boolean(bridgeRepo&&this.serviceFlags.activityEvents)});
    serviceAppHome(profile.mode,appHome());
    return profile;
  }
  saveServiceSetup(cx,forget=false){
    if(checking()||this.serviceBusy||!this.serviceLoaded)return;
    let next;
    try{next=forget?null:this.serviceDraft();}
    catch(error){const message=error?.message;this.serviceError=[
      'Enter your existing WSL distribution.','Enter your existing WSL non-root username.',
      'Enter the absolute path to your reviewed desktop checkout.','Desktop checkout must be an absolute Linux path.',
      'Mobile checkout must be empty or an absolute Linux path.','Choose an existing WSL distribution and non-root user',
      'Use Linux or Windows with a standard WSL drive mount'
    ].includes(message)?message:'Check the setup fields. Use absolute Linux paths and the existing non-root WSL user.';cx.notify();return;}
    const expected=this.serviceRaw,payload=JSON.stringify(next||{version:1,enabled:false});
    this.serviceBusy=true;this.serviceError='';this.serviceReview=null;cx.notify();
    return cx.spawn(async c=>{
      try{
        if(await readTextFile(this.servicePath())!==expected)throw new Error('Changed');
        await writeTextFile(this.servicePath(),payload,expected);
        if(await readTextFile(this.servicePath())!==payload)throw new Error('Save not confirmed');
        this.serviceRaw=payload;this.serviceProfile=next;this.serviceEditing=!next;
        this.bridgeDiagnosticRequest=null;this.bridgeEvidence={setup:next?.bridgeRepo?'configured':'optional'};
        this.serviceNote=next?'Setup saved locally. Review your settings below, then start services when ready. No service was started.':'Local setup forgotten. Running services, if any, were not changed.';
        if(!next){
          for(const input of Object.values(this.serviceInputs))input.set_value('');
          this.serviceFlags={approvals:false,terminalView:false,activityEvents:false};
        }
      }catch(_){this.serviceError='Setup save not confirmed. Reload Services before retrying.';this.serviceLoaded=false;}
      this.serviceBusy=false;c.notify();
    });
  }
  reviewServiceAction(action,cx,recordBridge=false){
    if(checking()||!this.serviceLoaded||this.serviceBusy||this.serviceEditing||!this.serviceProfile)return;
    try{
      if(!commands().some(c=>c.name==='space.new')||!commands().some(c=>c.name==='layout.select'))throw new Error('Unavailable');
      const diagnosticId=recordBridge&&action==='status'&&this.serviceProfile.bridgeRepo?`${Date.now()}-${Math.random().toString(36).slice(2,12)}`:null;
      if(recordBridge&&!diagnosticId)throw new Error('Unavailable');
      const argv=serviceConsoleArgs(this.serviceProfile,appHome(),action,diagnosticId);
      this.serviceReview={action,argv,raw:this.serviceRaw,diagnosticId};this.serviceError='';this.serviceNote='';
    }catch(_){this.serviceError='Visible local terminal launch is unavailable in this runtime. Use the manual Help commands.';}
    cx.notify();
  }
  launchServiceAction(cx){
    if(checking()||this.serviceBusy||this.serviceEditing||!this.serviceReview||!this.serviceLoaded)return;
    const review=this.serviceReview;this.serviceReview=null;this.serviceBusy=true;this.serviceError='';cx.notify();
    return cx.spawn(async c=>{
      try{
        const path=this.servicePath(),raw=await readTextFile(path);
        if(raw!==review.raw||raw!==this.serviceRaw||this.mode!=='services')throw new Error('Changed');
        const profile=readServiceProfile(raw);
        const argv=serviceConsoleArgs(profile,appHome(),review.action,review.diagnosticId);
        if(JSON.stringify(argv)!==JSON.stringify(review.argv)||!commands().some(c=>c.name==='space.new')||!commands().some(c=>c.name==='layout.select'))throw new Error('Changed');
        await run('layout.select',{stack:this.stackId,child:'ops-workspace'});
        if(await readTextFile(path)!==raw||this.mode!=='services'||!commands().some(c=>c.name==='space.new'))throw new Error('Changed');
        // Always create a new local service space; never type in, replace or
        // target an existing agent terminal. The CLI owns START/STOP consent.
        const started=Date.now();
        await run('space.new',{name:'Engineering Ops Services ('+review.action+')',machine:'',argv,focus:true,
          ...(profile.mode==='linux'?{folder:profile.desktopRepo}:{})});
        if(review.diagnosticId){
          this.bridgeDiagnosticRequest={id:review.diagnosticId,raw,started};
          this.bridgeEvidence={setup:'configured',requestedAt:started};
        }
        this.serviceNote=review.diagnosticId?'Bridge check requested. No services are started or stopped by status. Verify the result in the separate console, then return to Health and refresh evidence.':
          'Separate service terminal requested. Your agents remain in their Spaces. Click an agent to return to its terminal; leave the service Space open while running. Verify the result in the service console.';
      }catch(_){this.serviceError='Service terminal launch not confirmed. Review Spaces and the local service console before retrying.';}
      this.serviceBusy=false;c.notify();
    });
  }
  servicesPanel(t,dark,health,list){
    const p=this.serviceProfile,editable=this.serviceLoaded&&!this.serviceBusy;
    const panel=v_flex().id('ops-services-panel').flex_1().min_h(0).gap(8).overflow_y_scrollbar();
    const paragraph=s=>text(s,t.muted,11).whitespace_normal();
    const row=()=>h_flex().gap(6).items_center().flex_wrap();
    const section=(title,sideBySide=false)=>{const card=v_flex().gap(7).p(10).bg(t.surface).border(1).border_color(t.border).rounded(6)
      .min_w(0).child(text(title,t.foreground,14).font_semibold());
      return sideBySide?card.flex_1():card.flex_none().w_full();};
    const header=row().child(text('Services',t.foreground,16).font_semibold()).child(div().flex_1())
      .child(button('services-setup-guide','Setup guide',false,t,(_,c)=>{this.helpReturn='services';this.mode='help';this.selectHelpTopic('setup',c);}))
      .child(button('services-help','Startup & shutdown Help',false,t,(_,c)=>{this.helpReturn='services';this.helpTopic='recovery';this.helpQuery='';this.helpSearchInput?.set_value('');this.mode='help';c.notify();}))
      .child(button('services-reload','Reload setup',false,t,(_,c)=>this.openServices(c)));
    panel.child(header);
    if(this.serviceError)panel.child(text(this.serviceError,t.blocked,12).whitespace_normal().flex_none());
    if(this.serviceNote)panel.child(text(this.serviceNote,this.serviceNote.startsWith('Setup saved locally.')?tone('done',dark).ink:t.muted,12).whitespace_normal().flex_none());
    if(this.serviceBusy)panel.child(paragraph('Checking local Services setup…'));
    const cards=health.map(h=>({label:h.source,status:h.label,detail:h.worker+' · Cache: '+h.cache,tone:h.tone}));
    const bridge=bridgeHealth(this.bridgeEvidence);
    cards.push({label:bridge.source,status:bridge.label,detail:bridge.detail,tone:bridge.tone});
    cards.push({label:'Agent reports',status:String(list.length),detail:'Retained spaces are listed in Spaces',tone:'backlog'});
    const statusCard=(card,i)=>v_flex().id('services-status-'+i).gap(4).p(8).border(1).border_color(t.border).rounded(6).bg(t.surface).flex_1().min_w(0)
      .child(row().child(text(card.label,t.foreground,12).flex_none()).child(div().flex_1()).child(badge(card.status,tone(card.tone,dark))))
      .child(paragraph(card.detail));
    const statusCols=this.width>=1050?4:this.width>=620?2:1;
    const statuses=v_flex().id('services-status-grid').gap(6).flex_none();
    for(let i=0;i<cards.length;i+=statusCols){
      statuses.child(h_flex().id('services-status-row-'+i).items_stretch().gap(6).flex_none().children(cards.slice(i,i+statusCols).map((card,n)=>statusCard(card,i+n))));
    }
    panel.child(statuses);
    if(health.some(h=>h.worker==='Stopped'))panel.child(paragraph('Only restart reviewed workers. Do not restart a worker flagged by security software.'));
    if(!this.serviceLoaded)return panel;
    const columns=(id,fields)=>(this.width>=760?h_flex().items_stretch():v_flex()).id(id).gap(8).flex_none().children(fields);
    if(p&&!this.serviceEditing){
      const sideBySide=this.width>=1250&&!this.serviceReview&&!this.serviceReboot;
      const controls=section('Service controls',sideBySide).id('services-controls')
        .child(paragraph('Start and stop apply to one owned foreground console. Keys are entered at hidden prompts, not saved.'))
        .children(p.bridgeRepo?[paragraph('Check bridge evidence records one local observation for Health using the configured desktop checkout. It does not verify your phone or change running services.')]:[])
        .child(row().children([['start','Start all configured services'],['stop','Stop all owned services'],['status','Check service status']].map(([action,label])=>button('services-review-'+action,label,this.serviceReview?.action===action&&!this.serviceReview?.diagnosticId,t,(_,c)=>this.reviewServiceAction(action,c))))
          .children(p.bridgeRepo?[button('services-review-bridge','Check bridge evidence',Boolean(this.serviceReview?.diagnosticId),t,(_,c)=>this.reviewServiceAction('status',c,true))]:[])
          .child(div().flex_1()).child(button('services-reboot','Prepare for reboot',this.serviceReboot,t,(_,c)=>{this.serviceReboot=!this.serviceReboot;this.serviceReview=null;c.notify();})));
      if(this.serviceReview){
        const r=this.serviceReview;
        controls.child(v_flex().gap(7).p(9).rounded(5).border(1).border_color(t.accent).bg(t.raised)
          .child(text('Review '+r.action+' command',t.foreground,13).font_semibold())
          .child(paragraph('Opens a separate local service Space and selects it for interactive prompts. Your agent terminals are not replaced. Review paths before continuing.'))
          .child(text(JSON.stringify(r.argv),t.foreground,11).whitespace_normal())
          .child(row().child(button('services-launch','Open '+r.action+' console',true,t,(_,c)=>this.launchServiceAction(c)))
            .child(button('services-cancel','Cancel',false,t,(_,c)=>{this.serviceReview=null;c.notify();}))));
      }
      if(this.serviceReboot)controls.child(v_flex().gap(6).p(9).rounded(5).border(1).border_color(t.border)
        .child(text('Full reboot checklist',t.foreground,13).font_semibold())
        .child(paragraph('Finish or pause work and resolve pending requests in the real agent terminals. Exit idle agents normally without closing their Spaces.'))
        .child(paragraph('Stop owned services and verify their actual output. Stop any separately managed local dashboard or SSH listener using its reviewed normal procedure. Disconnect mobile and close Herdr normally.'))
        .child(paragraph('Use your existing OS startup launcher to reopen Herdr after reboot; review shell-only Spaces and resume exact original conversations manually. No OS reboot or agent exit is performed by these controls.'))
        .child(button('services-reboot-stop','Review service stop',false,t,(_,c)=>this.reviewServiceAction('stop',c))));
      const saved=(key,label,value)=>v_flex().id('services-saved-'+key).min_w(0).flex_1().gap(3)
        .child(paragraph(label)).child(text(value,t.foreground,12).whitespace_normal());
      const features=[['Approvals',p.approvals],['Terminal previews',p.terminalView],['Activity events',p.activityEvents]]
        .filter(([,enabled])=>enabled).map(([label])=>label).join(', ');
      const savedCard=v_flex().id('services-saved-setup').gap(7).p(10).bg(t.surface).border(1).border_color(t.border).rounded(6).min_w(0)
        .child(row().child(text('Saved service setup',t.foreground,14).font_semibold()).child(badge('Saved locally',tone('done',dark))).child(div().flex_1())
          .child(button('services-edit','Edit setup',false,t,(_,c)=>{if(editable){this.serviceEditing=true;this.serviceReview=null;this.serviceNote='';this.serviceReboot=false;c.notify();}})))
        .child(columns('services-saved-runtime',[saved('runtime','Runtime',p.mode==='wsl'?'Windows / WSL':'Linux'),...(p.mode==='wsl'?[saved('distro','WSL distribution',p.distro),saved('user','WSL username',p.user)]:[])]))
        .child(sideBySide?v_flex().id('services-saved-repos').gap(6).flex_none().children([saved('desktop','Desktop checkout',p.desktopRepo),saved('mobile','Mobile checkout',p.bridgeRepo||'Not configured (desktop only)')]):columns('services-saved-repos',[saved('desktop','Desktop checkout',p.desktopRepo),saved('mobile','Mobile checkout',p.bridgeRepo||'Not configured (desktop only)')]))
        .children(p.bridgeRepo?[saved('features','Enabled mobile options',features||'None')]:[])
        .child(paragraph('Saving does not start services or verify folders. Use Check service status to test the configuration.'));
      if(sideBySide)panel.child(h_flex().id('services-operational-grid').items_start().gap(8).flex_none().child(controls).child(savedCard.flex_1()));
      else panel.child(controls).child(savedCard.flex_none().w_full());
    }else{
      const setup=section('Local Services setup')
        .child(paragraph('Choose where the service scripts run. These settings stay on this computer, with no keys or session IDs.'))
      if(!Object.keys(this.serviceInputs||{}).length)return panel.child(setup.child(paragraph('Native input controls are unavailable. Use the manual Help commands.')));
      const field=(key,label,description)=>v_flex().id('services-input-'+key).gap(3).min_w(0).flex_1().child(row().child(text(label,t.foreground,12).min_w(0)).child(div().flex_1()).children(['desktopRepo','bridgeRepo'].includes(key)&&typeof herdrApi.pickFolder==='function'?[button('services-browse-'+key,'Browse…',false,t,(_,c)=>this.pickServiceCheckout(key,c)).h(22)]:[]))
        .child(h_flex().w_full().min_w(0).h(28).px(7).rounded(5).border(1).border_color(t.border).bg(t.raised)
          .child(base.Input.new(this.serviceInputs[key]).id('services-field-'+key).flex_1().min_w(0).h(24)))
        .child(paragraph(description));
      setup.child(row().child(text('Runtime',t.muted,11)).children([['wsl','Windows / WSL'],['linux','Linux']].map(([mode,label])=>button('services-mode-'+mode,label,this.serviceMode===mode,t,(_,c)=>{if(editable){this.serviceMode=mode;c.notify();}}))))
        .children(this.serviceMode==='wsl'?[columns('services-wsl-fields',[field('distro','WSL distribution','Your installed Linux environment. In PowerShell: wsl -l -q.'),field('user','WSL username (non-root)','Linux account that ran the services before. In WSL: whoami.')])]:[])
        .child(columns('services-repo-fields',[field('desktopRepo','Desktop source folder','Reviewed repo containing scripts/services.py. In that folder: pwd.'),field('bridgeRepo','Mobile source folder (optional)','Repo containing bridge/run-supervised.sh. In that folder: pwd. Leave blank for desktop only.')]))
        .child(row().child(text('Mobile options',t.muted,11)).children([['approvals','Approvals'],['terminalView','Terminal previews'],['activityEvents','Activity events']].map(([key,label])=>button('services-flag-'+key,label,this.serviceFlags[key],t,(_,c)=>{if(editable){this.serviceFlags[key]=!this.serviceFlags[key];c.notify();}}))))
        .child(paragraph('Approvals lets your trusted phone respond to supported permission requests. Terminal previews show agent output and may reveal private data. Activity events sync observed changes to mobile.'))
        .child(row().child(div().flex_1()).children(p?[button('services-cancel-edit','Cancel',false,t,(_,c)=>this.openServices(c)),button('services-forget','Forget setup',false,t,(_,c)=>this.saveServiceSetup(c,true))]:[])
          .child(button('services-save','Save setup',true,t,(_,c)=>this.saveServiceSetup(c))));
      panel.child(setup);
    }
    return panel;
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
    this.invalidateRefresh();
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
    if(!address||checking()||!agents().some(a=>a.address===address&&a.pane)) return;
    await run('layout.select',{stack:this.stackId,child:'ops-agent'});
    if(agents().some(a=>a.address===address&&a.pane))await run('agent.focus',{terminal:address});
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
    for(const a of aList) card=card.child(a.background?text(`${names.get(a.address)?.displayName||a.program?.name||"Agent"} · Background (no attached pane)`,t.muted,10).whitespace_normal():button(`focus-${i.identifier}-${a.address}`,`Open ${names.get(a.address)?.displayName||a.program?.name||'agent'}`,false,t,()=>this.focus(a.address)));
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
  copyHelpCommand(id,command,cx){
    if(checking())return;
    try{
      if(typeof cx.write_to_clipboard!=='function')throw new Error('Unavailable');
      cx.write_to_clipboard(command);
      this.helpCopy={id,message:'Copied'};
    }catch(_){this.helpCopy={id,message:'Copy not available'};}
    cx.notify();
  }
  selectHelpTopic(topic,cx){
    this.helpCopy=null;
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
        {title:'Attention and agents',parts:['Attention shows current requests and blockers. Open the native agent terminal to respond. The agent roster can link agents to exact current tickets. Spaces lists existing native workspaces even when no agent reports a status.']},
        {title:'Digest and Projects',parts:['Delivery and current flow for selected projects. Today and Last 7 days affect dated totals, not current work.']},
        {title:'Activity',parts:['Observed agent, ticket and PR transitions. These are not proof of task completion or an audit log.']},
        {title:'About this installation',parts:['Engineering Ops is a standalone Herdr desktop mod. Version '+APP_VERSION+' is the installed mod version, not the Herdr core version.']}
      ]},
      // Curated user-facing milestones, newest first. Group related maintenance
      // revisions; keep detailed implementation notes in the repository changelog.
      {key:'changelog',label:'Changelog',title:'What is new',intro:'Highlights by release: features, workflow changes and system improvements.',sections:[
        {title:'v0.4.2: Service recovery',parts:['Provider workers and the Android bridge supervisor recover independently after an unexpected exit, with bounded retry delays. The optional dedicated tmux service console continues running when the SSH client detaches or Herdr closes.','The Android companion has clearer connection diagnostics and automatic trusted-device reconnection. After a host reboot, explicitly start services again.'],topic:'recovery',linkLabel:'Startup and recovery guide'},
        {title:'v0.4.1: Structured agent reports',parts:['Agents can opt in to report decisions, progress and handoffs for their current scoped ticket. Review reports in the desktop Reports view and Android companion. Reports are read-only agent assertions, separate from verified checks or approval requests.']},
        {title:'v0.4.0: Guided setup',parts:['Find first-time setup instructions in Help, configure reviewed service folders and optional bridge settings in Services, and prepare review-only Codex and Claude Code project-local reporting hooks.'],topic:'setup',linkLabel:'Setup guide'},
        {title:'v0.3.9: Current agent assignments',parts:['Current ticket reports follow logical prompts across tool approval turns. Opted-in agents can declare their assignment in the first line of a prompt. Verified background agents appear in the roster without inventing terminal focus.'],topic:'reporting',linkLabel:'Agent reporting guide'},
        {title:'v0.3.8: Integration health',parts:['Health separates Core inventory, provider heartbeat and cache evidence, and the optional bridge listener observation. Light mode uses improved contrast and responsive status cards. A desktop listener does not prove an authenticated phone connection.']},
        {title:'v0.3.7: Workspaces and service controls',parts:['Spaces shows existing workspaces separately from live agent reports. Services provides explicit setup, service status, owner-confirmed starts and graceful stops without terminating coding agents.']},
        {title:'v0.3.6: Delivery and project dashboards',parts:['Daily digest and Projects show scoped delivery totals, current ticket flow and PR attention. Today and Last 7 days provide comparable delivery periods. Missing or stale sources remain unavailable.']},
        {title:'v0.3.5: Local activity history',parts:['Optional 1, 7 or 30 day local retention preserves up to 500 reduced observations. Compact activity rows, exact ticket context and paged Board lanes improve navigation without adding provider polling.'],topic:'history',linkLabel:'Activity and privacy guide'},
        {title:'v0.3.2 to v0.3.4: Attention and activity',parts:['A prioritized Attention Center distinguishes current agent requests from PR review, CI and delivery issues. Activity shows recent scoped agent, ticket and PR transitions with current-context navigation.']}
      ]},
      {key:'setup',label:'Setup guide',title:'Set up Engineering Ops',intro:'Follow these steps in a fresh installation. Existing workers and agents can stay in place.',sections:[
        {title:'1. Connect data sources',parts:['Select your Linear team and projects. GitHub is optional. Discovery uses read-only keys at hidden prompts.'],topic:'integrations',linkLabel:'Integration instructions'},
        {title:'2. Choose service folders',parts:['Select the reviewed desktop source folder and runtime in Services. Add the optional Android bridge folder if needed. Saving does not start services.'],action:'services'},
        {title:'3. Check before starting',parts:['In Services, review Check service status before starting any workers. A local bridge observation is not proof of phone connectivity. Do not start a duplicate console.'],action:'services'},
        {title:'Agent ticket reporting (optional)',parts:['Prepare review-only Codex and Claude Code hooks in WSL/Linux. Review and opt in separately in fresh disposable sessions.'],topic:'reporting',linkLabel:'Reporting instructions'},
        {title:'Android companion (optional)',parts:['Keep the authenticated SSH forward and verify trust on the phone. Check connectivity on the phone.'],topic:'mobile',linkLabel:'Android instructions'}
      ]},
      {key:'integrations',label:'Linear & GitHub',title:'Connect Linear and GitHub',intro:'Connect read-only data sources and select the projects to monitor.',sections:[
        {title:'Discover your data sources',parts:[
          'In the desktop repository, use Python 3. Replace /path/to/app-home with your actual Herdr home. Use dedicated read-only credentials at the hidden prompts.',
          cmd('Linear discovery','python3 scripts/portable_linear.py --home /path/to/app-home discover'),
          cmd('GitHub discovery','python3 scripts/portable_github.py --home /path/to/app-home discover --repository owner/repo')]},
        {title:'Choose a team and projects',parts:['Open Integrations, choose a team and projects, optionally map one GitHub repository, then save.'],action:'integrations'},
        {title:'Start and refresh watchers',parts:[
          'The combined foreground console is the recommended desktop-only startup. No mobile repository, bridge, SSH or pairing is required. Use the same operating system as your former watchers and do not run both methods together.',
          cmd('Start configured providers','python3 scripts/services.py --home /path/to/app-home start'),
          'Alternatively, start the individual foreground watchers:',
          cmd('Linear watcher','python3 scripts/portable_linear.py --home /path/to/app-home watch'),
          cmd('GitHub watcher','python3 scripts/portable_github.py --home /path/to/app-home watch'),
          'On Windows PowerShell use py instead of python3 and the Windows app-home path. Ctrl+C stops a foreground watcher. Reload asks running workers to refresh. Click a sync status to diagnose cached or unavailable sources.']}
      ]},
      {key:'history',label:'Activity & privacy',title:'Local activity and privacy',intro:'Choose whether to retain reduced activity observations on your computer.',sections:[
        {title:'Enable and clear activity history',parts:['History is off by default. Choose 1d, 7d or 30d in Activity to save up to 500 reduced observations locally. Clear history empties the saved entries; Off / clear also disables retention.'],action:'activity'},
        {title:'What is saved',parts:['The local plaintext history file is data/engineering-ops/activity-history.json under the Herdr app home. It stores reduced scoped observations, not terminal output, prompts or credentials.']},
        {title:'Coverage and limitations',parts:['The desktop view must be running to observe changes. Missed samples cannot be reconstructed. Stale sources show unavailable counts rather than zero.']}
      ]},
      {key:'recovery',label:'Startup & shutdown',title:'Shutdown and restore work',intro:'Preserve workspaces and recover the intended conversations without automatically repeating work.',sections:[
        {title:'Before a full computer restart',parts:['Check Agents and Attention for working agents, pending requests and decisions. Finish or explicitly interrupt work in its own terminal. Save files and verify important changes and handoff notes in the correct checkout. Record the original agent program, profile, session ID and working directory locally. Do not kill sessions, close their Spaces or approve commands just to shut down.']},
        {title:'Stop and close safely',parts:['Stop foreground integration watchers using Ctrl+C in their own terminals once no refresh is running. Stop any supervised mobile bridge using its documented normal stop procedure if installed. Close the desktop normally. Do not force-stop the core or WSL. A desktop-only restart differs from a computer reboot: retained shells can reappear without the agent process. A reboot does not guarantee unsaved process state will survive.']},
        {title:'After starting your computer',parts:['Use your reviewed existing startup method only once. Connect the original machine, then choose Spaces in the right rail. A ready Space with Shell only or No agent reporting is not an active agent. If the connection or layout is unavailable, resolve it in Herdr before attempting to restore anything. Check the exact shell, agent program and session before resuming. Never run a resume command inside an already-running agent prompt.']},
        {title:'Restore a conversation',parts:['In the original space at a clean shell prompt, use the same executable, profile, session ID and working directory used before shutdown. Examples are placeholders, not commands for your personal installation. Preserve any prior permission mode and manually verify the restored conversation before assigning new work.',
          cmd('Codex in Bash','CODEX_HOME="/path/to/original/codex-home" /path/to/codex resume SESSION_ID'),
          cmd('Claude Code in Bash (plan mode if that was the original mode)','CLAUDE_CONFIG_DIR="/path/to/original/claude-config" /path/to/claude --permission-mode plan --resume SESSION_ID'),
          'Do not use the most recent session as a substitute for a verified ID. Resume restores context, not assurance that the previous task is still correct or complete.']},
        {title:'Configure Services',action:'services',parts:['In Services, select Windows / WSL if your worker scripts run in WSL, or Linux if the app and scripts run on native Linux. The WSL distribution is the installed Linux environment; use the existing non-root Linux username that owns your workers.',cmd('Find installed WSL distributions (PowerShell)','wsl -l -q'),cmd('Find your Linux username (WSL)','whoami'),'Desktop source folder is the reviewed repository containing scripts/services.py, not the Windows Herdr app installation. Mobile source folder is the optional repository containing bridge/run-supervised.sh. Leave it blank for desktop-only use.',cmd('Find the absolute path from inside each checkout (WSL/Linux)','pwd'),'Browse can select a folder in the chosen WSL distribution or a standard mounted Windows drive on supported runtimes. Enable only the mobile options you use: approvals for permission requests, terminal previews for agent output (which may contain private data), and activity events for observed changes. Save setup stores paths and options on this computer only. The saved configuration remains visible beside or below the service controls; select Edit setup to change it. Saving starts no services and does not verify that the folders exist. Use Check service status to test the configuration. Starting services selects a separate service Space for the prompts. Click any agent in the Agents rail to return to its terminal; the service console keeps running in its own Space. Do not close that Space while services are running. Do not share screenshots of your actual setup.']},
        {title:'Start and stop services together',action:'services',parts:['Open Services, configure the local reviewed desktop checkout, then review and open a visible service terminal. Use the existing source folder containing scripts/services.py (not the app installation folder); run pwd in the checkout or use Browse on supported runtimes. No commands run on opening Help. From a reviewed desktop checkout, start the visible service console after confirming no previous workers are running or scheduled to start. Enter separate read-only keys at the hidden prompts. Keep the console open. Desktop-only use needs no mobile repository, bridge, SSH or pairing.',cmd('Check Linear and GitHub status','python3 scripts/services.py --home /path/to/app-home status'),cmd('Start both configured providers','python3 scripts/services.py --home /path/to/app-home start'),'For an existing manually operated trusted bridge in WSL, the service console can also own its supervisor. Use the original reviewed mobile checkout and only the bridge features you previously enabled.',cmd('Both providers and existing Windows/WSL bridge (optional features shown)','python3 scripts/services.py --home /mnt/c/Users/YOUR_WINDOWS_USER/.config/herdr-app --bridge-repo /path/to/mobile-checkout --bridge-windows-core --bridge-approvals --bridge-terminal-view --bridge-activity-events start'),'Before stopping, resolve pending requests in the real agent terminals. Press Ctrl+C in the service console, or use the stop command below in a second visible WSL terminal with the same app home and original Linux user. Confirm STOP and wait for the shutdown result. The stop command needs no bridge options or credentials.',cmd('Stop the matching foreground console (WSL/Linux)','python3 scripts/services.py --home /path/to/app-home stop'),'If stop is unconfirmed, inspect the original console before closing or rebooting. Windows-native or older consoles use Ctrl+C. Confirm providers are stopped, any owned bridge is offline and agent terminals are preserved.']},
        {title:'Keep services running in a dedicated tmux session (optional)',parts:['On an existing non-root WSL/Linux account with tmux installed, open the combined service console in a dedicated session. Keep the same reviewed checkout and enabled bridge options; never start a second console while one is running.',cmd('Start a dedicated desktop-only service session','python3 scripts/services.py --home /path/to/app-home --tmux start'),'For an optional existing trusted Android bridge, include your normal bridge flags in the same command. Confirm START and enter keys at the hidden prompts. Detach with Ctrl+B, then D. The session continues independently of the SSH client and desktop UI.',cmd('List existing tmux sessions','tmux ls'),'Reattach to the dedicated session if needed. A terminated tmux server or computer reboot requires an owner start and credentials again. Use the matching stop command when intentionally shutting down. The Android SSH forward must remain active.']},
        {title:'Restart the desktop only',parts:['The installed Herdr guide documents app.restart for saving layout documents and restarting the desktop while keeping terminals running. Use the native command palette if supported, after checking agent state. This does not restart the operating system.']}
      ]},
      {key:'mobile',label:'Android & bridge',title:'Connect the Android companion',intro:'Pair your phone once through an authenticated SSH tunnel.',sections:[
        {title:'Start the desktop bridge',parts:[
          'The bridge is optional for desktop-only users and required for the Android app. If the combined desktop service console is already running the bridge, do not start another. Otherwise, in the mobile repository in WSL, run as your normal Linux user. Example for Windows-native Herdr (replace YOUR_WINDOWS_USER). Check for an existing bridge before starting another.',
          cmd('Check whether the bridge is running',"pgrep -af 'bridge/(supervise|server)\\.py'"),
          cmd('Start the supervised bridge','bash bridge/run-supervised.sh --home /mnt/c/Users/YOUR_WINDOWS_USER/.config/herdr-app --windows-core --enable-activity-events')]},
        {title:'Configure your SSH forward',parts:['In Termius, forward phone loopback 127.0.0.1:18765 to bridge loopback 127.0.0.1:18765 over authenticated SSH. Do not expose the bridge port to the internet.']},
        {title:'Pair a trusted phone',parts:[
          cmd('Generate a one-time enrollment code','python3 bridge/pairing.py enroll'),
          'In Android Connection settings, enter the local port, remember this phone, and pair once with the one-time code. Keep the code private.',
          cmd('Check trusted device status','python3 bridge/pairing.py status')]},
        {title:'Reconnect and recover',parts:['A trusted phone should reconnect after normal tunnel or bridge restarts. Open Help & setup in Android for optional features, recovery and device revocation. Keep the host awake and the forward active.']}
      ]},
      {key:'reporting',label:'Agent reporting',title:'Set up current ticket reporting',intro:'Opt in separately for Codex and Claude Code in a fresh project-local session.',sections:[
        {title:'Generate review candidates',parts:['In the reviewed desktop repository in WSL/Linux, choose a disposable project folder. The helper reads only the two project-local hook configs, preserves unrelated settings, and creates private candidate files outside the project. It does not install or execute hooks.',cmd('Prepare both reporting candidates','python3 scripts/setup_reporting.py --workspace /path/to/disposable-workspace'),'Review the candidates locally; they may contain existing private settings. Never share them. Apply only reviewed changes through the CLI normal trust workflow. Do not overwrite active configs or change global hook settings.']},
        {title:'Report a ticket',parts:['Use the first nonblank line of each controlling prompt, for example Assignment: ENG-101. Repeat it on follow-up prompts. Use Assignment: none or Assignment: unknown when appropriate. An untagged prompt does not guess or retain the old current assignment.']},
        {title:'Verify a fresh disposable session',parts:['Launch the chosen CLI in a new isolated Herdr terminal with the inherited Core terminal identity and socket. Follow docs/CURRENT_TICKET_REPORTING.md for native acceptance. Verify the exact ticket and description on desktop and mobile. No existing agent is restarted by this guide.']}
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
    const command=(p,id)=>v_flex().w_full().min_w(0).gap(4).flex_none()
      .child(h_flex().items_center().gap(5).min_w(0).flex_wrap()
        .child(text(p.label,t.muted,11).font_semibold().whitespace_normal().flex_1().min_w(0))
        .child(button(id+'-copy',this.helpCopy?.id===id?this.helpCopy.message:'Copy',false,t,(_,c)=>this.copyHelpCommand(id,p.command,c)).h(24)))
      .child(div().w_full().min_w(0).p(8).rounded(5).bg(t.raised).text_size(12).text_color(t.foreground).whitespace_normal().child(p.command));
    const line=()=>div().w_full().h(1).bg(t.border).flex_none();
    const section=(part,prefix)=>v_flex().id(prefix).w_full().min_w(0).gap(7).flex_none()
      .child(text(part.title,t.foreground,14).font_semibold().whitespace_normal())
      .children(part.parts.map((p,i)=>typeof p==='string'?paragraph(p):command(p,prefix+'-command-'+i)))
      .children(part.topic?[h_flex().child(button(prefix+'-open',part.linkLabel,false,t,(_,c)=>this.selectHelpTopic(part.topic,c)))]:part.action==='integrations'?[h_flex().child(button(prefix+'-open','Open integrations',false,t,(_,c)=>this.openIntegrations(c)))]
        :part.action==='services'?[h_flex().child(button(prefix+'-open','Open Services',false,t,(_,c)=>this.openServices(c)))]:part.action==='activity'?[h_flex().child(button(prefix+'-open','Open activity',false,t,(_,c)=>{this.mode='activity';c.notify();}))]:[]);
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
    const article=v_flex().id('help-article').w_full().max_w(!words.length&&topic.key==='setup'?1180:860).min_w(0).gap(13).p(12).flex_none();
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
      if(topic.key==='setup'){
        const cols=this.width>=1280?3:this.width>=920?2:1;
        const groups=[topic.sections.slice(0,3),topic.sections.slice(3)];
        let index=0;
        for(const [groupNo,group] of groups.entries()){
          const count=Math.min(cols,group.length);
          for(let i=0;i<group.length;i+=count){
            const cards=group.slice(i,i+count).map(part=>v_flex().id('help-setup-card-'+index).flex_1().min_w(0).p(10).rounded(6).border(1).border_color(t.border).bg(t.raised).child(section(part,'help-section-setup-'+index++)));
            article.child(h_flex().id('help-setup-row-'+groupNo+'-'+i).gap(8).items_stretch().flex_none().children(cards));
          }
        }
      }else topic.sections.forEach((part,i)=>{if(i)article.child(line());article.child(section(part,'help-section-'+topic.key+'-'+i));});
    }
    const scroll=v_flex().id('help-scroll-'+(query?'results':topic.key)).flex_1().min_h(0).min_w(0).overflow_y_scrollbar()
      .bg(t.surface).rounded(6).border(1).border_color(t.border).child(article);
    const pane=v_flex().id('ops-help-panel').flex_1().min_h(0).gap(7).child(header);
    if(!wide&&this.helpSearchInput)pane.child(search.w_full().flex_none());
    if(wide)pane.child(h_flex().id('help-columns').w_full().items_stretch().gap(8).flex_1().min_h(0).child(nav).child(scroll));
    else pane.child(nav).child(scroll.w_full());
    return pane;
  }

  structuredPanel(t,dark,reports,names,current,cx){
    const panel=v_flex().id('ops-structured-reports').flex_1().min_h(0).gap(8);
    const filters=[['all','All'],['decision','Decisions'],['progress','Progress'],['handoff','Handoffs']];
    panel.child(h_flex().items_center().gap(6).flex_wrap()
      .child(text('Agent reports',t.foreground,15).font_semibold())
      .children(filters.map(([k,label])=>button('report-kind-'+k,label,this.structuredKind===k,t,(_,c)=>{this.structuredKind=k;c.notify();}))));
    panel.child(text('Agent-reported, read-only. Review decisions in the agent terminal; test claims are not CI evidence.',t.muted,11).whitespace_normal());
    const selected=reports.filter(r=>this.structuredKind==='all'||r.kind===this.structuredKind);
    const cards=v_flex().id('ops-structured-scroll').flex_1().min_h(0).overflow_y_scrollbar().gap(7);
    if(!selected.length)cards.child(text(current?'No current reports for this selection. Enable reporting in a fresh agent session.':'Current Linear evidence is unavailable. Reports are hidden.',t.muted,12).whitespace_normal());
    selected.slice(0,150).forEach((r,i)=>{
      const p=r.data,kind=r.kind;
      const card=v_flex().id('structured-card-'+i).w_full().min_w(0).flex_none().gap(6).p(10).rounded(6).border(1).border_color(t.border).bg(t.surface)
        .child(h_flex().gap(7).items_center().flex_wrap()
          .child(badge(kind==='decision'?'Decision needed':kind==='progress'?'Progress':'Handoff',tone(kind==='decision'?'review':'working',dark)))
          .child(text(names.get(r.address)?.displayName||r.address,t.foreground,12).font_semibold())
          .child(this.ticketLink(r.ticket,'report-ticket-'+i,t)));
      const field=(label,value)=>card.child(text(label,t.muted,11)).child(text(value,t.foreground,12).whitespace_normal());
      if(kind==='decision'){
        field('Question',p.question);
        p.options.forEach((o,n)=>field(n+1===p.recommendation?'Recommended option':'Alternative',o));
        field('Reason',p.reason);
      }else if(kind==='progress'){
        field('Reported status',p.state.replace(/-/g,' '));
        field('Progress',p.summary);field('Tests (agent reported)',p.tests.replace(/-/g,' '));field('Next',p.next);
      }else{
        field('Intended recipient',p.recipient);field('Handoff',p.summary);field('Verification (agent reported)',p.verification);field('Next',p.next);
      }
      cards.child(card);
    });
    if(selected.length>150)cards.child(text('Showing first 150 reports. Select one report type to narrow the list.',t.muted,11));
    return panel.child(cards);
  }
  render(cx){
    const dark=settings().dark; const t=engineeringTheme(theme(),dark); const terminals=liveTerminalRecords(herdrApi); const list=includeBackgroundAgents(agents(),terminals); const paneList=panes(); const tracked=trackingState(herdrApi); const matches=matchTrackedAgents(list,tracked.state,terminals);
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
    const structured=structuredAgentReports(list,terminals,scoped,linearCurrent&&!this.workerStatusError);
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
      button('ops-structured',structured.some(r=>r.kind==='decision')?'Reports ('+structured.filter(r=>r.kind==='decision').length+' decisions)':'Reports',this.mode==='structured',t,(_,cx)=>{this.mode='structured';cx.notify();}),
      button('ops-health-nav','Health',this.mode==='health',t,(_,cx)=>{this.mode='health';cx.notify();}),
      button('ops-inbox',`Attention (${inbox.length})${!linearCurrent||(githubInScope&&gh.stale)?' · partial':''}`,this.mode==='inbox',t,(_,cx)=>{this.mode='inbox';this.attentionSelection=null;this.attentionNotice='';cx.notify();})
    ];
    const agentStatus=[
      badge(`${working} working`,tone(working?'working':'backlog',dark)),
      badge(`${blocked} need you`,tone(blocked?'blocked':'backlog',dark)),
      ...(approvals?[badge(`${approvals} approval${approvals===1?'':'s'}`,tone('blocked',dark))]:[]),
      ...(decisions?[badge(`${decisions} decision${decisions===1?'':'s'}`,tone('review',dark))]:[])
    ];
    const presets=SPLIT_PRESETS.map(p=>button(`ops-size-${p.key}`,p.label,false,t,(_,cx)=>this.resizeSplit(p,cx)));
    const projects=['help','services'].includes(this.mode)?[]:this.mode==='integrations'?[button('ops-catalog-reload','Reload catalog',false,t,(_,cx)=>{if(!this.setupSaving)this.openIntegrations(cx);})]:this.mode==='health'?[text('All integrations',t.muted,11).flex_none()]:['All',...(this.config?.linear.projects||[])].map((p,idx)=>button(`project-${idx}`,p,this.project===p,t,(_,cx)=>{this.project=p;this.prTicket=null;this.prNumber=null;this.prFilter='all';this.attentionSelection=null;this.attentionNotice='';cx.notify();}));
    const backlog=this.mode==='board'&&this.snapshot&&!query?[toggleBacklog]:[];
    const reviews=['digest','projects','activity','help','services','structured'].includes(this.mode)||this.mode==='health'||this.mode==='integrations'||(this.mode==='board'&&query)?[]:[reviewControl];
    const ci=this.mode==='health'||this.mode==='integrations'?[]:[ciStatus];
    const stalled=this.refreshStalled();
    const reload=this.mode==='health'?button('ops-refresh',stalled?'Retry evidence':this.loading?'Reading evidence.':'Refresh evidence',this.loading&&!stalled,t,(_,cx)=>this.refresh(cx)):
      button('ops-refresh',stalled?'Retry view':syncing?'Refreshing…':this.requestError?'Reload failed':workerOnline(this.worker)||workerOnline(this.githubWorker)?'Reload':'Refresh view',syncing,t,(_,cx)=>this.requestSync(cx));
    const servicesButton=button('ops-services','Services',this.mode==='services',t,(_,cx)=>this.openServices(cx));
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
      toolbarRow('ops-title-row',row().child(title).child(version).children(nav).child(div().flex_1()).children(agentStatus).child(servicesButton).child(integrationButton).child(settingsButton).child(helpButton)),
      toolbarRow('ops-project-row',row().children(searchControls).children(projects).children(backlog).children(reviews).child(div().flex_1()).children(presets).children(ci).child(linearStatus).child(githubStatus).child(reload))
    ]:[
      toolbarRow('ops-title-row',row().child(title).child(version).child(div().flex_1()).child(helpButton)),
      toolbarRow('ops-nav-row',row().children(nav).child(div().flex_1()).children(agentStatus).child(reload).child(servicesButton).child(integrationButton).child(settingsButton)),
      toolbarRow('ops-project-row',row().children(searchControls).children(projects).children(backlog).child(div().flex_1()).children(reviews).children(presets).children(ci).child(linearStatus).child(githubStatus))
    ];
    const root=v_flex().id('engineering-ops-root').on_size_change((size,cx)=>{if(this.width!==size.width){this.width=size.width;cx.notify();}}).size_full().bg(t.chrome).gap(6).p(9).children(header).children(this.refreshNotice?[text(this.refreshNotice,t.muted,11).flex_none()]:[]).children(this.mode==='board'&&this.searchError?[text(this.searchError,t.blocked,10).flex_none()]:[]).children(this.mode==='board'&&hiddenActive.length?[this.hiddenActiveRow(hiddenActive,t,dark,linearCurrent)]:[]);
    let body;
    if(this.mode==='help'){
      body=this.helpPanel(t);
    } else if(this.mode==='services'){
      body=this.servicesPanel(t,dark,health,list);
    } else if(this.mode==='integrations'){
      body=this.integrationsPanel(t,dark);
    } else if(this.mode==='health'){
      body=this.healthPanel(t,dark,health,list);
    } else if(['digest','projects'].includes(this.mode)){
      body=this.reportPanel(t,dark,roster,linearCurrent,!gh.stale,cx);
    } else if(this.mode==='structured'){
      body=this.structuredPanel(t,dark,structured,names,linearCurrent&&!this.workerStatusError,cx);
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
