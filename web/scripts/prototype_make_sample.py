# PROTOTYPE, throwaway (issue #15). Writes a synthetic pass: python3 scripts/prototype_make_sample.py public/prototype-pass.sample.json
# Synthetic stand-in pass, same shape as prototype-pass.json, until the real capture lands.
import json, random, math, sys
from datetime import datetime, timedelta, timezone
random.seed(7)
now = datetime(2026, 12, 22, 2, 0, tzinfo=timezone.utc)
names = ["Apex","Omron","Templar","Kaito","Dojo","Chutes","Nineteen","Gradients","Hippius","Ridges","Score","Targon","Bitmind","Proprietary","Zeus","Sturdy","Datura","Nova","Iota","Synth","Vision","Taoshi","Compute","Lium","Affine","Babelbit","Celium","Desearch","Gaia","Hone"]
cols_keys = ["poolTao","price","ch7","ch30","vsMed7","dd90","flow7","flow30","flowRank","rev30","sellSupplyPct","chainBuysPct","gateMult","pruneRank","liqRatio","lockedPct","unlock30Pct","shortCapUsedPct","longCapUsedPct","openShortsPct"]
flags_all = ["ownerShareHigh","gammaDiverted","emissionBurnHigh","emissionOff","registrationOff","transfersOff","nullConsensus","newSubnet","contested"]
subs=[]; ch7s=[]
for i in range(1,140):
    pool = math.exp(random.uniform(math.log(800), math.log(250000)))
    price = math.exp(random.uniform(math.log(0.002), math.log(0.6)))
    ch7 = random.gauss(-1, 12); ch7s.append(ch7)
    age = random.randint(2, 900)
    daily=[]; p=price*random.uniform(0.6,1.5); pt=pool*random.uniform(0.7,1.3)
    for d in range(90):
        p*=math.exp(random.gauss(0,0.04)); pt*=math.exp(random.gauss(0,0.02))
        daily.append({"t":(now-timedelta(days=89-d)).isoformat().replace("+00:00","Z"),"price":p,"poolTao":pt})
    hourly=[]; p2=daily[-8]["price"]
    for h in range(168):
        p2*=math.exp(random.gauss(0,0.01)); hourly.append({"t":(now-timedelta(hours=167-h)).isoformat().replace("+00:00","Z"),"price":p2,"poolTao":pool})
    hi=max(x["price"] for x in daily)
    c={"poolTao":pool,"price":price,"ch7":ch7,"ch30":random.gauss(-3,25),"vsMed7":0,"dd90":max(0,(1-price/hi)*100),
       "flow7":None,"flow30":None,"flowRank":0,"rev30":random.choice([0,0,0,random.uniform(1,900)]),
       "sellSupplyPct":random.uniform(0.2,6),"chainBuysPct":random.uniform(0,2),"gateMult":random.choice([1,1,1,random.uniform(0,1)]),
       "pruneRank":None,"liqRatio":random.uniform(0.6,1.3),"lockedPct":random.uniform(0,60),"unlock30Pct":random.uniform(0,4),
       "shortCapUsedPct":random.choice([0,0,random.uniform(0,100)]),"longCapUsedPct":random.choice([0,0,0,random.uniform(0,40)]),"openShortsPct":random.choice([0,0,random.uniform(0,3)])}
    immune = age < 60
    fl=[f for f in flags_all if random.random()<0.06]
    if age<14 and "newSubnet" not in fl: fl.append("newSubnet")
    nm = random.choice(names)+("" if random.random()<0.6 else " "+random.choice(["AI","Labs","Network","Protocol"]))
    subs.append({"netuid":i,"name":nm,"symbol":None,"registeredAt":9800000-age*7200,"ageDays":age,"immune":immune,"c":c,"flags":fl,
      "depth":{"buyTao":pool*0.0025,"sellTao":pool*0.0025},
      "shares":{"owner":0.18,"validator":0.41,"miner":0.41,"burn":0,"recycle":0,"gamma":0,"minerBurned":random.choice([0,0,0.3,0.9])},
      "history":{"daily":daily,"hourly":hourly}})
