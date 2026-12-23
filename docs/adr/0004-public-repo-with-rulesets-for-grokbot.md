# The repo is public so rulesets can keep Grokbot off `main`

On a personal account's private repo, every collaborator can push and merge, and branch rules need GitHub Pro. The repo is public instead, which makes rulesets free. Grokbot works under its own GitHub machine account as a write collaborator. A ruleset lets only the owner update `main`, so Grokbot cannot merge even when checks pass. A second ruleset lets only the owner create, update or delete any other branch or any tag, leaving Grokbot only `grokbot/**`. The repo holds no secrets, because any workflow Grokbot pushes to its own branch could read them. A test from Grokbot's account must show that it cannot merge, push to `main`, push a tag or release, before it gets access.

## Considered Options

- GitHub Pro on the private repo: rejected by the owner. It costs a monthly fee and gives the same rules.
- Free organization, Grokbot with the Read role working from a fork: rejected. It adds an org to run, and private forks with fork PR checks on the free plan were not confirmed.
- Public repo, Grokbot working from a fork with no write access: rejected by the owner in favour of a write collaborator held by rulesets.

## Consequences

- Code, issues, this map and the research branches are public. Strangers' issue and PR text is hostile input: Grokbot takes work only from issues where the owner applied `ready-for-agent`, and acts only on the owner's comments.
- A stranger's fork PR gets no checks. See ADR 0008.
- A workflow on Grokbot's branch could also post a passing check on any commit, so checks run from `main` and Grokbot triggers no workflows. See ADR 0008.
- No licence in v1: all rights stay reserved.
