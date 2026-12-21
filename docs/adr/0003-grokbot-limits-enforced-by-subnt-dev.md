# Grokbot's limits are enforced by subnt-dev, not by Grok

Grok's approvals are a second model, not a hard block. Its audit log and network allowlist need an Enterprise plan. Every bot on the account shares one computer with passwordless sudo, and subnet names written by strangers reach it as text. So every limit must hold when a prompt-injected bot holds the login. Grokbot gets a non-root `ops` shell over Tailscale SSH. It can read code, data and logs but change none of them. It can send three named requests that the collector carries out: restart the collector, rerun a pass, backfill a range. It holds no platform secret. Code changes go only through PRs the owner merges. subnt-dev keeps its own record of sessions, commands and requests, which `ops` can read but not change.

## Considered Options

- Root inside the containers, the map's first "full access": rejected, because a root shell can edit running code and skip the PR rule.
- Only fixed tools through MCP or HTTP: rejected for v1, because the non-root shell is proven and costs no code. Revisit if the shell proves too broad.
- Grok's own approvals and audit log: rejected, because they are not enforced and the log needs Enterprise.
