# Engineering reports

**Digest** summarizes delivery and current attention for the selected scope. **Projects** shows ticket flow, delivery and current attention by selected project. Both use existing scoped snapshots and native roster information.

Today uses the device's local midnight. Last 7 days is the trailing 168 hours. Completion counts use currently completed issues by provider completion time; merge counts use merged PRs by provider close time, never closed PRs alone. Reopened tickets and records missing required timestamps are excluded. Recent lists show up to eight entries per provider while totals include matching retained records. These bounded snapshot totals are not a complete delivery audit.

Current metrics (queue, backlog, in progress, in review, open PRs, failing CI, actionable PRs and linked agents) describe the current scope and do not change with the date period. An agent must have an exact current scoped ticket link for project-level counts. Unmatched agents are shown separately. A project without the configured GitHub mapping is Not configured. Stale or unavailable sources show Not current or Unavailable, not zero. Observed agent status changes are bounded by configured Activity history and do not establish completed work.

Wide views pair delivery/attention and recent lists, and place proportional ticket-flow bars beside project metrics. Narrow views stack. The largest known lane count determines the bar scale; unavailable counts have no bar. Use Open board / Open PRs for existing scoped views. No extra collection, provider writes, new workers or export.
