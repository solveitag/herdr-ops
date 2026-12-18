// Pure functions shared by the Herdr panel and tests. No network or shell access.
export const LANES = [
  {key:'backlog', label:'Backlog'}, {key:'queue', label:'Queue'},
  {key:'working', label:'In Progress'}, {key:'review', label:'In Review'},
  {key:'done', label:'Done · 7d'}
];
export function laneFor(issue) {
  const name = String(issue.status || '').toLowerCase();
  if (issue.statusType === 'completed') return 'done';
  if (issue.statusType === 'canceled' || issue.statusType === 'duplicate') return null;
  if (name === 'in review') return 'review';
  if (issue.statusType === 'started') return 'working';
  if (issue.statusType === 'unstarted') return 'queue';
  if (issue.statusType === 'backlog' || issue.statusType === 'triage') return 'backlog';
  return null;
}
export function ticketKeys(text) {
  return [...new Set(String(text || '').toUpperCase().match(/\b[A-Z][A-Z0-9]{1,11}-\d+\b/g) || [])];
}
export function agentTicketKeys(agent, pane) {
  // These are metadata labels, not a reading of the live task or terminal output.
  // Conflicting ticket IDs are deliberately not resolved by guessing.
  return [...new Set([agent.pane_name, agent.tab_name, agent.title, pane?.name, pane?.title, pane?.branch]
    .flatMap(ticketKeys))];
}
export function associateAgent(agent, pane) {
  const keys=agentTicketKeys(agent,pane);
  return keys.length===1?keys[0]:null;
}
export function matchAgents(agentList, paneList) {
  const byPane = new Map(paneList.map(p => [p.pane,p]));
  const found = new Map();
  for (const a of agentList) {
    const key = associateAgent(a, byPane.get(a.pane));
    if (!key) continue;
    const matches = found.get(key) || [];
    matches.push(a); found.set(key,matches);
  }
  return found;
}
// Explicit owner-declared task tracking is local and distinct from old
// session names, Linear status, and the live Herdr lifecycle state.
// A terminal address alone is insufficient: bind it to its pane, tab, space
// and program, and never use session titles as current assignment evidence.
export const TRACKING_KEY='engineering-ops.ticket-assignments.v1';
export const REPORTED_TICKET_LABEL='engineering-ops.ticket';
export const DECISION_LABEL='engineering-ops.decision';
const idString=v=>typeof v==='string'&&v.length>0&&v.length<=512&&!/[\x00-\x1f\x7f]/.test(v);
const issueKey=v=>typeof v==='string'&&/^[A-Z][A-Z0-9]{1,11}-\d+$/.test(v);
export function trackingIdentity(a){
  if(!idString(a?.address)||!idString(a?.pane)) return null;
  const program=a.program?.name||a.app;
  if(!idString(program)) return null;
  return {address:a.address,pane:a.pane,tab:idString(a.tab)?a.tab:null,space:idString(a.space)?a.space:null,program};
}
export function sameTrackingIdentity(a,b){
  return Boolean(a&&b&&['address','pane','tab','space','program'].every(k=>a[k]===b[k]));
}
export function parseTracking(raw){
  if(raw===null||raw===undefined) return {version:1,records:[]};
  if(!raw||raw.version!==1||!Array.isArray(raw.records)||raw.records.length>256) throw new Error('Invalid local assignments');
  const seen=new Set();
  for(const r of raw.records){
    if(!r||!idString(r.address)||!idString(r.pane)||!idString(r.program)||!['tab','space'].every(k=>r[k]===null||idString(r[k]))||!issueKey(r.ticket)||!Number.isFinite(Date.parse(r.updatedAt))||seen.has(r.address)) throw new Error('Invalid local assignment');
    seen.add(r.address);
  }
  return raw;
}
export function trackingState(api){
  try{
    if(typeof api?.shared!=='function'||typeof api?.setShared!=='function') throw new Error('Unavailable');
    return {state:parseTracking(api.shared(TRACKING_KEY)),available:true,error:''};
  }catch(_){
    return {state:parseTracking(null),available:false,error:'Ticket tracking unavailable; check local shared state.'};
  }
}
export function trackedTicket(a,state){
  const identity=trackingIdentity(a);
  return state.records.find(r=>sameTrackingIdentity(r,identity))||null;
}
export function updateTracking(state,a,ticket,now=Date.now()){
  const identity=trackingIdentity(a);
  if(!identity||!(ticket===null||issueKey(ticket))) throw new Error('Invalid assignment target');
  const records=state.records.filter(r=>r.address!==a.address);
  if(ticket) records.push({...identity,ticket,updatedAt:new Date(now).toISOString()});
  return parseTracking({version:1,records});
}
// Read only the live terminal's namespaced ticket label and native report kind.
export function liveTerminalRecords(api){
  try{const records=api?.terminals?.();return Array.isArray(records)?records:[];}catch(_){return [];}
}
function liveTerminal(a,terminals){
  if(!idString(a?.address)) return null;
  const matches=terminals.filter(t=>t?.address===a?.address&&t.state==='live');
  return matches.length===1?matches[0]:null;
}
export function reportedTicket(a,terminals=[]){
  const raw=liveTerminal(a,terminals)?.labels?.[REPORTED_TICKET_LABEL];
  return issueKey(raw)?{ticket:raw,source:'reported'}:raw==='none'?{ticket:null,source:'reported'}:null;
}
// A business decision is a sticky, agent-declared request, independent of
// native blocked/working/idle/done state. Match the current reported ticket
// exactly (or an explicit no-ticket assignment), never a historical hint,
// owner-only assignment, free-text label or another terminal.
export function reportedDecision(a,terminals=[]){
  const t=liveTerminal(a,terminals);
  const ticket=t?.labels?.[REPORTED_TICKET_LABEL];
  const decision=t?.labels?.[DECISION_LABEL];
  if(!((issueKey(ticket)&&decision===ticket)||(ticket==='none'&&decision==='unlinked'))) return null;
  return {ticket:ticket==='none'?null:ticket,label:'Decision needed',detail:'Agent reports a pending owner decision; open the terminal to review.',tone:'review'};
}
export function effectiveAssignment(a,state,terminals=[]){
  const report=reportedTicket(a,terminals);
  if(report) return report;
  const record=trackedTicket(a,state);
  return record?{...record,source:'assigned'}:null;
}
export function matchTrackedAgents(agentList,state,terminals=[]){
  const found=new Map();
  for(const a of agentList){
    const record=effectiveAssignment(a,state,terminals);
    if(!record?.ticket) continue;
    const aa=found.get(record.ticket)||[];
    aa.push(a);found.set(record.ticket,aa);
  }
  return found;
}
// The native report is independently matched by exact live terminal address.
// Only a reported permission reason is an approval signal. Missing/mismatched
// status or unknown kinds remain a generic needs-you signal.
export function agentAttention(a,terminals=[]){
  if(a?.status!=='blocked') return null;
  const t=liveTerminal(a,terminals);
  const kind=t?.status==='blocked'&&t.report?.state==='blocked'?t.report.kind:null;
  if(kind==='permission') return {label:'Approval requested',detail:'Native permission request; open the agent to review.',tone:'blocked',approval:true};
  if(kind==='question') return {label:'Question',detail:'Agent is waiting for an answer; open the agent.',tone:'blocked',approval:false};
  if(kind==='auth') return {label:'Auth needed',detail:'Agent reports an authentication request; open the agent.',tone:'blocked',approval:false};
  return {label:'Needs you',detail:'Approval or input may be needed; open the agent to inspect.',tone:'blocked',approval:false};
}
export function trackedAgentRoster(agentList,snapshot,paneList,state,terminals=[]){
  const matches=matchTrackedAgents(agentList,state,terminals);
  return agentRoster(agentList,matches,snapshot?.source==='linear'?snapshot:null,paneList).map(a=>{
    const live=agentList.find(x=>x.address===a.address);
    const assignment=effectiveAssignment(live,state,terminals);
    return {...a,assignment,canTrack:Boolean(trackingIdentity(live))&&assignment?.source!=='reported',needsYou:agentAttention(live,terminals),decision:reportedDecision(live,terminals)};
  });
}
export function describeTrackedContext(a,linearCurrent=false){
  if(a.assignment?.ticket){
    const ref=a.assignment.ticket;
    const status=a.issueStatus||'Not in Linear cache';
    const source=a.assignment.source==='reported'?'Agent-reported':'Assigned';
    return {label:ref,detail:`${source} · ${linearCurrent?'':'Cached · '}${status}${a.issueTitle?' · '+a.issueTitle:''}`,tone:linearCurrent&&a.issueStatusType==='completed'?'done':'queue'};
  }
  if(a.assignment?.source==='reported') return {label:'No current ticket',detail:'Agent-reported no current ticket',tone:'backlog'};
  const hints=a.conflictingKeys.length?a.conflictingKeys:a.sessionHints||[];
  return {label:'No current ticket',detail:hints.length>1?`Conflicting session hints: ${hints.join(' / ')}`:hints.length===1?`Session hint: ${hints[0]}`:a.reportedTitle?`Session: ${a.reportedTitle}`:'No assignment recorded',tone:'backlog'};
}
export function trackingChoices(snapshot,group='active'){
  const rank={working:0,review:1,queue:2,backlog:3,done:4};
  return (snapshot?.issues||[]).filter(i=>{
    const lane=laneFor(i);
    return group==='active'?['working','review','queue'].includes(lane):lane===group;
  }).sort((a,b)=>rank[laneFor(a)]-rank[laneFor(b)]||orderIssues(a,b));
}

