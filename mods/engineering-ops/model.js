// Pure functions shared by the Herdr panel and tests. No network or shell access.
export const APP_VERSION = "0.4.2";
// The light palette is scoped to our two mods; never edit Herdr's native
// theme, terminal ANSI colors, or user settings. Dark mode stays host-native.
export const OPS_LIGHT_THEME=Object.freeze({
  chrome:'#E9EFF5',surface:'#FFFFFF',raised:'#DDE9F8',foreground:'#172B40',
  muted:'#46596D',dim:'#53667A',border:'#71859B',accent:'#174F93',
  blocked:'#A12222',idle:'#53667A'
});
export function engineeringTheme(native,dark){
  return dark===false?{...native,...OPS_LIGHT_THEME}:native;
}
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
export const ASSIGNMENT_LABEL='engineering-ops.assignment';
export const ASSIGNMENT_CONTEXT_LABEL='engineering-ops.assignment-context';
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
// Native agents() describes pane-associated reports; terminals() also
// includes background Core terminals. Merge exact, unique live reports only.
// No argv, cwd, output, titles, or guessed agent identity is copied.
export function includeBackgroundAgents(attached,terminals=[]){
  if(!Array.isArray(attached))return [];
  const list=[...attached];
  if(!Array.isArray(terminals)||terminals.length>1000)return list;
  const known=new Set(attached.map(a=>a?.address));
  const counts=new Map();
  for(const t of terminals)counts.set(t?.address,(counts.get(t?.address)||0)+1);
  const states=new Set(['working','idle','done','blocked','error']);
  for(const t of terminals){
    if(!t||known.has(t.address)||counts.get(t.address)!==1||t.state!=='live'||
        !idString(t.address)||!/^(?:[A-Za-z0-9][A-Za-z0-9_.-]{0,127}\/)?t[0-9a-z]{1,20}$/.test(t.address))continue;
    const r=t.report, app=r?.app, status=t.status;
    if(!idString(app)||!/^[a-z][a-z0-9-]{0,31}$/.test(app)||!states.has(status)||!states.has(r?.state)||
        (t.agent!==undefined&&t.agent!==null&&t.agent!==app)||
        (r.state!==status&&!( [r.state,status].every(v=>v==='idle'||v==='done'))))continue;
    const name=idString(t.name)&&/^[A-Za-z0-9][A-Za-z0-9 _.-]{0,79}$/.test(t.name)?t.name:null;
    list.push({address:t.address,pane:null,space:null,tab:null,app,status,program:{name:app==='codex'?'Codex':app==='claude-code'?'Claude Code':app},
      focused:false,background:true,backgroundName:name});
    known.add(t.address);
  }
  return list;
}
function liveTerminal(a,terminals){
  if(!idString(a?.address)) return null;
  const matches=terminals.filter(t=>t?.address===a?.address&&t.state==='live');
  return matches.length===1?matches[0]:null;
}
// The ticket label used by older agents is sticky. A new assignment report
// v2 binds the report to the latest logical user prompt, not native tool turns.
export function assignmentEvidence(a,terminals=[],now=Date.now()){
  const t=liveTerminal(a,terminals);
  if(!t) return {state:'unavailable',ticket:null};
  const raw=t.labels?.[ASSIGNMENT_LABEL];
  const legacy=t.labels?.[REPORTED_TICKET_LABEL];
  const marker=t.labels?.[ASSIGNMENT_CONTEXT_LABEL];
  if(marker!==undefined||(typeof raw==='string'&&raw.startsWith('v2:'))){
    const pattern=/^v2:(codex|claude-code):[0-9a-f]{16}:[0-9a-f]{32}:([1-9][0-9]{9})$/;
    const match=typeof marker==='string'&&pattern.exec(marker);
    const report=typeof raw==='string'&&/^(v2:(?:codex|claude-code):[0-9a-f]{16}:[0-9a-f]{32}:[1-9][0-9]{9}):([A-Z][A-Z0-9]{1,11}-[0-9]{1,20}|none)$/.exec(raw);
    const old=typeof raw==='string'&&/^v1:(?:0|[1-9][0-9]{0,15}):([A-Z][A-Z0-9]{1,11}-[0-9]+|none)$/.exec(raw);
    const nativeApp=t.report?.app||t.status?.app||t.agent||a?.app||a?.program?.name;
    const app=typeof nativeApp==='string'?nativeApp.toLowerCase().replace(/ /g,'-'):'';
    const historical=report&&report[0]===raw?report[2]:old&&old[0]===raw?old[1]:null;
    const ticket=historical==='none'?null:historical;
    if(!match||match[0]!==marker||match[1]!==app) return {state:'invalid',ticket:null};
    const seconds=Math.floor(now/1000), expiry=Number(match[2]);
    if(!report||report[0]!==raw||report[1]!==marker||!Number.isFinite(seconds)||expiry<=seconds||expiry>seconds+28800+120) return {state:'stale',ticket};
    return {state:'current',ticket};
  }
  if(raw!==undefined){
    const match=typeof raw==='string'&&/^v1:(0|[1-9]\d{0,15}):([A-Z][A-Z0-9]{1,11}-\d+|none)$/.exec(raw);
    if(!match||match[0]!==raw||!Number.isSafeInteger(Number(match[1]))) return {state:'invalid',ticket:null};
    const ticket=match[2]==='none'?null:match[2];
    return {state:Number.isSafeInteger(t.turn)&&Number(match[1])===t.turn?'current':'stale',ticket};
  }
  if((issueKey(legacy)&&legacy===legacy.trim())||legacy==='none') return {state:'legacy',ticket:legacy==='none'?null:legacy};
  return {state:'not-reported',ticket:null};
}
export function reportedTicket(a,terminals=[]){
  const evidence=assignmentEvidence(a,terminals);
  return evidence.state==='current'?{ticket:evidence.ticket,source:'reported'}:null;
}
// A business decision is a sticky, agent-declared request, independent of
// native blocked/working/idle/done state. Match the current reported ticket
// exactly (or an explicit no-ticket assignment), never a historical hint,
// owner-only assignment, free-text label or another terminal.
export function reportedDecision(a,terminals=[]){
  const t=liveTerminal(a,terminals);
  const evidence=assignmentEvidence(a,terminals);
  const ticket=['current','stale','legacy'].includes(evidence.state)?evidence.ticket??'none':null;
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
  if(a?.status==='error') return {label:'Agent error',detail:'Agent reports an error; open the agent to inspect.',tone:'blocked',approval:false};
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
    return {...a,assignment,assignmentEvidence:assignmentEvidence(live,terminals),canTrack:Boolean(trackingIdentity(live))&&assignment?.source!=='reported',needsYou:agentAttention(live,terminals),decision:reportedDecision(live,terminals)};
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
  const evidence=a.assignmentEvidence;
  if(['stale','legacy','invalid'].includes(evidence?.state)) return {
    label:'Current ticket unknown',
    detail:evidence.ticket?`Last reported: ${evidence.ticket} · Awaiting current assignment report`:'Awaiting current assignment report',
    tone:'backlog'
  };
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
    const displayName=a.background?a.backgroundName||`${program} ${a.address}`:explicitName?.trim()||a.space_name||`${program} ${a.address}`;
    return {
      address:a.address,
      pane:a.pane||null,
      background:Boolean(a.background),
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
  return a?.status==='working'||a?.status==='blocked'||a?.status==='error'||Boolean(a?.decision);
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
// Use the existing native identity and, where provided, its live turn.
// An address alone is not enough to open an attention detail or terminal.
// Native agent-list records remain usable on runtimes without a turn field.
export function attentionAgentTarget(a,agents,terminals=[]){
  const identity=trackingIdentity(a);
  if(!identity||agents.filter(x=>x?.address===identity.address).length!==1)return null;
  const records=terminals.filter(t=>t?.address===identity.address);
  if(records.length>1||records.length===1&&records[0].state!=='live')return null;
  const turn=records[0]?.turn;
  if(turn!==undefined&&turn!==null&&(!Number.isSafeInteger(turn)||turn<0))return null;
  return {identity,turn:turn??null};
}
export function resolveAttentionAgent(target,agents,terminals=[]){
  if(!target?.identity)return null;
  const matches=agents.filter(a=>a?.address===target.identity.address);
  if(matches.length!==1)return null;
  const a=matches[0],current=attentionAgentTarget(a,agents,terminals);
  return current&&sameTrackingIdentity(current.identity,target.identity)&&current.turn===target.turn&&
    (agentAttention(a,terminals)||reportedDecision(a,terminals))?a:null;
}
function attentionRank(signal){
  if(!signal)return 5;
  if(signal.approval)return 1;
  if(['Question','Auth needed'].includes(signal.label))return 2;
  if(signal.label==='Agent error')return 3;
  return 4;
}
export function agentAttentionOrder(a){
  return a.needsYou||a.decision?attentionRank(a.needsYou):a.status==='working'?10:a.status==='done'?11:12;
}
export function attention(issues, agents, matches, linearCurrent=true, terminals=[]) {
  const items=[];
  const visible = new Map(issues.map(i=>[i.identifier,i]));
  const keyForAddress=new Map([...matches].flatMap(([key, aa])=>aa.map(a=>[a.address,key])));
  const seen=new Set();
  for (const a of agents) {
    if(seen.has(a.address))continue;
    seen.add(a.address);
    const signal=agentAttention(a,terminals), decision=reportedDecision(a,terminals);
    if (!signal&&!decision) continue;
    const target=attentionAgentTarget(a,agents,terminals);
    const key=target||a.background?keyForAddress.get(a.address):null;
    const issue=linearCurrent&&(target||a.background)?visible.get(key):null;
    const detail=[signal,decision].filter(Boolean).map(s=>`${s.label} · ${s.detail}`).join(' · ');
    items.push({kind:signal?(signal.label==='Agent error'?'error':'blocked'):'decision',rank:attentionRank(signal),
      title:issue?`${key} · ${issue.title}`:a.backgroundName||a.pane_name||a.space_name||a.address,
      detail:`${detail}${key&&!issue?' · '+key+' outside current project or cache':''}${target?'':a.background?' · Background agent; no attached desktop pane.':' · Native identity unavailable; inspect the agent rail.'}`,
      address:a.address,target});
  }
  for (const i of linearCurrent?issues:[]) {
    const lane=laneFor(i);
    if (lane==='review') items.push({kind:'review',rank:9,title:`${i.identifier} · ${i.title}`,detail:'Linear: In Review (merge readiness not verified)',address:null});
    if (lane==='working' && !(matches.get(i.identifier)||[]).some(a=>a.status==='working'||agentAttention(a,terminals)||reportedDecision(a,terminals))) items.push({kind:'unmatched',title:`${i.identifier} · ${i.title}`,detail:'No active agent matched; may be manual work or monitoring',address:null});
  }
  return items;
}

// Unmatched work is informational, not a blocker or proof an agent is needed.
// Native attention is independent of either provider's freshness.
export function attentionGroups(issues,agents,matches,linearCurrent,prs,githubStale,terminals=[]){
  const all=attention(issues,agents,matches,linearCurrent,terminals);
  return {actionable:[...all.filter(i=>i.kind!=='unmatched'),...githubAttention(prs,githubStale)].sort((a,b)=>a.rank-b.rank),coverage:all.filter(i=>i.kind==='unmatched')};
}

// Detail resolution never infers a ticket from a session name. Native
// agent identity and explicit reported/owner-assigned context are independent.
export function attentionAgentContext(target,agents,paneList,state,terminals,snapshot,github,
    {linearCurrent=false,githubCurrent=false,project='All'}={}){
  const a=resolveAttentionAgent(target,agents,terminals);
  if(!a)return null;
  const row=trackedAgentRoster(agents,snapshot,paneList,state,terminals).find(x=>x.address===a.address);
  const ticket=row.assignment?.ticket;
  const candidates=snapshot?.source==='linear'?(snapshot.issues||[]).filter(i=>i.identifier===ticket&&(project==='All'||i.project===project)):[];
  const issue=candidates.length===1?candidates[0]:null;
  const related=linearCurrent&&githubCurrent&&issue&&github?.source==='github'&&github.project===issue.project?
    (github.prs||[]).filter(p=>p.state==='OPEN'&&p.ticketKey===issue.identifier):[];
  return {target,name:row.displayName,program:row.program,status:row.status,signal:row.needsYou,decision:row.decision,
    ticket:ticket||null,assignmentSource:row.assignment?.source||null,issue,linearCurrent:Boolean(issue&&linearCurrent),related};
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

// A common reduced, display-only health vocabulary. Provider records may be
// cached while their worker is stopped, offline, or reporting an error.
export function providerHealthState(h){
  if(h.label==='Current')return 'current';
  if(h.label==='Demo')return 'demo';
  if(h.label==='Not configured')return 'not-configured';
  if(['Recent','Stale'].includes(h.cache)&&h.records!==null)return 'cached';
  return h.label==='Syncing'?'checking':'unavailable';
}
export const HEALTH_STATE_LABELS={current:'Current',cached:'Cached',unavailable:'Unavailable',demo:'Demo',
  'not-configured':'Not configured',checking:'Checking',partial:'Partial',observed:'Observed',unknown:'Not verified'};

// Native inventory is evidence of the layout only, not proof that an agent
// process or a remote machine is healthy. Never include identities or names.
export function nativeCoreHealth({machines=null,spaces=null,agents=null,now=Date.now()}={}){
  const unknown={source:'Herdr Core',key:'core',state:'unavailable',label:'Inventory unavailable',tone:'review',
    detail:'Native layout evidence is unavailable. Inspect the Spaces rail and machine connection; do not restart working agents.',
    facts:[['Machines ready','Unknown'],['Spaces reported','Unknown'],['Agent reports','Unknown'],['Observed','Not reported']]};
  if(!Array.isArray(machines)||!machines.length||!Array.isArray(spaces)||!Array.isArray(agents)||
     machines.length>10000||spaces.length>10000||agents.length>10000)return unknown;
  const groups=new Map();
  for(const m of machines){
    if(!m||!(m.name===null||typeof m.name==='string')||groups.has(m.name))return unknown;
    groups.set(m.name,m.layout);
  }
  const ids=new Set();let unmatched=false;
  for(const s of spaces){
    if(!s||typeof s.id!=='string'||!s.id||ids.has(s.id)||!(s.machine===null||typeof s.machine==='string'))return unknown;
    ids.add(s.id);if(!groups.has(s.machine))unmatched=true;
  }
  if(agents.some(a=>!a||typeof a.address!=='string'||!a.address))return unknown;
  const ready=[...groups.values()].filter(v=>v==='ready').length,complete=ready===groups.size&&!unmatched;
  return {...unknown,state:complete?'current':ready?'partial':'unavailable',label:complete?'Layout ready':ready?'Partial inventory':'Layout not ready',
    tone:complete?'done':'review',detail:complete?'Native layouts are ready. Agent reports describe current observations, not task success or process liveness.':
      'One or more native layouts are not ready or not matched. Reported counts are incomplete; inspect the Spaces rail.',
    facts:[['Machines ready',`${ready} / ${groups.size}`],['Spaces reported',String(spaces.length)],
      ['Agent reports',String(agents.length)],['Observed',healthTime(new Date(now).toISOString(),now)]]};
}

// The explicitly requested Services status console may leave one reduced
// receipt. A receipt is local evidence, never a phone authentication check.
export const BRIDGE_HEALTH_FILE='bridge-health.json';
export const BRIDGE_HEALTH_TTL=120000;
const validDiagnosticId=id=>typeof id==='string'&&/^[A-Za-z0-9-]{1,64}$/.test(id);
export function readBridgeObservation(raw,id){
  if(raw==null)return null;
  if(typeof raw!=='string'||raw.length>1024||!validDiagnosticId(id))throw new Error('Invalid bridge observation');
  const value=JSON.parse(raw),keys=['version','requestId','observedAt','listener','process'];
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||
     !keys.every(k=>Object.hasOwn(value,k))||value.version!==1||!validDiagnosticId(value.requestId)||
     typeof value.observedAt!=='string'||!Number.isFinite(Date.parse(value.observedAt))||
     !['listener','process'].every(k=>value[k]===null||typeof value[k]==='boolean'))throw new Error('Invalid bridge observation');
  return value.requestId===id?{observedAt:value.observedAt,listener:value.listener,process:value.process}:null;
}
export function bridgeHealth({setup='unknown',observation=null,readError=false,requestedAt=null,now=Date.now()}={}){
  const state={source:'Android bridge',key:'bridge',state:'unknown',label:'Not checked',tone:'backlog',
    detail:'Use Services, then Check bridge evidence, to request local evidence. Verify the authenticated connection on the phone.',
    facts:[['Setup',setup==='configured'?'Selected in Services':setup==='optional'?'Not selected in Services':'Unknown'],
      ['Loopback listener','Not checked'],['Same-user process','Not checked'],['Phone connection','Not verified by desktop'],['Observed','Not reported']]};
  if(setup==='unknown')return {...state,state:'unavailable',label:'Setup unavailable',tone:'review',detail:'Read the local Services setup before checking. No phone or bridge state is implied.'};
  if(setup==='optional')return {...state,label:'Optional / not checked',detail:'No mobile checkout is selected in Services. A separately managed bridge may still exist.'};
  if(readError)return {...state,state:'unavailable',label:'Check unavailable',tone:'review',detail:'The observation could not be read or validated. Inspect the status console.'};
  if(!observation){
    if(requestedAt!==null&&now-requestedAt>=0&&now-requestedAt<=BRIDGE_HEALTH_TTL)return {...state,state:'checking',label:'Check pending',tone:'working',detail:'Waiting for the matching status receipt. Return from the status console and refresh evidence.'};
    return state;
  }
  const age=now-Date.parse(observation.observedAt);
  if(!Number.isFinite(age)||age<-10000||requestedAt===null||Date.parse(observation.observedAt)<requestedAt-1000)return {...state,state:'unavailable',label:'Invalid observation',tone:'review'};
  if(age>BRIDGE_HEALTH_TTL)return {...state,state:'unavailable',label:'Observation expired',tone:'review',detail:'The manual observation is older than two minutes. Request a new check; no live state is implied.'};
  const describe=v=>v===true?'Observed':v===false?'Not observed':'Unavailable';
  const label=observation.listener===true?'Listener observed':observation.listener===false?'No listener observed':'Listener check unavailable';
  return {...state,state:observation.listener===null?'unavailable':'observed',label,tone:observation.listener===true?'working':'review',
    detail:'One local loopback observation only. It does not identify the listener, verify bridge trust, or establish phone connectivity.',
    facts:[state.facts[0],['Loopback listener',describe(observation.listener)],['Same-user process',describe(observation.process)],
      state.facts[3],['Observed',healthTime(observation.observedAt,now)]]};
}
// Reduced contract for a future authenticated companion consumer. No paths,
// IDs, timestamps, messages, cache contents or native identities are exported.
export function reducedIntegrationHealth(cards){
  return cards.map(card=>({source:card.source,state:card.state??providerHealthState(card)}));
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
  // Parse dates once per PR, not repeatedly inside sort comparisons.
  return s.prs.flatMap(p=>{
    const open=p.state==='OPEN',closed=Date.parse(p.closedAt);
    return open||(closed<=now&&now-closed<=7*86400000)?[{p,open,updated:Date.parse(p.updatedAt)}]:[];
  }).sort((a,b)=>Number(b.open)-Number(a.open)||b.updated-a.updated||b.p.number-a.p.number).map(r=>r.p);
}
// The board receives one already sorted/scoped list per render. Exact project
// and provider-source checks still gate every ticket lookup.
export function indexPRsForTickets(linear,github,ordered){
  const byTicket=new Map();
  if(linear?.source!=='linear'||!github)return ()=>[];
  for(const p of ordered){
    if(!p.ticketKey)continue;
    if(!byTicket.has(p.ticketKey))byTicket.set(p.ticketKey,[]);
    byTicket.get(p.ticketKey).push(p);
  }
  return issue=>issue?.project===github.project?byTicket.get(issue.identifier)||[]:[];
}
export function matchPRs(issue,linear,github,now=Date.now()){
  return indexPRsForTickets(linear,github,visiblePRs(github,issue.project,now))(issue);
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
    const rank=['FAILURE','ERROR'].includes(p.checks)||p.mergeable==='CONFLICTING'?6:p.review==='CHANGES_REQUESTED'?7:8;
    return reasons.length?[{kind,rank,title:`PR #${p.number} · ${p.title}`,detail:reasons.join(' · '),pr:p.number}]:[];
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

// Session-only observed changes. Baselines are source-specific; an unavailable
// source drops its baseline, not its already observed events.
export class ActivityTimeline {
  constructor(){this.scope=null;this.baseline=new Map();this.events=[];this.limit=80;}
  reset(){this.scope=null;this.gap();this.events=[];}
  gap(){this.baseline=new Map();}
  observe(scope,samples,at,only=null){
    if(!scope){this.reset();return;}
    if(this.scope!==scope){this.reset();this.scope=scope;}
    const next=only?new Map(this.baseline):new Map(),changes=[];
    if(only)next.delete(only);
    for(const [source,rows] of Object.entries(samples)){
      if(only&&source!==only)continue;
      if(!Array.isArray(rows)||rows.length>10000||new Set(rows.map(r=>r.key)).size!==rows.length)continue;
      next.set(source,new Map(rows.map(r=>[r.key,r])));
      const prior=this.baseline.get(source);
      if(!prior)continue;
      for(const row of rows){
        const old=prior.get(row.key);
        if(!old)continue;
        for(const [field,after] of Object.entries(row.fields)){
          const before=old.fields[field];
          if(before!==undefined&&before!==after&&(field!=="Turn counter"||Number(after)>Number(before)))changes.push({source,key:row.key,label:row.label,historyLabel:row.historyLabel,project:row.project,ticket:row.ticket,field,before,after,observedAt:at});
        }
      }
    }
    this.baseline=next;
    if(changes.length)this.events=[...changes.reverse(),...this.events].slice(0,this.limit);
  }
}
export function activitySamples({board,github,linearCurrent,githubCurrent,agentList,roster,terminals=[]}){
  const result={};
  if(linearCurrent&&board)result.Linear=board.issues.map(i=>({key:i.identifier,label:i.identifier,project:i.project,ticket:i.identifier,fields:{Status:i.status}}));
  if(githubCurrent&&github)result.GitHub=github.prs.map(p=>({key:String(p.number),label:'PR #'+p.number,project:github.project,ticket:p.ticketKey,fields:{State:p.state,Draft:p.draft?'Yes':'No',CI:p.checks,Review:p.review,Mergeability:p.mergeable}}));
  if(Array.isArray(agentList)&&Array.isArray(roster)){
    const projects=new Map((linearCurrent?board?.issues||[]:[]).map(i=>[i.identifier,i.project]));
    result.Core=roster.flatMap(a=>{
      const live=agentList.filter(x=>x.address===a.address);
      const identity=live.length===1?trackingIdentity(live[0]):null;
      if(!identity)return [];
      const t=liveTerminal(live[0],terminals);
      const turn=Number.isSafeInteger(t?.turn)&&t.turn>=0?t.turn:null;
      const fields={Status:a.status||'Unknown',Attention:a.needsYou?.label||'Not reported','Decision needed':a.decision?'Reported':'Not reported'};
      if(turn!==null)fields["Turn counter"]=String(turn);
      const ticket=projects.has(a.ticket)?a.ticket:null;
      return [{key:JSON.stringify(identity),label:a.displayName.slice(0,160),historyLabel:live[0].pane_name===a.displayName&&!['address','pane','tab','space'].some(k=>identity[k]&&a.displayName.includes(identity[k]))?a.displayName.slice(0,160):'Agent',project:projects.get(ticket)||null,ticket,fields}];
    });
  }
  return result;
}
export function filteredActivity(events,source,project,query){
  const q=normalizeSearch(query).toLowerCase();
  return events.filter(e=>(source==='All'||source===e.source)&&(project==='All'||project===e.project)&&
    (!q||[e.label,e.ticket,e.project,e.field,e.after].some(v=>String(v||'').toLowerCase().includes(q))));
}

// Existing scoped provider records only; current context is not historical evidence.
// The history view may contain hundreds of events. Index exact, current
// identities once per render; duplicates are ambiguous and yield no context.
export function activityContextLookup(board,github,linearCurrent,githubCurrent){
  const issueKey=(project,ticket)=>JSON.stringify([project,ticket]);
  const unique=(map,key,value)=>map.set(key,map.has(key)?null:value);
  const issues=new Map(),pulls=new Map(),byTicket=new Map();
  if(linearCurrent)for(const i of board?.issues||[])unique(issues,issueKey(i.project,i.identifier),i);
  if(githubCurrent&&github)for(const p of github.prs){
    unique(pulls,String(p.number),p);
    if(!byTicket.has(p.ticketKey))byTicket.set(p.ticketKey,[]);
    if(byTicket.get(p.ticketKey).length<3)byTicket.get(p.ticketKey).push(p);
  }
  return event=>{
    const issue=issues.get(issueKey(event.project,event.ticket))||null;
    const related=issue&&githubCurrent&&github?.project===issue.project?byTicket.get(issue.identifier)||[]:[];
    const currentPull=event.source==='GitHub'&&githubCurrent&&github?.project===event.project?pulls.get(event.key)||null:null;
    return {issue,pulls:related,currentPull};
  };
}
export function activityContext(event,board,github,linearCurrent,githubCurrent){
  return activityContextLookup(board,github,linearCurrent,githubCurrent)(event);
}
export function activityHeadline(event){
  if(event.source==='Core'&&event.field==='Status'){
    if(event.after==='done')return event.label+' finished working';
    if(event.after==='working')return event.label+' started working';
    if(event.after==='blocked')return event.label+' needs attention';
  }
  if(event.source==='Core'&&event.field==='Turn counter')return event.label+': agent turn advanced';
  return event.label+': '+event.field+' changed';
}

// Keep native element generation bounded. Counts and navigation still cover
// every matching record; changing filters starts at the first page.
export function boundedPage(rows,requested,size=30){
  const pageCount=Math.max(1,Math.ceil(rows.length/size));
  const page=Math.max(0,Math.min(Number.isSafeInteger(requested)?requested:0,pageCount-1));
  return {page,pageCount,total:rows.length,items:rows.slice(page*size,(page+1)*size)};
}
// Presentation only: use the desktop's local calendar and clock while preserving
// the original observation timestamp in the underlying event. No new history fields.
const activityMonths=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const twoDigits=n=>String(n).padStart(2,'0');
const localDay=d=>[d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');
export function activityTime(at,now=Date.now()){
  const d=new Date(at);
  if(!Number.isFinite(d.getTime()))return {day:'unknown',label:'Unknown date',time:'Unknown time',detail:'Observation time unavailable'};
  const today=new Date(now),yesterday=new Date(now);yesterday.setDate(yesterday.getDate()-1);
  const day=localDay(d),date=activityMonths[d.getMonth()]+' '+d.getDate()+', '+d.getFullYear();
  const relative=day===localDay(today)?'Today':day===localDay(yesterday)?'Yesterday':'';
  const hour=d.getHours(),clock=(hour%12||12)+':'+twoDigits(d.getMinutes()),suffix=hour<12?' AM':' PM';
  return {day,label:relative?relative+' · '+date:date,time:clock+suffix,detail:date+' '+clock+':'+twoDigits(d.getSeconds())+suffix+' (local)'};
}
export function activityAttentionCurrent(row){
  const f=row?.fields;
  return Boolean(f&&(f.Status==='blocked'||f.Status==='error'||f['Decision needed']==='Reported'||(f.Attention&&f.Attention!=='Not reported')));
}

// Explicit owner opt-in, local single-scope history. Only the reduced fields
// below are serialized. Core address/pane/turn identity is never a disk key.
export const HISTORY_DAYS=[1,7,30];
export const HISTORY_LIMIT=500;
export const HISTORY_FILE='activity-history.json';
export const HISTORY_OFF=JSON.stringify({version:1,enabled:false});
const activityFields={Core:['Status','Attention','Decision needed','Turn counter'],
  Linear:['Status'],GitHub:['State','Draft','CI','Review','Mergeability']};
const safeHistoryText=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x1f\x7f-\x9f]/.test(v);
function reduceHistoryEvent(e,config,now,days,fromDisk=false,checkAge=true){
  if(!e||!Object.prototype.hasOwnProperty.call(activityFields,e.source)||!activityFields[e.source].includes(e.field))return null;
  const at=Date.parse(e.observedAt);
  if(!Number.isFinite(at)||checkAge&&(at>now+60000||at<now-days*86400000))return null;
  if(!safeHistoryText(e.before,160)||!safeHistoryText(e.after,160)||e.before===e.after)return null;
  if(e.project!==null&&!config.linear.projects.includes(e.project))return null;
  const ticket=e.ticket!==null&&issueKey(e.ticket)&&e.ticket.startsWith(config.linear.team+'-')&&e.ticket.length<=32?e.ticket:null;
  if(e.ticket!==null&&ticket===null)return null;
  if(ticket&&!e.project)return null;
  let key,label;
  if(e.source==='Core'){
    key=null;
    const name=fromDisk?e.label:e.historyLabel||'Agent';
    label=safeHistoryText(name,160)?name:'Agent';
    if(e.field==='Turn counter'&&(!/^\d{1,16}$/.test(e.before)||!/^\d{1,16}$/.test(e.after)||Number(e.after)<=Number(e.before)))return null;
    if(e.field==='Decision needed'&&![e.before,e.after].every(x=>['Reported','Not reported'].includes(x)))return null;
    if(e.field==='Status'&&![e.before,e.after].every(x=>['idle','working','done','blocked','error','Unknown'].includes(x)))return null;
    if(e.field==='Attention'&&![e.before,e.after].every(x=>['Not reported','Approval requested','Question','Auth needed','Agent error','Blocked','Needs you'].includes(x)))return null;
  }else if(e.source==='Linear'){
    if(!ticket||e.key!==ticket)return null;
    key=ticket;label=ticket;
  }else{
    if(!config.github||e.project!==config.github.project||typeof e.key!=='string'||!/^\d{1,12}$/.test(e.key)||Number(e.key)<1)return null;
    const allowed={State:PR_STATES,Draft:['Yes','No'],CI:CHECK_STATES,Review:REVIEW_STATES,Mergeability:MERGE_STATES};
    if(![e.before,e.after].every(x=>allowed[e.field]?.includes(x)))return null;
    key=e.key;label='PR #'+key;
  }
  return {source:e.source,key,label,project:e.project,ticket,field:e.field,before:e.before,after:e.after,observedAt:new Date(at).toISOString()};
}
export function historyPayload(config,days,events,now=Date.now()){
  if(!HISTORY_DAYS.includes(days)||!config)throw new Error('Invalid activity retention');
  const scope=parseIntegrationConfig(JSON.stringify(config));
  const rows=events.map(e=>reduceHistoryEvent(e,scope,now,days,Boolean(e.archived))).filter(Boolean)
    .sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt)).slice(0,HISTORY_LIMIT);
  return JSON.stringify({version:1,enabled:true,scope,days,events:rows});
}
export function readHistory(raw,config,now=Date.now()){
  if(raw==null||raw===HISTORY_OFF)return {days:0,events:[],mismatch:false};
  if(typeof raw!=='string'||raw.length>750000)throw new Error('Invalid activity history');
  let doc;try{doc=JSON.parse(raw);}catch(_){throw new Error('Invalid activity history');}
  if(doc?.version!==1||doc.enabled!==true||Object.keys(doc).length!==5||!HISTORY_DAYS.includes(doc.days)||!Array.isArray(doc.events)||doc.events.length>HISTORY_LIMIT)throw new Error('Invalid activity history');
  const scope=parseIntegrationConfig(JSON.stringify(doc.scope));
  // A persisted record must match the exact reduced v1 schema. Reject a
  // malformed record instead of silently rewriting a damaged file. Valid old
  // records can still expire; clock skew must not fabricate a transition.
  const events=doc.events.map(e=>{
    const row=reduceHistoryEvent(e,scope,now,doc.days,true,false);
    if(!row||Object.keys(e).length!==Object.keys(row).length||
      Object.keys(row).some(k=>e[k]!==row[k]))throw new Error('Invalid activity history record');
    return row;
  }).filter(e=>{const at=Date.parse(e.observedAt);return at<=now+60000&&at>=now-doc.days*86400000;})
    .sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt)).map(e=>({...e,archived:true}));
  if(!sameScope(scope,config))return {days:0,events:[],mismatch:true};
  return {days:doc.days,events,mismatch:false};
}


