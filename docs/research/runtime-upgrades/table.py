"""Join mainnet boundaries with GitHub release times. Prints a markdown table."""
import json, os, datetime as dt
HERE = os.path.dirname(os.path.abspath(__file__))
rel = {r["tagName"]: r for r in json.load(open(os.path.join(HERE, "releases.json")))}
rows = json.load(open(os.path.join(HERE, "boundary_details.json")))
f = lambda s: dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
def fmt(td):
    s = int(td.total_seconds()); sign = "-" if s < 0 else ""; s = abs(s)
    d, r = divmod(s, 86400); h, r = divmod(r, 3600); m = r // 60
    return f"{sign}{d}d {h}h{m:02d}" if d else f"{sign}{h}h{m:02d}"
print("| Spec | First block | Live UTC | Release published UTC | Lead |")
print("|---|---|---|---|---|")
for x in rows:
    live = dt.datetime.strptime(x["utc"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=dt.UTC)
    r = rel.get(f"v{x['spec']}")
    pub = f(r["publishedAt"]) if r else None
    print(f"| {x['spec']} | {x['block']:,} | {x['utc'][:16]} | {pub.strftime('%Y-%m-%d %H:%M') if pub else 'none'} | {fmt(live - pub) if pub else ''} |")