// All live agents, including those outside the project filter and without tickets.
export function agentRoster(agentList, matches, snapshot, paneList=[]) {
  const keyByAddress=new Map([...matches].flatMap(([key,aa])=>aa.map(a=>[a.address,key])));
  const issueByKey=new Map((snapshot?.issues||[]).map(i=>[i.identifier,i]));
  const byPane=new Map(paneList.map(p=>[p.pane,p]));
  const roster=agentList.map(a=>{
    const key=keyByAddress.get(a.address)||null;
    const issue=issueByKey.get(key), pane=byPane.get(a.pane);
    const keys=agentTicketKeys(a,pane);
    const program=a.program?.name||a.app||'Agent';
    // Use a person-chosen pane name as a stable identity. A name containing
    // ticket IDs is assignment metadata, not a durable role name.
    const explicitName=[a.pane_name,pane?.name].find(n=>typeof n==='string'&&n.trim()&&!ticketKeys(n).length);
    const displayName=explicitName?.trim()||a.space_name||`${program} ${a.address}`;
    return {
      address:a.address,
      pane:a.pane||null,
      program,
      displayName,
      status:a.status,
      focused:Boolean(a.focused),
      ticket:key,
      conflictingKeys:keys.length>1?keys:[],
      sessionHints:keys,
      sessionTitle:a.title||pane?.title||a.tab_name||a.pane_name||a.space_name||a.address,
      reportedTitle:[a.title,pane?.title,a.tab_name].find(v=>typeof v==='string'&&v.trim())?.trim()||null,
      issueTitle:issue?.title||null,
      issueStatus:issue?.status||null,
      issueStatusType:issue?.statusType||null,
      detail:issue?`${key} · ${issue.title}`:
        [key,a.title||a.tab_name||a.pane_name||a.address].filter(Boolean).join(' · ')
    };
  });
  // If multiple agents share a workspace/name, show the terminal address so
  // the user can tell them apart without relying on list order.
  const counts=new Map();
  for(const a of roster) counts.set(a.displayName,(counts.get(a.displayName)||0)+1);
  return roster.map(a=>counts.get(a.displayName)>1?{...a,displayName:`${a.displayName} (${a.address})`}:a);
}
// Task context is a label from Herdr, not a claim about the agent's current
// instructions. Keep the live agent state and last known Linear state separate.
export function describeAgentContext(a,linearCurrent=false) {
  if(a.conflictingKeys.length) return {label:'Conflicting IDs',detail:a.conflictingKeys.join(' / '),tone:'review'};
  const label=a.ticket||'Unlinked';
  if(a.ticket&&a.issueTitle) {
    const done=a.issueStatusType==='completed';
    const status=a.issueStatus||'Status unknown';
    return {label,detail:`${linearCurrent?'':'Cached · '}${status} · ${a.issueTitle}`,tone:linearCurrent&&done?'done':'queue'};
  }
  const title=a.reportedTitle;
  // A stale conversation name is useful evidence only as a session label.
  return {label,detail:title&&title.toUpperCase()!==a.ticket?`Session: ${title}`:a.ticket?'Ticket outside board cache':'No session title',tone:a.ticket?'queue':'backlog'};
}
// Lane visibility is a view preference, independent of data freshness.
// Current review work is still counted and included in Attention.
export function visibleBoardLanes({showBacklog=false,showReview=false}={}) {
  return LANES.filter(l=>(l.key!=='backlog'||showBacklog)&&
    (l.key!=='review'||showReview));
}
export function orderIssues(a,b) {
  return (a.priority || 9)-(b.priority || 9) || String(b.updatedAt).localeCompare(String(a.updatedAt)) || a.identifier.localeCompare(b.identifier);
}
export function filterIssues(snapshot, project, now=Date.now()) {
  return (snapshot?.issues || []).filter(i => {
    if (project !== 'All' && i.project !== project) return false;
    if (laneFor(i) === 'done') {
      const stamp=Date.parse(i.completedAt || '');
      return Number.isFinite(stamp) && now-stamp <= 7*86400000 && stamp <= now;
    }
    return laneFor(i) !== null;
  }).sort(orderIssues);
}
// Shared local search only. No provider requests or terminal inspection.
export const SEARCH_KEY='engineering-ops.search.v1';
export function normalizeSearch(value){
  return typeof value==='string'?value.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,120).trim():'';
}
export function sharedSearch(api){
  try{return normalizeSearch(api?.shared?.(SEARCH_KEY));}catch(_){return '';}
}
function matchesSearch(query, keys, fields){
  const terms=normalizeSearch(query).toLowerCase().split(/\s+/).filter(Boolean);
  const haystack=fields.filter(v=>typeof v==='string').join(' ').toLowerCase();
  const ids=keys.filter(Boolean).map(v=>v.toLowerCase());
  return terms.every(term=>issueKey(term.toUpperCase())?ids.includes(term):haystack.includes(term));
}
export function matchesAgentSearch(a,query){
  return matchesSearch(query,[a.assignment?.ticket],[a.assignment?.ticket,a.displayName,a.issueTitle,a.issueStatus,a.status,a.program]);
}
export function matchesIssueSearch(i,query,agentRows=[]){
  return matchesSearch(query,[i.identifier],[i.identifier,i.title,i.status,i.project,...agentRows.map(a=>a.displayName)]);
}
export function isActiveAgent(a){
  return a?.status==='working'||a?.status==='blocked'||Boolean(a?.decision);
}
// Accept only provider-returned HTTPS issue URLs for this exact identifier.
// Old snapshots without a URL and synthetic demo data remain non-clickable.
export function linearIssueUrl(snapshot,identifier){
  if(snapshot?.source!=='linear'||!issueKey(identifier))return null;
  const issue=snapshot.issues?.find(i=>i.identifier===identifier);
  const url=issue?.url;
  if(typeof url!=='string'||url.length>2048||/\s/.test(url))return null;
  const match=/^https:\/\/linear\.app\/[a-zA-Z0-9_-]+\/issue\/([A-Z][A-Z0-9]{1,11}-\d+)(?:\/[a-zA-Z0-9_-]+)?$/.exec(url);
  return match?.[1]===identifier?url:null;
}
// Search all scoped cached issue records, including hidden lanes and older
// completions. The default board retains its normal seven-day Done limit.
export function searchedIssues(snapshot,project,query,roster=[],now=Date.now()){
  const q=normalizeSearch(query);
  const matchRows=i=>roster.filter(a=>a.assignment?.ticket===i.identifier);
  const issues=q?(snapshot?.issues||[]).filter(i=>(project==='All'||i.project===project)&&laneFor(i)!==null&&matchesIssueSearch(i,q,matchRows(i))).sort(orderIssues):filterIssues(snapshot,project,now);
  return issues.sort((a,b)=>Number(matchRows(b).some(isActiveAgent))-Number(matchRows(a).some(isActiveAgent))||orderIssues(a,b));
}
// Surface explicit active assignments which cannot appear in the current
// columns. No invented issue metadata; selected project boundaries stay intact.
export function hiddenActiveTickets(snapshot,project,roster,visibleIssues,query=''){
  const visible=new Set(visibleIssues.map(i=>i.identifier));
  const byKey=new Map((snapshot?.issues||[]).map(i=>[i.identifier,i]));
  const groups=new Map();
  for(const a of roster){
    const ticket=a.assignment?.ticket;
    if(!ticket||!isActiveAgent(a)||visible.has(ticket))continue;
    const i=byKey.get(ticket);
    if(project!=='All'&&(!i||i.project!==project))continue;
    if(i?!matchesIssueSearch(i,query,roster.filter(r=>r.assignment?.ticket===ticket)):!matchesAgentSearch(a,query))continue;
    if(!groups.has(ticket))groups.set(ticket,{ticket,issue:i||null,agents:[]});
    groups.get(ticket).agents.push(a);
  }
  return [...groups.values()];
}
export function parseSnapshot(raw) {
  if (!raw) return null;
  const s=JSON.parse(raw);
  if (s.version !== 1 || !['linear','demo'].includes(s.source) || !Number.isFinite(Date.parse(s.fetchedAt)) || !Array.isArray(s.issues) || !Array.isArray(s.projects) || !s.projects.every(x=>typeof x==='string') || s.issues.length>10000) throw new Error('Invalid board cache');
  const seen=new Set();
  for (const i of s.issues) {
    if (!i || typeof i.identifier!=='string' || !/^[A-Z][A-Z0-9]{1,11}-\d+$/.test(i.identifier) || seen.has(i.identifier) || !['title','status','statusType','project','updatedAt'].every(k=>typeof i[k]==='string') || !Number.isInteger(i.priority) || i.priority<0 || i.priority>4) throw new Error('Invalid issue cache');
    seen.add(i.identifier);
  }
  return s;
}
export function freshness(s, now=Date.now()) {
  if (!s) return {label:'Linear not connected', stale:true};
  if (s.source==='demo') return {label:'DEMO DATA', stale:false};
  const ms=now-Date.parse(s.fetchedAt);
  if (!Number.isFinite(ms)||ms< -60000) return {label:'Invalid sync time',stale:true};
  const mins=Math.max(0,Math.floor(ms/60000));
  return {label:mins>=5?`Stale · ${mins}m ago`:mins===0?'Synced just now':`Synced ${mins}m ago`,stale:mins>=5};
}
export function attention(issues, agents, matches, linearCurrent=true, terminals=[]) {
  const items=[];
  const visible = new Map(issues.map(i=>[i.identifier,i]));
  const keyForAddress=new Map([...matches].flatMap(([key, aa])=>aa.map(a=>[a.address,key])));
  for (const a of agents) {
    const signal=agentAttention(a,terminals), decision=reportedDecision(a,terminals);
    if (!signal&&!decision) continue;
    const key=keyForAddress.get(a.address);
    const issue=linearCurrent?visible.get(key):null;
    const detail=[signal,decision].filter(Boolean).map(s=>`${s.label} · ${s.detail}`).join(' · ');
    items.push({kind:signal?'blocked':'decision', title:issue?`${key} · ${issue.title}`:a.pane_name||a.space_name||a.address, detail:`${detail}${key&&!issue?' · '+key+' outside current project or cache':''}`, address:a.address});
  }
  for (const i of linearCurrent?issues:[]) {
    const lane=laneFor(i);
    if (lane==='review') items.push({kind:'review',title:`${i.identifier} · ${i.title}`,detail:'Linear: In Review (merge readiness not verified)', address:null});
    if (lane==='working' && !(matches.get(i.identifier)||[]).some(a=>a.status==='working'||a.status==='blocked'||reportedDecision(a,terminals))) items.push({kind:'unmatched',title:`${i.identifier} · ${i.title}`,detail:'No active agent matched; may be manual work or monitoring',address:null});
  }
  return items;
}


