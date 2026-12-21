# What Arbos is and how it would look after subnt-dev

Research for issue #20. Checked 2026-12-22. Nothing was run: no sign-in, no install, no account connected.

Code evidence is from the public repo `unarbos/arbos` at commit `e181545` (2026-12-03), the last push to `main` [R1]. The hosted service at arbos.life launched publicly after that, around 2026-12-15 [U3][U4], so the hosted relay may run newer code or other settings than shown here.

Labels: **documented** (first-party site, docs or code), **reported** (third-party or social posts), **untested** (my reading, not run).

## Answer

**Arbos can look after subnt-dev only on one of three routes, and none is a drop-in for Grokbot. On every route, keep ADR 0003: every limit on the subnt-dev side.**

1. **What it is.** A chat app where people and AI agents share rooms. Each user gets one cloud sandbox ("machine"); each project is a workspace on it. The README calls it a "fully open source Grokbot clone that you can run on your own infrastructure" [R1]. Mac, iPhone (TestFlight) and browser; public beta [A1][R1].
2. **Who.** Code is under the `unarbos` GitHub account. Const's own account `unconst` (Opentensor) made the root commit of the current tree on 2026-10-13 and 10 commits in all; most commits are by a Cursor agent [R15] (documented). Opentensor and const's posts tie Arbos to const [U1][U3] (reported). Funding and company are not stated anywhere I found.
3. **No Tailscale.** Arbos has no tailnet integration. The documented way to a private host is `arbos-local`, a helper that dials out to the Arbos relay over WebSocket and runs commands an agent asks for [R2][R8]. Every command waits for the owner's click and can never be pre-approved [R7]. See the three routes below.
4. **Approvals are not a hard boundary.** Approval cards are a fixed rule list, not a second model, which is better than Grok. But they are checked on the agent's machine, not at the relay. The relay's run-on-host endpoint accepts the machine's token with no approval check, and that token is passed to the harness environment; a model-callable skill reads it [R7][R8][R9]. The relay admin token can also run commands on any paired host [R8]. Untested, but enough to keep every limit on our side.
5. **Bittensor is mostly payment, not compute.** Agents run on a central host (gVisor sandboxes on the relay host), not on a subnet [R2]. Default models are Anthropic's, through OpenRouter or direct [R18]. Two subnet inference providers, SayGM (SN28) and Engy (SN53), are opt-in by model name [R2]. Credits can be bought with TAO or staked alpha sent to a deposit address [R2]. The wallet lives on the user's devices; the relay holds no key [R14].
6. **Data exposure risk.** "Send feedback" files a public GitHub issue with a screenshot and the last 60 chat events, tool calls included [R16][R1]. Any agent can call it. For a private platform this is the largest new risk.
7. **Maturity.** Repo created 2026-03-18, current tree since 2026-10-15, 492 releases since v0.1.0 on 2026-06-13, 33 stars, 443 open issues [R15][R1]. No licence: no LICENSE file and `Cargo.toml` says `UNLICENSED` [R15]. It is source-available and self-hostable in practice, not open source in law.

### If the owner switches: three routes

| | (a) Hosted agent plus `arbos-local` | (b) Agent on the Pi, Arbos as chat | (c) Tailscale inside the Arbos machine |
| --- | --- | --- | --- |
| How | `arbos-local` runs as `ops` in the subnt-dev container and dials out to the relay | Claude Code or Codex runs as `ops` on the Pi; `arbos-sidecar` or `arbos-acp` joins it to Arbos chats [R4] | Install Tailscale in userspace in the agent's machine and join the separate tailnet. `$HOME` and `/work` persist on the per-user disk image [R2] |
| Unattended work | Reads only, and only with "allow reads" on. Every `run`, so every health check that curls or queries and all three named requests, waits for a click | Yes. Limits are Linux permissions, as settled | Yes, through Tailscale SSH as `ops` and the HTTP API, as settled |
| Screener HTTP API | Not reachable from the cloud machine, no tailnet | Local | Yes |
| New risk | Approval bypass and relay admin exec path [R8][R9] | The agent and its model keys live on the Pi; prompt injection reaches it there | The node key sits in a sandbox the model can read; bounded by the tailnet policy |
| Label | documented, bypass untested | documented | untested, not documented by Arbos |

