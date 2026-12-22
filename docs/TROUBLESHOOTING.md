# Troubleshooting

| Symptom | What to check |
|---|---|
| Board is unconfigured | Run the appropriate catalog discovery or fictional demo command, open Integrations, select a team and projects, and save. |
| Catalog expired | Run discovery again in the intended profile. Catalogs are valid for selection for 24 hours. |
| Awaiting snapshot | Run the selected provider's one-shot command with the exact configured home. |
| GitHub not configured | Discover the intended repository and map it to one selected Linear project. |
| CI unknown or cached | Verify current results in GitHub. Manual snapshots do not establish live check status. |
| Stale / offline status | Click the source indicator or Health. Check worker heartbeat and cache status separately; confirm the visible foreground process is still running and the scope matches. |
| Android bridge observation expired | The local diagnostic observation expires after two minutes. Request another only if useful; check authenticated phone connectivity on the phone. Do not restart a working bridge just because evidence expired. |
| Space present with no agent report | Inspect the exact retained Space and native terminal. A shell or scrollback does not prove an agent is running. See [workspace recovery](SERVICES.md). |
| Scope changed | Reopen Integrations, review the saved selection, and regenerate both scoped snapshots. Start polling again only after checking the new scope. |
| Native check fails or says headless | Verify the installed desktop app and declarations, then use the interactive desktop shell. Stop on incompatibility. |
| Installer refuses a file | It will not overwrite a different file. Review, back up and validate any update separately. |
| Activity history is unavailable | Inspect the local history status; invalid or conflicting files pause saving. Back up data before any manual recovery, and see [activity and privacy](ACTIVITY.md). |
| Report count is not current | Verify the appropriate scoped provider snapshot and worker heartbeat. Unknown or stale sources are not counted as zero. |
| Endpoint protection flags a file | Stop and use your normal security incident process. Do not disable protection or restore suspect files to continue. |

Use only fictional data when reporting ordinary bugs publicly. Do not post tokens, real cache contents, agent output, private paths or screenshots that contain confidential work. Report vulnerabilities through the [security reporting process](../SECURITY.md).