// Unmatched work is an informational coverage signal, not a blocker or
// proof that the ticket needs an agent. Live blockers remain visible even
// when either remote cache is unavailable.
export function attentionGroups(issues,agents,matches,linearCurrent,prs,githubStale,terminals=[]){
  const all=attention(issues,agents,matches,linearCurrent,terminals);
  const priority={blocked:0,decision:1,github:2,review:3};
  return {actionable:[...all.filter(i=>i.kind!=='unmatched'),...githubAttention(prs,githubStale)].sort((a,b)=>priority[a.kind]-priority[b.kind]),coverage:all.filter(i=>i.kind==='unmatched')};
}


// Worker status contains metadata only. A stale heartbeat cannot imply a running worker.
export function parseWorkerStatus(raw) {
  if(!raw) return null;
  const s=JSON.parse(raw);
  if(!s || s.version!==1 || !['idle','syncing','error','stopped'].includes(s.phase) ||
     !Number.isFinite(Date.parse(s.updatedAt)) ||
     !(s.lastSuccessAt===null||Number.isFinite(Date.parse(s.lastSuccessAt))) ||
     !(s.requestId===null||typeof s.requestId==='string' && /^[a-zA-Z0-9-]{1,64}$/.test(s.requestId)) ||
     !(s.message===null||typeof s.message==='string' && s.message.length<=200)) throw new Error('Invalid sync status');
  return s;
}
export function workerOnline(s,now=Date.now()) {
  if(!s||s.phase==='stopped') return false;
  const age=now-Date.parse(s.updatedAt);
  return age>=-10000 && age<=(s.phase==='syncing'?180000:35000);
}