// Dashboard reports use only verified, scoped current snapshots. A missing
// metric is null, never zero; a merged PR's closure time is provider metadata.
// Today is local calendar time; last 7d is the trailing 168 hours, matching
// the bounded provider cache. Agent transitions are observations, not throughput.
export function engineeringReport({config,board,github,linearCurrent,githubCurrent,coreCurrent,roster=[],events=[],project='All',period='today',now=Date.now()}){
  const projects=config?.linear.projects||[];
  const chosen=project==='All'?projects:projects.filter(p=>p===project);
  const start=new Date(now);start.setHours(0,0,0,0);
  const since=period==='7d'?now-7*86400000:start.getTime();
  const inPeriod=value=>{const at=Date.parse(value);return Number.isFinite(at)&&at>=since&&at<=now;};
  const takeRecent=(rows,field)=>rows.map(r=>({r,at:Date.parse(r[field])})).sort((a,b)=>b.at-a.at).slice(0,8).map(x=>x.r);
  const validLinear=Boolean(linearCurrent&&board&&config&&board.source==='linear'&&sameScope(board.scope,config));
  const validGithub=Boolean(githubCurrent&&github&&github.source==="github"&&config?.github&&sameScope(github.scope,config)&&github.project===config.github.project&&github.repository===config.github.repository);
  const validCore=Boolean(coreCurrent);
  const issues=validLinear?board.issues.filter(i=>chosen.includes(i.project)):[];
  const prs=validGithub?github.prs.filter(p=>chosen.includes(github.project)):[];
  const assigned=new Map();
  if(validLinear)for(const i of issues)if(!assigned.has(i.identifier))assigned.set(i.identifier,i.project);else assigned.set(i.identifier,null);
  const group=(name,rows,pulls,agents,ghConfigured)=>{
    const open=pulls.filter(p=>p.state==='OPEN');
    const finished=rows.filter(i=>laneFor(i)==='done'),closed=pulls.filter(p=>p.state==='MERGED');
    const datesValid=validLinear&&finished.every(i=>typeof i.completedAt==='string'&&Number.isFinite(Date.parse(i.completedAt)));
    const mergeDatesValid=ghConfigured&&validGithub&&closed.every(p=>typeof p.closedAt==='string'&&Number.isFinite(Date.parse(p.closedAt)));
    const done=datesValid?finished.filter(i=>inPeriod(i.completedAt)):[];
    const merged=mergeDatesValid?closed.filter(p=>inPeriod(p.closedAt)):[];
    const l=validLinear?'Current':'Not current';
    const g=!ghConfigured?'Not configured':validGithub?'Current':'Not current';
    const a=validLinear&&validCore?'Current':'Not current';
    return {name,linear:l,github:g,core:a,lanes:['backlog','queue','working','review'].map(k=>({key:k,count:validLinear?rows.filter(i=>laneFor(i)===k).length:null})),
      completed:datesValid?done.length:null,merged:mergeDatesValid?merged.length:null,
      open:ghConfigured&&validGithub?open.length:null,failed:ghConfigured&&validGithub?open.filter(p=>['FAILURE','ERROR'].includes(p.checks)).length:null,
      actionable:ghConfigured&&validGithub?githubAttention(open,false).length:null,
      working:validLinear&&validCore?agents.filter(a=>a.status==='working'&&!a.needsYou&&!a.decision).length:null,
      attention:validLinear&&validCore?agents.filter(a=>a.needsYou||a.decision).length:null,
      completedRows:takeRecent(done,'completedAt'),mergedRows:takeRecent(merged,'closedAt')};
  };
  const scopedAgents=validCore&&validLinear?roster.filter(a=>assigned.get(a.ticket)!=null):[];
  const groups=chosen.map(p=>group(p,issues.filter(i=>i.project===p),prs.filter(()=>github?.project===p),scopedAgents.filter(a=>assigned.get(a.ticket)===p),config?.github?.project===p));
  const summary=group('Selected projects',issues,prs,scopedAgents,chosen.includes(config?.github?.project));
  const observed=events.filter(e=>e.source==='Core'&&e.field==='Status'&&inPeriod(e.observedAt)&&(project==='All'||chosen.includes(e.project)));
  return {summary,groups,observed:observed.length,unassigned:validLinear&&validCore&&project==='All'?roster.length-scopedAgents.length:null};
}

