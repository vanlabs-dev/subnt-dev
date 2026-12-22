# Upgrades are caught by a tag diff and a reviewed spec, not an unattended LLM job

The runtime upgraded 15 times in 32 days. A shape change hit 5 of those upgrades, and a meaning change with no shape change hit 7, so a metadata check alone misses most of what matters. On each new spec, first seen on testnet, two scripts run with no LLM: a shape check against a committed fingerprint of every chain read, and a diff of the Subtensor tags over a committed map from source paths to figures. Figures whose inputs changed shape go blank. Figures whose source changed show as `unreviewed`. Only a PR the owner merges raises the one `reviewed_spec` and clears them. Grokbot writes that PR, with a fixture at the new spec for each flagged figure and a verdict that cites source lines. Formulas are versioned by spec, so a backfilled pass uses the formula that was valid at its block.

## Considered Options

- Atlas's unattended job, in which `claude -p` rewrites the corpus and pushes to `main`: rejected. It wrote only chat prose, missed specs 502, 508 and 509, once described unshipped mechanics as live, and its upgrade and grounding code took 5,621 lines. It also breaks the rule that only the owner merges.
- A shape check alone: rejected, because it misses meaning changes such as the flow rank at spec 600.
- Blank every figure until review: rejected. At this upgrade rate the screener would be blank half the time.
- One current formula for all of history: rejected, because history would jump wherever a meaning changed.

## Consequences

- When a Subtensor tag is written after go-live, as for 502 and 507, every figure stays `unreviewed` until the tag exists.
- Every chain read goes through one registry. A test fails on a read that is not declared, so the fingerprint and the path map stay complete.
