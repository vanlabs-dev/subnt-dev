# Install on the host

The owner runs these steps by hand, as root. Nothing here is applied by a deploy (ADR 0006).

## Before you start

Docker ignores the memory limits of the containers when the kernel has them off, as Raspberry Pi OS does. This must print `memory`:

```sh
grep -o memory /sys/fs/cgroup/cgroup.controllers
```

If it does not, add ` cgroup_enable=memory cgroup_memory=1` to the end of the one line in `/boot/firmware/cmdline.txt`, and reboot.

## 1. Folders

Everything the platform keeps is in `/srv/subnt-dev/`. The `collector` runs as user 10001. The rest belongs to root.

```sh
mkdir -p /srv/subnt-dev && cd /srv/subnt-dev &&
mkdir -p data record/requests record/ssh tailscale secrets &&
chown 10001:10001 data record/requests &&
chmod 755 data record record/requests record/ssh &&
chmod 700 tailscale secrets
```

Write the TaoStats key to `secrets/taostats_key`, then:

```sh
touch secrets/r2
chown 10001:10001 secrets/taostats_key secrets/r2
chmod 400 secrets/taostats_key secrets/r2
```

While `secrets/taostats_key` is empty, there is no cross-check, and **Liquidation ratio** and **Revenue** are chain estimates. **Revenue** needs 30 days of events for that. While `secrets/r2` is empty, nothing is public. To upload each pass, write the key of the R2 bucket to it as below. The key must be limited to that one bucket. Repeat the two commands above, since an editor can replace the file, then run `docker restart subnt-dev-collector-1`.

```json
{
  "endpoint": "https://<account id>.r2.cloudflarestorage.com",
  "bucket": "<name>",
  "access_key_id": "<id>",
  "secret_access_key": "<secret>"
}
```

## 2. Firewall

From the repo:

```sh
cp host/subnt-guard.nft /etc/subnt-guard.nft
cp host/subnt-guard.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now subnt-guard
nft list table inet subnt_guard
```

Do not put the table in `/etc/nftables.conf`. A reload of that file can remove Docker's rules.

## 3. Tailnet

1. In the platform's own tailnet, replace the whole policy with `tailnet/policy.hujson`. Put the owner's login in the tests first.
2. Create an auth key: one-off, pre-approved, tagged `tag:subnt-dev`, not ephemeral, 1 day.

## 4. Start

The deploy script needs `git`, `jq` and `curl`. From the repo, install it and give it a clone of its own:

```sh
install -m 755 host/subnt-deploy /usr/local/sbin/subnt-deploy
cp host/subnt-deploy.service host/subnt-deploy.timer /etc/systemd/system/
git clone https://github.com/vanlabs-dev/subnt-dev.git /srv/subnt-dev/repo
```

Make the first deploy by hand. Start only when step 2 shows the table: Docker starts the containers with or without it.

```sh
sha=$(git -C /srv/subnt-dev/repo rev-parse origin/main)
read -rs TS_AUTHKEY && export TS_AUTHKEY    # paste the key, which is not shown
subnt-deploy "$sha"
unset TS_AUTHKEY
docker exec subnt-dev-edge-1 tailscale --socket=/run/tailscale/tailscaled.sock status
subnt-deploy "$sha"
systemctl daemon-reload
systemctl enable --now subnt-deploy.timer
```

The second run starts `edge` again without the key. The node's identity is in `tailscale/`.

## 5. Check the boundary

With the guard on, the first two must time out and the last must answer:

```sh
docker exec subnt-dev-edge-1 wget -T 5 -qO- http://<host LAN address>:<open port>
docker exec subnt-dev-edge-1 wget -T 5 -qO- http://<router address>
docker exec subnt-dev-edge-1 wget -T 5 -qO /dev/null https://example.com && echo ok
```

Repeat them after a reboot and after `systemctl restart nftables`.

## Deploys

Every 5 minutes the timer looks at `main`. It deploys a new commit once its required checks passed. When the commit does not build, nothing changes. When it is not healthy within 5 minutes, the last one comes back, and the timer skips the bad one until `main` moves.

- **Stop deploys:** `touch /srv/subnt-dev/hold`. Remove the file to go on.
- **Pin or roll back:** `subnt-deploy <sha>`, with any commit of `main`. For an older one it makes the `hold` file itself. It does not look at the checks.
- **A commit that changes `host/`** waits, with those after it. Read the change, then install the files and deploy the newest commit:

  ```sh
  cd /srv/subnt-dev/repo && git fetch origin main && git checkout --detach origin/main
  cp host/subnt-guard.nft /etc/
  cp host/subnt-guard.service host/subnt-deploy.service host/subnt-deploy.timer /etc/systemd/system/
  install -m 755 host/subnt-deploy /usr/local/sbin/subnt-deploy
  systemctl daemon-reload && systemctl restart subnt-guard subnt-deploy.timer
  subnt-deploy "$(git rev-parse HEAD)"
  ```
- **Watch it:** `journalctl -u subnt-deploy`, or `data/logs/deploy-*.log`. Faults also go to `data/logs/alerts.log`.

The same timer restarts a collector whose heartbeat is over 10 minutes old.

Before a migration the collector copies its store to `data/backup/store.sqlite3`, and keeps the last copy. To restore it:

```sh
touch /srv/subnt-dev/hold
docker stop subnt-dev-collector-1
cd /srv/subnt-dev/data && setpriv --reuid 10001 --regid 10001 --clear-groups -- \
  sh -c 'rm -f store.sqlite3 store.sqlite3-wal store.sqlite3-shm && cp backup/store.sqlite3 .'
subnt-deploy <the commit before the migration>
```

## Requests

Over SSH, `ops` can ask for three things:

```sh
ssh ops@subnt-dev request restart
ssh ops@subnt-dev request rerun 9787326
ssh ops@subnt-dev request backfill 2026-12-22T00:00:00Z 2026-12-23T19:00:00Z
```

`rerun` reads a stored pass again. Later passes keep the figures they worked out from it, and the page changes with the next pass. `backfill` reads each hour of the range that has no pass, up to 90 days back, and every block whose events were missed. It fails until the first history is read.

The collector takes requests in order, one at a time, between the passes. 10 can wait, and it takes 100 a day, with those it refuses. The rest stay in the spool until midnight UTC. `record/requests/` has one file for each, for 90 days, with its arrival, start, end and result. Its status is `waiting`, `running`, `done`, `failed`, `refused` or `interrupted`. A stop of the collector interrupts the one that runs. Those that wait go on after it. A restart of the host drops what the collector has not taken in yet.

## Start Grokbot

1. On Grok's computer, clone the repo to `/workspace/subnt-dev`. It needs `bash`, `ssh`, `curl` and `jq`, and `gh` for its PRs.
2. Run `/workspace/subnt-dev/grokbot/check`. The first run says `cursor reset`. The second prints nothing when all is well.
3. Paste [`hourly.md`](../grokbot/hourly.md), [`daily.md`](../grokbot/daily.md) and [`weekly.md`](../grokbot/weekly.md) into Grok, each as a **Routine** with the time that it names.

After a change to one of the texts, paste it again. The check updates itself.

## Cut off Grokbot

1. Remove the `ssh` rule from the tailnet policy. Open sessions end.
2. Run `docker restart subnt-dev-edge-1`, which also ends any process a session left behind.

## The record

`record/ssh/` has one file a day, for 90 days, with each session of `ops` and its command line. A command can hold line breaks, so a line inside a command can look like a log line. Nothing `ops` does removes a line. Commands typed inside a nested shell show as that shell's one line.
