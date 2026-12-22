// PROTOTYPE, throwaway (issue #15). Variant C, "Decision lanes": Shortlist, then Buy / Exit / Avoid
// lanes built from named presets, then the full table. Subnet view is a centered sheet.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColKey, FlagKey, Pass, Subnet } from '../types';
import { COLUMNS, FLAGS, GROUPS } from '../columns';
import './VariantC.css';
import { FigCell, Sparkline, useTip } from './VariantCParts';
import { ChangeItem, StarIcon, SubnetView } from './VariantCSubnet';
import {
  FILTER_COLS, LANE_TIEBREAK, ago, applyRules, colOf, critText, critUnit, isMarked,
  parseUrl, rulesToString, runLanes, toSearch, type Lane, type LaneId, type SortKey, type Tab, type UrlState,
} from './VariantCModel';

const SL_KEY = 'proto-c-shortlist';
const LANE_IDS: LaneId[] = ['buy', 'exit', 'avoid'];

function readShortlist(): number[] {
  try { return JSON.parse(localStorage.getItem(SL_KEY) ?? '[]'); } catch { return []; }
}

function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

export function VariantC({ pass }: { pass: Pass }) {
  const [st, setSt] = useState<UrlState>(() => parseUrl(location.search));
  const [shortlist, setShortlist] = useState<number[]>(() => {
    // ?sl=1,4,12 imports a shared Shortlist link into this browser
    const fromUrl = (new URLSearchParams(location.search).get('sl') ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n >= 0);
    const merged = [...new Set([...readShortlist(), ...fromUrl])];
    if (fromUrl.length) localStorage.setItem(SL_KEY, JSON.stringify(merged));
    return merged;
  });
  const [focusIdx, setFocusIdx] = useState(-1);
  const [editing, setEditing] = useState<LaneId | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const { onTip, tipNode } = useTip();
  const pushed = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLElement>(null);
  const rowRefs = useRef(new Map<number, HTMLTableRowElement>());

  // URL: replaceState for everything except opening the Subnet view (pushState)
  useEffect(() => {
    const p = new URLSearchParams(location.search); p.delete('sl');
    const next = toSearch(st, p.toString());
    if (next !== location.search) history.replaceState(null, '', `${location.pathname}${next}`);
  }, [st]);
  useEffect(() => {
    const onPop = () => { pushed.current = false; setSt(parseUrl(location.search)); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => { localStorage.setItem(SL_KEY, JSON.stringify(shortlist)); }, [shortlist]);

  const patch = useCallback((p: Partial<UrlState>) => setSt((s) => ({ ...s, ...p })), []);
  const byId = useMemo(() => new Map(pass.subnets.map((s) => [s.netuid, s])), [pass]);
  const lanes = useMemo(() => applyRules(st.r), [st.r]);
  const laneRes = useMemo(() => runLanes(pass.subnets, lanes), [pass, lanes]);
  const laneSets = useMemo(() => Object.fromEntries(LANE_IDS.map((id) => [id, new Set(laneRes[id].rows.map((r) => r.s.netuid))])) as Record<LaneId, Set<number>>, [laneRes]);

  const rows = useMemo(() => {
    const q = st.q.trim().toLowerCase();
    const out = pass.subnets.filter((s) => {
      if (q && !(s.name.toLowerCase().includes(q) || String(s.netuid) === q.replace(/^sn/, '') || (s.symbol ?? '').toLowerCase() === q)) return false;
      if (st.lane && !laneSets[st.lane].has(s.netuid)) return false;
      if (st.mk && !isMarked(s)) return false;
      if (st.star && !shortlist.includes(s.netuid)) return false;
      for (const f of st.fi) if (!s.flags.includes(f)) return false;
      for (const f of st.fx) if (s.flags.includes(f)) return false;
      for (const [k, r] of Object.entries(st.rng) as [ColKey, [number | null, number | null]][]) {
        if (!r || (r[0] == null && r[1] == null)) continue;
        const v = s.cols[k].v;
        if (v == null) return false;
        if (r[0] != null && v < r[0]) return false;
        if (r[1] != null && v > r[1]) return false;
      }
      return true;
    });
    const dir = st.dir === 'asc' ? 1 : -1;
    const val = (s: Subnet): number | string | null => {
      if (st.sort === 'netuid') return s.netuid;
      if (st.sort === 'name') return s.name.toLowerCase();
      if (st.sort === 'pruneRank' && s.cols.immune) return null;
      return s.cols[st.sort].v;
    };
    return out.sort((a, b) => {
      const va = val(a); const vb = val(b);
      if (va == null && vb == null) return a.netuid - b.netuid;
      if (va == null) return 1; // blanks always last
      if (vb == null) return -1;
      return (va < vb ? -1 : va > vb ? 1 : 0) * dir || a.netuid - b.netuid;
    });
  }, [pass, st, laneSets, shortlist]);

  const toggleStar = (n: number) => setShortlist((l) => (l.includes(n) ? l.filter((x) => x !== n) : [...l, n]));

  const openSubnet = (n: number, tab: Tab = 'overview', extra: Partial<UrlState> = {}) => {
    opener.current = document.activeElement as HTMLElement | null;
    const next = { ...st, ...extra, sn: n, tab };
    const p = new URLSearchParams(location.search); p.delete('sl');
    history.pushState(null, '', `${location.pathname}${toSearch(next, p.toString())}`);
    pushed.current = true;
    setSt(next);
  };
  const closeSubnet = () => {
    const n = st.sn;
    if (pushed.current) history.back(); else patch({ sn: null, tab: 'overview' });
    pushed.current = false;
    requestAnimationFrame(() => {
      // Back from a Change list entry reopens the drawer; focus goes there
      const drawerEl = document.querySelector<HTMLElement>('.vc .vc-drawer');
      if (drawerEl) { drawerEl.focus(); return; }
      const el = opener.current?.isConnected ? opener.current : n != null ? rowRefs.current.get(n) : null;
      el?.focus({ preventScroll: false });
    });
  };

  // Keep the sheet mounted briefly so it can animate out.
  const [shown, setShown] = useState<number | null>(st.sn);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (st.sn != null) { setShown(st.sn); setClosing(false); return; }
    if (shown == null) return;
    setClosing(true);
    const t = window.setTimeout(() => { setShown(null); setClosing(false); }, 170);
    return () => window.clearTimeout(t);
  }, [st.sn]); // eslint-disable-line react-hooks/exhaustive-deps

  const [drawer, setDrawer] = useState(st.cl);
  const [drawerClosing, setDrawerClosing] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  useEffect(() => { if (drawer && !drawerClosing) drawerRef.current?.focus(); }, [drawer]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (st.cl) { setDrawer(true); setDrawerClosing(false); return; }
    if (!drawer) return;
    setDrawerClosing(true);
    const t = window.setTimeout(() => { setDrawer(false); setDrawerClosing(false); }, 200);
    return () => window.clearTimeout(t);
  }, [st.cl]); // eslint-disable-line react-hooks/exhaustive-deps

  const focusRow = (i: number) => {
    const s = rows[i]; if (!s) return;
    setFocusIdx(i);
    const el = rowRefs.current.get(s.netuid);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest' });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (st.sn != null) return; // the sheet handles its own keys
      if (e.key === 'Escape' && st.cl) { patch({ cl: false }); bellRef.current?.focus(); return; }
      if (e.key === 'Escape' && isTyping(e.target)) { (e.target as HTMLElement).blur(); return; }
      if (isTyping(e.target)) return;
      if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); return; }
      if (e.key === 'j') { e.preventDefault(); focusRow(Math.min(rows.length - 1, focusIdx + 1)); }
      else if (e.key === 'k') { e.preventDefault(); focusRow(Math.max(0, focusIdx - 1)); }
      else if (e.key === 'Enter') {
        const t = e.target as HTMLElement;
        if (t.tagName === 'TR' && t.dataset.netuid) { e.preventDefault(); openSubnet(Number(t.dataset.netuid)); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const setSort = (k: SortKey) => {
    const goodDown = k !== 'netuid' && k !== 'name' && colOf(k).good === 'down';
    if (st.sort === k) patch({ dir: st.dir === 'asc' ? 'desc' : 'asc' });
    else patch({ sort: k, dir: k === 'netuid' || k === 'name' || goodDown || k === 'pruneRank' ? 'asc' : 'desc' });
  };

  const showLane = (id: LaneId) => {
    patch({ lane: id });
    requestAnimationFrame(() => tableRef.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
  };

  const setLane = (i: number, l: Lane) => {
    const next = lanes.map((x, j) => (j === i ? l : x));
    patch({ r: rulesToString(next) });
  };

  const flagCycle = (f: FlagKey) => {
    if (st.fi.includes(f)) patch({ fi: st.fi.filter((x) => x !== f), fx: [...st.fx, f] });
    else if (st.fx.includes(f)) patch({ fx: st.fx.filter((x) => x !== f) });
    else patch({ fi: [...st.fi, f] });
  };
  const setRng = (k: ColKey, side: 0 | 1, raw: string) => {
    const cur = st.rng[k] ?? [null, null];
    const v = raw === '' || !Number.isFinite(Number(raw)) ? null : Number(raw);
    const next: [number | null, number | null] = side === 0 ? [v, cur[1]] : [cur[0], v];
    patch({ rng: { ...st.rng, [k]: next } });
  };
  const activeRng = Object.entries(st.rng).filter(([, r]) => r && (r[0] != null || r[1] != null)) as [ColKey, [number | null, number | null]][];
  const nFilters = activeRng.length + st.fi.length + st.fx.length + (st.mk ? 1 : 0) + (st.star ? 1 : 0) + (st.lane ? 1 : 0) + (st.q ? 1 : 0);

  const copyShortlist = async () => {
    const u = new URL(location.href); u.search = `?variant=C&sl=${shortlist.join(',')}`;
    try { await navigator.clipboard.writeText(u.toString()); } catch { /* clipboard blocked */ }
    setCopied(true); window.setTimeout(() => setCopied(false), 1400);
  };

  const strip = pass.strip;
  const shown_ = shown != null ? byId.get(shown) : undefined;
  const starredSubs = shortlist.map((n) => byId.get(n)).filter(Boolean) as Subnet[];

  return (
    <div className="vc">
      {/* The Strip */}
      <div className="vc-strip-wrap">
        <div className="vc-strip" role="region" aria-label="Strip">
          <span className="vc-brand"><b>subnt</b><span>.dev</span></span>
          <StripItem k="Pass" v={`#${pass.block.toLocaleString('en-US')}`} sub={ago(pass.time)} />
          <button className={`vc-strip-item vc-spec${st.mk ? ' on' : ''}`} onClick={() => { patch({ mk: !st.mk }); if (!st.mk) showLaneTable(); }} title="Show only subnets with a marked figure">
            <span className="vc-strip-k">Spec</span>
            <span className="vc-strip-v">{pass.spec}<small> reviewed {pass.reviewedSpec}</small></span>
            {strip.unreviewedCount > 0 && <span className="vc-unrev"><svg className="vc-mark vc-mark-unreviewed" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="2.7" /></svg>{strip.unreviewedCount} unreviewed</span>}
          </button>
          <StripItem k="Subnets" v={`${strip.subnetCount}`} sub={`of ${strip.subnetLimit}`} />
          <StripItem k="Gates" v={<><Dot on={strip.flowGateOn} />Flow <Dot on={strip.priceGateOn} />Price</>} />
          <StripItem k="Median 7d" v={<FigCell fig={strip.median7dPct} col={{ ...colOf('ch7'), label: 'Median 7d change' }} spec={pass.spec} reviewed={pass.reviewedSpec} onTip={onTip} />} />
          <StripItem k="TAO" v={strip.taoUsd.v == null ? '–' : `$${strip.taoUsd.v.toFixed(2)}`} />
          <StripItem k="Short cap" v={<><Dot on={strip.shortingOn} />{(strip.shortCapBps / 100).toFixed(1)}%</>} sub={strip.shortingOn ? 'on' : 'off'} />
          <StripItem k="Long cap" v={<><Dot on={strip.plainLongsOn || strip.buyLongsOn} />{(strip.longCapBps / 100).toFixed(1)}%</>} sub={`plain ${strip.plainLongsOn ? 'on' : 'off'} · buy ${strip.buyLongsOn ? 'on' : 'off'}`} />
        </div>
      </div>

      <header className="vc-head">
        <div className="vc-title">
          <h1>Screener</h1>
          <p>Where to buy alpha, when to exit, what to avoid. Lanes are presets; every rule is on the page.</p>
        </div>
        <div className="vc-tools">
          <label className="vc-search">
            <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14" /></svg>
            <input ref={searchRef} type="search" placeholder="Name or netuid" aria-label="Search by name or netuid" value={st.q}
              onChange={(e) => patch({ q: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') { const s = rows[0]; if (s) openSubnet(s.netuid); } }} />
            <kbd>/</kbd>
          </label>
          <button ref={bellRef} className={`vc-bell${st.cl ? ' on' : ''}`} onClick={() => patch({ cl: !st.cl })} aria-label={`Change list, ${pass.changes.length} changes`} aria-expanded={st.cl}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3zM6.5 14h3" /></svg>
            <span className="vc-badge">{pass.changes.length}</span>
          </button>
        </div>
      </header>

      {/* Shortlist */}
      <section className="vc-sl" aria-labelledby="vc-sl-h">
        <div className="vc-sec-head">
          <h2 id="vc-sl-h"><span className="vc-sl-icon"><StarIcon /></span>Shortlist <span className="vc-count">{starredSubs.length}</span></h2>
          {starredSubs.length > 0 && <button className="vc-link" onClick={copyShortlist}>{copied ? 'Link copied' : 'Copy as link'}</button>}
        </div>
        {starredSubs.length === 0 ? (
          <p className="vc-sl-empty">Star a subnet in a lane or the table to pin it here. Stored in this browser only; share it with “Copy as link”.</p>
        ) : (
          <div className="vc-sl-row">
            {starredSubs.map((s) => {
              const risk = s.flags.filter((f) => FLAGS[f].tone === 'risk');
              const ch = s.cols.ch7;
              return (
                <div key={s.netuid} className="vc-card">
                  <button className="vc-card-open" onClick={() => openSubnet(s.netuid)} aria-label={`Open ${s.name}, SN${s.netuid}`} />
                  <div className="vc-card-top">
                    <span className="vc-card-name">{s.name}</span>
                    <span className="vc-sn">SN{s.netuid}</span>
                    <button className={`vc-star on sm`} aria-pressed="true" aria-label={`Remove ${s.name} from Shortlist`} onClick={() => toggleStar(s.netuid)}><StarIcon /></button>
                  </div>
                  <div className="vc-card-mid">
                    <span className="vc-card-price"><FigCell fig={s.cols.price} col={colOf('price')} spec={pass.spec} reviewed={pass.reviewedSpec} onTip={onTip} /><small>τ</small></span>
                    <Sparkline pts={s.history.hourly} w={64} h={22} />
                  </div>
                  <div className="vc-card-bot">
                    <span>7d <FigCell fig={ch} col={colOf('ch7')} spec={pass.spec} reviewed={pass.reviewedSpec} onTip={onTip} /></span>
                    <span>F rank <FigCell fig={s.cols.flowRank} col={colOf('flowRank')} spec={pass.spec} reviewed={pass.reviewedSpec} onTip={onTip} /></span>
                  </div>
                  {risk.length > 0 && <div className="vc-card-risk">{risk.map((f) => <span key={f} className="vc-flag risk">{FLAGS[f].label}</span>)}</div>}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Lanes */}
      <div className="vc-lanes">
        {LANE_IDS.map((id, i) => {
          const res = laneRes[id]; const l = res.lane;
          const on = l.crits.filter((c) => c.on);
          return (
            <section key={id} className={`vc-lane t-${id}`} aria-labelledby={`vc-lane-${id}`}>
              <header className="vc-lane-head">
                <div className="vc-lane-title">
                  <h2 id={`vc-lane-${id}`}><i className="vc-lane-dot" />{l.name}</h2>
                  <span className="vc-count">{res.rows.length}</span>
                  <button className={`vc-rule-btn${editing === id ? ' on' : ''}`} aria-expanded={editing === id} aria-controls={`vc-rule-${id}`} onClick={() => setEditing(editing === id ? null : id)}>
                    {editing === id ? 'Done' : 'Edit rule'}
                  </button>
                </div>
                <p className="vc-rule">
                  <span className="vc-rule-mode">{l.need === 0 ? 'All of' : `At least ${l.need} of`}</span>
                  {on.map((c) => <span key={c.id} className="vc-crit">{critText(c)}</span>)}
                </p>
                {editing === id && (
                  <div className="vc-rule-edit" id={`vc-rule-${id}`}>
                    <p className="vc-muted">{l.blurb} {LANE_TIEBREAK[id]} A blank figure never meets a rule.</p>
                    {l.need > 0 && (
                      <label className="vc-need">At least
                        <input type="number" min={1} max={l.crits.length} value={l.need} onChange={(e) => setLane(i, { ...l, need: Math.max(1, Number(e.target.value) || 1) })} />
                        of the rules below
                      </label>
                    )}
                    {l.crits.map((c, j) => (
                      <div key={c.id} className={`vc-crit-row${c.on ? '' : ' off'}`}>
                        <label>
                          <input type="checkbox" checked={c.on} onChange={() => setLane(i, { ...l, crits: l.crits.map((x, k) => (k === j ? { ...x, on: !x.on } : x)) })} />
                          <span>{c.kind === 'col' ? `${colOf(c.key).label} ${c.op === 'le' ? '≤' : '≥'}` : critText(c)}</span>
                        </label>
                        {c.kind === 'col' && (
                          <span className="vc-crit-num">
                            <input type="number" step="any" aria-label={`${colOf(c.key).label} threshold`} value={c.v}
                              onChange={(e) => { const v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v)) setLane(i, { ...l, crits: l.crits.map((x, k) => (k === j && x.kind === 'col' ? { ...x, v, on: true } : x)) }); }} />
                            <small>{critUnit(c)}</small>
                          </span>
                        )}
                      </div>
                    ))}
                    <button className="vc-link" onClick={() => {
                      const next = rulesToString(lanes.map((x, k) => (k === i ? applyRules('')[i] : x)));
                      patch({ r: next });
                    }}>Reset {l.name} rule</button>
                  </div>
                )}
              </header>
              {res.rows.length === 0 ? (
                <p className="vc-empty">No subnet meets this rule at this Pass.</p>
              ) : (
                <ol className="vc-lane-list">
                  {res.rows.slice(0, 8).map(({ s, v }, n) => (
                    <li key={s.netuid} className="vc-lane-item">
                      <button className="vc-lane-open" onClick={() => openSubnet(s.netuid)} aria-label={`Open ${s.name}, SN${s.netuid}. ${v.hits.join(', ')}`} />
                      <span className="vc-lane-n">{n + 1}</span>
                      <span className="vc-lane-main">
                        <span className="vc-lane-name">{s.name}<span className="vc-sn">SN{s.netuid}</span></span>
                        <span className="vc-lane-why">
                          {l.need > 0 && <b>{v.matched}/{v.total}</b>}
                          {v.hits.join(' · ')}
                          {v.unknown.length > 0 && <em> · {v.unknown.join(' · ')}</em>}
                        </span>
                      </span>
                      <span className="vc-lane-fig">
                        <Sparkline pts={s.history.hourly} w={56} h={20} />
                        <FigCell fig={s.cols.ch7} col={colOf('ch7')} spec={pass.spec} reviewed={pass.reviewedSpec} onTip={onTip} />
                      </span>
                      <button className={`vc-star sm${shortlist.includes(s.netuid) ? ' on' : ''}`} aria-pressed={shortlist.includes(s.netuid)} aria-label={`${shortlist.includes(s.netuid) ? 'Remove' : 'Add'} ${s.name} ${shortlist.includes(s.netuid) ? 'from' : 'to'} Shortlist`} onClick={() => toggleStar(s.netuid)}><StarIcon /></button>
                    </li>
                  ))}
                </ol>
              )}
              <button className="vc-lane-all" onClick={() => showLane(id)} disabled={res.rows.length === 0}>
                Show all {res.rows.length} in the table <span aria-hidden="true">↓</span>
              </button>
            </section>
          );
        })}
      </div>

      {/* Full table */}
      <section className="vc-table-sec" ref={tableRef} aria-labelledby="vc-tbl-h">
        <div className="vc-tbar">
          <h2 id="vc-tbl-h">All subnets <span className="vc-count">{rows.length}<small> of {pass.subnets.length}</small></span></h2>
          <div className="vc-chips">
            {st.lane && <Chip tone={st.lane} onClear={() => patch({ lane: null })}>Lane: {laneRes[st.lane].lane.name}</Chip>}
            {st.mk && <Chip onClear={() => patch({ mk: false })}>Marked figures only</Chip>}
            {st.star && <Chip onClear={() => patch({ star: false })}>Shortlist only</Chip>}
            {st.q && <Chip onClear={() => patch({ q: '' })}>“{st.q}”</Chip>}
            {activeRng.map(([k, r]) => <Chip key={k} onClear={() => patch({ rng: { ...st.rng, [k]: [null, null] } })}>{colOf(k).short} {r[0] != null && r[1] != null ? `${r[0]} to ${r[1]}` : r[0] != null ? `≥ ${r[0]}` : `≤ ${r[1]}`}</Chip>)}
            {st.fi.map((f) => <Chip key={f} onClear={() => patch({ fi: st.fi.filter((x) => x !== f) })}>+ {FLAGS[f].label}</Chip>)}
            {st.fx.map((f) => <Chip key={f} onClear={() => patch({ fx: st.fx.filter((x) => x !== f) })}>− {FLAGS[f].label}</Chip>)}
          </div>
          <div className="vc-tbar-r">
            <button className={`vc-pill${st.star ? ' on' : ''}`} aria-pressed={st.star} onClick={() => patch({ star: !st.star })}><StarIcon />Shortlist</button>
            <button className={`vc-pill${filtersOpen ? ' on' : ''}`} aria-expanded={filtersOpen} aria-controls="vc-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M4.5 8h7M7 12h2" /></svg>Filters{nFilters > 0 && <span className="vc-pill-n">{nFilters}</span>}
            </button>
            {nFilters > 0 && <button className="vc-link" onClick={() => patch({ rng: {}, fi: [], fx: [], mk: false, star: false, lane: null, q: '' })}>Clear all</button>}
          </div>
        </div>

        {filtersOpen && (
          <div className="vc-filters" id="vc-filters">
            <div className="vc-filt-grid">
              {FILTER_COLS.map((k) => {
                const c = colOf(k); const r = st.rng[k] ?? [null, null];
                return (
                  <fieldset key={k} className="vc-rng">
                    <legend title={c.help}>{c.label}</legend>
                    <input type="number" step="any" placeholder="min" aria-label={`${c.label} minimum`} value={r[0] ?? ''} onChange={(e) => setRng(k, 0, e.target.value)} />
                    <span aria-hidden="true">–</span>
                    <input type="number" step="any" placeholder="max" aria-label={`${c.label} maximum`} value={r[1] ?? ''} onChange={(e) => setRng(k, 1, e.target.value)} />
                  </fieldset>
                );
              })}
            </div>
            <div className="vc-filt-flags">
              <span className="vc-muted">Flags, tap to cycle: any → must have → must not have</span>
              <div>
                {(Object.keys(FLAGS) as FlagKey[]).map((f) => {
                  const m = st.fi.includes(f) ? 'inc' : st.fx.includes(f) ? 'exc' : '';
                  return (
                    <button key={f} className={`vc-fchip ${m} ${FLAGS[f].tone}`} onClick={() => flagCycle(f)} aria-label={`${FLAGS[f].label}: ${m === 'inc' ? 'must have' : m === 'exc' ? 'must not have' : 'any'}`}>
                      <span aria-hidden="true">{m === 'inc' ? '+' : m === 'exc' ? '−' : '·'}</span>{FLAGS[f].label}
                    </button>
                  );
                })}
              </div>
              <label className="vc-check"><input type="checkbox" checked={st.mk} onChange={() => patch({ mk: !st.mk })} /> Only subnets with a marked figure (stale, cross-check failed, unreviewed, break)</label>
            </div>
          </div>
        )}

        <div className="vc-tbl-wrap" tabIndex={0} aria-label="All subnets table, scrolls sideways" onScroll={(e) => e.currentTarget.classList.toggle('scrolled', e.currentTarget.scrollLeft > 0)}>
          <table className="vc-tbl">
            <thead>
              <tr className="vc-grp">
                <th className="vc-pin" scope="col" />
                <th scope="col" />
                {GROUPS.map((g) => <th key={g} scope="colgroup" colSpan={COLUMNS.filter((c) => c.group === g).length}>{g}</th>)}
              </tr>
              <tr className="vc-cols">
                <th className="vc-pin" scope="col" aria-sort={st.sort === 'netuid' || st.sort === 'name' ? (st.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <span className="vc-pin-sorts">
                    <button onClick={() => setSort('netuid')} className={st.sort === 'netuid' ? 'on' : ''}>SN{st.sort === 'netuid' && <Arrow d={st.dir} />}</button>
                    <button onClick={() => setSort('name')} className={st.sort === 'name' ? 'on' : ''}>Name{st.sort === 'name' && <Arrow d={st.dir} />}</button>
                  </span>
                </th>
                <th scope="col" className="vc-th-flags">Flags</th>
                {COLUMNS.map((c, ci) => (
                  <th key={c.key} scope="col" aria-sort={st.sort === c.key ? (st.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={`${st.sort === c.key ? 'sorted' : ''}${ci > 0 && COLUMNS[ci - 1].group !== c.group ? ' gstart' : ''}`}>
                    <button onClick={() => setSort(c.key)} title={`${c.label}: ${c.help}`}>
                      {c.short}{st.sort === c.key && <Arrow d={st.dir} />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((s, i) => {
                const star = shortlist.includes(s.netuid);
                return (
                  <tr key={s.netuid} data-netuid={s.netuid} tabIndex={-1} className={focusIdx === i ? 'focus' : ''}
                    ref={(el) => { if (el) rowRefs.current.set(s.netuid, el); else rowRefs.current.delete(s.netuid); }}
                    onFocus={() => setFocusIdx(i)}
                    onClick={() => openSubnet(s.netuid)}>
                    <th scope="row" className="vc-pin">
                      <span className="vc-pin-in">
                        <button className={`vc-star sm${star ? ' on' : ''}`} aria-pressed={star} aria-label={`${star ? 'Remove' : 'Add'} ${s.name} ${star ? 'from' : 'to'} Shortlist`} onClick={(e) => { e.stopPropagation(); toggleStar(s.netuid); }}><StarIcon /></button>
                        <span className="vc-sn">{s.netuid}</span>
                        <span className="vc-nm">{s.name}</span>
                        {LANE_IDS.filter((id) => laneSets[id].has(s.netuid)).map((id) => <i key={id} className={`vc-ldot t-${id}`} title={`In ${laneRes[id].lane.name} lane`} aria-label={`In ${laneRes[id].lane.name} lane`} />)}
                      </span>
                    </th>
                    <td className="vc-td-flags">
                      {s.flags.length > 0 && (
                        <span className="vc-flagdots" title={s.flags.map((f) => FLAGS[f].label).join(', ')} aria-label={`Flags: ${s.flags.map((f) => FLAGS[f].label).join(', ')}`}>
                          {s.flags.map((f) => <i key={f} className={FLAGS[f].tone} />)}
                          <span>{s.flags.length > 1 ? s.flags.length : FLAGS[s.flags[0]].label.split(' ')[0]}</span>
                        </span>
                      )}
                    </td>
                    {COLUMNS.map((c, ci) => (
                      <td key={c.key} className={`${st.sort === c.key ? 'sorted' : ''}${ci > 0 && COLUMNS[ci - 1].group !== c.group ? ' gstart' : ''}`}>
                        {c.key === 'pruneRank' && s.cols.immune
                          ? <span className="vc-immune" aria-label="Prune rank: Immune">Immune</span>
                          : <FigCell fig={s.cols[c.key]} col={c} spec={pass.spec} reviewed={pass.reviewedSpec} onTip={onTip} />}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={COLUMNS.length + 2} className="vc-empty">No subnet matches these filters.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="vc-keys" aria-hidden="true"><kbd>j</kbd><kbd>k</kbd> move <kbd>Enter</kbd> open <kbd>Esc</kbd> close <kbd>/</kbd> search</p>
      </section>

      {/* Change list drawer */}
      {drawer && (
        <div className={`vc-drawer-scrim${drawerClosing ? ' closing' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) patch({ cl: false }); }}>
          <aside className="vc-drawer" role="dialog" aria-modal="true" aria-labelledby="vc-cl-h" tabIndex={-1} ref={drawerRef}>
            <header>
              <h2 id="vc-cl-h">Change list <span className="vc-count">{pass.changes.length}</span></h2>
              <p className="vc-muted">Since the Pass of about 24 hours ago</p>
              <button className="vc-close" aria-label="Close Change list" onClick={() => { patch({ cl: false }); bellRef.current?.focus(); }}>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
              </button>
            </header>
            <ol className="vc-timeline">
              {[...pass.changes].sort((a, b) => (a.netuid ?? -1) - (b.netuid ?? -1)).map((c, i) => {
                const s = c.netuid != null ? byId.get(c.netuid) : undefined;
                return (
                  <li key={i} className={`k-${c.kind}`}>
                    {c.netuid == null ? <span className="vc-tl-who net">Network</span>
                      : <button className="vc-tl-who" onClick={() => openSubnet(c.netuid!, 'changes', { cl: false })}>{s?.name ?? 'Subnet'} <span className="vc-sn">SN{c.netuid}</span></button>}
                    <ChangeItem c={c} />
                  </li>
                );
              })}
            </ol>
          </aside>
        </div>
      )}

      {shown_ && (
        <SubnetView
          key={shown_.netuid} pass={pass} s={shown_} tab={st.tab} closing={closing} starred={shortlist.includes(shown_.netuid)} lanes={laneRes}
          onTab={(t) => patch({ tab: t })} onClose={closeSubnet} onStar={() => toggleStar(shown_.netuid)} onTip={onTip}
        />
      )}
      {tipNode}
    </div>
  );

  function showLaneTable() {
    requestAnimationFrame(() => tableRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' }));
  }
}

function StripItem({ k, v, sub }: { k: string; v: React.ReactNode; sub?: string }) {
  return (
    <span className="vc-strip-item">
      <span className="vc-strip-k">{k}</span>
      <span className="vc-strip-v">{v}{sub && <small> {sub}</small>}</span>
    </span>
  );
}

function Dot({ on }: { on: boolean }) {
  return <i className={`vc-dot-on ${on ? 'on' : 'off'}`} role="img" aria-label={on ? 'on' : 'off'} />;
}

function Arrow({ d }: { d: 'asc' | 'desc' }) {
  return <svg className="vc-arrow" viewBox="0 0 10 10" aria-hidden="true"><path d={d === 'asc' ? 'M5 2.5 8 7H2Z' : 'M5 7.5 2 3h6Z'} /></svg>;
}

function Chip({ children, onClear, tone }: { children: React.ReactNode; onClear: () => void; tone?: string }) {
  return (
    <span className={`vc-chip${tone ? ` t-${tone}` : ''}`}>
      {children}
      <button onClick={onClear} aria-label={`Remove filter: ${typeof children === 'string' ? children : ''}`}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 5l6 6M11 5l-6 6" /></svg>
      </button>
    </span>
  );
}

