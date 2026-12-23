# PR checks run from `main`, and Grokbot cannot trigger workflows

Grokbot can push any workflow file to its own `grokbot/**` branches. A branch workflow can raise its token and post a passing result on any commit, even another PR's head. Pinning a required check to the GitHub Actions app does not stop that, and push rulesets are not available on a public repo owned by a personal account. So every check runs in one workflow, `checks.yml`, on `pull_request_target`, which always takes its definition from `main`. It checks out the PR's code with a read-only token, no credentials kept, no Actions cache and no secrets, and it skips fork PRs. One Actions event policy allows `pull_request_target` for that file only. A second policy covers every other workflow and lets only the owner trigger them, so Grokbot's branch workflows never run. The required checks are pinned to GitHub Actions, and the owner bypasses only through a PR.

## Considered Options

- Checks on `pull_request` from the PR's own workflow file: rejected. Grokbot controls that file, so a green check proves nothing.
- Grokbot working from a fork: kept as the fallback only if a branch workflow still runs. It reopens ADR 0004.
- Accepting the gap and checking each run link by hand: the fallback if the actor policy does not block Grokbot. Grokbot still cannot merge.

## Consequences

- GitHub's docs do not say which actor the actor policy matches. The gate test from Grokbot's account must show that a workflow on `grokbot/test` does not run, that its PR still gets `checks.yml`, and that a status from its own token does not satisfy a required check.
- A stranger's fork PR gets no checks. The owner reads it and merges by bypass, or redoes it on an own branch.
- A PR that edits `checks.yml` still runs `main`'s copy. The edit takes effect only after the owner merges it.
- No Actions cache anywhere: PR code would run in `main`'s cache scope.
- Pushes to `main` run the same checks through `main.yml`, which calls `checks.yml`. The event policy on `checks.yml` can then stay at `pull_request_target` only, and the owner-only policy covers `main.yml`. GitHub's docs do not say how the event policy treats a called workflow, so confirm it in Evaluate mode first.
