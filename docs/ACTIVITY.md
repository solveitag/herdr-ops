# Activity and local history

Select **Activity** to see observed changes grouped by local date and filtered by source, scoped project or search. Expand **Details** to see the transition, observation time and current context when known.

- Core: agent lifecycle, native attention, owner decision and turn changes.
- Linear: issue status for matching scoped tickets.
- GitHub: PR state, draft, CI, review and mergeability.

The first current sample is a baseline. Later changes require matching identities in consecutive valid current samples. Repeated states deduplicate. Disappearance, gaps or loss of connectivity do not imply completion, approval or denial. Observation times are local client times, not verified provider occurrence times. Activity is not an audit log and may miss changes between samples or while closed.

## Retention and privacy

History is off by default (session-only, up to 80 observations). Select 1d, 7d or 30d for a valid non-demo scope to retain up to 500 reduced observations in the app home's `data/engineering-ops/activity-history.json`. This is local plaintext and may include project names, ticket IDs, explicit agent role names, PR numbers, observed states and times. It does not persist terminal output, prompts, approval payloads, credentials, provider title/body, raw Core addresses or native identity data. Saved Core observations cannot focus a live terminal/request. Current context may show current scoped titles from existing snapshots, separate from the stored history.

The running desktop view saves changed observations during its existing refresh. It does not start a background collector, synchronize history to a cloud service or reconstruct unseen events. Abrupt closure may miss the latest unsaved observations. Retention prunes older rows on successful refresh. A different valid integration scope clears recognized saved history and requires a new opt-in; invalid or unavailable scope hides it. Corrupt or conflicting content pauses saving instead of overwriting unknown data.

**Clear history** empties saved observations while retaining the selected period. **Off / clear** also disables retention. Clearing is logical deletion, not secure erasure of backups. Back up your file before manual recovery, close the view and remove only the fixed history file if you intentionally wish to discard it.

## Validation

Test first in an isolated owner-controlled working profile. Observe a harmless agent transition; confirm the next refresh saves it and re-opening restores it without inventing a transition. Confirm source/project filtering, current-only context navigation, one-day/7-day/30-day retention, Clear history and Off / clear. Test differing scope and malformed data only against disposable files. No destructive testing on an active user's history.
