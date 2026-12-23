# How the screener can be served publicly on subnt.dev

Research for issue #31. Checked 2026-12-23. Nothing was deployed and no account was touched. Prices and limits are as published on 2026-12-23 and exclude tax. Source keys are listed at the end. Items marked **unverified** were not found in a primary source; test them before relying on them.

## Answer

This is not a decision; #32 decides. What separates the options is not price, since all of them can run at no cost or for a few euros a month. Three things separate them:

1. **Only a pushed copy survives a wifi drop.** With Funnel or Tunnel the Pi is the origin, so the page goes down when the Pi's wifi drops. Cloudflare's docs do not support serving a cached copy in that case (see [When the wifi drops](#when-the-wifi-drops)). With a static host or a VPS, the last upload stays up.
2. **Funnel cannot serve subnt.dev.** Funnel only answers on the tailnet's `*.ts.net` names [T1][T3]. It would also add a public listener on `edge`, the node where Grokbot's `ops` shell lands.
3. **Every option changes a decided boundary.** Tunnel needs a path to the page that #12 does not have. A push needs a write credential on the Pi, and ADR 0006 and #12 hold none for this. A VPS adds a second host to patch.

The zone is already on Cloudflare, so Tunnel, a Worker custom domain and an R2 custom domain need no nameserver change.

## What runs on subnt.dev today

Measured 2026-12-23 with `dig` and `curl`:

- Nameservers: `bryce.ns.cloudflare.com` and `novalee.ns.cloudflare.com`. The zone is on Cloudflare.
- `subnt.dev` (apex): A records `216.198.79.65` and `64.29.17.65`. It answers `308` to `https://www.subnt.dev/` with `server: Vercel`.
- `www.subnt.dev`: a CNAME to `440a860f0a834c51.vercel-dns-017.com`. It is a Next.js app (`_next/static` assets, `x-vercel-id`). It sends `strict-transport-security: max-age=63072000; includeSubDomains`.
- `.dev` is on the HSTS preload list, so browsers load it only over HTTPS [D1]. No option has a plain-HTTP fallback.

What Atlas says about the site (`vanlabs-dev/atlas`, read 2026-12-23):

- The README says `web/` is a Next.js site on Vercel, deployed from `main`. It reads boards that `sitedata/` publishes to Supabase each hour.
- `docs/decisions.md` also mentions an Astro `dist/` build and a Cloudflare Worker for subnt.dev that the owner deleted. These entries may be stale; the live headers match the README.
- Routes in `web/src/app/`: `/`, `/screener`, `/network`, `/mining`, `/fleet`, `/upgrades`, `/logos/[netuid]/[hash]`, `robots` and `sitemap`. Links to these may already sit in posts on X.

## What every option must carry

Sizes are taken from the prototype on `prototype/screener`:

- The pass JSON is 2,455,999 bytes, or 364,643 bytes with `gzip -9`. The app, fonts and logos come on top; their size was not measured.
- Each pass replaces the JSON, 48 times a day. Each merge to `main` replaces the app (ADR 0006).
- **Load example.** One post that brings 10,000 visitors moves about 3.6 GB of JSON alone. With Funnel or Tunnel, all of it crosses the home uplink over wifi. With a static host, none of it does.
- **Link previews.** These needs are the same on every host:
  - The brief says X's crawler does not run JavaScript. This is **unverified**: the X pages that could be retrieved do not say it. Either way, a single-page-app route cannot carry per-subnet tags.
  - Each subnet that gets a preview needs its own HTML file at a real URL, with static `og:` and `twitter:` tags in it.
  - Each needs an image under 5 MB, in JPG, PNG, WEBP or GIF. SVG is not supported [X1].
  - `summary_large_image` expects 2:1, from 300x157 to 4096x4096 [X3].
  - `twitter:image`, `twitter:title` and `twitter:description` fall back to their `og:` equivalents [X1]. The four required OGP properties are `og:title`, `og:type`, `og:image` and `og:url`. Add `og:image:alt` [O1].
  - For about 128 subnets, that is roughly 256 extra files a pass. On every host below, that is far inside the file limits.
- **Preview lag.** X re-reads card tags "roughly every seven days" and caches images by URL [X2]. Version each image URL, for example with the pass time in a query string, so a new card fetches a new image. Even so, a preview posted today can show older figures than the live page.
- **Crawler access.** X's crawler is `Twitterbot`. It follows `robots.txt` and needs TLS 1.1 or later [X2]. Do not block it in `robots.txt` or in a firewall rule.

## When the wifi drops

| Path | When the Pi's wifi drops |
|---|---|
| Funnel | Down. Traffic is relayed to the device; there is no cache [T1]. |
| Tunnel | Down with error 1033, "your tunnel is not connected to Cloudflare's network" [C4]. |
| Push to a static host | The last upload stays up. Data ages until the next pass gets through. |
| VPS | The last upload stays up, as for a static host. |

What Cloudflare's docs say about keeping a cached copy in front of a Tunnel:

- Cloudflare does not cache HTML or JSON by default [C7].
- `stale-if-error` fires only on 500, 502, 503 and 504 from an origin. It is ignored under `no-cache`, and #12 sets `no-cache` on the JSON [C6].
- Always Online serves only on 520 to 527, and the docs do not mention 1033 or 530 [C8]. On the Free plan it falls back to an Internet Archive crawl every 30 days, with a banner [C8].
- No primary source shows a stale copy served while the tunnel is down. This is **unverified** and **untested**.

On the push and VPS paths the page stays up, so it must show the pass time and look stale when it is old. Otherwise readers get stale figures with no sign of it.

## Options

### 1. Tailscale Funnel

- **Cost:** $0 on the Personal plan. That plan "is only suitable for non-commercial use of Tailscale" [T2]. The next plan up, Standard, is $8 per user per month [T2]. Funnel is on all plans and is still beta [T1].
- **Limits:**
  - Ports 443, 8443 and 10000 only [T1].
  - Bandwidth is capped at a level you cannot set and that is not published [T1].
  - Certificate requests can hit Let's Encrypt rate limits, with a block of up to 34 hours [T1].
- **Exposed on the Pi:**
  - A public HTTPS listener on the node that runs Funnel. In #12 that is `edge`, the only tailnet node and where `ops` lands.
  - Funnel needs HTTPS certificates for the tailnet and a `funnel` node attribute in the policy [T1]. #12 rejected `tailscale serve` because the certificates put machine names in a public certificate log.
  - Serving files or folders needs root; forwarding to a local port does not [T1][T3]. Whether Funnel runs under `edge`'s userspace tailscaled is **unverified**.
- **Wifi drop:** the page is down.
- **TLS and DNS:** TLS for `<machine>.<tailnet>.ts.net` only. "Funnel can only use DNS names in your tailnet's domain" [T1]. subnt.dev could only redirect to that name. Fronting it with Cloudflare would need a Host-header rewrite; that path is **unverified** and was not pursued.
- **Previews:** static files served from the Pi. A post would show a `ts.net` link, or a subnt.dev link that redirects to one.
- **Cutover:** change the subnt.dev records to a redirect.
- **Conflicts:** it breaks "Grokbot's tailnet access stays private" in spirit, because the public internet reaches the same node as `ops`. Its free use is tied to the site staying non-commercial.

### 2. Cloudflare Tunnel

- **Cost:** $0. The Zero Trust Free plan ("$0 forever", 50 users) includes "App connector (tunnels)" [C2]. Tunnel is "Available on all plans" [C3].
- **Limits:** 1,000 tunnels and 25 `cloudflared` replicas per tunnel. Published hostnames are bounded only by a 1 MB config [C1]. No bandwidth figure was found for the Free plan.
- **Exposed on the Pi:**
  - No inbound port. `cloudflared` makes outbound-only connections and keeps four of them to two data centres [C3][C9].
  - Public requests still reach a static server on the Pi, so any bug in that server is reachable from the internet.
  - The tunnel token is a secret on the Pi.
  - Port 7844 outbound is **unverified** from a primary source. The `nft` guard leaves the public internet open, so it should pass.
- **Wifi drop:** the page is down (error 1033) [C4]. A 502 means the tunnel is up but the local server is down [C4].
- **TLS and DNS:** the zone is on Cloudflare, so a public hostname maps straight to a local service such as `http://localhost:8080` [C3]. Cloudflare issues the edge certificate.
- **Previews:** static files served from the Pi. Cloudflare caches the images if cache rules allow.
- **Cutover:** point the apex and `www` at the tunnel in the Cloudflare dashboard, replacing the Vercel records.
- **Conflicts:** as laid out in #12, `cloudflared` cannot reach the page:
  - `edge:8080` is reachable only through userspace tailscaled inside `edge`.
  - No container publishes a host port.
  - #13 has no network between containers.
  - Running `cloudflared` inside `edge` would put the token where `ops` lands.

  A third container would work: a static server with a read-only `data/` mount, with `cloudflared` running inside it. If `cloudflared` instead runs in a separate container, the `nft` guard drops RFC 1918 traffic, which may include the Docker bridge between the two. That is **unverified**; check the guard's rules.

### 3. Push each pass to Cloudflare (Workers Static Assets, Pages or R2)

- **Cost:** $0 on the free plans. Workers Paid is $5 a month, with 10 million requests [C10].
- **Which product:**
  - Cloudflare tells new static sites to use Workers Static Assets: "For new static asset deployments, use Workers Static Assets" [C12].
  - **Workers Static Assets:**
    - Requests to static assets are "free and unlimited" [C11].
    - 20,000 files per version and 25 MiB per file [C13].
    - Uploads hash each file, so only changed files are sent [C14].
    - The Free plan allows 100,000 Worker script requests a day, but asset requests do not run the script [C11][C13].
    - `not_found_handling` can serve `index.html` or a `404.html` [C15].
    - No daily deploy limit is published [C13][C14]. Whether 48 a day hits an API rate limit is **unverified**.
  - **Pages:**
    - Static requests are "free and unlimited" [C17].
    - 20,000 files, 25 MiB per file, 100 `_headers` rules [C16].
    - The Free plan allows 500 builds a month [C16]. 48 passes a day is about 1,440 a month. Whether a Direct Upload counts as a build is not stated [C12][C16] and is **unverified**.
  - **R2 with a custom domain:**
    - Free tier: 10 GB-month, 1 million Class A operations (writes) and 10 million Class B operations (reads) a month. Egress is free [C18].
    - 48 passes of about 260 files is about 375,000 writes a month, inside the free tier.
    - The docs do not say R2 serves `index.html` for `/` or for a folder path [C19]. Assume it does not without a Worker in front; this is **unverified**.
    - Cloudflare caches R2 objects only by file type unless a rule says otherwise [C19].
- **Exposed on the Pi:**
  - Nothing inbound.
  - An API token with write access, which can replace the public site. Whether it can be limited to one Worker is **unverified**.
  - #32 must choose the container that holds it. Today the collector already holds the TaoStats key and is out of `ops`'s reach. A new `publisher` container is the other choice.
- **Wifi drop:** the last upload stays up. A pass that fails to upload is retried on the next pass.
- **TLS and DNS:**
  - A Worker custom domain can be the apex. Cloudflare creates the DNS record and the certificate [C20].
  - It cannot be created on a hostname that already has a CNAME [C20]. Delete `www`'s Vercel CNAME first.
  - R2 custom domains need the zone in the same account [C19].
- **Previews:**
  - The Pi writes the per-subnet HTML and images each pass and uploads them with the data.
  - Or a Worker draws each image per request. Each one then counts against the 100,000 requests a day, with 10 ms of CPU per request on Free [C13]. Whether 10 ms is enough to draw a card is **unverified**.
- **Cutover:** test on the `workers.dev` name, then add the custom domains.

### 4. Push each pass to GitHub Pages

- **Cost:** $0 for a public repo.
- **Limits:**
  - Site at most 1 GB. Deploys time out after 10 minutes [G1].
  - Soft limits of 100 GB a month of bandwidth and 10 builds an hour. The build limit does not apply to a custom Actions workflow [G1]. 48 passes a day is 2 an hour.
  - Over-quota sites may stop being served, and requests may get a `429` [G1].
- **Terms:** Pages "is not intended for or allowed to be used as a free web-hosting service to run your online business" [G1].
- **Exposed on the Pi:**
  - Nothing inbound.
  - A GitHub token that can push. #17's rulesets let only the owner update `main`, so pushing to this repo means an owner-level token on the Pi.
  - A separate site repo avoids that: a fine-grained token limited to that repo, with one force-pushed commit per pass. Committing a 2.4 MB JSON 48 times a day to the main repo would bloat it.
- **Wifi drop:** the last deploy stays up.
- **TLS and DNS:**
  - Apex A records `185.199.108.153` to `185.199.111.153`, or an ALIAS. `www` is a CNAME to `<owner>.github.io` [G2].
  - Verify the domain first [G2].
  - "Enforce HTTPS" can take up to 24 hours to become available [G2]. Because `.dev` has no HTTP fallback, visitors could see certificate errors in that window. Putting Cloudflare's proxy in front avoids this; that set-up is **unverified**.
- **Cache:** `pages.github.com` answered `cache-control: max-age=600` on 2026-12-23. No way to set custom headers was found, so JSON can be up to 10 minutes old in browsers.
- **Previews:** static files pushed with the data.
- **Cutover:** DNS records at Cloudflare.

### 5. Push each pass to Vercel (the current host)

- **Cost:** $0 on Hobby. Hobby is for "personal or non-commercial use" only, and Vercel may remove Hobby deployments "with or without notice" [V3].
- **Limits:**
  - 100 deployments a day [V1][V2]. 48 passes leave room for 52 code deploys or reruns.
  - 100 GB of Fast Data Transfer and 1 million CDN requests a month [V2].
  - CLI deploys: 15,000 files and 100 MB of source on Hobby [V1].
  - A Hobby team over its limits is paused. It "doesn't resume on its own" after the 30-day wait [V4].
- **Exposed on the Pi:** nothing inbound. A Vercel token that can deploy.
- **Wifi drop:** the last deploy stays up.
- **TLS and DNS:** already pointed. No DNS change.
- **Previews:** static files, or Vercel functions within 1 million invocations a month [V2].
- **Cutover:** the smallest of all. Deploy the new build to the same project, or move the domains to a new project. The Atlas Supabase publisher still has to stop.

### 6. A small VPS

- **Cost:**
  - Hetzner CPX02, 1 vCPU, 1 GB RAM, 20 GB NVMe and 20 TB of traffic in the EU, IPv4 included: €5.49 a month in HEL1, €6.49 in FSN1 or NBG1 [H1]. On 2026-12-23 every Create button on that page said "This product is currently unavailable." The Cost-Optimized line was also "Currently not available" [H2].
  - DigitalOcean Basic, 1 vCPU, 512 MiB, 10 GiB and 500 GiB of outbound transfer: $4.00 a month [DO1].
- **Limits:** the server's own transfer allowance. Hetzner charges €1.00 per TB over the allowance in the EU and US [H1].
- **Exposed on the Pi:**
  - Nothing inbound.
  - An SSH key that can write to the VPS's web folder, ideally limited to one folder.
  - The VPS itself is public. Its OS, web server and SSH need patching. That is a second host to keep, outside the boundary #12 set.
- **Wifi drop:** the last upload stays up.
- **TLS and DNS:** A or AAAA records at Cloudflare. TLS from ACME on the VPS, or Cloudflare's proxy in front.
- **Previews:** static files pushed with the data. The VPS could also draw images, at the cost of more code on it.
- **Cutover:** DNS records at Cloudflare.

## Cutover from the current site

These apply to any option:

1. Test the new site on a staging hostname first (`*.workers.dev`, `*.pages.dev`, a `*.github.io` path, or a new subdomain).
2. Delete the `www` CNAME before adding a Worker custom domain on it [C20].
3. The apex sends a `308`, which is permanent, so browsers may have cached it. The new host must answer on `www`, at least as a redirect to the canonical name.
4. Keep HTTPS on every subdomain. `www` sends HSTS with `includeSubDomains` for two years, and `.dev` is preloaded [D1].
5. Redirect the old Atlas paths (`/screener`, `/network`, `/mining`, `/fleet`, `/upgrades`, `/logos/...`). Otherwise links already posted on X will 404.
6. Expect old cards on X to show the Atlas preview for up to about seven days [X2].
7. Afterwards, remove the domains from the Vercel project and stop Atlas's hourly Supabase publisher. The map says retiring Atlas is the owner's job after go-live.

## Comparison

| | Money (2026-12-23) | Inbound on the Pi | New secret on the Pi | Wifi drop | Serves subnt.dev | Commercial-use terms | Main conflict with decided work |
|---|---|---|---|---|---|---|---|
| Tailscale Funnel | $0; $8/user/mo paid | Public HTTPS on `edge`, via relay | None | Down | No, `ts.net` only | Free plan non-commercial | Public listener on Grokbot's node; tailnet certificates |
| Cloudflare Tunnel | $0 | None; outbound tunnel to a local server | Tunnel token | Down (1033) | Yes | None found | No path to `edge:8080`; needs a new container |
| Cloudflare Workers Static Assets | $0; $5/mo paid | None | Cloudflare API token | Last upload stays | Yes | None found | Publish credential (ADR 0006, #12) |
| Cloudflare Pages | $0 | None | Cloudflare API token | Last upload stays | Yes | None found | As above; 500 builds/mo may not cover 1,440 uploads (unverified) |
| Cloudflare R2 | $0 within free tier | None | R2 token | Last upload stays | Yes | None found | As above; no `index.html` without a Worker (unverified) |
| GitHub Pages | $0 | None | GitHub token | Last deploy stays | Yes | Not for an online business | Token vs #17 rulesets; 10-minute cache |
| Vercel Hobby | $0 | None | Vercel token | Last deploy stays | Yes, already | Personal or non-commercial only | 100 deploys/day ceiling; pause does not lift itself |
| Small VPS | €5.49 to €6.49/mo Hetzner (Create unavailable); $4/mo DO | None | SSH key | Last upload stays | Yes | None found | A second public host to patch |

## Questions for #32

1. Must the page stay up, marked stale, when the Pi's wifi drops? If yes, Funnel and Tunnel are out unless a cache in front is proven.
2. Will subnt.dev stay non-commercial? Ads, sponsorship, a paid tier or referral links would rule out the Tailscale Personal plan, Vercel Hobby and GitHub Pages.
3. Which container holds the publish credential, and how is it kept from `ops`? Does ADR 0006 ("no deploy secret") or #12 ("no platform secret" in `edge`) need a new note?
4. Which host and product? If Cloudflare: Workers Static Assets, Pages or R2?
5. Do per-subnet preview cards ship in v1? If so:
   - What is the URL scheme?
   - What does a card show, and what does it show when the data is stale?
   - Are images drawn on the Pi, by which library and in which container, or by a Worker?
   - How are image URLs versioned?
6. Is the canonical name the apex or `www`?
7. Where does each old Atlas path redirect? When do the Vercel project and the Supabase publisher stop?
8. What cache policy does the JSON get on the public host, and how does the page show the data's age?
9. Does the tailnet copy on `edge:8080` stay for the owner and Grokbot, or does the public site replace it?
10. Are rate limits, a WAF rule or a spending cap needed against abuse? Should a failed publish feed the alerting fog item?
11. What must the public page never show? The JSON goes out whole, so anything in it is public.

## Not verified

- That X's crawler does not run JavaScript. It is in the brief but not in the X pages that could be retrieved. X's card docs now redirect to a general page, so [X1] to [X3] are archived copies.
- Whether Cloudflare serves a stale cached copy while a tunnel is down (1033 or 530).
- Whether Funnel runs under userspace tailscaled, and its bandwidth cap.
- Port 7844 for `cloudflared`, and whether the `nft` guard blocks a Docker bridge between two containers.
- Whether a Pages Direct Upload counts toward 500 builds a month.
- Whether any Cloudflare deploy API rate limit binds at 48 deploys a day.
- Whether a Cloudflare API token can be limited to one Worker.
- Whether R2 serves `index.html` for `/` or a folder path.
- Whether 10 ms of Worker CPU on Free can draw a card image.
- Whether GitHub Pages accepts custom headers.
- When Hetzner's servers will be available again.

## Sources

All read 2026-12-23. Dates are the page's own modified date where it shows one.

- [T1] Tailscale, Funnel. https://tailscale.com/kb/1223/funnel (last validated 2026-01-20)
- [T2] Tailscale, Pricing. https://tailscale.com/pricing
- [T3] Tailscale, Funnel examples. https://tailscale.com/kb/1247/funnel-serve-use-cases
- [C1] Cloudflare One, Account limits. https://developers.cloudflare.com/cloudflare-one/account-limits/
- [C2] Cloudflare, Zero Trust plans. https://www.cloudflare.com/plans/zero-trust-services/
- [C3] Cloudflare Tunnel. https://developers.cloudflare.com/tunnel/ (2026-11-18)
- [C4] Cloudflare Tunnel, Common errors. https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/troubleshoot-tunnels/common-errors/ (2026-10-12)
- [C6] Cloudflare Cache, Cache-Control. https://developers.cloudflare.com/cache/concepts/cache-control/ (2026-06-30)
- [C7] Cloudflare Cache, Default cache behavior. https://developers.cloudflare.com/cache/concepts/default-cache-behavior/
- [C8] Cloudflare Cache, Always Online. https://developers.cloudflare.com/cache/how-to/always-online/ (2026-10-15)
- [C9] Cloudflare Tunnel connectors. https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/ (2026-11-18)
- [C10] Cloudflare, Developer platform plans. https://www.cloudflare.com/plans/developer-platform/
- [C11] Workers Static Assets, Billing and limitations. https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ (2026-11-12)
- [C12] Pages, Direct Upload. https://developers.cloudflare.com/pages/get-started/direct-upload/ (2026-11-30)
- [C13] Workers, Limits. https://developers.cloudflare.com/workers/platform/limits/ (2026-12-22)
- [C14] Workers Static Assets, Direct Upload. https://developers.cloudflare.com/workers/static-assets/direct-upload/ (2026-12-22)
- [C15] Workers Static Assets. https://developers.cloudflare.com/workers/static-assets/ (2026-11-30)
- [C16] Pages, Limits. https://developers.cloudflare.com/pages/platform/limits/ (2026-11-28)
- [C17] Pages Functions, Pricing. https://developers.cloudflare.com/pages/functions/pricing/ (2026-12-03)
- [C18] R2, Pricing. https://developers.cloudflare.com/r2/pricing/ (2026-12-15)
- [C19] R2, Public buckets. https://developers.cloudflare.com/r2/buckets/public-buckets/ (2026-12-19)
- [C20] Workers, Custom Domains. https://developers.cloudflare.com/workers/configuration/routing/custom-domains/ (2026-12-22)
- [G1] GitHub Docs, GitHub Pages limits. https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- [G2] GitHub Docs, Managing a custom domain. https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site
- [V1] Vercel, Limits. https://vercel.com/docs/limits (2026-12-10)
- [V2] Vercel, Hobby plan. https://vercel.com/docs/plans/hobby (2026-11-12)
- [V3] Vercel, Terms of Service, section 4. https://vercel.com/legal/terms
- [V4] Vercel, Fair use guidelines. https://vercel.com/docs/limits/fair-use-guidelines (2026-12-15)
- [H1] Hetzner, Regular Performance cloud servers. https://www.hetzner.com/cloud/regular-performance/
- [H2] Hetzner, Cloud. https://www.hetzner.com/cloud/
- [DO1] DigitalOcean, Droplet pricing. https://www.digitalocean.com/pricing/droplets
- [X1] X Developers, Cards markup, archived 2026-02-01. https://web.archive.org/web/20260201012312/https://developer.x.com/en/docs/x-for-websites/cards/overview/markup
- [X2] X Developers, Troubleshooting Cards, archived 2026-01-24. https://web.archive.org/web/20260124210156/https://developer.x.com/en/docs/x-for-websites/cards/guides/troubleshooting-cards
- [X3] X Developers, Summary card with large image, archived 2026-02-04. https://web.archive.org/web/20260204074639/https://developer.x.com/en/docs/x-for-websites/cards/overview/summary-card-with-large-image
- [O1] The Open Graph protocol. https://ogp.me/
- [D1] Google Registry, .dev. https://www.registry.google/domains/dev/
- Repo: issues #12, #13, #17, #31, #32, map #1; ADR 0002, 0006; `prototype/screener:web/public/prototype-pass.json`.
- Atlas: `vanlabs-dev/atlas` `README.md`, `docs/decisions.md`, `web/vercel.json`, `web/src/app/`.
