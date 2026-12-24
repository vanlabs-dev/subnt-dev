# The host builds and deploys from `main`, not from CI images

A host systemd timer fetches `main` every 5 minutes. When it moves and the required checks of that commit passed (ADR 0008), the host builds both images from it and swaps them in. The `collector` image is tagged with its SHA. The `edge` image is tagged with the last commit that changed its files, so other commits leave open `ops` sessions alone. The owner's merge is the only yes, and the `main` ruleset is the trust anchor. A CI-built image would need a registry the host trusts, but Grokbot is a write collaborator: a workflow on its own branch can give its token `packages: write` and publish to the repo's GHCR package, because on a personal account the default token setting is not a ceiling. Building on the host needs no registry, no deploy secret and no path into the Pi. Every SDK dependency ships an arm64 Linux wheel, so nothing compiles.

## Considered Options

- CI builds and pushes to GHCR, the host pulls: rejected. Safe only if the host checks a build attestation tied to `refs/heads/main`, which adds a verifier for no gain.
- Deploy only on tags the owner creates: rejected. The merge is already the owner's yes.

## Consequences

- Grokbot cannot start a deploy. It sees each one in `data/logs/`.
- A change under `host/` (the `nft` unit, the timer, the deploy script) is never applied by the timer. The owner installs it by hand, so a firewall or root-run change never applies automatically.
