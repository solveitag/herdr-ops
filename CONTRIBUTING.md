# Contributing

Issues, reproducible bug reports, suggestions and pull requests are welcome. The official repository's maintainers decide which changes to accept and release.

1. Check existing issues. Discuss large or security-sensitive changes before implementation.
2. Fork the repository, branch from main and keep your changes focused.
3. Use only fictional fixtures and follow [the maintainer instructions](AGENTS.md).
4. Run the checks below, and describe how you validated any native UI changes.
5. Open a PR explaining the problem, your change, testing and remaining limitations. Wait for maintainer review. Passing CI alone does not authorize a merge.

```bash
npm test
python3 -m unittest discover -s tests -v
node --check mods/engineering-ops/main.js
node --check mods/engineering-ops-agents/main.js
```

Do not include provider credentials, machine-specific configuration, data caches, private terminal contents, or third-party material you do not have permission to contribute. Never run unreviewed fork code against real credentials or on a production machine.

Contributions must be authorized by their copyright holders for distribution under the repository's license. Maintainers may require a separate contributor agreement before merging; comply with the recorded contributor terms. The license and contribution terms must not be confused with rights to the Herdr or Engineering Ops names, or an endorsement of your fork. Forks must preserve applicable license and attribution notices.
