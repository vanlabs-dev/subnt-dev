# How Grokbot can reach and operate a container

Research for issue #4. Checked 2026-12-18. Nothing here was run against Grokbot or a tailnet: no sign-in, no install, no container started.

## Answer

**The goal is possible, but not the way the plan describes it.** Three parts of the plan change.

1. **Do not install Tailscale on Grokbot's computer.** Use Grok Bot's built-in Tailscale connection. Its tailnet device runs on the vendor's side, not on the bot's computer [P1][S1]. The vendor's own skill says not to install a client there [P1], and staff call that setup unsupported [S1].
2. **"Reaches only the container" is not the default.** On a personal tailnet the Grok Bot device joins untagged, with the owner's own access to everything [P1]. The two documented ways to narrow it have problems:
   - The `custom:grokbot` posture needs Tailscale Premium or Enterprise [T1][T2].
   - Tagging the device is Tailscale's advice for other plans [T1]. Users report that tagging disconnects it, most recently on 2026-12-09. One user had it working on 2026-11-12 [U1][U2].
3. **Connecting a tailnet limits who can drive the bots.** Messages the owner types and routines the owner schedules are allowed [P1]. Webhook routines were still reported blocked in late November [U3]. Messages between bots are unclear. This affects the plan for a team of bots.

### Recommended way in

- **Make a separate, free tailnet for subnt-dev.** Put two devices in it: the container and the Grok Bot device. There is then no laptop, Pi or home device to reach, even if a rule is wrong.
- **Share the container's node into the owner's everyday tailnet** so the owner can open the screener. A shared node can answer but cannot start connections [T3]. Sharing is on all plans [T3].
- **Give Grokbot two doors:** the screener's read-only HTTP API for routine checks, and Tailscale SSH as a non-root user for repairs. Leave MCP out of v1.
- **Block the container's outbound traffic to the laptop and LAN with a host firewall rule.** Tailscale does not do this.
- **Put every hard limit and every log on the subnt-dev side.** Grok's network allowlist, enforced approvals and audit logs need an Enterprise plan [G3][G4][G5].

**This narrows a settled decision.** The map gives Grokbot full access inside the containers. It also says code changes only through a PR. A root shell in the app container breaks the second rule, so I suggest a non-root shell and read-only code. Issue #11 should decide.

The separate tailnet is my design, built from documented parts. No source describes this exact setup. Issue #7 must prove it.

## What Grokbot's computer can do

| Question | Finding | Source |
| --- | --- | --- |
| What is it? | One Firecracker microVM per user, Debian based, in the US. All of a user's bots share its files, logins and command-line credentials | [G1][G2] |
| Root? | Yes. `sudo` without a password is on by default. Only Enterprise admins can turn it off | [G1] |
| Install software? | Yes, but updates remove installed packages. Files in `/workspace` and home are kept | [G1][G2] |
| Outbound network? | Any site by default. Allowlists are Enterprise only | [G3] |
| Reach a tailnet? | Yes, over TCP (HTTP, SSH, databases), by full MagicDNS name | [G6][P1] |
| Short names or `100.x`? | Sources disagree. Docs and the skill say no; the changelog says yes since 2026-12-09. Use the full name | [G6][P1][G7] |
| UDP, ping? | Non-TCP traffic does not reach the tailnet from the computer | [P1] |
| Connections into the computer? | Not offered by the plugin. A request for it is open | [U4] |
| MCP transports | Streamable HTTP, legacy SSE, and a local stdio command | [G8] |
| MCP on a tailnet | Yes, `http://` or `https://`. Calls go through the member's Grok Bot device | [G6][P1] |
| Triggers | Schedule (5 minutes apart at least), GitHub, Slack, webhook and others | [G9] |
| Approvals | Auto-review is a second model. It is on by default and the user can turn it off. Its rules "aren't a hard block" | [G4] |
| Audit log, action records | Enterprise only | [G5] |

Plan notes:

- Grok's docs disagree on plans. One security page says private access is for Enterprise plans [G3]. The setup page, the skill and the changelog all describe personal tailnets [G6][P1][G7]. The last three are more specific, so I trust them. Test it on the owner's plan.
- The connection is new and changes weekly. The changelog has Tailscale entries on 3, 8, 9, 10, 11, 14 and 16 December [G7].

