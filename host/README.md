# Install on the host

The owner runs these steps by hand, as root. Nothing here is applied by a deploy (ADR 0006).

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
chown 10001:10001 secrets/taostats_key
chmod 400 secrets/taostats_key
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

From the repo:

```sh
export COMMIT=$(git rev-parse HEAD)
read -rs TS_AUTHKEY && export TS_AUTHKEY    # paste the key, which is not shown
docker compose up -d --build
unset TS_AUTHKEY
docker compose exec edge tailscale --socket=/run/tailscale/tailscaled.sock status
docker compose up -d edge
```

Start the containers only when step 2 shows the table: Docker starts them with or without it. The last command starts `edge` again without the key. The node's identity is in `tailscale/`.

## 5. Check the boundary

With the guard on, the first two must time out and the last must answer:

```sh
docker compose exec edge wget -T 5 -qO- http://<host LAN address>:<open port>
docker compose exec edge wget -T 5 -qO- http://<router address>
docker compose exec edge wget -T 5 -qO /dev/null https://example.com && echo ok
```

Repeat them after a reboot and after `systemctl restart nftables`.

## Requests

Over SSH, `ops` can ask for three things:

```sh
ssh ops@subnt-dev request restart
ssh ops@subnt-dev request rerun 9787326
ssh ops@subnt-dev request backfill 2026-12-22T00:00:00Z 2026-12-23T19:00:00Z
```

`rerun` reads a stored pass again. Later passes keep the figures they worked out from it, and the page changes with the next pass. `backfill` reads each hour of the range that has no pass, up to 90 days back, and every block whose events were missed. It fails until the first history is read.

The collector takes requests in order, one at a time, between the passes. 10 can wait, and it takes 100 a day, with those it refuses. The rest stay in the spool until midnight UTC. `record/requests/` has one file for each, for 90 days, with its arrival, start, end and result. Its status is `waiting`, `running`, `done`, `failed`, `refused` or `interrupted`. A stop of the collector interrupts the one that runs. Those that wait go on after it. A restart of the host drops what the collector has not taken in yet.

## Cut off Grokbot

1. Remove the `ssh` rule from the tailnet policy. Open sessions end.
2. Run `docker compose restart edge`, which also ends any process a session left behind.

## The record

`record/ssh/` has one file a day, for 90 days, with each session of `ops` and its command line. A command can hold line breaks, so a line inside a command can look like a log line. Nothing `ops` does removes a line. Commands typed inside a nested shell show as that shell's one line.