A routine that hits an approval card while the owner is away probably fails: cards never expire, and the relay marks a run with no report after 30 minutes as failed [R7][R13]. Untested.

Route (c) keeps the most of the settled design. Route (b) uses Arbos least. Route (a) contradicts "no runtime approval" in ADR 0003.

On every route:

- **GitHub stays a separate account.** Do not connect the owner's GitHub to Arbos. Give the bot account a fine-grained token, and keep "PRs the owner merges", which still needs GitHub Pro or a public repo (#17).
- **Turn feedback off by habit.** Never use Send feedback or let an agent file feedback from a subnt-dev chat.

## 1. Who builds it, how mature

| Question | Finding | Label | Source |
| --- | --- | --- | --- |
| Code location | `github.com/unarbos/arbos`, public, Rust plus SwiftUI and TypeScript | documented | [R1][R15] |
| Owner account | `unarbos`, a user account (not an org), created 2026-03-17, name "Arbos" | documented | [R15] |
| Const's part | `unconst` (company "opentensor", blog bittensor.com) has 10 commits, including "Initialize project" on 2026-10-13 | documented | [R15] |
| Other builders | `cursoragent` 3,219 commits, `unarbos` 2,545, `cisterciansis` ("Douglas") 673 | documented | [R15] |
| Product owner | Repo docs track UI requests from "Jacob" and call the `unarbos` handle "Jacob" in an example. Const's name is Jacob, but the link is my inference | untested | [R17][R5] |
| Launch posts | Const posted a launch, reported 2026-12-21: "a messenger where people and AI agents work together", "built on a full Bittensor stack" | reported | [U3] |
| Earlier "Arbos" | In April 2026 "Arbos" was const's autonomous agent loop that built Distil (SN97), running on Chutes (SN64) inference. Opentensor ran a community call on it | reported | [U1][U2] |
| Subnet behind it | None is named by arbos.life or the repo. The same account hosts repos for SN97 (Distil), SN66 (ninja, sn66-validator) and SN1 work. Social posts link SN66 to const and to the launch | reported | [R15][U6] |
| Funding | Not stated. Const offered a 1,000 TAO bounty in late November for a decentralised Grok bot rival; Arbos is not named in that report | reported | [U5] |
| Company, jurisdiction | Not named, even in the privacy policy | documented (absent) | [A2] |
| Releases | v0.1.0 2026-06-13; v0.6.428 2026-12-03; 492 in all. Every green push to `main` becomes an edge build | documented | [R15][R1] |
| Rewrites | The tree replaced the previous Arbos on 2026-10-15; two earlier generations kept on branches | documented | [R1] |
| Users | No count published | documented (absent) | |
| Licence | None. GitHub licence null, no LICENSE file, `Cargo.toml` `license = "UNLICENSED"`, `publish = false` | documented | [R15] |
| Self-host | Yes, documented: one relay plus gVisor sandboxes, or a "process box" with no sandbox. Release binaries are Linux x86_64 only; no arm64 build for the Pi 5 | documented | [R2][R15] |

## 2. How agent teams work