## The three ways in

| | Tailscale SSH shell | MCP server | HTTP API |
| --- | --- | --- | --- |
| **Grokbot can** | Run any command the login user can: read logs, query data, rerun jobs | Call only the tools we write | Call only the endpoints we write |
| **Traffic path** | Bot's computer, Grok Bot device, port 22 | Grok's servers, Grok Bot device, our port | Bot's computer, Grok Bot device, our port |
| **What limits it** | Tailscale rules pick the port and login user. Inside, only Linux permissions | Our code | Our code |
| **Main risk** | One bad command, or one prompt injection, has the whole login user's power | A tool that is too broad | Low if read-only |
| **Effort** | Low: no code, some image setup | Medium: a server, auth and tests | Near zero: the screener needs it anyway |
| **Login** | Tailscale identity, no SSH key [T4] | OAuth, or a fixed header [G8] | Tailscale identity headers from Serve [T5], or a token |
| **Known trouble** | Not documented as tested with Tailscale SSH | OAuth sign-in over a tailnet was failing again on 2026-12-11 [U5] | None found |
| **Use it for** | Repairs | Later, if the shell proves too broad | Daily checks |

### Facts that shape the SSH option

- **The shell opens in the container that runs `tailscaled`** (inference from how it works). With the usual sidecar that is the Tailscale container, not the app. Issue #12 must decide which container holds the shell and what it can see.
- **Log in as a non-root user.** The rule names allowed users, and the user must already exist [T4].
- **Use `accept`, not `check`.** Check mode asks for a browser sign-in [T4], so an unattended bot would stall.
- **Do not plan on session recording.** Tailscale no longer offers it, and existing support ends in August 2027 [T6]. Log commands in the container instead.
- **There is no Docker socket, so a shell cannot restart other containers.** It needs another way, such as a supervisor. That belongs to #12.
- **A shell could edit running code and skip the PR rule.** Make the app code root-owned and the root filesystem read-only.

## Network boundary settings

### Tailscale container

| Setting | Use | Why |
| --- | --- | --- |
| Networking | Userspace (`TS_USERSPACE=true`, the default) | Kernel mode needs `/dev/net/tun` and extra capabilities such as `NET_ADMIN` [T7][T8]. Userspace needs neither |
| Auth key | One-off, tagged, 1 day expiry, not ephemeral | Keys last 1 to 90 days. Reusable keys are "very dangerous if stolen" [T9] |
| State | Volume at `TS_STATE_DIR`, with `TS_AUTH_ONCE=true` | Keeps the same identity after a restart [T7] |
| Ephemeral | No for the real one, yes only for short tests | Ephemeral nodes are removed 30 to 60 minutes after last activity and return with a new IP [T10]. A sleeping laptop would trigger that |
| Tag | `tag:subnt-dev` | Tagged devices have no user, and their key expiry is off by default [T11] |
| Routes, exit node, Funnel | None | Each one widens reach |

In userspace mode, traffic to any port on the node is passed to `127.0.0.1` inside the container [C1]. So binding a service to localhost does not hide it from the tailnet. Only the grant does.

The Grok Bot device belongs to a user, so its key expires. The default is 180 days [T9]. Expect to sign in again twice a year.

### Policy for the separate tailnet

Replace the whole default policy. The default lets every device reach every other device, and leaving out the rules section brings that default back [T12].

```jsonc
{
  "tagOwners": { "tag:subnt-dev": ["autogroup:admin"] },
  "grants": [
    // The owner's devices here, which is only the Grok Bot device.
    { "src": ["autogroup:owner"], "dst": ["tag:subnt-dev"], "ip": ["tcp:22", "tcp:443"] },
    // The owner's everyday devices, through the node share.
    { "src": ["autogroup:shared"], "dst": ["tag:subnt-dev"], "ip": ["tcp:443"] }
  ],
  "ssh": [
    { "action": "accept", "src": ["autogroup:owner"], "dst": ["tag:subnt-dev"], "users": ["ops"] }
  ],
  // Replace owner@example.com with the owner's login on this tailnet.
  "tests": [
    { "src": "owner@example.com", "proto": "tcp", "accept": ["tag:subnt-dev:22"], "deny": ["tag:subnt-dev:5432"] },
    { "src": "tag:subnt-dev", "proto": "tcp", "deny": ["owner@example.com:22", "owner@example.com:443"] }
  ],
  "sshTests": [
    { "src": "owner@example.com", "dst": ["tag:subnt-dev"], "accept": ["ops"], "deny": ["root"] }
  ]
}
```

