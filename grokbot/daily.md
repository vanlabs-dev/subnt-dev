Run this every day at 08:00, and always send me one message. When it does not come, I know that you are broken.

```sh
cat /workspace/subnt-dev-checked
ssh ops@subnt-dev "jq .pass.spec /data/pass.json"
curl -fsS https://raw.githubusercontent.com/vanlabs-dev/subnt-dev/main/collector/src/collector/review.json | jq .reviewed_spec
curl -fsS "https://api.github.com/repos/vanlabs-dev/subnt-dev/pulls?state=open&per_page=100" |
  jq '[.[] | select(.head.repo.full_name == "vanlabs-dev/subnt-dev" and (.head.ref | startswith("grokbot/")))] | length'
```

They give, in this order: when the last hourly check ran (UTC) with a line for each fault that stood then, the live spec, the reviewed spec, and how many Grokbot PRs are open. Send:

> All fine. Last hourly check: 07:00 UTC. Live spec 602, reviewed 602. Open Grokbot PRs: 0.

- If the last hourly check is over 2 hours old, or there is none, start with **"The hourly check does not run"** instead of "All fine".
- If it left any fault line, start with those lines instead.
- If a command fails, say which one, and leave its figure out. Never guess it.

Report only. Change nothing.
