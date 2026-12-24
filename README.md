# subnt-dev

One platform for everything Bittensor. Terms are in `GLOSSARY.md`, decisions in `docs/adr/`, UI rules in `DESIGN.md`.

- `collector/`: Python. Reads a pass from the chain, stores it in SQLite and writes the pass JSON.
- `web/`: the static React app that renders the pass JSON.
- `collector/src/collector/pass.schema.json`: the contract between the two.
- `edge/`: the container that serves the app on the tailnet and gives `ops` its shell.
- `compose.yaml`: both containers. `host/README.md` installs them, with the firewall and the tailnet policy in `tailnet/`.

## Run it

From the repo root, with `uv` and Node 24:

```sh
uv run --project collector run-pass    # writes data/store.sqlite3 and data/pass.json
npm --prefix web ci
npm --prefix web run dev               # serves data/pass.json at /pass.json
```

`uv run --project collector run-collector` takes a pass on every :00 and :30 UTC instead. Each pass also reads the events of every block since the one before, and stores the **Gamma** mints. Between passes it reads what is missing from the archive nodes: first history, newest first, hourly for 30 days, then daily to 90, and every hour since the first live pass; then the events of missed blocks, at 2 to 4 blocks a second. On an empty store the history takes about 4 hours. You can stop it at any time, and it goes on where it stopped. In `data/` it also writes:

- `health.json`: the running commit, and whether the collector is idle.
- `heartbeat`: the UTC time it last showed progress. It can be 5 minutes old while an endpoint hangs.
- `logs/collector.log`: today's log. Earlier days carry their date, for 30 days.
- `logs/alerts.log`: one line per **Alert**. The collector raises one for a **Gap** still unfilled 24 hours after it found it.

`VITE_DATA_URL` points a build at another pass JSON.

## Check it

In `collector/`:

```sh
uv run ruff check && uv run ruff format --check && uv lock --check && uv run pytest
```

In `web/`:

```sh
npm run lint && npm run build && npm test && npm run check:design
```

CI runs these on every PR from this repo, plus two checks against `main`. After you commit, in `collector/`:

```sh
python3 checks/schema.py main HEAD        # no pass JSON field removed, renamed or retyped
python3 checks/migrations.py main HEAD    # no migration edited, new ones only additive
```

CI also builds both images on arm64 with `docker compose build`. It compares the page with its approved screenshots, and uploads the actual and diff images when they differ. Here it needs Docker:

```sh
npm run screens                          # actual and diff images go to test-results/
npm run screens -- --update-snapshots    # approve the change, then commit web/screens/
```

PRs run `main`'s copy of `.github/workflows/checks.yml` and of both scripts (ADR 0008), so an edit to them takes effect after the merge.

## Add a figure

1. Declare its chain reads in `collector/src/collector/registry.py`.
2. Record a new fixture from `collector/`: `uv run record-fixture tests/fixtures/spec-<spec>.json.gz`. For a block older than about 256 blocks, add `--block <n> --endpoint wss://archive.chain.opentensor.ai:443`.
3. Compute it in `collector/src/collector/collect.py` and add it to `pass.schema.json`. A figure that looks back over stored passes goes in `windows.py` and needs no steps 1 and 2. A figure of the whole network goes under `network`: name its read in `NETWORK_READS` in `model.py`, and in `SCALED` in `document.py` when the chain holds it times 10^9.
4. Add it as an optional field in `web/src/pass.ts` and render it.