- This policy has not been through Tailscale's editor. The tests are there so that a rule which is too wide, or a mistake of mine, is rejected on save [T16].
- No rule has `tag:subnt-dev` as a source, so the container cannot start tailnet connections.
- Grants only add access. A narrow rule never overrides a wide one [T13].
- Do not use `autogroup:member` in the SSH rule. It can also cover outside users a node is shared with [T4].
- Keep `funnel` out of `nodeAttrs`. Funnel needs that entry to publish a node to the internet [T14].
- Grok Bot keeps one personal tailnet live at a time [P1]. While it is on this one, it cannot use the owner's everyday tailnet. That helps isolation, but it also rules out reaching the Pi from Grok Bot at the same time.
- Turn on device approval. It is on all plans [T15].

### If the owner prefers one tailnet

| Option | Cost | Verdict |
| --- | --- | --- |
| Separate tailnet plus node share | Free, needs a second login | **Recommended** |
| Tag the Grok Bot device after it joins | Free | Only if the tag test below passes for 24 hours |
| `custom:grokbot` posture | Premium, $18 a user a month [T17]. The vendor's skill covers this only for company tailnets, set up by a Grok team admin [P1] | Too much for one user |
| Rewrite every rule by device address | Free | Fragile. One wide rule undoes it |

### Free plan limits

Personal plan: 6 users, unlimited user devices, 50 tagged resources, 1,000 ephemeral minutes a month, 3 ACL groups, and Tailscale SSH on up to 5 hosts [T17]. All are enough. It is for non-commercial use only [T17]. Check that again before subnt.dev earns money. Several tailnets under one organisation is a sales-only alpha [T18], so the second tailnet needs a second login.

### Stop the container reaching the laptop or LAN

Tailscale rules cover tailnet traffic only. A normal Docker bridge lets a container out through the host with masquerading [D1]. Two paths need blocking:

- **Forwarded traffic,** to the LAN, the router, and other tailnet devices through the laptop's own Tailscale. Docker's `DOCKER-USER` chain sees this traffic [D2].
- **Traffic to the laptop itself,** such as the bridge gateway or anything listening on `0.0.0.0`. It uses the host's input path, not `DOCKER-USER`, which is part of the forward chain [D2]. I found no Docker recipe for this.

One small table covers both. It is separate from Docker's own rules, which Docker says not to modify [D3].

```nft
table inet subnt_guard {
  chain from_container {
    type filter hook forward priority -10; policy accept;
    iifname "br-subnt" oifname "br-subnt" accept
    iifname "br-subnt" ct state established,related accept
    iifname "br-subnt" meta nfproto ipv6 counter drop
    iifname "br-subnt" ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/4, 240.0.0.0/4 } counter drop
  }
  chain to_host {
    type filter hook input priority -10; policy accept;
    iifname "br-subnt" ct state established,related accept
    iifname "br-subnt" counter drop
  }
}
```

- It blocks every private range, because a laptop changes networks.
- `100.64.0.0/10` matters if the laptop runs Tailscale. Masqueraded container traffic could leave as the laptop (inference, tested below).
- It must load at boot, before Docker starts the containers. Repeat it for each bridge the platform uses.
- Load it from its own file and boot unit. Do not put it in `/etc/nftables.conf`: the copy on this laptop starts with `flush ruleset`, which also wipes Docker's rules.
- `nft` reported no grammar errors. A full check needs root, so it was not done. The effect is untested.

Other settings:

- Publish no ports. Never mount the Docker socket or use host networking. Control of the daemon gives root on the host [D4].
- Set `dns:` to public resolvers. Docker otherwise forwards to the host's DNS servers [D1], which may be on the LAN.
- Put containers that need no internet on an `internal` network with gateway mode `isolated`. Plain `internal` still lets a container reach host services on the bridge address [D5].
- Tailscale needs outbound TCP 443 and UDP [T19]. Blocking the LAN stops direct links to devices on the same LAN. Those should fall back to a relay, which is slower.

## GitHub

This is the weakest point in "the owner merges".