// Diagnostic evidence only: never infer a Windows task, security product,
// credential compromise, or API availability from a local status file.
function healthTime(value,now,tolerance=10000) {
  if (value===null||value===undefined) return 'Not reported';
  const stamp=Date.parse(value), age=now-stamp;
  if(!Number.isFinite(stamp)||age < -tolerance) return 'Invalid or future timestamp';
  const minutes=Math.max(0,Math.floor(age/60000));
  const elapsed=minutes<1?'just now':minutes<60?`${minutes}m ago`:`${Math.floor(minutes/60)}h ${minutes%60}m ago`;
  return `${elapsed} · ${new Date(stamp).toISOString().replace('T',' ').slice(0,19)} UTC`;
}

// Reduce error text to known classifications. No arbitrary status message,
// request ID, pathname, or environment value is displayed in diagnostics.
function failureHint(message,source) {
  const http=typeof message==='string'&&message.match(/^(Linear|GitHub) HTTP ([1-5][0-9]{2});/);
  if(http&&http[1]===source){
    switch(http[2]){
      case '401':return 'HTTP 401: authentication rejected. Review the dedicated credential.';
      case '403':return 'HTTP 403: permissions or rate limit. Verify scope and provider limits.';
      case '429':return 'HTTP 429: rate limited. Wait and review provider limits.';
      default:return `HTTP ${http[2]}: provider returned an error. Review the integration locally.`;
    }
  }
  if(message===`Could not read ${source} response; check network and API availability`) return 'Network or API response unavailable. Verify connectivity.';
  return 'Worker reported an error. Review the integration locally.';
}

