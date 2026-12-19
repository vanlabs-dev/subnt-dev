# Python with pinned dependencies, chain reads through the Bittensor SDK

Atlas allowed only the Python standard library, so it maintained about 975 lines of its own SCALE decoding. The runtime changed 13 times in about 32 days. subnt-dev runs in containers, where pinned dependencies ship with the image, so the rule no longer pays for itself. Server-side code is Python 3.12 or later. Chain reads go through the official Bittensor 11 SDK, whose storage, runtime API and constants layer is generated from chain metadata. Every dependency is pinned with `uv` and must earn its place. No wallet is configured.

## Considered Options

- Standard library only, as in Atlas: rejected, because the hand-rolled codec breaks on runtime upgrades.
- `async-substrate-interface`: archived in July 2026, and replaced by the SDK's own transport.
- TypeScript with `polkadot-api`: rejected, because it leaves Bittensor's main language and the derived formulas.