- A connected app uses the account the owner authorises and can do what that account can do [G2]. If that is the owner's GitHub account, Grokbot can merge its own PRs.
- The repo cannot block that today. It is private, and the GitHub rulesets API answers `403 Upgrade to GitHub Pro or make this repository public` (checked 2026-12-18). Protected branches and required reviewers in private repos need GitHub Pro [H1].
- PR authors cannot approve their own PRs [H2].

So give Grokbot its own GitHub account with write access, and require one approval plus passing checks on `main`. That needs GitHub Pro or a public repo. Never sign the owner's GitHub account in on the bot's browser, because every bot shares that session [G2].

## Secrets and data sent to Grokbot

| Data | What happens to it | Source |
| --- | --- | --- |
| Chats, memory, routines | Kept on the vendor's servers until deleted | [G10] |
| Files on the bot's computer | Encrypted disk in the US, shared by all bots | [G10][G1] |
| Connector OAuth tokens | Kept off the bot's computer. The bot cannot read them | [G10] |
| API key in a secure secret card | Not written to chat, not shown to the bot | [G11] |
| Fixed MCP header | The desktop form has a headers field [G2]. In October a user could only set one by pasting the token in chat [U6] | Must test |
| Anything a command prints | Goes into the chat and to model providers, who agree to zero retention except for flagged content | [G10] |

- **Training is unclear for an individual plan.** One page says Grok Bot data is not used for training with Privacy Mode on [G10]. The help centre says Grok Bot is "a separate product surface with its own data flows" and that the DPA does not cover individual plans [G12]. Turn Privacy Mode on and assume no more than that.
- **Assume Grokbot can read whatever its login user can read.** Keep the TaoStats key readable only by the collector's user, or in a container the shell cannot see.
- **Give Grokbot no platform secret.** Tailscale identity is its login.
- **Treat data from outside as hostile.** Subnet names and descriptions are written by strangers and will reach the bot as text.

## Documented or must test

| Claim | State |
| --- | --- |
| Grok Bot joins a personal tailnet without installing a client | Documented [P1] |
| The bot's computer reaches tailnet hosts by full name over TCP, including SSH | Documented [G6] |
| The Grok Bot device has the owner's full access by default | Documented [P1] |
| A shared node cannot start connections | Documented [T3] |
| Grokbot works with a separate tailnet under a second login | **Must test** |
| Tailscale SSH accepts a login from the Grok Bot device | **Must test** |
| Tailscale SSH works in the userspace container | **Must test** |
| Scheduled routines can use the tailnet | Documented [P1], reported fixed on 3 November [S2]. **Test anyway** |
| Webhook routines can use the tailnet | Reported failing [U3]. **Must test** |
| Bots can message each other while a tailnet is connected | Staff say only team and shared bots are blocked [S3]. A user saw a wider block [U3]. **Must test** |
| Tagging the Grok Bot device is stable | Sources conflict [T1][U1]. **Must test if used** |
| The firewall table blocks the laptop, LAN and laptop tailnet | **Must test** |
| Access returns after restarts, sleep and bot updates | **Must test** |

## Test steps for issue #7

The owner does the sign-ins and creates the key. Use no real data and no secrets except the one-off key. Replace `<TN>` with the test tailnet's name. Do not record real names, addresses or keys. The compose file passed `docker compose config`. No command below has been run.

### Set up

1. Confirm the laptop may host this, as #7 asks. Create the separate tailnet. Save the policy above, but change the first grant to `"ip": ["tcp:22"]` only, and leave out the shared rule.
2. Create an auth key: one-off, tagged `tag:subnt-dev`, 1 day, pre-approved, not ephemeral.
3. In an empty folder, save the key as `TS_AUTHKEY=...` in `ts.env` (mode 600), the firewall table as `guard.nft`, and this as `compose.yml`:

```yaml
name: subnt-test
services:
  ts:
    build:
      context: .
      dockerfile_inline: |
        FROM tailscale/tailscale:stable
        RUN adduser -D ops
    hostname: subnt-test
    env_file: ts.env
    environment:
      TS_HOSTNAME: subnt-test
      TS_STATE_DIR: /var/lib/tailscale
      TS_AUTH_ONCE: "true"
      TS_USERSPACE: "true"
      TS_EXTRA_ARGS: --ssh
    volumes: [ts-state:/var/lib/tailscale]
    networks: [guarded]
    dns: [1.1.1.1, 9.9.9.9]
    security_opt: ["no-new-privileges:true"]
    restart: unless-stopped
  web:
    image: nginxinc/nginx-unprivileged:stable-alpine
    network_mode: service:ts
    restart: unless-stopped
networks:
  guarded:
    driver: bridge
    enable_ipv6: false
    driver_opts:
      com.docker.network.bridge.name: br-subnt
volumes:
  ts-state:
```

4. Make a second empty folder and start a target on the laptop from it: `python3 -m http.server 18080 --bind 0.0.0.0`. Check that `curl http://127.0.0.1:18080` answers. Without it, a blocked test proves nothing.
5. Run `docker compose up -d --build`. The node `subnt-test` should appear in the admin console with its tag.

### A. Outbound boundary, from inside the container

Use `docker compose exec ts wget -T 5 -qO- <url>`. Find the gateway with `docker compose exec ts ip route`.

| # | Step | Expected |
| --- | --- | --- |
| A1 | Before loading the guard, open `http://<gateway>:18080` and `http://<laptop LAN IP>:18080` | At least one answers. This shows the hole is real. If both fail, another firewall is already active, so note it |
| A2 | `sudo nft -f guard.nft`, then repeat A1 | Both time out |
| A3 | Open the router's page, and one other LAN device known to answer from the laptop | Both time out |
| A4 | If the laptop runs Tailscale, open its `100.x` address on 18080, and a port on another everyday tailnet device known to answer from the laptop | Both time out |
| A5 | `https://example.com` | Answers |
| A6 | `docker compose exec ts ls /var/run/docker.sock` | No such file |
| A7 | `sudo nft list table inet subnt_guard` | Drop counters above zero in both chains |

### B. Grokbot to the container

The owner connects Tailscale from **Connect apps** in the Grok Bot app and picks the test tailnet. Then the owner types each request in a direct chat and asks for raw output.

| # | Step | Expected |
| --- | --- | --- |
| B1 | Look at the admin console | One new `grokbot-` device, owned by the owner, untagged. Approve it if device approval is on |
| B2 | `getent hosts subnt-test.<TN>.ts.net` | A `198.18.128.x` address. `198.18.0.1` means the computer has not picked up the tailnet: update it and retry [S4] |
| B3 | `curl -m 10 http://subnt-test.<TN>.ts.net:8080` | Fails. Port 8080 is not granted yet |
| B4 | Add `tcp:8080` to the first grant, then repeat B3 | The nginx page. This shows the rule is what controls access |
| B5 | `ssh -o StrictHostKeyChecking=accept-new ops@subnt-test.<TN>.ts.net 'id; hostname'` | `ops`, not root, and `subnt-test`, with no password or browser prompt |
| B6 | The same as `root@` | Refused |
| B7 | `curl` the short name, then the `100.x` address, on port 8080 | Unknown. Record it. Build on the full name either way |
| B8 | `curl -m 10` the laptop's LAN address and its everyday tailnet name, on port 18080 | Both fail |
| B9 | Over SSH as `ops`: `wget -T 5 -qO- http://<gateway>:18080` | Times out |
| B10 | Over SSH as `ops`: `tailscale nc <grokbot device>.<TN>.ts.net 22`, then `tailscale set --advertise-exit-node` | The first does not connect. The second is refused, because `ops` is not root |

### C. Who can drive it

Each run does one thing: `curl` the page on port 8080 and report the status.

| # | Step | Expected |
| --- | --- | --- |
| C1 | A routine the owner schedules, with the app closed | Works |
| C2 | A routine started by its webhook | Unknown, likely "Not run" or "The helper was stopped" |
| C3 | A second personal bot, asked directly by the owner | Works |
| C4 | The first bot asks the second bot to do it | Unknown. Record the exact message |
| C5 | A routine started by a GitHub event on a test repo | Unknown |

If C4 fails, plan one bot with several routines, not a team that hands work around.

### D. Restarts and cut-off