export function syncHealth(source,{snapshot=null,worker=null,cacheError=false,statusError=false,requested=false,now=Date.now()}={}) {
  const linear=source==='Linear';
  const limit=linear?300000:600000;
  const age=now-Date.parse(snapshot?.fetchedAt), workerAge=now-Date.parse(worker?.updatedAt);
  // Cache validity and worker liveness are independent. Preserve demo as
  // explicitly non-live and never assume missing data contains zero records.
  const demo=snapshot?.source==='demo';
  const validTime=Number.isFinite(age)&&age>=-60000;
  const cacheState=cacheError?'Read failed':!snapshot?'No cache':demo?'Demo':!validTime?'Invalid timestamp':age>=limit?'Stale':'Recent';
  const online=workerOnline(worker,now);
  const workerState=statusError?'Status unavailable':!worker?'No status reported':!Number.isFinite(workerAge)||workerAge < -10000?'Invalid timestamp':
    worker.phase==='stopped'?'Stopped':!online?'Heartbeat expired':worker.phase==='syncing'?'Syncing':worker.phase==='error'?'Reported error':'Polling';
  const result={source,worker:workerState,cache:cacheState,heartbeat:healthTime(worker?.updatedAt,now),lastSuccess:healthTime(worker?.lastSuccessAt,now),
    cacheTime:healthTime(snapshot?.fetchedAt,now,60000),freshnessLimit:linear?'5 minutes':'10 minutes',
    records:snapshot?(linear?snapshot.issues:snapshot.prs)?.length??null:null,label:'Unknown',tone:'backlog',detail:''};
  const set=(label,tone,detail)=>({...result,label,tone,detail});
  if(cacheError) return set('Cache error','blocked','Cache could not be read. Any previous snapshot is cached, not live.');
  if(demo) return set('Demo','backlog','Sample data only; no live integration status is implied.');
  if(statusError) return set('Status unavailable','review','Unable to read or validate worker status. Inspect the integration before restarting.');
  if(workerState==='Invalid timestamp'||cacheState==='Invalid timestamp') return set('Time invalid','review','A reported timestamp is invalid or ahead of this clock.');
  if(workerState==='Stopped') return set('Stopped','review','The worker reported a stop. Do not restart a worker flagged by security software.');
  if(!online) return set('Offline','review',worker?'Worker heartbeat expired. The reason is unknown; inspect before restarting.':'No worker status is available. A worker may not be configured or may be unavailable.');
  if(workerState==='Reported error') return set('Error','blocked',failureHint(worker.message,source));
  if(requested||workerState==='Syncing') return set('Syncing','working','Waiting for confirmed cache refresh.');
  if(cacheState==='No cache') return set('No cache','review','Worker is reporting, but no validated snapshot exists.');
  if(cacheState==='Stale') return set('Stale','review','Worker is reporting, but the last validated cache is too old.');
  return set('Current','done','Recent validated cache and a current idle heartbeat.');
}