med=sorted(ch7s)[len(ch7s)//2]
order=sorted(subs,key=lambda s:-s["c"]["poolTao"]/ (1+random.random()))
for r,s in enumerate(order): s["c"]["flowRank"]=r+1
nonimm=sorted([s for s in subs if not s["immune"]],key=lambda s:s["c"]["poolTao"])
for r,s in enumerate(nonimm): s["c"]["pruneRank"]=r+1
out=[]
for s in subs:
    s["c"]["vsMed7"]=s["c"]["ch7"]-med
    cols={k:{"v":s["c"][k],"s":"ok" if s["c"][k] is not None else "blank"} for k in cols_keys}
    for k in ("flow7","flow30"): cols[k]["note"]="window opens 2026-12-22 18:00 UTC" if k=="flow7" else "window opens 2027-01-14"
    if s["immune"]: cols["pruneRank"]={"v":None,"s":"blank","note":"immune"}
    cols["immune"]=s["immune"]
    c=s["c"]
    prev={"flowRank":max(1,c["flowRank"]+random.choice([0,0,0,-5,5,-25,30])),"gateMult":min(1,c["gateMult"]+random.choice([0,0,0,0.15])),
          "openShortsPct":max(0,c["openShortsPct"]-random.choice([0,0,0,1.4])),"pruneRank":c["pruneRank"],"price":c["price"]/(1+random.gauss(0,0.04)),
          "flags":[f for f in s["flags"] if random.random()<0.85]}
    out.append({"prev24h":prev,"netuid":s["netuid"],"name":s["name"],"symbol":s["symbol"],"registeredAt":s["registeredAt"],"ageDays":s["ageDays"],"cols":cols,"flags":s["flags"],"depth":s["depth"],"shares":s["shares"],"history":s["history"]})
inj=[]
def put(n,k,st,note):
    out[n]["cols"][k].update({"s":st,"note":note,"injected":True}); inj.append(f"netuid {out[n]['netuid']} {k}: {st}")
put(3,"ch7","stale","last good pass 3h ago"); put(11,"poolTao","mismatch","TaoStats differs by 2.1% at the same block")
put(20,"gateMult","unreviewed","source changed at spec 600; reviewed spec 599"); put(31,"flowRank","unreviewed","source changed at spec 600; reviewed spec 599")
put(45,"ch30","break","window crosses spec 600 (flow rank meaning change)"); put(60,"liqRatio","mismatch","TaoStats differs by 4.0%")
put(72,"rev30","stale","TaoStats revenue 26h old; chain backup not complete")
json.dump({"block":9772000,"time":now.isoformat().replace("+00:00","Z"),"spec":600,"reviewedSpec":599,
 "strip":{"subnetCount":139,"subnetLimit":160,"flowGateOn":False,"priceGateOn":True,"median7dPct":{"v":med,"s":"ok"},"taoUsd":{"v":164.2,"s":"ok"},
  "shortCapBps":1000,"longCapBps":100,"shortingOn":True,"plainLongsOn":False,"buyLongsOn":True,"unreviewedCount":2},
 "subnets":out,
 "changes":[{"netuid":None,"kind":"parameterChanged","detail":"Short lending cap (2026-12-17)","old":"500 bps","new":"1000 bps"},
  {"netuid":out[5]["netuid"],"kind":"flagSet","detail":"Emission burn high"},{"netuid":out[9]["netuid"],"kind":"ownerShareRose","detail":"Owner share","old":"18%","new":"25%"},
  {"netuid":out[14]["netuid"],"kind":"renamed","detail":"Renamed","old":"Old Name","new":out[14]["name"]},{"netuid":out[22]["netuid"],"kind":"flagCleared","detail":"Transfers off"},
  {"netuid":out[130]["netuid"],"kind":"registered","detail":"New subnet registered"}],
 "injected":inj}, open(sys.argv[1],"w"))
