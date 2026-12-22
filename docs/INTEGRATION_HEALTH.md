# Integration Health

Open **Health** or either provider status chip. Four summary cards describe distinct evidence, not one overall availability guarantee. Select **Details** for exact timestamps, limits and the existing Services or Integrations action. **Refresh evidence** rereads local evidence; it does not request a provider sync or start or stop a service.

| Source | Evidence and limits |
| --- | --- |
| Herdr Core | Native machine layout readiness, Spaces and agent report counts. Ready layout does not establish process liveness or task success. Incomplete or unavailable inventory is not zero. |
| Linear and GitHub | Scoped validated cache, independent worker heartbeat, last success, snapshot time and record count. A worker error can coexist with cached data. Current, stale, demo and unconfigured states are distinct. |
| Android bridge | Optional explicit local loopback listener and same-user process observations. Neither establishes listener identity, bridge trust or authenticated phone connectivity. |

## Optional bridge observation

With a reviewed desktop source checkout and existing mobile checkout selected in **Services**, choose **Check bridge evidence**, review the status-only command, and open its separate visible status console. No services or agents are started or stopped. No credential or phone authentication attempt is made.

Return to Health and select **Refresh evidence**. The matching observation is stored in `data/engineering-ops/bridge-health.json` under the local Herdr app home. It contains only a version, request ID, timestamp and two boolean-or-null observations. It expires after two minutes; a changed Services profile or missing request invalidates it. The file is local and ignored by Git. Verify the phone connection separately in the [Android app](https://github.com/solveitag/herdr-ops-android).

Do not stop a working bridge to manufacture a failure. If an observation expires, that only means the evidence is old. Request another check if needed. The desktop does not expose a new mobile endpoint.

