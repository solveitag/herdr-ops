import { View, div } from 'gpui-kit';
import * as kit from 'gpui-kit';
import * as base from 'gpui-base';
import { h_flex, v_flex } from 'gpui-base';
import * as herdrApi from 'herdr';
import { agents, panes, appHome, readTextFile, writeTextFile, checking, run, theme, settings, commands } from 'herdr';
import { laneFor, SEARCH_KEY, normalizeSearch, sharedSearch, searchedIssues, hiddenActiveTickets, isActiveAgent, linearIssueUrl, matchTrackedAgents, trackedAgentRoster, trackingState, liveTerminalRecords, visibleBoardLanes, filterIssues, freshness, attentionGroups, workerOnline, syncHealth, githubFreshness, visiblePRs, matchPRs, checkBadge, prCardBadge, PR_FILTERS, filterPRs, prCounts, prFilterNeedsLive, SPLIT_PRESETS, parseIntegrationConfig, parseLinearCatalog, catalogCurrent, selectedConfig, parsePortableBoard, parseGithubCatalog, withGithubMapping, parsePortableGithub, parseScopedWorker, sameScope } from './model.js';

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
const agentTone=(status,dark)=>tone(status==='blocked'?'blocked':status==='working'?'working':status==='done'?'done':'backlog',dark);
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
    this.searchInput=null;this.searchError='';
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
    if(this.loading||this.setupSaving||checking())return;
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
          this.pending=null;this.requestError='';this.project='All';this.prTicket=null;this.prNumber=null;this.prFilter='all';
        }
        this.config=config;this.activeRaw=raw;this.snapshot=board;this.githubSnapshot=github;
        this.worker=linear;this.githubWorker=ghWorker;this.error=linearError;this.githubError=githubError;
        this.workerStatusError=linearStatusError;this.githubStatusError=githubStatusError;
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
      this.githubError=this.error;cx.notify();
    }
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
    if(checking()||this.setupSaving||this.setupLoading) return;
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
          await writeTextFile(path,payload,current);
          if(await readTextFile(path)!==payload) throw new Error('Save not confirmed');
          this.configRaw=payload;this.config=next;this.setupPrevious=next;this.draftGithub=undefined;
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
  card(i, matches, t, dark, names){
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
    const prs=matchPRs(i,this.snapshot,this.githubSnapshot);
    if(prs.length){
      const stale=githubFreshness(this.githubSnapshot,this.githubWorker,this.githubError).stale;
      const ci=prCardBadge(prs,stale);
      const prLabel=`#${prs[0].number}${prs.length>1?` +${prs.length-1}`:''}`;
      card=card.child(h_flex().gap(4).items_center().min_w(0)
        .child(button(`pr-card-${i.identifier}`,prLabel,false,t,(_,cx)=>this.showPRs(i.identifier,cx)))
        .child(badge(ci.label,tone(ci.tone,dark))));
    }
    for(const a of aList) card=card.child(button(`focus-${i.identifier}-${a.address}`,`Open ${names.get(a.address)?.displayName||a.program?.name||'agent'}`,false,t,()=>this.focus(a.address)));
    return card;
  }
  laneColumn(lane, scoped, matches,t,dark,names,linearCurrent){
    const list=scoped.filter(i=>laneFor(i)===lane.key);
    const c=tone(lane.key,dark);
    const cachedReview=lane.key==='review'&&!linearCurrent;
    return v_flex().id(`lane-column-${lane.key}`).min_w(0).flex_1().h_full().gap(5).rounded(7).bg(c.wash).p(5)
      .child(h_flex().h(30).flex_none().px(7).rounded(5).bg(c.fill).items_center().gap(7).child(dot(c.ink)).child(div().text_size(12).font_semibold().text_color(c.ink).child(lane.label)).child(div().flex_1()).child(text(cachedReview?`${list.length} cached`:list.length,c.ink,12)))
      .child(v_flex().id(`scroll-${lane.key}`).flex_1().min_h(0).overflow_y_scrollbar().gap(5)
        .children(list.length?list.map(i=>this.card(i,matches,t,dark,names)):[text(cachedReview?'No cached tickets':'No tickets',t.muted,11)]));
  }
  render(cx){
    const t=theme(); const dark=settings().dark; const list=agents(); const paneList=panes(); const tracked=trackingState(herdrApi); const terminals=liveTerminalRecords(herdrApi); const matches=matchTrackedAgents(list,tracked.state,terminals);
    const roster=trackedAgentRoster(list,this.snapshot,paneList,tracked.state,terminals);const names=new Map(roster.map(a=>[a.address,a]));
    const query=sharedSearch(herdrApi);const scoped=filterIssues(this.snapshot,this.project);const boardIssues=searchedIssues(this.snapshot,this.project,query,roster);const gh=githubFreshness(this.githubSnapshot,this.githubWorker,this.githubError);const prs=visiblePRs(this.githubSnapshot,this.project);const sync=freshness(this.snapshot);
    const githubInScope=Boolean(this.config?.github&&(this.project==='All'||this.project===this.config.github.project));
    const ghCounts=prCounts(prs,gh.stale||!this.githubSnapshot||!githubInScope);
    const linearCurrent=Boolean(this.snapshot)&&!sync.stale&&!this.error&&this.snapshot?.source==='linear'&&workerOnline(this.worker)&&this.worker?.phase==='idle';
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
    const hiddenActive=hiddenActiveTickets(this.snapshot,this.project,roster,boardIssues.filter(i=>visibleKeys.includes(laneFor(i))),query);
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
      button('ops-inbox',`Attention (${inbox.length})${!linearCurrent||(githubInScope&&gh.stale)?' · partial':''}`,this.mode==='inbox',t,(_,cx)=>{this.mode='inbox';cx.notify();})
    ];
    const agentStatus=[
      badge(`${working} working`,tone(working?'working':'backlog',dark)),
      badge(`${blocked} need you`,tone(blocked?'blocked':'backlog',dark)),
      ...(approvals?[badge(`${approvals} approval${approvals===1?'':'s'}`,tone('blocked',dark))]:[]),
      ...(decisions?[badge(`${decisions} decision${decisions===1?'':'s'}`,tone('review',dark))]:[])
    ];
    const presets=SPLIT_PRESETS.map(p=>button(`ops-size-${p.key}`,p.label,false,t,(_,cx)=>this.resizeSplit(p,cx)));
    const projects=this.mode==='integrations'?[button('ops-catalog-reload','Reload catalog',false,t,(_,cx)=>{if(!this.setupSaving)this.openIntegrations(cx);})]:this.mode==='health'?[text('All integrations',t.muted,11).flex_none()]:['All',...(this.config?.linear.projects||[])].map((p,idx)=>button(`project-${idx}`,p,this.project===p,t,(_,cx)=>{this.project=p;this.prTicket=null;this.prNumber=null;this.prFilter='all';cx.notify();}));
    const backlog=this.mode==='board'&&this.snapshot&&!query?[toggleBacklog]:[];
    const reviews=this.mode==='health'||this.mode==='integrations'||(this.mode==='board'&&query)?[]:[reviewControl];
    const ci=this.mode==='health'||this.mode==='integrations'?[]:[ciStatus];
    const reload=button('ops-refresh',syncing?'Refreshing…':this.requestError?'Reload failed':workerOnline(this.worker)||workerOnline(this.githubWorker)?'Reload':'Refresh view',syncing,t,(_,cx)=>this.requestSync(cx));
    const integrationButton=button('ops-integrations','Integrations',this.mode==='integrations',t,(_,cx)=>this.openIntegrations(cx));
    const settingsButton=button('ops-settings','⚙ Settings',false,t,()=>run('app.settings',{section:'look'}));
    const searchControls=this.mode==='board'?[
      ...(this.searchInput?[this.searchField(t,query)]:[]),
      ...(query?[button('ops-search-clear','Clear',false,t,(_,cx)=>this.clearSearch(cx)),text(`${boardIssues.length} tickets`,t.muted,11).flex_none()]:[])
    ]:[];
    const row=()=>h_flex().items_center().gap(6);
    const header=this.width>=1200?[
      toolbarRow('ops-title-row',row().child(title).children(nav).child(div().flex_1()).children(agentStatus).children(presets).child(integrationButton).child(settingsButton)),
      toolbarRow('ops-project-row',row().children(searchControls).children(projects).children(backlog).children(reviews).child(div().flex_1()).children(ci).child(linearStatus).child(githubStatus).child(reload))
    ]:[
      toolbarRow('ops-title-row',row().child(title).child(div().flex_1()).children(presets).child(linearStatus)),
      toolbarRow('ops-nav-row',row().children(nav).child(div().flex_1()).children(agentStatus).child(reload).child(integrationButton).child(settingsButton)),
      toolbarRow('ops-project-row',row().children(searchControls).children(projects).children(backlog).child(div().flex_1()).children(reviews).children(ci).child(githubStatus))
    ];
    const root=v_flex().id('engineering-ops-root').on_size_change((size,cx)=>{if(this.width!==size.width){this.width=size.width;cx.notify();}}).size_full().bg(t.chrome).gap(6).p(9).children(header).children(this.mode==='board'&&this.searchError?[text(this.searchError,t.blocked,10).flex_none()]:[]).children(this.mode==='board'&&hiddenActive.length?[this.hiddenActiveRow(hiddenActive,t,dark,linearCurrent)]:[]);
    let body;
    if(this.mode==='integrations'){
      body=this.integrationsPanel(t,dark);
    } else if(this.mode==='health'){
      body=this.healthPanel(t,dark,health);
    } else if(this.mode==='prs'){
      body=this.prPanel(t,dark,gh.stale);
    } else if(this.mode==='inbox'){
      const itemRow=(item,idx)=>{
          const c=tone(item.kind==='blocked'||item.kind==='github'?'blocked':item.kind==='review'||item.kind==='decision'?'review':'backlog',dark);
          return h_flex().id(`attention-${idx}`).items_center().gap(8).p(7).bg(c.wash).rounded(6).border(1).border_color(t.border).flex_none()
            .child(dot(c.ink)).child(v_flex().flex_1().min_w(0).gap(4).child(text(item.title,t.foreground,12).whitespace_normal()).child(text(item.detail,c.ink,11).whitespace_normal()))
            .children(item.address?[button(`attention-open-${idx}`,'Open terminal',false,t,()=>this.focus(item.address))]:item.pr?[button(`attention-pr-${idx}`,'View PR',false,t,(_,cx)=>this.showPRs(null,cx,item.pr))]:[]);
      };
      body=v_flex().id('ops-attention').flex_1().min_h(0).overflow_y_scrollbar().gap(5)
        .child(text('Needs attention',t.foreground,12).flex_none())
        .children(!linearCurrent||githubInScope&&gh.stale?[text('Some sources are unavailable or stale; counts include verified current signals only.',t.blocked,11).whitespace_normal().flex_none()]:[])
        .children(inbox.length?inbox.map(itemRow):[text('No current blockers, decisions or reviews reported.',t.muted,11).flex_none()])
        .child(h_flex().items_center().gap(5).flex_none().child(text('Agent coverage',t.foreground,12)).child(badge(linearCurrent&&tracked.available?String(coverage.length):'Unknown',tone('backlog',dark))))
        .child(text('Informational only. In-progress tickets may be manual work, monitoring, or awaiting an explicit assignment.',t.muted,11).whitespace_normal().flex_none())
        .children(tracked.available?coverage.map((item,idx)=>itemRow(item,`coverage-${idx}`)):[text(tracked.error,t.blocked,11).whitespace_normal()]);
    } else if(!this.snapshot){
      body=v_flex().flex_1().justify_center().items_center().gap(8).child(text(this.error||(this.config?'Awaiting a snapshot':'Choose your Linear team and projects'),t.foreground,14)).child(button('ops-open-setup','Integrations',false,t,(_,cx)=>this.openIntegrations(cx)));
    } else if(this.width<1040){
      body=v_flex().flex_1().min_h(0).gap(8)
        .child(toolbarRow('ops-lane-picker',h_flex().items_center().gap(5).children(lanes.map(l=>button(`lane-${l.key}`,`${l.label} (${l.key==='review'&&reviewCount===null?'unknown':boardIssues.filter(i=>laneFor(i)===l.key).length})`,activeLane.key===l.key,t,(_,cx)=>{this.lane=l.key;cx.notify();})))))
        .child(h_flex().flex_1().min_h(0).child(this.laneColumn(activeLane,boardIssues,matches,t,dark,names,linearCurrent)));
    } else {
      body=h_flex().flex_1().min_h(0).gap(8).children(lanes.map(l=>this.laneColumn(l,boardIssues,matches,t,dark,names,linearCurrent)));
    }
    return root.children(this.layoutError?[text(this.layoutError,t.blocked,10).flex_none()]:[]).child(body);
  }
}