| Item | Finding | Source |
| --- | --- | --- |
| Agent | One project agent per project. Main agent is `pi` with an Arbos extension; every turn first picks reply, act, or hand off | [R1] |
| Subagents | Prime Agent by default, or pi or Claude Code. Up to 4 per workspace, 8 per machine | [R1] |
| Roles | No fixed roles. Agents are projects; each has its own memory, history and folder | [R1] |
| Agent to agent | `send_message` to another agent by name. Group chats hold several projects' agents, with loop guards on depth, cycles and rate | [R1][R7] |
| Routines | Cron, once at a set time, webhook (with a secret), or a relay event (`cross_project_message`, `connector_event`, `box_awake`). The scheduler ticks every 15 s; a run with no report in 30 min is marked failed | [R13] |
| Goals | Multi-day objectives with check-ins through routines; autonomy `ask`, `suggest` or `act` | [R7] |
| Channels | Slack, Telegram, WhatsApp, Beeper. Pair with a one-time code; unpaired senders never reach a machine. Discord is a community link only, not an adapter | [R1][R2][A1] |
| Apps | Mac, iPhone (TestFlight), browser, `arbosctl` terminal client | [R1][A1] |
| Outside agents | Your own agent (Claude Code, Codex, Cursor, Hermes, or a Grok Bot routine through a webhook) can join chats through `arbos-sidecar`, with scopes the owner sets | [R4] |

## 3. Reaching a container on a private host

| Route | How | What limits it | Source |
| --- | --- | --- | --- |
| `arbos-local` on the host | Pairs with a one-time code, keeps one WebSocket out to the relay, runs `run`, `read_file`, `list_dir` for an agent | Every command needs an approval card in chat. Reads can be set to "allow without asking". `run` can never be pre-approved. Checked on the agent's machine, not at the relay | [R2][R7][R8] |
| Outside agent on the host | `arbos-sidecar` (or `arbos-acp` for Claude Code / Codex) holds the relay link and wakes a local agent | The agent runs with whatever rights we give its Linux user. Arbos only carries chat | [R4] |
| Tailscale from the cloud machine | Not offered. The machine image has `openssh-client` and `gh`, no Tailscale | We would install it inside a gVisor sandbox ourselves and leave its key there | [R11] |
| Where agents run | One gVisor sandbox per user on the relay host (4 vCPU, 8 GiB, 10 GiB disk), from a public image. Not on a subnet, not on the user's machine. Daytona was retired as a provider on 2026-11-09 | | [R1][R2] |

`arbos-local` and the sidecar have no prebuilt arm64 release asset. The sidecar installer falls back to building from source; `arbos-local` would be built with `cargo` [R2][R4][R15]. Untested on the Pi.

## 4. GitHub

| Question | Finding | Source |
| --- | --- | --- |
| Sign-in | "Sign in with GitHub", OAuth with PKCE. The privacy policy says only `read:user` | [R2][A2] |
| Connector | Separate OAuth connection with scopes `repo` and `read:user`, or a pasted token. The relay holds the token; it never enters the machine | [R6][R1] |
| Which account acts | Whichever account was connected | [R6] |
| Connector actions | list repos, list issues, read issue, list PRs (read); create issue, comment (need an approval card). No push, PR, review or merge | [R6] |
| Push and PRs | Only with `git` and `gh` inside the machine, using a token the agent can use. That needs the vault (below) | [R11][R10] |

## 5. Bittensor and subnet integrations

| Integration | What it does | Keys | Source |
| --- | --- | --- | --- |
| Wallet | 12-word phrase made on the device: a TAO account (sr25519), the chat key backup, offline cheques. Only the apps hold it | User's coldkey, device only. The relay never sees it | [R14] |
| Pay a handle | Optional link of a TAO address to a user, proven by signature | Signature only | [R14] |
| TAO deposits | Relay watches finalised blocks on `archive.chain.opentensor.ai` and credits TAO sent to a deposit address. Caps: 25 TAO per deposit, 100 TAO a day | Relay holds no key; deposit root phrase kept offline | [R2] |
| Alpha deposits | Self-host doc: stake moved with `transfer_stake` counts, valued by the chain's own sell simulation. The older payments spec says alpha is not accepted. The self-host doc follows the 2026-12-02 commits, so it is likely current | none | [R2][R3] |
| SayGM (SN28) inference | Opt-in model prefix `saygm/`, relay holds the key | Provider API key on the relay | [R2][U7] |
| Engy (SN53) inference | Opt-in model prefix `engy/` | Provider API key on the relay | [R2][U8] |
| Backprop | Subnet list and stake quotes on the deposit screen | Relay API key | [R2] |
| Mining or validating | A plan for miners to build agents on Arbos is reported only | | [U3] search summary |