const PR_STATES=['OPEN','MERGED','CLOSED'];
const CHECK_STATES=['SUCCESS','FAILURE','ERROR','PENDING','EXPECTED','NONE','UNKNOWN'];
const REVIEW_STATES=['APPROVED','CHANGES_REQUESTED','REVIEW_REQUIRED','UNKNOWN'];
const MERGE_STATES=['MERGEABLE','CONFLICTING','UNKNOWN'];
export function parseGithubSnapshot(raw, {repository,project,team,source="github"}={}) {
  if(!raw) return null;
  if(!repository||!project||!team)throw new Error('GitHub scope required');
  const s=JSON.parse(raw);
  if(!s||s.version!==1||s.source!==source||s.repository!==repository||s.project!==project||
     !Number.isFinite(Date.parse(s.fetchedAt))||!Array.isArray(s.prs)||s.prs.length>1000) throw new Error('Invalid GitHub cache');
  const seen=new Set();
  for(const p of s.prs){
    if(!p||!Number.isSafeInteger(p.number)||p.number<1||seen.has(p.number)||
       typeof p.title!=='string'||p.title.length>480||!(/^[a-f0-9]{40}$/.test(p.headSha||''))||
       !(p.ticketKey===null||typeof p.ticketKey==='string'&&p.ticketKey.startsWith(team+'-')&&/^[0-9]+$/.test(p.ticketKey.slice(team.length+1)))||
       !PR_STATES.includes(p.state)||typeof p.draft!=='boolean'||!CHECK_STATES.includes(p.checks)||
       !REVIEW_STATES.includes(p.review)||!MERGE_STATES.includes(p.mergeable)||
       !Number.isFinite(Date.parse(p.updatedAt))||
       !(p.closedAt===null||Number.isFinite(Date.parse(p.closedAt)))||
       (p.state!=='OPEN'&&p.closedAt===null)) throw new Error('Invalid GitHub PR');
    seen.add(p.number);
  }
  return s;
}
export function githubFreshness(s,worker,error='',now=Date.now()){
  if(error) return {label:error,stale:true};
  if(worker?.phase==='error') return {label:worker.message||'GitHub sync failed',stale:true};
  if(!s) return {label:worker?.phase==='syncing'?'Connecting GitHub…':worker?.message||'GitHub not connected',stale:true};
  const age=now-Date.parse(s.fetchedAt);
  const minutes=Math.max(0,Math.floor(age/60000));
  if(!Number.isFinite(age)||age< -60000) return {label:'Invalid GitHub sync time',stale:true};
  if(!workerOnline(worker,now)) return {label:`GitHub offline · cached ${minutes}m ago`,stale:true};
  if(age>=600000) return {label:`GitHub stale · ${minutes}m ago`,stale:true};
  if(worker.phase==='syncing') return {label:'Syncing GitHub…',stale:true};
  return {label:minutes===0?'GitHub synced just now':`GitHub synced ${minutes}m ago`,stale:false};
}
export function visiblePRs(s,project,now=Date.now()) {
  if(!s||!(project==='All'||project===s.project)) return [];
  return s.prs.filter(p=>p.state==='OPEN'||(Date.parse(p.closedAt)<=now&&now-Date.parse(p.closedAt)<=7*86400000))
    .sort((a,b)=>Number(b.state==='OPEN')-Number(a.state==='OPEN')||Date.parse(b.updatedAt)-Date.parse(a.updatedAt)||b.number-a.number);
}
export function matchPRs(issue,linear,github,now=Date.now()){
  if(linear?.source!=='linear'||issue.project!==github?.project) return [];
  return visiblePRs(github,issue.project,now).filter(p=>p.ticketKey===issue.identifier);
}
export function githubAttention(prs,stale) {
  if(stale) return [];
  return prs.filter(p=>p.state==='OPEN').flatMap(p=>{
    const reasons=[];
    if(['FAILURE','ERROR'].includes(p.checks)) reasons.push('Reported CI failure');
    if(p.review==='CHANGES_REQUESTED') reasons.push('Changes requested');
    if(p.mergeable==='CONFLICTING') reasons.push('Merge conflict');
    if(!p.draft&&p.review==='REVIEW_REQUIRED') reasons.push('Review required');
    const kind=reasons.some(r=>r!=='Review required')?'github':'review';
    return reasons.length?[{kind,title:`PR #${p.number} · ${p.title}`,detail:reasons.join(' · '),pr:p.number}]:[];
  });
}
export function checkBadge(p,stale=false){
  if(stale) return {label:'CI cached',tone:'backlog'};
  const labels={SUCCESS:['CI passed','done'],FAILURE:['CI failed','blocked'],ERROR:['CI error','blocked'],PENDING:['CI pending','working'],EXPECTED:['CI expected','review'],NONE:['No CI reported','backlog'],UNKNOWN:['CI unknown','backlog']};
  const [label,tone]=labels[p.checks]||labels.UNKNOWN;
  return {label,tone};
}