// Local-only operator profile. No secret, executable, arbitrary command or
// shell text fields. Only reviewed fixed CLI invocations can be constructed.
const SERVICE_KEYS=['version','mode','desktopRepo','distro','user','bridgeRepo','approvals','terminalView','activityEvents'];
export const SERVICES_PROFILE_FILE='services-profile.json';
const safeServicePath=value=>typeof value==='string'&&value.length<=500&&/^\/[A-Za-z0-9._ /-]+$/.test(value)&&
  value.split('/').slice(1).every(part=>part!==''&&part!=='.'&&part!=='..'&&part.trim()===part);
export function serviceAppHome(mode,home){
  if(typeof home!=='string')throw new Error('App home unavailable');
  if(mode==='linux'&&safeServicePath(home))return home;
  if(mode==='wsl'){
    const match=/^([A-Za-z]):\/(.+)$/.exec(home.replace(/\\/g,'/'));
    const translated=match&&'/mnt/'+match[1].toLowerCase()+'/'+match[2];
    if(translated&&safeServicePath(translated))return translated;
  }
  throw new Error('Use Linux or Windows with a standard WSL drive mount');
}
export function serviceProfile(value){
  if(value&&typeof value==='object'&&!Array.isArray(value)){
    if(!safeServicePath(value.desktopRepo))throw new Error('Desktop checkout must be an absolute Linux path.');
    if(value.bridgeRepo!==''&&!safeServicePath(value.bridgeRepo))throw new Error('Mobile checkout must be empty or an absolute Linux path.');
  }
  if(!value||typeof value!=='object'||Array.isArray(value)||
     Object.keys(value).length!==SERVICE_KEYS.length||!SERVICE_KEYS.every(k=>Object.hasOwn(value,k))||
     value.version!==1||!['wsl','linux'].includes(value.mode)||!safeServicePath(value.desktopRepo)||
     typeof value.bridgeRepo!=='string'||(value.bridgeRepo!==''&&!safeServicePath(value.bridgeRepo))||
     !['approvals','terminalView','activityEvents'].every(k=>typeof value[k]==='boolean')||
     (!value.bridgeRepo&&(value.approvals||value.terminalView||value.activityEvents)))
    throw new Error('Invalid Services setup');
  if(value.mode==='wsl'){
    if(typeof value.distro!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(value.distro)||
       typeof value.user!=='string'||! /^[a-z_][a-z0-9_-]{0,63}$/.test(value.user)||value.user==='root')
      throw new Error('Choose an existing WSL distribution and non-root user');
  }else if(value.distro!==''||value.user!=='')throw new Error('Native Linux does not use WSL settings');
  return Object.fromEntries(SERVICE_KEYS.map(k=>[k,value[k]]));
}
export function readServiceProfile(raw){
  if(raw==null)return null;
  if(typeof raw!=='string'||raw.length>4096)throw new Error('Invalid Services setup');
  const parsed=JSON.parse(raw);
  if(parsed&&Object.keys(parsed).length===2&&parsed.version===1&&parsed.enabled===false)return null;
  return serviceProfile(parsed);
}
export function serviceConsoleArgs(profile,home,action,diagnosticId=null){
  const p=serviceProfile(profile);
  if(!['start','stop','status'].includes(action))throw new Error('Unknown service action');
  const target=serviceAppHome(p.mode,home);
  const argv=['/usr/bin/python3',p.desktopRepo+'/scripts/services.py','--home',target,'--hold-console'];
  if(action!=='stop'&&p.bridgeRepo){
    argv.push('--bridge-repo',p.bridgeRepo);
    if(action==='start'){
      if(p.mode==='wsl')argv.push('--bridge-windows-core');
      if(p.approvals)argv.push('--bridge-approvals');
      if(p.terminalView)argv.push('--bridge-terminal-view');
      if(p.activityEvents)argv.push('--bridge-activity-events');
    }
  }
  if(diagnosticId!==null){
    if(action!=='status'||!p.bridgeRepo||!validDiagnosticId(diagnosticId))throw new Error('Invalid diagnostic request');
    argv.push('--diagnostic-id',diagnosticId);
  }
  argv.push(action);
  return p.mode==='wsl'?['wsl.exe','-d',p.distro,'-u',p.user,'--cd',p.desktopRepo,'--',...argv]:argv;
}