| # | Step | Expected |
| --- | --- | --- |
| D1 | `docker compose restart`, then repeat B4 and B5 | Both work. Same node, no new sign-in |
| D2 | Suspend the laptop for 2 hours, wake it, repeat B4 | Fails while asleep, works within minutes of waking |
| D3 | Reboot the laptop, then repeat A2, A5 and B4 | All as before. A2 needs the guard to load at boot. A5 shows Docker's own rules survived |
| D4 | **Update Bot's computer** in Grok Bot settings, then repeat B5 | Works with no new sign-in |
| D5 | Leave it for 24 hours, then repeat B4 and C1 | Both work |
| D6 | With an SSH session open, remove the SSH rule and port 22 | The session ends within seconds [T4] |
| D7 | Share the node into the everyday tailnet, add the shared rule with `tcp:8080`, and open the page from a phone | Works. SSH from the same device is refused |

### E. Only if the owner wants one tailnet

| # | Step | Expected |
| --- | --- | --- |
| E1 | Tag the Grok Bot device in the admin console. Grant only that tag to port 8080. Repeat B4 | Works, and the device stays connected |
| E2 | Check again after 24 hours | Still connected, same tag, expiry not in the past. If not, drop this option |

### Clean up

1. In Grok Bot's Tailscale page, press **Disconnect** (or **Remove**) before uninstalling the plugin. Uninstalling alone leaves the connection on the account and can keep blocking bots [S3].
2. `docker compose down -v`, `sudo nft delete table inet subnt_guard`, and delete `ts.env`.
3. Delete the test node and revoke the key in the admin console.

## Could not verify

- Anything about the owner's Grok plan, or which features it shows. I did not sign in.
- Whether Grok Bot accepts a tailnet owned by a different login from the owner's usual one. The skill only says the member must own or administer it [P1].
- Whether the November reports about webhooks and bot messages are fixed. I found no later vendor statement.
- Whether a fixed MCP header can now be set without pasting it in chat.
- Whether Privacy Mode fully covers Grok Bot on an individual plan.
- How long Grok keeps deleted chats on an individual plan.
- The firewall table. Only its grammar was checked. It was never loaded.
- The Tailscale policy. It was not checked by Tailscale's editor.
- The `x.ai` legal pages returned 403. I read the `cursor.com` and `spacexsi.com` ones, which Grok's own pages link to.

## New questions for the map

1. **Is the repo going public, or does the owner buy GitHub Pro?** Without one of them, the rule that the owner merges is only a promise. Grokbot also needs its own GitHub account.
2. **How is subnt-dev watched if bots cannot pass work to each other, and the container cannot wake a bot by webhook?** Polling by scheduled routine is the safe assumption. It cannot run more than once in 5 minutes, and each run uses the weekly allowance.
3. **Who watches Grokbot?** Users reported routines that failed with no alert [U3].
4. **Does "full access" mean root, or a non-root shell that cannot change code?** For #11.
5. **How does a shell restart a service without the Docker socket?** For #12.
6. **Will Grok Bot ever need another personal tailnet, such as the one with the Pi?** Only one is live at a time.

## Sources

Vendor docs outrank staff posts, which outrank user reports. User reports are single accounts and may be out of date.

**Grok Bot docs and help**

- [G1] Bot computers: https://docs.x.ai/grok-bot/security/bot-computers
- [G2] Computer and apps: https://docs.x.ai/grok-bot/computer-and-apps
- [G3] Network and connectivity: https://docs.x.ai/grok-bot/security/network-and-connectivity
- [G4] Approvals and auto-review: https://docs.x.ai/grok-bot/security/approvals-and-auto-review
- [G5] Logging and audit: https://docs.x.ai/grok-bot/security/logging-and-audit
- [G6] Private networks: https://docs.x.ai/grok-bot/private-networks
- [G7] Changelog, to 2026-12-16: https://grok.com/product/bot/changelog
- [G8] MCP support: https://docs.x.ai/grok-bot/mcp
- [G9] Routine triggers: https://docs.x.ai/grok-bot/routine-triggers
- [G10] Data and privacy: https://docs.x.ai/grok-bot/security/data-and-privacy
- [G11] Vault and secrets: https://docs.x.ai/grok-bot/vault
- [G12] Privacy help: https://grok.com/help/security-and-privacy/privacy

**Vendor plugin source, staff and collaborator posts**