// Multiple PRs remain individually inspectable. Never imply a single passing
// head SHA represents every linked PR.
export function prCardBadge(prs,stale){
  if(stale) return {label:'PR cached',tone:'backlog'};
  const open=prs.filter(p=>p.state==='OPEN');
  if(!open.length) return prs.length===1&&prs[0].state==='MERGED'?{label:'PR merged',tone:'done'}:{label:'PR history',tone:'backlog'};
  if(open.length===1) return checkBadge(open[0]);
  if(open.some(p=>['FAILURE','ERROR'].includes(p.checks))) return {label:'CI failure',tone:'blocked'};
  return {label:'Multiple PRs',tone:'backlog'};
}


export const PR_FILTERS=[
  {key:'all',label:'All'},
  {key:'open',label:'Open'},
  {key:'draft',label:'Draft'},
  {key:'review',label:'Review required'},
  {key:'failed',label:'CI failed'},
  {key:'merged',label:'Merged'},
  {key:'closed',label:'Closed'}
];
export function prFilterNeedsLive(filter) {
  return filter==='review'||filter==='failed';
}
export function filterPRs(prs,filter='all',stale=false) {
  if(stale&&prFilterNeedsLive(filter)) return [];
  return prs.filter(p=>{
    switch(filter){
      case 'all':return true;
      case 'open':return p.state==='OPEN';
      case 'draft':return p.state==='OPEN'&&p.draft;
      case 'review':return p.state==='OPEN'&&!p.draft&&p.review==='REVIEW_REQUIRED';
      case 'failed':return p.state==='OPEN'&&['FAILURE','ERROR'].includes(p.checks);
      case 'merged':return p.state==='MERGED';
      case 'closed':return p.state==='CLOSED';
      default:return false;
    }
  });
}
export function prCounts(prs,stale=false) {
  return Object.fromEntries(PR_FILTERS.map(f=>[f.key,stale?null:filterPRs(prs,f.key).length]));
}

// Preset proportions leave both layout nodes visible and respect native minima.
export const SPLIT_PRESETS=[
  {key:'board',label:'Board ↑',board:5,terminal:1},
  {key:'split',label:'Split 60/40',board:3,terminal:2},
  {key:'terminal',label:'Terminal ↓',board:1,terminal:5}
];

// Proposed portable configuration contract. Keep both isolated mod models
// identical. No runtime caller until cache scope and migration are reviewed.
export function parseIntegrationConfig(raw) {
  if (raw===null || raw===undefined) return null;
  const invalid=()=>new Error('Invalid integration configuration');
  const keys=(v,...expected)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&
    Object.keys(v).length===expected.length&&expected.every(k=>Object.prototype.hasOwnProperty.call(v,k));
  const project=v=>typeof v==='string'&&[...v].length>=1&&[...v].length<=120&&
    !v.startsWith(' ')&&!v.endsWith(' ')&&v!=='All'&&!/[\x00-\x1f\x7f-\x9f\ud800-\udfff]/u.test(v);
  if(typeof raw!=='string'||[...raw].length>16384) throw invalid();
  let config;
  try {config=JSON.parse(raw);} catch (_) {throw invalid();}
  if(!keys(config,'version','linear','github')||config.version!==1||
    !keys(config.linear,'team','projects')) throw invalid();
  const {team,projects}=config.linear;
  if(typeof team!=='string'||!/^[A-Z][A-Z0-9]{1,11}(?![\s\S])/.test(team)||
    !Array.isArray(projects)||projects.length<1||projects.length>20||
    !projects.every(project)||new Set(projects).size!==projects.length) throw invalid();
  const gh=config.github;
  if(gh!==null){
    if(!keys(gh,'repository','project')||!projects.includes(gh.project)||
      typeof gh.repository!=='string'||
      !/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/[a-z0-9._-]{1,100}(?![\s\S])/.test(gh.repository)||
      ['.','..'].includes(gh.repository.split('/')[1])) throw invalid();
  }
  return config;
}