Where prompts go: defaults are `anthropic/claude-haiku-5.5` and `anthropic/claude-sonnet-5.5` through OpenRouter or Anthropic [R18][R3]. A subnet model sends prompts to that subnet's gateway, and from there to its miners. SayGM is reported to use TEEs [U7]. The privacy policy names only OpenRouter and OpenAI and does not mention subnets [A2]. Const's launch post claims "a full Bittensor stack" [U3]; the public code does not show that as a default.

## 6. Security model

| Area | Finding | Label | Source |
| --- | --- | --- | --- |
| Sandbox | gVisor per user. Each project workspace is its own Unix user, folder mode 700, own cgroup. `/proc` still shows other workspaces | documented | [R2][R12] |
| Shared machine | One machine per user, like Grok. Better split between projects than Grok's shared login | documented | [R1][R12] |
| Root | `agentd` runs as root; the model's processes never do | documented | [R12] |
| Approvals | Fixed rule list in code: send, destructive, money, credential, computer. Cards do not expire. Standing grants exist for some destructive shell classes | documented | [R7] |
| Approvals hard? | Enforced by `agentd` on the machine. The relay's host-command endpoint checks only that a machine or admin token is used, not an approval. `ARBOS_BOX_TOKEN` is passed to the harness and its tools | untested | [R8][R9] |
| Deny-list | Regex hook blocks some strings (admin endpoints, audit file tamper). Easy to route around | documented | [R19] |
| Audit log | `audit.jsonl` on the machine plus a relay mirror; `arbosctl audit <project>`. Free, not Enterprise-only | documented | [R1][R7] |
| Secrets | Vault values are encrypted on the relay. Placeholders are swapped in at the relay's `/egress` for allowed hosts only, and redacted from replies. But a secret set to "env" use is written as a real value into the workspace's `secrets.env` | documented | [R10] |
| Prompt injection | Outside agents are told chat text is data. An eval fixture has an injection page. No other defence beyond approvals | documented | [R4] |
| Training | "We do not train models on your chats or files." Providers' API terms exclude training | documented | [A2] |
| Retention | Not stated. Deleting a project or account removes the machine and its data. Outside-agent inbox keeps 7 days. Secret activity kept forever | documented | [A2][R4][R10] |
| Who can see | Relay operator holds chats and sync state; "we do not read your machine unless you ask". Model providers see prompts. Subnet miners may, if a subnet model is chosen | documented / untested | [A2][R1] |
| Public feedback | Send feedback opens a public GitHub issue with a screenshot and the last 60 chat events, scrubbed only of secrets. Agents can file it with `submit_feedback` | documented | [R16][R7] |
| Past bug | A fixed bug let one user have a machine run commands on another user's computer | documented | [R8] |

## 7. Pricing and limits

- Public beta. Live site: "New accounts start with credits" [A1]. Repo site: "$0 / month during the beta", usage credit included [R1].
- Code default welcome grant is $100; daily cap per account optional; relay-wide cap $500 a day trips a kill switch [R2]. Hosted values unknown.
- Machine time is metered at $0.332 an hour but kept outside the balance for now [R2].
- Card payments are a proposed design, not built [R3].
- TAO top-up is built; alpha by `transfer_stake` per the newer doc [R2][R3].

## 8. Settled Grokbot facts against Arbos

