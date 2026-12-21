# Security

This project is in beta. Report vulnerabilities privately rather than opening a public issue. Use GitHub's private vulnerability reporting feature on the official repository (Security tab, then Report a vulnerability). If that feature is not available, wait for a maintainer to provide a verified private reporting channel before sharing sensitive details.

Include the affected revision, a description, a reproducible example using fabricated data, and impact. Do not send actual API tokens, local credential files, or private ticket/PR/agent data.

The application is designed to make read-only provider requests and retain local scoped metadata. Use least-privilege provider credentials and an isolated test profile. Review commits and protect your app home. Stop on endpoint protection alerts instead of bypassing them.

We acknowledge reports as maintainer availability permits. This project does not promise a formal response-time SLA.

Activity history is an optional, bounded plaintext local store, disabled by default. It contains reduced scoped observations rather than terminal output or credentials. See [activity and privacy](docs/ACTIVITY.md); protect the app-home data directory and its backups.
