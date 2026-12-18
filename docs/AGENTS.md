# Agent reporting

The vertical sidebar uses the agents and terminals reported by Herdr's native APIs. A displayed role is not proof of an agent's current ticket, and a ticket's status does not prove an agent has finished.

When a **current** scoped Linear snapshot is available, use **Set ticket** to record a local assignment. A valid explicit report from the terminal takes precedence over the local assignment. Older session titles and branches are hints only. To focus the corresponding terminal, click its agent card. Right-click the agent to ask native Herdr to rename the pane.

An operator or opt-in agent can report a current ticket on its own exact live terminal using the installed core's documented label command:

```bash
hc label <your-terminal> engineering-ops.ticket=ENG-123
hc label <your-terminal> engineering-ops.ticket=none
```

Replace the example with the exact current ticket and terminal address. On completion or when switching tasks, clear or update the ticket label.

For a business decision needed on the current ticket, report `engineering-ops.decision=ENG-123` (matching the explicit ticket) or `engineering-ops.decision=unlinked` if no ticket is involved. Clear the decision with `engineering-ops.decision=none` once resolved. Do not label other agents automatically.

A native permission prompt is independent of an agent-reported business decision. If Herdr reports a blocker without a precise reason, the mod does not assume that it is an approval request. Open the actual terminal and respond there. Engineering Ops never submits approval, prompts an agent, or grants access. Demo or stale provider data cannot establish a current ticket assignment.
