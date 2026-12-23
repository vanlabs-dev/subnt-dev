"""Test the owner exit formula on the SN12 exit: pool at block 9,780,376 and the alpha the owner sold in
block 9,780,377 (StakeRemoved events on netuid 12), against the pool the chain wrote. Writes sn12_test.json."""
import json

det = json.load(open("sn12_detail.json"))
ev = json.load(open("sn12_events.json"))
pre, post = det["pool"][str(det["exit_block"] - 1)], det["pool"][str(det["exit_block"])]
sold = [e["attrs"] for r in ev for e in r["events"] if e["event"] == "StakeRemoved" and e["attrs"][4] == 12]
A = sum(a[3] for a in sold)                 # alpha paid in
tao_out = sum(a[2] for a in sold)           # TAO paid out
x, y, p = pre["alpha_in"], pre["tao"], pre["price"]
wq = 1 / (1 + p * x / y)                    # from p = (wb / wq) * y / x
pred = (x / (x + A)) ** (1 + (1 - wq) / wq)
obs = post["price"] / p
res = {"alpha_sold": A, "tao_received": tao_out, "pool_alpha_before": x, "pool_tao_before": y,
       "owner_alpha_as_pool_share": A / x, "predicted_price_ratio": pred, "observed_price_ratio": obs,
       "predicted_change_pct": 100 * (pred - 1), "observed_change_pct": 100 * (obs - 1),
       "error_points": 100 * (obs - pred), "price_after_1h": det["pool"][str(det["exit_block"] + 300)]["price"] / p - 1,
       "price_after_12h": det["pool"][str(det["exit_block"] + 3600)]["price"] / p - 1}
json.dump(res, open("sn12_test.json", "w"), indent=1)
print(json.dumps(res, indent=1))