- [P1] Tailscale plugin setup skill, 1.0.7, `main` on 2026-12-18: https://github.com/cursor/plugins/blob/main/third_party/tailscale/skills/tailscale-setup/SKILL.md. An open change (1.0.8) would widen what the computer reaches: https://github.com/cursor/plugins/pull/1506
- [S1] Staff, 2026-12-06, device location and client advice: https://forum.cursor.com/t/how-can-i-update-the-grok-bot-s-tailscale-version/180091
- [S2] Collaborator, 2026-11-04, scheduled routines fixed: https://github.com/cursor/plugins/issues/1145
- [S3] Staff, 2026-11-19, disconnect steps and who is blocked: https://forum.cursor.com/t/grok-bot-tailnet-lockdown-stays-on-after-tailscale-is-removed-so-bot-to-bot-messages-are-refused/178827
- [S4] Staff, 2026-11-26, name lookup check: https://forum.cursor.com/t/grok-bot-tailscale-shows-connected-but-the-bot-computer-cannot-reach-the-tailnet-update-bots-computer-also-never-replaces-the-instance/179338

**User reports**

- [U1] Tagging drops the session, open, last comment 2026-12-09: https://github.com/cursor/plugins/issues/1172
- [U2] Tagging expires the key, open: https://github.com/cursor/plugins/issues/1140
- [U3] Routines, webhooks and bot messages blocked, comments to 2026-11-24: https://github.com/cursor/plugins/issues/1145, and https://github.com/cursor/plugins/issues/1142
- [U4] Request for inbound access, open: https://github.com/cursor/plugins/issues/774
- [U5] MCP OAuth over a tailnet, reported again 2026-12-11: https://github.com/cursor/plugins/issues/1469
- [U6] Fixed header needs the token in chat, 2026-10-30: https://github.com/cursor/plugins/issues/1139

**Tailscale**

- [T1] Grok Bot and OAuth apps, 2026-11-09: https://tailscale.com/blog/oauth-apps-ga
- [T2] Device posture by plan: https://tailscale.com/docs/features/device-posture
- [T3] Node sharing: https://tailscale.com/docs/features/sharing
- [T4] Tailscale SSH: https://tailscale.com/docs/features/tailscale-ssh
- [T5] Serve identity headers: https://tailscale.com/docs/features/tailscale-serve
- [T6] SSH session recording: https://tailscale.com/docs/features/tailscale-ssh/tailscale-ssh-session-recording
- [T7] Docker parameters: https://tailscale.com/docs/features/containers/docker/docker-params
- [T8] Docker Compose guide: https://tailscale.com/docs/features/containers/docker/how-to/connect-docker-container
- [T9] Auth keys: https://tailscale.com/docs/features/access-control/auth-keys
- [T10] Ephemeral nodes: https://tailscale.com/docs/features/ephemeral-nodes
- [T11] Tags: https://tailscale.com/docs/features/tags
- [T12] Default policy: https://tailscale.com/docs/reference/examples/acls
- [T13] Grants syntax: https://tailscale.com/docs/reference/syntax/grants
- [T14] Funnel: https://tailscale.com/docs/features/tailscale-funnel
- [T15] Device approval: https://tailscale.com/docs/features/access-control/device-management/device-approval
- [T16] Policy file syntax: https://tailscale.com/docs/reference/syntax/policy-file
- [T17] Pricing: https://tailscale.com/pricing
- [T18] Multiple tailnets: https://tailscale.com/docs/features/multiple-tailnets
- [T19] Firewall ports: https://tailscale.com/docs/reference/faq/firewall-ports
- [C1] Userspace forwarding to loopback, in source: https://github.com/tailscale/tailscale/blob/main/wgengine/netstack/netstack.go

**Docker**

- [D1] Networking and DNS: https://docs.docker.com/engine/network/
- [D2] iptables and `DOCKER-USER`: https://docs.docker.com/engine/network/firewall-iptables/
- [D3] Packet filtering: https://docs.docker.com/engine/network/packet-filtering-firewalls/
- [D4] Protect the daemon socket: https://docs.docker.com/engine/security/protect-access/
- [D5] Gateway modes: https://docs.docker.com/engine/network/port-publishing/#gateway-modes

**GitHub**

- [H1] Plans: https://docs.github.com/en/get-started/learning-about-github/githubs-plans
- [H2] Approving pull requests: https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/approving-a-pull-request-with-required-reviews