// Read-only discovery cache and explicit local selection for the portable preview.
export function parseLinearCatalog(raw) {
  if(raw===null||raw===undefined) return null;
  const invalid=()=>new Error('Invalid Linear catalog');
  const label=v=>typeof v==='string'&&[...v].length>=1&&[...v].length<=120&&
    !v.startsWith(' ')&&!v.endsWith(' ')&&v!=='All'&&!/[\x00-\x1f\x7f-\x9f\ud800-\udfff]/u.test(v);
  if(typeof raw!=='string'||raw.length>850000) throw invalid();
  let c;try{c=JSON.parse(raw);}catch(_){throw invalid();}
  if(!c||c.version!==1||!['linear','demo'].includes(c.source)||typeof c.fetchedAt!=='string'||
    !Number.isFinite(Date.parse(c.fetchedAt))||!Array.isArray(c.teams)||c.teams.length>200) throw invalid();
  const keys=new Set();
  for(const t of c.teams){
    if(!t||typeof t.key!=='string'||!/^[A-Z][A-Z0-9]{1,11}(?![\s\S])/.test(t.key)||keys.has(t.key)||
      !label(t.name)||!Array.isArray(t.projects)||t.projects.length>2000||
      !t.projects.every(label)||new Set(t.projects).size!==t.projects.length||
      !Number.isSafeInteger(t.excluded)||t.excluded<0) throw invalid();
    keys.add(t.key);
  }
  return c;
}
export function catalogCurrent(c,now=Date.now()){
  const age=now-Date.parse(c?.fetchedAt);
  return Boolean(c)&&Number.isFinite(age)&&age>=-60000&&age<86400000;
}
export function selectedConfig(catalog,team,projects,previous=null,now=Date.now()){
  const chosen=catalog?.teams.find(t=>t.key===team);
  if(!catalogCurrent(catalog,now)||!chosen||!Array.isArray(projects)||!projects.length||
    new Set(projects).size!==projects.length||!projects.every(p=>chosen.projects.includes(p))) throw new Error('Select current Linear team and projects');
  const github=previous?.linear.team===team&&projects.includes(previous.github?.project)?previous.github:null;
  // Keep catalog order stable regardless of checkbox click order.
  return parseIntegrationConfig(JSON.stringify({version:1,linear:{team,projects:chosen.projects.filter(p=>projects.includes(p))},github}));
}
export function sameScope(scope,config){
  if(!scope||!config)return false;
  const sameList=(a,b)=>a.length===b.length&&a.every((p,i)=>p===b[i]);
  const sameGh=scope?.github===null&&config.github===null||
    scope?.github&&config.github&&scope.github.repository===config.github.repository&&scope.github.project===config.github.project;
  return Boolean(scope&&scope.linear.team===config.linear.team&&sameList(scope.linear.projects,config.linear.projects)&&sameGh);
}
export function parsePortableBoard(raw,config){
  if(!config||raw===null||raw===undefined) return null;
  const s=parseSnapshot(raw);
  const scope=parseIntegrationConfig(JSON.stringify(s?.scope));
  const sameList=(a,b)=>a.length===b.length&&a.every((p,i)=>p===b[i]);
  if(!sameScope(scope,config)||!sameList(s.projects,config.linear.projects)||s.team!==(s.source==='demo'?'DEMO':config.linear.team)||
    s.issues.some(i=>!i.identifier.startsWith(s.team+'-')||!config.linear.projects.includes(i.project))) throw new Error('Board is outside selected scope');
  return s;
}

export function parseGithubCatalog(raw){
  if(raw===null||raw===undefined)return null;
  if(typeof raw!=='string'||raw.length>16384)throw new Error('Invalid GitHub catalog');
  const c=JSON.parse(raw);
  if(!c||c.version!==1||!['github','demo'].includes(c.source)||typeof c.fetchedAt!=='string'||!Number.isFinite(Date.parse(c.fetchedAt)))throw new Error('Invalid GitHub catalog');
  parseIntegrationConfig(JSON.stringify({version:1,linear:{team:'ENG',projects:['Example']},github:{repository:c.repository,project:'Example'}}));
  return c;
}
export function withGithubMapping(config,catalog,project,now=Date.now()){
  if(project===null)return {...config,github:null};
  if(!catalogCurrent(catalog,now)||!config.linear.projects.includes(project))throw new Error('Select a current repository and project');
  return parseIntegrationConfig(JSON.stringify({...config,github:{repository:catalog.repository,project}}));
}
export function parsePortableGithub(raw,config){
  if(!config?.github||raw===null||raw===undefined)return null;
  if(typeof raw!=='string'||raw.length>850000)throw new Error('Invalid portable GitHub cache');
  const data=JSON.parse(raw);
  if(!data||!['github','demo'].includes(data.source)||data.team!==config.linear.team||
    !sameScope(parseIntegrationConfig(JSON.stringify(data.scope)),config))throw new Error('GitHub cache is outside selected scope');
  return parseGithubSnapshot(raw,{...config.github,team:config.linear.team,source:data.source});
}

// A worker must acknowledge the exact snapshot, not just report a heartbeat.
export function parseScopedWorker(raw,config,snapshot){
  if(!config||raw==null)return null;
  const s=parseWorkerStatus(raw);
  if(!s||!sameScope(parseIntegrationConfig(JSON.stringify(s.scope)),config))return null;
  if(s.phase==='idle'&&(!snapshot||snapshot.source==='demo'||s.lastSuccessAt!==snapshot.fetchedAt))return null;
  return s;
}
