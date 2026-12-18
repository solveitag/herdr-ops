# Contributor instructions

- Preserve Herdr desktop's layout, settings, keybindings and running sessions. This is a separate layout with two cooperating mods.
- Read the installed app home's AGENTS.md and API declarations before native installation. Stop on compatibility failures.
- Keep provider integrations read-only. No issue mutations, agent prompts, merges, credential storage, automated deployments, or approval actions without explicit design and security review.
- Never commit credentials, real snapshots, agent output, local machine details or user configuration. Tests must use fictional data.
- Keep ticket, agent and PR status independent. Never present unverified checks or approvals as successful.
- Run JavaScript/model/view tests, Python tests, JS syntax and layout/manifest JSON checks before opening a PR.
- Native rendering and live API verification are separate from automated tests. Report each honestly.
- Use small scoped changes, wait for maintainer review, and validate in an isolated profile before deploying to an existing app home.
- Stop if endpoint protection flags a component. Do not restore or allowlist suspect files, weaken security controls or bypass access restrictions.