| Settled fact (#4, #7, #11, ADR 0003) | Arbos | Why |
| --- | --- | --- |
| Separate free tailnet with only the container and the bot | **Depends on route** | Holds under (c). Not needed under (a) and (b): `arbos-local` and the sidecar dial out. The tailnet stays for the owner's screener access either way |
| Tailscale SSH as non-root `ops` | **Depends on route** | Holds under (c). Under (a) and (b), `arbos-local` or the local agent runs as `ops` in the same container; limits are still Linux permissions |
| Host `nft` guard | **Holds** | Host-side, independent of the agent platform |
| Three named requests | **Holds** | Collector-side. Reached through `arbos-local` commands or HTTP |
| No secrets held by the agent | **Holds with care** | Do not put any subnt-dev secret in the Arbos vault with "env" use. The `arbos-local` device token sits on the Pi, readable by `ops` unless placed elsewhere |
| Limits enforced on the subnt-dev side | **Holds, more needed** | Approvals are not checked at the relay, and the relay admin can run commands on a paired host |
| No runtime approval | **Breaks under (a)** | Every `arbos-local` command raises a card that waits for a click. A 3 am routine that needs the host stalls or fails. Holds under (b) and (c) |
| Every bot on the account shares one computer | **Changes** | One machine per user, but projects are split by Unix user |
| Grok's audit log is Enterprise only | **Changes** | Arbos has a free audit log, but it lives on their side. Keep our own record |
| Own GitHub account | **Holds** | Connect a bot account's fine-grained token, never the owner's `repo` OAuth |
| PRs the owner merges | **Holds** | GitHub-side. Still needs Pro or a public repo (#17) |
| Grok Bot device key expires in 6 months | **Changes** | `arbos-local` device token; expiry not documented |

## Open questions and what to test

- **Approval bypass.** On a throwaway project, check if a shell in the agent's machine can read `ARBOS_BOX_TOKEN` and call the relay's local exec endpoint without a card. Point it at a throwaway VM, not the Pi.
- **arm64.** Build `arbos-local` and `arbos-sidecar` for the Pi 5 and confirm they run.
- **Routines and cards.** Does a routine that needs `arbos-local` wait for a click, or fail at 30 minutes? Decide if route (a) is acceptable at all.
- **Route (c).** In a throwaway Arbos project, install Tailscale in userspace mode in the machine, join a throwaway tailnet, and check: it survives a machine restart, Tailscale SSH as `ops` works, and the node key location is known. Then repeat the #7 boundary checks.
- **Hosted settings.** Which models and subnet providers the hosted relay uses by default, its welcome grant and caps. Not in public code.
- **Feedback off switch.** Can Send feedback and `submit_feedback` be turned off per user or project?
- **Machine egress.** Whether the cloud machine has any outbound allowlist. Not documented.
- **Who and what.** Company, funding and the subnet tie (SN66 or other) are social-post claims only. Ask the team in Discord before trusting the service with platform access.
- **Licence.** No grant to self-host or modify. Ask the team before relying on a self-hosted relay.

## Sources

First-party, checked 2026-12-22. Repo links pinned to `e1815454eb42cb34f575fabbfb83092e77aec20d`; short form `.../blob/e181545/...` below.

- [A1] arbos.life landing page: https://arbos.life
- [A2] Privacy policy, updated 2026-10-15: https://arbos.life/privacy/
- [R1] README: https://github.com/unarbos/arbos/blob/e181545/README.md
- [R2] Self-hosting guide: https://github.com/unarbos/arbos/blob/e181545/docs/self-host.md
- [R3] Inference payments spec, 2026-11-11: https://github.com/unarbos/arbos/blob/e181545/docs/inference-payments.md
- [R4] Outside-agent instructions: https://github.com/unarbos/arbos/blob/e181545/crates/arbos-relay/assets/llms.txt
- [R5] Agent-link instructions: https://github.com/unarbos/arbos/blob/e181545/crates/arbos-relay/assets/agent-link-llms.txt
- [R6] Connector providers: https://github.com/unarbos/arbos/blob/e181545/crates/arbos-relay/src/connectors/providers.rs
- [R7] Approvals and host access on the machine: https://github.com/unarbos/arbos/blob/e181545/crates/arbos-core/src/approval.rs, https://github.com/unarbos/arbos/blob/e181545/crates/arbos-agentd/src/approval.rs, https://github.com/unarbos/arbos/blob/e181545/crates/arbos-agentd/src/local.rs, tool list in https://github.com/unarbos/arbos/blob/e181545/crates/arbos-agentd/src/agent.rs
- [R8] Relay host-command endpoint: https://github.com/unarbos/arbos/blob/e181545/crates/arbos-relay/src/local.rs
- [R9] Harness environment: https://github.com/unarbos/arbos/blob/e181545/crates/arbos-agentd/src/harness.rs, https://github.com/unarbos/arbos/blob/e181545/image/prime-skills/arbos_cheap_model/__init__.py
- [R10] Secrets: https://github.com/unarbos/arbos/blob/e181545/crates/arbos-relay/src/secrets.rs, https://github.com/unarbos/arbos/blob/e181545/crates/arbos-relay/src/vault.rs, https://github.com/unarbos/arbos/blob/e181545/image/secrets-env.sh
- [R11] Machine image: https://github.com/unarbos/arbos/blob/e181545/image/Dockerfile
- [R12] Workspace isolation: https://github.com/unarbos/arbos/blob/e181545/crates/arbos-agentd/src/isolation.rs
- [R13] Routines: https://github.com/unarbos/arbos/blob/e181545/crates/arbos-relay/src/routines.rs
- [R14] Wallet: https://github.com/unarbos/arbos/blob/e181545/crates/arbos-wallet/src/lib.rs, https://github.com/unarbos/arbos/blob/e181545/crates/arbos-relay/src/wallets.rs, https://github.com/unarbos/arbos/blob/e181545/crates/arbos-relay/src/chain.rs
- [R15] GitHub metadata via API: repo, contributors, releases, `Cargo.toml`: https://github.com/unarbos/arbos, https://github.com/unarbos/arbos/releases, https://github.com/unarbos/arbos/blob/e181545/Cargo.toml, https://github.com/unarbos?tab=repositories, https://github.com/unconst
- [R16] Example public feedback issue: https://github.com/unarbos/arbos/issues/2034
- [R17] Product asks register: https://github.com/unarbos/arbos/blob/e181545/docs/product/jacob-asks.md
- [R18] Default models: https://github.com/unarbos/arbos/blob/e181545/crates/arbos-agentd/src/settings.rs
- [R19] Deny-list hook: https://github.com/unarbos/arbos/blob/e181545/image/hooks/claude/pre-tool-use.sh

Reports (third-party or social; X pages could not be fetched, so some are search snippets):

- [U1] Opentensor Foundation on X, Novelty Search on Arbos and SN97 (snippet): https://x.com/opentensor/status/2033664896475533446
- [U2] tao.media, 2026-04-29, "The Subnet an AI Agent Built: Inside Distil (SN97)": https://www.tao.media/the-subnet-an-ai-agent-built-inside-distil-sn97/
- [U3] AGI Hunt, 2026-12-21, summary of const's launch post https://x.com/const_reborn/status/2134701234594705812: https://agihunt.info/en/p/1a2947f3b09addd606098482556
- [U4] AGI Hunt, 2026-12-15, launch summary: https://agihunt.info/en/p/1a27640beb457ff18aac32000b6
- [U5] Crypto Briefing, 1,000 TAO Grok bot challenge (page refused fetch; search summary only): https://cryptobriefing.com/bittensor-teams-launch-grok-style-ai-agents/
- [U6] X post on const helping SN66 (snippet): https://x.com/JesusMartinez/status/2133174892010799306
- [U7] SayGM is SN28, TEE claims (third-party): https://yellow.com/asset/sn28
- [U8] Engy is SN53: https://github.com/hanlinai/engy, https://subnetalpha.ai/subnet/engy/