/** Convert a native folder picker result to the selected Linux runtime's path.
 * Never infer another distribution, user or nonstandard mount. */
export function serviceCheckoutFromPicker(mode,distro,picked){
  if(typeof picked!=='string'||picked.length>700)throw new Error('Unsupported folder');
  if(mode==='linux'&&safeServicePath(picked))return picked;
  if(mode==='wsl'){
    const normalized=picked.replace(/\\/g,'/');
    const wsl=/^\/\/(?:wsl\.localhost|wsl\$)\/([^/]+)(\/.*)$/i.exec(normalized);
    if(wsl&&wsl[1].toLowerCase()===String(distro).toLowerCase()&&safeServicePath(wsl[2]))return wsl[2];
    if(/^[A-Za-z]:\//.test(normalized))return serviceAppHome(mode,normalized);
  }
  throw new Error('Unsupported folder');
}

// A current, explicitly scoped report is data, never a command or approval.
const reportKinds=['decision','progress','handoff'];
const reportPlain=(s,n=160)=>typeof s==='string'&&s.length>0&&s.length<=n&&s===s.trim()&&/^[\x20-\x7e]+$/.test(s)&&!/[<>]/.test(s);
const reportKeys=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
function validReport(kind,p){
  if(kind==='decision')return reportKeys(p,['question','options','recommendation','reason'])&&reportPlain(p.question)&&Array.isArray(p.options)&&p.options.length>=2&&p.options.length<=3&&p.options.every(x=>reportPlain(x,100))&&new Set(p.options).size===p.options.length&&Number.isInteger(p.recommendation)&&p.recommendation>=1&&p.recommendation<=p.options.length&&reportPlain(p.reason);
  if(kind==='progress')return reportKeys(p,['state','summary','tests','next'])&&['working','blocked','ready-for-review','reported-complete'].includes(p.state)&&['passed','failed','not-run','unknown'].includes(p.tests)&&reportPlain(p.summary)&&reportPlain(p.next);
  if(kind==='handoff')return reportKeys(p,['recipient','summary','verification','next'])&&reportPlain(p.recipient,80)&&reportPlain(p.summary)&&reportPlain(p.verification)&&reportPlain(p.next);
  return false;
}
export function structuredAgentReports(agentList,terminals,issues,current,now=Date.now()){
  if(!current||!Array.isArray(terminals)||terminals.length>1000)return [];
  const allowed=new Set(issues.map(i=>i.identifier));
  const seen=new Set(), result=[];
  for(const a of agentList){
    if(seen.has(a.address))continue;
    seen.add(a.address);
    const t=liveTerminal(a,terminals);
    const evidence=assignmentEvidence(a,terminals,now);
    if(!t||evidence.state!=='current'||!allowed.has(evidence.ticket))continue;
    const app=t.report?.app||t.status?.app||t.agent;
    const context=t.labels?.[ASSIGNMENT_CONTEXT_LABEL];
    const assignment=t.labels?.[ASSIGNMENT_LABEL];
    if(!['codex','claude-code'].includes(app)||typeof context!=='string'||assignment!==context+':'+evidence.ticket)continue;
    for(const kind of reportKinds){
      const raw=t.labels?.['engineering-ops.report.'+kind];
      if(typeof raw!=='string'||raw.length>1200)continue;
      try{
        const r=JSON.parse(raw);
        if(reportKeys(r,['v','assignment','data'])&&r.v===1&&r.assignment===assignment&&validReport(kind,r.data))
          result.push({address:a.address,ticket:evidence.ticket,kind,data:r.data});
      }catch(_){}
    }
  }
  return result;
}
