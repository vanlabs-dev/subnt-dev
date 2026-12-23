# The public site is a Vercel app reading pass JSON from R2

subnt.dev is public so followers on X can open what the owner posts, and the Pi's wifi drops silently. The Pi therefore serves nothing to the public. Vercel builds the static app from `main` through its GitHub integration, so the Pi holds no deploy secret and the Vercel project holds no secret at all. After each pass the collector uploads the pass JSON, and logos when they change, to a Cloudflare R2 bucket on `data.subnt.dev`, with a write key limited to that one bucket. When the Pi is offline the last upload stays up and the page shows it as **Late**.

## Considered Options

- Tailscale Funnel from `edge`: rejected. It answers only on `*.ts.net`, puts a public listener on the node where `ops` lands, and goes down with the wifi.
- Cloudflare Tunnel to the Pi: rejected. It goes down with the wifi and needs a third container to reach the page.
- Pushing the whole site to Workers Static Assets: rejected. The narrowest token writes every Worker on the account, and 48 versions a day leave about 2 days of rollback history.
- Supabase Storage or Vercel Blob for the data: rejected. Their free egress lasts one or two busy days, and neither has a key limited to one bucket.
- Hippius (SN75): kept as a spare to test after v1. Public reads need a payment first, gzip and browser access are unverified, and its terms give no availability promise.
- A database such as Supabase Postgres behind the page: rejected for the reasons in ADR 0002.

## Consequences

- Vercel deploys a merge in about a minute; the Pi's next pass can be 35 minutes later, or hours when offline. The pass JSON changes additively only and carries a version field, and a breaking change takes two merges.
- Vercel Hobby is for non-commercial use only. Ads, sponsors, referral links or a paid tier mean moving to Pro first.
- The tailnet copy on `edge:8080` stays for the owner and Grokbot.
