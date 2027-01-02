<div align="center">

# subnt-dev

**See where to look closer, when to exit and what to avoid on Bittensor.**

A subnet screener that reads its figures straight from the chain, and says so when it cannot trust one.

[![CI](https://github.com/vanlabs-dev/subnt-dev/actions/workflows/main.yml/badge.svg?branch=main)](https://github.com/vanlabs-dev/subnt-dev/actions/workflows/main.yml)
[![Site](https://img.shields.io/badge/site-subnt.dev-2EAD33?style=flat-square)](https://subnt.dev)

[![Python](https://img.shields.io/badge/Python-3.13-3776AB?style=flat-square&logo=python&logoColor=white)](collector/.python-version)
[![Bittensor SDK](https://img.shields.io/badge/Bittensor%20SDK-11.3-111111?style=flat-square)](collector/pyproject.toml)
[![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?style=flat-square&logo=sqlite&logoColor=white)](collector/src/collector/migrations)
[![React](https://img.shields.io/badge/React-19.3-087EA4?style=flat-square&logo=react&logoColor=white)](web/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.1-3178C6?style=flat-square&logo=typescript&logoColor=white)](web/package.json)
[![Vite](https://img.shields.io/badge/Vite-8.4-646CFF?style=flat-square&logo=vite&logoColor=white)](web/package.json)
[![Playwright](https://img.shields.io/badge/Playwright-1.66-2EAD33?style=flat-square)](web/screens)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](compose.yaml)

[Glossary](GLOSSARY.md) · [Decisions](docs/adr/) · [Design](DESIGN.md) · [Issues](https://github.com/vanlabs-dev/subnt-dev/issues)

<img src="docs/images/screener.png" width="880" alt="The Screener: the Market map fills the window with a mark for each subnet on four coloured quadrants. A panel over its left side lists the subnets that changed in the last 24 hours, with one chart of all their lines. A card at the right edge shows how many subnets rose and fell">

*The Screener on test data, not the live market. The changes of the last 24 hours and the logos are made up.*

</div>

## Why

A subnet's price can mislead. Borrowed TAO can hold it up, and an owner can sell a whole stake in one block. A page of raw prices shows neither. This one shows both.

The chain also moves under the page. Its runtime upgraded **15 times in 32 days**. In 5 of those upgrades, something changed shape. In 7 more, a figure changed meaning while its shape stayed the same, so nothing broke and the number was simply wrong. Keeping figures right is the hard part, and [ADR 0005](docs/adr/0005-upgrades-caught-by-tag-diff-and-reviewed-spec.md) says how.

| It does | How |
|---|---|
| Reads figures from the chain | The Bittensor SDK reads every subnet at one block, every 30 minutes |
| Never guesses | A failed read leaves its figure blank, with the reason. An estimate has a mark that says so |
| Keeps every pass | One SQLite file, with 90 days of history read back from archive nodes |
| Says when it is old | A figure turns **Stale** after one hour, and the page **Late** after 90 minutes |
| Knows a subnet from its netuid | A netuid registered again is a new subnet, and starts a new history |

## Status

> [!NOTE]
> **Live** at [subnt.dev](https://subnt.dev), and on your own machine:
>
> - The collector, with 90 days of history and gap filling.
> - The **Screener**: the **Market map** across the window, with a line from the subnet you point at to where it would sit without its leverage, and one panel over it with the **Network figures**, search and **Changed**: the subnets that changed in the last 24 hours, each with its price move, its reasons and a grey tag for **Standing leverage**. The picked one leads the panel, with a chart of all their lines on one scale. The rules and the order are in words on the page.
> - In the same panel, the **Network news** and your starred subnets that changed. At the map's right edge, a card shows how many subnets rose and fell, and how far.
> - A **Subnet view** for each subnet, which also says why it is in **Changed** and since when each **Turning point** and **Red signal** is on, **All subnets** as a table you can narrow to the **Red signals** or your **Watchlist**, and a phone layout: **Changed** and the four quadrants, one page each.
> - **Share** opens a clean image of one subnet or of every changed one, to post as a screenshot.
> - These figures: price, **Pool**, 7d and 30d change, 7d change against the median, and 90d **Drawdown**.
> - Leverage and lending: **Long-held premium**, **Short-held discount**, 7d change with longs out, **Open shorts**, and how full each **Lending cap** is.
> - **Net flow** over 7 and 30 days, **Flow rank** and **Gate multiplier**. Net flow 30d starts on 2027-01-14.
> - What could push a price down or end a subnet: **Sell supply**, **Chain buys**, locked alpha and its 30d unlock, **Prune rank** and **Immune**. The Subnet view also has buy and sell **Depth**.
> - The owner's hold on its subnet: **Owner exit drop** and **Owner locked share**, with its free and locked alpha, its **Lock** and its total over time on the Subnet view.
> - Ten flags on each subnet, such as emission off, transfers off and contested.
> - **Turning points** and **Red signals**, each with its published rule. The map rings a subnet with a Red signal. It shows the logo of each subnet in **Changed**, of those you starred and of the 12 largest pools. The others are grey dots.
> - The **Change log** of the last 24 hours: flags, owners, names, large lending moves, each **Owner outflow** and any **Parameter change**. A large sale by an owner stays a Red signal for 7 days, as **Owner sold**.
> - After an **Upgrade**, each figure whose Subtensor source changed shows as **Unreviewed**, until a merged review raises the **Reviewed spec**. The **Network figures** show the count.
> - An hourly **Cross-check** with TaoStats, when there is a key. A figure they disagree on keeps its value and gets a mark with both values and the block.
> - **Liquidation ratio** and **Revenue** of 30 days, from TaoStats. After a day with no answer, a chain estimate takes over and gets a mark.
>
> - Both containers, on a Raspberry Pi 5. The host deploys each commit of `main` by itself, and goes back when one is not healthy.
> - The public site, which reads each pass from a public bucket.
> - **Grokbot**, which checks the platform every hour and opens the review of each **Upgrade**.
>
> The [v1 spec](https://github.com/vanlabs-dev/subnt-dev/issues/39) lists every part.

## How it works

The collector takes a **Pass**: one reading of every subnet at one block. It stores the pass, works out the figures and writes one JSON file. The web app is static files that read that JSON, so a visitor never touches the store. **Grokbot** reads the running platform through `edge`.

```mermaid
flowchart LR
  chain["Bittensor chain"] --> collector["Collector<br/>Python"]
  archive["Archive nodes"] -->|"history and gaps"| collector
  collector <--> store[("SQLite<br/>every pass")]
  collector --> json["Pass JSON<br/>checked against a schema"]
  json --> web["Web app<br/>React, static files"]
  taostats["TaoStats"] -->|"cross-check and two figures"| collector
  json --> site["Public site<br/>Cloudflare R2 and Vercel"]
  json --> edge["Edge<br/>private tailnet"]
  store --> edge
  grokbot["Grokbot<br/>three Routines"] --> edge
```

| Path | Content |
|---|---|
| [`collector/`](collector/) | Reads a pass from the chain, stores it in SQLite and writes the pass JSON |
| [`web/`](web/) | The static React app that renders the pass JSON |
| [`pass.schema.json`](collector/src/collector/pass.schema.json) | The contract between the two |
| [`edge/`](edge/) | The container that serves the app on a private tailnet and gives **Grokbot** its shell |
| [`host/`](host/), [`tailnet/`](tailnet/), [`compose.yaml`](compose.yaml) | Both containers, the firewall and the tailnet policy, with [install steps](host/README.md) |
| [`grokbot/`](grokbot/) | The three **Routines** of **Grokbot**, and the check that tells it what to report |

## How it is built

In the open, and mostly by agents. The design was argued through before the code, using [Matt Pocock's skills](https://github.com/mattpocock/skills). That gave the [planning map](https://github.com/vanlabs-dev/subnt-dev/issues/1), the [decision records](docs/adr/), the [v1 spec](https://github.com/vanlabs-dev/subnt-dev/issues/39) and one issue for each slice of work.

**Grokbot**, a team of Grok Bot agents, looks after the running platform. It has a shell, three **Requests** and three [**Routines**](grokbot/). The owner can [cut it off](host/README.md#cut-off-grokbot) at any time. Its limits do not rely on its good behaviour:

| Grokbot can | Only the owner can |
|---|---|
| Report each **Alert** and send a daily sign of life | Merge to `main` ([ADR 0004](docs/adr/0004-public-repo-with-rulesets-for-grokbot.md)) |
| Read the data and logs through a shell that cannot change them ([ADR 0003](docs/adr/0003-grokbot-limits-enforced-by-subnt-dev.md)) | Create a tag, or a branch outside `grokbot/**` |
| Send three named **Requests**: restart the collector, rerun a pass, backfill a range | Install a change to the firewall or the deploy script ([ADR 0006](docs/adr/0006-host-builds-from-main.md)) |
| Open PRs, such as the review of a runtime upgrade | Accept that review, which clears the **Unreviewed** marks ([ADR 0005](docs/adr/0005-upgrades-caught-by-tag-diff-and-reviewed-spec.md)) |

## Run it

From the repo root, with `uv` and Node 24:

```sh
uv run --project collector run-pass    # writes data/store.sqlite3 and data/pass.json
npm --prefix web ci
npm --prefix web run dev               # serves data/pass.json and data/logos/
```

To take a pass on every :00 and :30 UTC, and fill the history between them:

```sh
uv run --project collector run-collector
```

<details>
<summary>What the collector reads and writes</summary>

Each pass also reads the events of every block since the one before, and stores the **Gamma** mints, what each owner did with its alpha, and each **Buying long** or short that opened or closed. It never stores an account. Between passes the collector reads what is missing from the archive nodes, in this order:

1. The time each subnet was registered, once.
2. The history, newest first: hourly for 30 days, then daily to 90, and every hour since the first live pass.
3. The first block of each UTC day, for the chain estimate of **Revenue**.
4. The events of missed blocks, at 2 to 4 blocks a second.

On an empty store the history takes about 4 hours. You can stop it at any time, and it goes on where it stopped.

After a pass it fetches the logos whose URL changed, and each logo once a day, for a minute at most. A new logo shows from the next pass. `run-pass` alone fetches none. A logo that is an SVG needs `resvg`, which the collector's image has.

The collector also reads testnet's **Spec** after each pass, because most upgrades run there first. For a spec past the **Reviewed spec** it asks GitHub which Subtensor files changed. Until that tag exists, every figure shows as **Unreviewed**.

Before a migration the collector copies the store to `backup/`, and keeps the last copy.

In `data/` it also writes:

- `logos/`: a 96x96 PNG for each logo, named by the hash of its content.
- `health.json`: the running commit, and whether the collector is idle.
- `heartbeat`: the UTC time it last showed progress. It can be 5 minutes old while an endpoint hangs.
- `logs/collector.log`: today's log. Earlier days carry their date, for 30 days.
- `logs/alerts.log`: one line per **Alert**, for 30 days. The collector raises one for a **Gap** still unfilled 24 hours after it found it, for a new **Spec** on testnet or the main chain, and for figures that a **Shape change** left blank.
- `spool/` and `requests/`: the **Requests** that come in, and an entry for each. A container keeps them outside `data/`.

With `--taostats-key <key file>` it compares the chain with TaoStats once an hour, and gets the **Liquidation ratio** and **Revenue** from it. With `--r2 <key file>` it uploads each pass JSON, and the logos it names, to the public bucket. Nothing else goes there.

`VITE_DATA_URL` points a build at another pass JSON. On Vercel it is `https://data.subnt.dev/pass.json`, set in `web/vercel.json`.

</details>

[`host/README.md`](host/README.md) installs both containers on a host, which then deploys each commit of `main` by itself.

## Check it

In `collector/`:

```sh
uv run ruff check && uv run ruff format --check && uv lock --check && uv run pytest
```

In `web/`:

```sh
npm run lint && npm run build && npm test && npm run check:design
npm run screens                          # needs Docker
```

`npm run screens` compares the page with its approved screenshots. CI runs all of these on every PR from this repo, builds both images on arm64, and runs three checks against `main`.

<details>
<summary>Review an <b>Upgrade</b></summary>

In `collector/`, on the branch `grokbot/upgrade-603`, for an upgrade from spec 602 to 603:

1. Run `uv run affected-figures 602 603`. It lists each figure whose Subtensor source changed, with the files.
2. Record a fixture at the new spec, as `tests/fixtures/spec-603.json.gz`. Use `--endpoint wss://test.finney.opentensor.ai:443` while only testnet runs it.
3. Fix each formula whose meaning changed, by a new `Version`. If a stored reading changed its meaning, declare a **Break** in `src/collector/review.json`: `{"figure": "pool_tao", "spec": 603}`.
4. Write a verdict for each listed figure in `reviews/603.json`. The top of `checks/upgrade.py` shows the form.
5. Run `uv run write-fingerprint tests/fixtures/spec-603.json.gz`, raise `reviewed_spec` in `src/collector/review.json`, and commit.
6. Run `uv run python checks/upgrade.py main HEAD`.

After the merge, the collector works out the figures of every pass since the upgrade again, from what those passes read. A reading they lack stays blank there.

</details>

<details>
<summary>Approve a visual change, and run the checks against <code>main</code></summary>

The actual and diff images go to `test-results/`, and CI uploads them when they differ. To approve the change, run this and commit `web/screens/`:

```sh
npm run screens -- --update-snapshots
```

After you commit, in `collector/`:

```sh
python3 checks/schema.py main HEAD        # no pass JSON field removed, renamed or retyped
python3 checks/migrations.py main HEAD    # no migration edited, new ones only additive
uv run python checks/upgrade.py main HEAD # a raised reviewed_spec has a full review
```

To build the images, from the repo root: `docker compose build`.

PRs run `main`'s copy of `.github/workflows/checks.yml` and of these scripts ([ADR 0008](docs/adr/0008-pr-checks-run-from-main.md)), so an edit to them takes effect after the merge.

</details>

## Add a figure

<details>
<summary>Four steps, from the chain read to the page</summary>

1. Declare its chain reads in `collector/src/collector/registry.py`.
2. Record a new fixture from `collector/`: `uv run record-fixture tests/fixtures/spec-<spec>.json.gz`. For a block older than about 256 blocks, add `--block <n> --endpoint wss://archive.chain.opentensor.ai:443`.
   - Then write the shape of the new read: `uv run write-fingerprint tests/fixtures/spec-<spec>.json.gz`. After an upgrade, a figure whose read no longer has that shape goes blank. Declare a new event in `USED_EVENTS`: one that changed shape leaves its blocks unread, for backfill to read once the fingerprint covers them.
   - Name the Subtensor files that give the read its meaning in `SOURCES` in `sources.py`. `write-fingerprint` also writes `paths.json`, the map from each file to its figures, so run it again after step 3. It writes `reads.json` too, the figures that a failed **Cross-check** marks.
   - A read that `crosscheck.py` compares with TaoStats also needs a new recording: `uv run record-cross-check tests/fixtures/cross-check.json.gz --taostats-key <file>`. It makes about 8 calls, which the budget does not count.
   - Set `since` when an older spec lacks the item, `live_only` when a stored pass from the past has no use for it, and `can_be_unset` when the chain has no key for a value until someone sets it.
3. Write its formula in `leverage.py`, `flow.py`, `pressure.py` or `owner.py`, and add it to `pass.schema.json`. `collect.py` runs the formulas. A figure that is a read as it stands goes in `READ_FIGURES` in `model.py`. One with a chart goes in `CHARTED` too, in `series` in the schema, and in `SubnetView.tsx`.
   - Each formula says the first spec it holds for. When an upgrade changes a meaning, add a `Version` and keep the old one: a pass uses the one for its own spec.
   - A figure that looks back over stored passes or events goes in `windows.py`, and in `WINDOWS` in `review.py`. It reads the figures named in `AT_START` from the pass at the window's start. Or it reads a figure at many slots with `store.values_at_slots`. A figure stored only for one of these is also named in `INPUTS` in `model.py`, which keeps it out of the pass JSON.
   - A figure that TaoStats is first for goes in `primary.py`, with its chain formula under the name in `CHAIN_BACKUPS` in `model.py`.
   - A figure of the whole network goes under `network`. Name its read in `NETWORK_READS` in `model.py`, and in `SCALED` in `document.py` when the chain holds it times 10^9.
   - A flag is a yes or no figure. Its rule goes in `FLAGS` in `flags.py`, under `flags` in the schema, in `FlagName` in `web/src/pass.ts` and in `web/src/flags.ts`. It needs no column. A flag that is a **Red signal** also gets a rule in `signals.py`. Any other also gets its words in `FLAG_LABELS` in `changes.py`.
   - A **Turning point** or **Red signal** is a rule in `signals.py`, with its thresholds and its words. It names the figures it reads, because a blank one leaves the signal unknown. A figure it compares with a day ago goes in `DAY_AGO`. `signal_times.py` works out when it started, and whether it is new or cleared. `network_news.py` turns one that a pass set or cleared on many subnets into a **Network event**. One that must not put a subnet in **Changed** goes in `UNLISTED` in `signals.py`, and one that is **Standing leverage** in `STANDING`, so it makes no event either. The page needs no change.
   - A reason that puts a subnet in **Changed** is a rule in `RULES` in `changed.py`, in the order the page shows the reasons, with its thresholds and its words. `is_first` puts its subnets before all others. A change with a size is a `Move`: the store keeps the ones a live pass listed, so the next pass can hold them.
   - A chain setting whose changes the **Change log** shows is a figure of the whole network that also goes in `PARAMETERS` in `changes.py`, with its words. Name it in `INPUTS` when the page does not show it.
4. Add it as an optional field in `web/src/pass.ts`. One that **All subnets** or the **Subnet view** shows is also a column in `web/src/columns.ts`, where `viewOnly` keeps it to the **Subnet view**.

</details>
