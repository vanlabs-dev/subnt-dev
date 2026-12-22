// PROTOTYPE, throwaway (issue #15). Variant A, "Wide table": every column group in one dense table,
// name pinned left, groups collapse to a summary column, Subnet view as a side panel.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './VariantA.css';
import type { ColKey, FlagKey, Pass } from '../types';
import type { Col } from '../columns';
import { FLAGS, fmt, GROUPS } from '../columns';
import type { Range, SortKey, UState } from './VariantAShared';
import {
  ago, COL, COLS_BY_GROUP, FigView, FLAG_KEYS, FlagIcon, firstDesc, fmtInt, MARKED, noteFor, parse, PRESETS,
  sortVal, SUMMARY, toQuery,
} from './VariantAShared';
import { KIND, Star, SubnetPanel } from './VariantAPanel';

const LS = 'proto-a-shortlist';

function useMedia(q: string) {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [q]);
  return m;
}

type Tip = { text: string; x: number; top: number; bottom: number };

export function VariantA({ pass }: { pass: Pass }) {
  const [st, setSt] = useState<UState>(() => parse(location.search));
  const stRef = useRef(st);
  const phone = useMedia('(max-width: 720px)');
  const [short, setShort] = useState<number[]>(() => {
    try { return JSON.parse(localStorage.getItem(LS) ?? '[]'); } catch { return []; }
  });
  const [pop, setPop] = useState<'filters' | 'presets' | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [scrolledX, setScrolledX] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const returnTo = useRef<number | null>(null);
  const lastPtr = useRef('mouse');
  const tipEl = useRef<HTMLElement | null>(null);
  const tipTimer = useRef(0);

  useEffect(() => { localStorage.setItem(LS, JSON.stringify(short)); }, [short]);
  const toggleStar = (n: number) => setShort((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]));

  const update = useCallback((patch: Partial<UState>, push = false) => {
    const next = { ...stRef.current, ...patch };
    stRef.current = next;
    setSt(next);
    const url = `${location.pathname}?${toQuery(next, location.search)}`;
    if (push) history.pushState({ vaSn: true }, '', url);
    else history.replaceState(history.state, '', url);
  }, []);

  useEffect(() => {
    const f = () => { const s = parse(location.search); stRef.current = s; setSt(s); };
    window.addEventListener('popstate', f);
    return () => window.removeEventListener('popstate', f);
  }, []);

  // keep the chosen phone group chip in view
  useEffect(() => {
    if (phone) document.querySelector('.va-gchips .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [phone, st.pg]);

  // a deep link to a Subnet view brings its row into view
  useEffect(() => {
    if (stRef.current.sn == null) return;
    document.querySelector(`.va a.va-rowlink[data-n="${stRef.current.sn}"]`)?.closest('tr')?.scrollIntoView({ block: 'center' });
  }, []);

  const byNet = useMemo(() => new Map(pass.subnets.map((s) => [s.netuid, s])), [pass]);

  const rows = useMemo(() => {
    const q = st.q.trim().toLowerCase();
    const isNum = /^\d+$/.test(q);
    const out = pass.subnets.filter((s) => {
      if (q && !((isNum && s.netuid === Number(q)) || s.name.toLowerCase().includes(q))) return false;
      if (st.sl && !short.includes(s.netuid)) return false;
      if (st.mk && !Object.values(s.cols).some((f) => typeof f === 'object' && MARKED.includes(f.s))) return false;
      if (st.ur && !Object.values(s.cols).some((f) => typeof f === 'object' && f.s === 'unreviewed')) return false;
      for (const [k, m] of Object.entries(st.flags)) {
        const has = s.flags.includes(k as FlagKey);
        if ((m === 'in' && !has) || (m === 'out' && has)) return false;
      }
      for (const [k, r] of Object.entries(st.rng) as [ColKey, Range][]) {
        const v = s.cols[k].v;
        if (v == null) return false;
        if (r.min != null && v < r.min) return false;
        if (r.max != null && v > r.max) return false;
      }
      return true;
    });
    out.sort((a, b) => {
      const va = sortVal(a, st.sort), vb = sortVal(b, st.sort);
      if (va == null && vb == null) return a.netuid - b.netuid;
      if (va == null) return 1;
      if (vb == null) return -1;
      const c = va < vb ? -1 : va > vb ? 1 : 0;
      return (st.desc ? -c : c) || a.netuid - b.netuid;
    });
    return out;
  }, [pass, st.q, st.sl, st.mk, st.ur, st.flags, st.rng, st.sort, st.desc, short]);

  const groups = COLS_BY_GROUP.map(({ group, cols }) => {
    const expanded = phone ? group === st.pg : cols.length === 1 || st.open.includes(group);
    const shown: Col[] = phone ? (group === st.pg ? cols : []) : expanded ? cols : [COL[SUMMARY[group]]];
    return { group, cols: shown, expanded, collapsible: !phone && cols.length > 1, all: cols };
  }).filter((g) => g.cols.length > 0);

  // ---- Subnet view open / close / step
  const open = useCallback((n: number) => {
    if (stRef.current.sn === n) return;
    update({ sn: n }, stRef.current.sn == null);
  }, [update]);

  const close = useCallback(() => {
    returnTo.current = stRef.current.sn;
    if ((history.state as { vaSn?: boolean } | null)?.vaSn) history.back();
    else update({ sn: null });
  }, [update]);

  useEffect(() => {
    if (st.sn != null || returnTo.current == null) return;
    const n = returnTo.current;
    returnTo.current = null;
    requestAnimationFrame(() => {
      const l = document.querySelector<HTMLAnchorElement>(`.va a.va-rowlink[data-n="${n}"]`);
      l?.focus({ preventScroll: true });
      l?.closest('tr')?.scrollIntoView({ block: 'nearest' });
    });
  }, [st.sn]);

  const step = useCallback((d: number) => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('.va a.va-rowlink')];
    if (!links.length) return;
    let i = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (i < 0 && stRef.current.sn != null) i = links.findIndex((l) => l.dataset.n === String(stRef.current.sn));
    const ni = i < 0 ? (d > 0 ? 0 : links.length - 1) : Math.max(0, Math.min(links.length - 1, i + d));
    const l = links[ni];
    l.focus({ preventScroll: true });
    l.closest('tr')?.scrollIntoView({ block: 'nearest' });
    if (stRef.current.sn != null) update({ sn: Number(l.dataset.n) });
  }, [update]);

  // ---- keyboard: / search, j/k rows, Esc closes the top layer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
      if (e.key === 'Escape') {
        setTip(null);
        if (pop) { setPop(null); return; }
        if (typing) { t.blur(); return; }
        if (stRef.current.sn != null) { e.preventDefault(); close(); }
        return;
      }
      if (typing) return;
      if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); }
      else if (e.key === 'j' || e.key === 'k') { e.preventDefault(); step(e.key === 'j' ? 1 : -1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pop, close, step]);

  // close popovers on outside press
  useEffect(() => {
    if (!pop) return;
    const f = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest('.va-pop, .va-popbtn')) setPop(null);
    };
    document.addEventListener('pointerdown', f);
    return () => document.removeEventListener('pointerdown', f);
  }, [pop]);

  // ---- shared tooltip: hover with a mouse, tap on touch
  const showTip = (el: HTMLElement) => {
    const text = el.dataset.note;
    if (!text) return;
    const r = el.getBoundingClientRect();
    tipEl.current = el;
    setTip({ text, x: r.left + r.width / 2, top: r.top, bottom: r.bottom });
  };
  const onOver = (e: React.MouseEvent) => {
    if (lastPtr.current !== 'mouse') return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-note]');
    if (el === tipEl.current) return;
    window.clearTimeout(tipTimer.current);
    if (!el) { tipEl.current = null; setTip(null); return; }
    tipEl.current = el;
    // first tooltip waits a beat; the next ones show at once
    if (tip) showTip(el);
    else tipTimer.current = window.setTimeout(() => showTip(el), 220);
  };
  const onClickCapture = (e: React.MouseEvent) => {
    if (lastPtr.current === 'mouse') return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-note]');
    if (el && !el.closest('button, a, .va-panel')) { e.stopPropagation(); e.preventDefault(); showTip(el); }
    else if (tip) setTip(null);
  };

  const sel = st.sn != null ? byNet.get(st.sn) ?? null : null;
  const sortBy = (k: SortKey) => update(st.sort === k ? { desc: !st.desc } : { sort: k, desc: firstDesc(k) });
  const activeFilters = Object.keys(st.rng).length + (st.mk ? 1 : 0) + (st.ur ? 1 : 0);
  const anyFilter = activeFilters + Object.keys(st.flags).length + (st.q ? 1 : 0) + (st.sl ? 1 : 0) > 0;
  const clearAll = () => update({ q: '', flags: {}, rng: {}, mk: false, ur: false, sl: false });
  const applyPreset = (q: string) => {
    const s = parse(q);
    update({ ...s, sn: st.sn, chg: st.chg, pg: phone ? s.open.find((g) => g !== 'Price') ?? 'Price' : st.pg });
    setPop(null);
  };

  return (
    <div
      className={`va ${sel ? 'va-has-panel' : ''} ${phone ? 'va-phone' : ''}`}
      onMouseOver={onOver}
      onMouseLeave={() => { window.clearTimeout(tipTimer.current); tipEl.current = null; setTip(null); }}
      onPointerDownCapture={(e) => { lastPtr.current = e.pointerType; }}
      onClickCapture={onClickCapture}
    >
      <Strip pass={pass} st={st} onUnreviewed={() => update({ ur: !st.ur, open: st.ur ? st.open : GROUPS })} />
      <div className="va-main">
        <ChangeBand pass={pass} open={st.chg} onToggle={() => update({ chg: !st.chg })} onOpen={open} names={byNet} />

        <div className="va-toolbar" role="search">
          <label className="va-search">
            <svg viewBox="0 0 14 14" width="13" height="13" aria-hidden><circle cx="6" cy="6" r="4.2" /><path d="m9.2 9.2 3 3" /></svg>
            <input
              ref={searchRef} type="search" value={st.q} placeholder={phone ? 'Name or netuid' : 'Search name or netuid'}
              aria-label="Search subnets by name or netuid" onChange={(e) => update({ q: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter' && rows[0]) open(rows[0].netuid); }}
            />
            {!st.q && !phone && <kbd>/</kbd>}
            {phone && <span className="va-scount" aria-live="polite">{rows.length}/{pass.subnets.length}</span>}
          </label>

          <div className="va-flagchips" role="group" aria-label="Flag filters: press to require, again to exclude, again to clear">
            {FLAG_KEYS.map((k) => {
              const m = st.flags[k];
              const next = m == null ? 'in' : m === 'in' ? 'out' : undefined;
              return (
                <button
                  key={k} type="button" className={`va-chip va-chip-${m ?? 'off'} va-tone-${FLAGS[k].tone}`}
                  aria-label={`${FLAGS[k].label}: ${m === 'in' ? 'required' : m === 'out' ? 'excluded' : 'any'}`}
                  title={m === 'in' ? 'Required. Press to exclude' : m === 'out' ? 'Excluded. Press to clear' : 'Press to require'}
                  onClick={() => {
                    const flags = { ...st.flags };
                    if (next) flags[k] = next; else delete flags[k];
                    update({ flags });
                  }}
                >
                  <span className="va-chip-state" aria-hidden>{m === 'in' ? '+' : m === 'out' ? '−' : ''}</span>
                  <FlagIcon k={k} />
                  <span className="va-chip-label">{FLAGS[k].label}</span>
                </button>
              );
            })}
          </div>

          <div className="va-tools">
            <div className="va-popwrap">
              <button type="button" className={`va-btn va-popbtn ${pop === 'presets' ? 'on' : ''}`} aria-label="Presets" aria-expanded={pop === 'presets'}
                aria-haspopup="true" onClick={() => setPop(pop === 'presets' ? null : 'presets')}>
                <svg className="va-show-phone" viewBox="0 0 14 14" width="13" height="13" aria-hidden><path d="M4 2h6v10L7 9.5 4 12z" /></svg>
                <span className="va-hide-phone">Presets</span>
                <svg className="va-hide-phone" viewBox="0 0 12 12" width="10" height="10" aria-hidden><path d="M3 4.5 6 7.5l3-3" /></svg>
              </button>
              {pop === 'presets' && (
                <div className="va-pop va-pop-presets" role="menu">
                  {PRESETS.map((p) => (
                    <a key={p.name} role="menuitem" href={`?variant=A&${p.q}`}
                      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); applyPreset(p.q); }}>
                      <b>{p.name}</b><span>{p.hint}</span>
                    </a>
                  ))}
                  <p className="va-pop-foot">Each preset is a link. Copy it to share the view.</p>
                </div>
              )}
            </div>
            <div className="va-popwrap">
              <button type="button" className={`va-btn va-popbtn ${pop === 'filters' || activeFilters ? 'on' : ''}`} aria-expanded={pop === 'filters'}
                aria-haspopup="dialog" aria-label={`Filters${activeFilters ? `, ${activeFilters} on` : ''}`} onClick={() => setPop(pop === 'filters' ? null : 'filters')}>
                <svg viewBox="0 0 14 14" width="12" height="12" aria-hidden><path d="M2 3.5h10M4 7h6M6 10.5h2" /></svg>
                <span className="va-hide-phone">Filters</span>{activeFilters > 0 && <span className="va-badge">{activeFilters}</span>}
              </button>
              {pop === 'filters' && <FiltersPop st={st} update={update} onClose={() => setPop(null)} />}
            </div>
            <button type="button" className={`va-btn ${st.sl ? 'on' : ''}`} aria-pressed={st.sl} aria-label={`Shortlist only, ${short.length} starred`} onClick={() => update({ sl: !st.sl })}>
              <Star on={st.sl} /> <span className="va-hide-phone">Shortlist only</span>
              <span className="va-badge va-badge-quiet">{short.length}</span>
            </button>
            <span className="va-count" aria-live="polite">
              <b>{rows.length}</b> of {pass.subnets.length}
              {anyFilter && <button type="button" className="va-link" onClick={clearAll}>Clear</button>}
            </span>
          </div>
        </div>

        {phone && (
          <div className="va-gchips" role="group" aria-label="Column group">
            {GROUPS.map((g) => (
              <button key={g} type="button" aria-pressed={st.pg === g} className={st.pg === g ? 'on' : ''} onClick={() => update({ pg: g })}>{g}</button>
            ))}
          </div>
        )}

        <div
          className={`va-scroller ${scrolledX ? 'va-scrolled' : ''}`}
          onScroll={(e) => { const x = e.currentTarget.scrollLeft > 2; if (x !== scrolledX) setScrolledX(x); if (tip) setTip(null); }}
        >
          <table className="va-table">
            <caption className="va-sr">Screener: {rows.length} subnets, sorted by {st.sort === 'netuid' ? 'netuid' : st.sort === 'name' ? 'name' : COL[st.sort].label}</caption>
            <thead>
              <tr className="va-grow">
                <th className="va-pin va-corner" scope="col">
                  {!phone && (
                    <button type="button" className="va-link va-allbtn"
                      onClick={() => update({ open: st.open.length >= GROUPS.length - 1 ? [] : GROUPS })}>
                      {st.open.length >= GROUPS.length - 1 ? 'Collapse all' : 'Expand all'}
                    </button>
                  )}
                </th>
                {groups.map((g) => {
                  const sortedInside = st.sort !== 'netuid' && st.sort !== 'name' && COL[st.sort].group === g.group && !g.cols.some((c) => c.key === st.sort);
                  return (
                    <th key={g.group} colSpan={g.cols.length} scope="colgroup" className={`va-gh va-gstart ${g.expanded ? 'open' : ''}`}>
                      {g.collapsible ? (
                        <button type="button" aria-expanded={g.expanded}
                          title={g.expanded ? `Collapse ${g.group} to ${COL[SUMMARY[g.group]].label}` : `Show all ${g.all.length} ${g.group} columns`}
                          onClick={() => update({ open: g.expanded ? st.open.filter((x) => x !== g.group) : [...st.open, g.group] })}>
                          <svg className="va-chev" viewBox="0 0 12 12" width="10" height="10" aria-hidden><path d="M4.5 3 7.5 6l-3 3" /></svg>
                          <span className="va-gname">{g.group}</span>
                          {!g.expanded && <span className="va-gcount">+{g.all.length - 1}</span>}
                          {sortedInside && <span className="va-gsort" title="Sorted by a hidden column">sorted</span>}
                        </button>
                      ) : (
                        <span className="va-gh-label">{g.group}</span>
                      )}
                    </th>
                  );
                })}
              </tr>
              <tr className="va-crow">
                <th className="va-pin va-namehead" scope="col" aria-sort={st.sort === 'netuid' || st.sort === 'name' ? (st.desc ? 'descending' : 'ascending') : undefined}>
                  <button type="button" onClick={() => sortBy('netuid')} className={st.sort === 'netuid' ? 'on' : ''}>
                    # <SortArrow on={st.sort === 'netuid'} desc={st.desc} />
                  </button>
                  <button type="button" onClick={() => sortBy('name')} className={st.sort === 'name' ? 'on' : ''}>
                    Subnet <SortArrow on={st.sort === 'name'} desc={st.desc} />
                  </button>
                </th>
                {groups.map((g) => g.cols.map((c, i) => (
                  <th key={c.key} scope="col" className={`va-ch ${i === 0 ? 'va-gstart' : ''} ${st.sort === c.key ? 'va-sorted' : ''} ${!g.expanded ? 'va-summary' : ''}`}
                    aria-sort={st.sort === c.key ? (st.desc ? 'descending' : 'ascending') : undefined}>
                    <button type="button" onClick={() => sortBy(c.key)} data-note={`${c.label}: ${c.help}`}>
                      <span>{c.short}</span><SortArrow on={st.sort === c.key} desc={st.desc} />
                    </button>
                  </th>
                )))}
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const starred = short.includes(s.netuid);
                const flags = phone ? s.flags.slice(0, 2) : s.flags;
                return (
                  <tr key={s.netuid} className={sel?.netuid === s.netuid ? 'va-sel' : ''}
                    onClick={(e) => { if (!(e.target as HTMLElement).closest('button, a')) open(s.netuid); }}>
                    <th scope="row" className="va-pin va-name">
                      <div className="va-namecell">
                        <button type="button" className={`va-starbtn ${starred ? 'on' : ''}`} aria-pressed={starred}
                          aria-label={`${starred ? 'Remove' : 'Add'} ${s.name} ${starred ? 'from' : 'to'} shortlist`} onClick={() => toggleStar(s.netuid)}>
                          <Star on={starred} />
                        </button>
                        <a className="va-rowlink" data-n={s.netuid} href={`?${toQuery({ ...st, sn: s.netuid }, location.search)}`}
                          onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); open(s.netuid); }}>
                          <span className="va-netuid">{s.netuid}</span>
                          <span className="va-sname">{s.name}</span>
                        </a>
                        {s.flags.length > 0 && (
                          <span className="va-flags" data-note={s.flags.map((f) => FLAGS[f].label).join(' · ')}>
                            {flags.map((f) => <FlagIcon key={f} k={f} />)}
                            {flags.length < s.flags.length && <span className="va-more">+{s.flags.length - flags.length}</span>}
                            <span className="va-sr">Flags: {s.flags.map((f) => FLAGS[f].label).join(', ')}</span>
                          </span>
                        )}
                      </div>
                    </th>
                    {groups.map((g) => g.cols.map((c, i) => (
                      <td key={c.key} className={`${i === 0 ? 'va-gstart' : ''} ${st.sort === c.key ? 'va-sorted' : ''}`}>
                        <FigView fig={s.cols[c.key]} col={c} spec={pass.spec} rs={pass.reviewedSpec} immune={c.key === 'pruneRank' && s.cols.immune} />
                      </td>
                    )))}
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr className="va-empty">
                  <td colSpan={1 + groups.reduce((n, g) => n + g.cols.length, 0)}>
                    <span>No subnet matches these filters.</span>
                    <button type="button" className="va-btn" onClick={clearAll}>Clear filters</button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {!phone && (
            <p className="va-keys" aria-hidden>
              <kbd>j</kbd><kbd>k</kbd> move <kbd>Enter</kbd> open <kbd>Esc</kbd> close <kbd>/</kbd> search
            </p>
          )}
        </div>
      </div>

      {sel && (
        <SubnetPanel
          key="panel" pass={pass} sn={sel} starred={short.includes(sel.netuid)} onStar={() => toggleStar(sel.netuid)}
          onClose={close} onStep={step} changes={pass.changes.filter((c) => c.netuid === sel.netuid)}
        />
      )}

      {tip && (
        <div
          className={`va-tip ${tip.top < 70 ? 'below' : ''}`} role="tooltip"
          style={{
            left: Math.max(130, Math.min(window.innerWidth - 130, tip.x)),
            top: tip.top < 70 ? tip.bottom + 8 : tip.top - 8,
          }}
        >
          {tip.text}
        </div>
      )}
    </div>
  );
}

function SortArrow({ on, desc }: { on: boolean; desc: boolean }) {
  return (
    <svg className={`va-arrow ${on ? 'on' : ''}`} viewBox="0 0 10 10" width="9" height="9" aria-hidden>
      <path d={on && !desc ? 'M5 2v6M2.5 4.5 5 2l2.5 2.5' : 'M5 8V2M2.5 5.5 5 8l2.5-2.5'} />
    </svg>
  );
}

// ---- the Strip
function Strip({ pass, st, onUnreviewed }: { pass: Pass; st: UState; onUnreviewed: () => void }) {
  const s = pass.strip;
  const pctOf = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 1 : 0)}%`;
  const fill = s.subnetCount / s.subnetLimit;
  const medNote = noteFor(s.median7dPct, pass.spec, pass.reviewedSpec);
  const usdNote = noteFor(s.taoUsd, pass.spec, pass.reviewedSpec);
  const med = s.median7dPct.v;
  return (
    <header className="va-strip">
      <div className="va-brand" aria-label="subnt Screener">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden><path d="M2 12 6 7l3 3 5-7" /></svg>
        <span>Screener</span>
      </div>
      <dl className="va-stripfigs">
        <div>
          <dt>Subnets</dt>
          <dd><b>{s.subnetCount}</b><span className="va-muted">/{s.subnetLimit}</span>
            <span className="va-meter" aria-hidden><i style={{ width: `${fill * 100}%` }} /></span></dd>
        </div>
        <div>
          <dt>Gates</dt>
          <dd className="va-gates">
            <span className={s.flowGateOn ? 'on' : ''}><i />Flow {s.flowGateOn ? 'on' : 'off'}</span>
            <span className={s.priceGateOn ? 'on' : ''}><i />Price {s.priceGateOn ? 'on' : 'off'}</span>
          </dd>
        </div>
        <div>
          <dt>Median 7d</dt>
          <dd className={`va-fig va-s-${s.median7dPct.s} ${med == null ? '' : med > 0 ? 'va-up' : med < 0 ? 'va-dn' : ''}`} data-note={medNote || undefined}>
            <b>{fmt(med, 'signedPct') || '–'}</b>{medNote && <span className="va-sr">, {medNote}</span>}
          </dd>
        </div>
        <div>
          <dt>TAO/USD</dt>
          <dd className={`va-fig va-s-${s.taoUsd.s}`} data-note={usdNote || undefined}>
            <b>{s.taoUsd.v == null ? '–' : `$${s.taoUsd.v.toFixed(2)}`}</b>{usdNote && <span className="va-sr">, {usdNote}</span>}
          </dd>
        </div>
        <div>
          <dt>Short cap</dt>
          <dd><b>{pctOf(s.shortCapBps)}</b><span className={`va-sw ${s.shortingOn ? 'on' : ''}`}>Shorting {s.shortingOn ? 'on' : 'off'}</span></dd>
        </div>
        <div>
          <dt>Long cap</dt>
          <dd><b>{pctOf(s.longCapBps)}</b>
            <span className={`va-sw ${s.plainLongsOn ? 'on' : ''}`}>Plain {s.plainLongsOn ? 'on' : 'off'}</span>
            <span className={`va-sw ${s.buyLongsOn ? 'on' : ''}`}>Buy {s.buyLongsOn ? 'on' : 'off'}</span>
          </dd>
        </div>
        <div>
          <dt>Spec</dt>
          <dd>
            <b>{pass.spec}</b><span className="va-muted">reviewed {pass.reviewedSpec}</span>
            {s.unreviewedCount > 0 && (
              <button type="button" className={`va-unrbtn ${st.ur ? 'on' : ''}`} aria-pressed={st.ur} onClick={onUnreviewed}
                title="Show only subnets with an unreviewed figure">
                <svg className="va-mark va-mark-unr" viewBox="0 0 8 8" aria-hidden><circle cx="4" cy="4" r="2.6" /></svg>
                {s.unreviewedCount} unreviewed
              </button>
            )}
          </dd>
        </div>
      </dl>
      <div className="va-passinfo" data-note={`Pass read at ${new Date(pass.time).toUTCString()}`}>
        <span className="va-live" aria-hidden />
        Block {fmtInt(pass.block)} <span className="va-muted">· {ago(pass.time)}</span>
      </div>
    </header>
  );
}

// ---- the Change list band
function ChangeBand({ pass, open, onToggle, onOpen, names }: {
  pass: Pass; open: boolean; onToggle: () => void; onOpen: (n: number) => void; names: Map<number, { name: string }>;
}) {
  const ch = pass.changes;
  const params = ch.filter((c) => c.kind === 'parameterChanged').length;
  return (
    <section className={`va-changes ${open ? 'open' : ''}`} aria-label="Change list">
      <button type="button" className="va-changes-head" aria-expanded={open} onClick={onToggle}>
        <svg className="va-chev" viewBox="0 0 12 12" width="10" height="10" aria-hidden><path d="M4.5 3 7.5 6l-3 3" /></svg>
        <b>Change list</b>
        <span className="va-muted">{ch.length} since about 24h ago{params ? ` · ${params} parameter change${params > 1 ? 's' : ''}` : ''}</span>
        {!open && (
          <span className="va-changes-peek" aria-hidden>
            {ch.slice(0, 4).map((c, i) => (
              <span key={i} className={`va-kind va-kind-${c.kind}`}>{c.netuid == null ? 'Network' : c.netuid} {c.detail}</span>
            ))}
          </span>
        )}
      </button>
      {open && (
        <ul className="va-changes-list">
          {ch.map((c, i) => (
            <li key={i}>
              {c.netuid == null ? (
                <span className="va-cnet">Network</span>
              ) : (
                <button type="button" className="va-cnet va-link" onClick={() => onOpen(c.netuid!)}>
                  <span className="va-netuid">{c.netuid}</span> {names.get(c.netuid)?.name ?? ''}
                </button>
              )}
              <span className="va-ckind"><span className={`va-kind va-kind-${c.kind}`}>{KIND[c.kind]}</span></span>
              <span className="va-cdetail">{c.detail}</span>
              <span className="va-oldnew">{c.old != null && <><s>{c.old}</s> → <b>{c.new}</b></>}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---- Filters popover
function FiltersPop({ st, update, onClose }: { st: UState; update: (p: Partial<UState>) => void; onClose: () => void }) {
  const setR = (k: ColKey, r: Range) => {
    const rng = { ...st.rng };
    if (r.min == null && r.max == null) delete rng[k]; else rng[k] = r;
    update({ rng });
  };
  return (
    <div className="va-pop va-pop-filters" role="dialog" aria-label="Filters">
      <div className="va-pop-head">
        <b>Filters</b>
        <span className="va-muted va-small">Blank is open. A blank figure fails any bound.</span>
        <button type="button" className="va-link" onClick={() => update({ rng: {}, mk: false, ur: false })}>Reset</button>
        <button type="button" className="va-ibtn" onClick={onClose} aria-label="Close filters">
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden><path d="M3 3l6 6M9 3 3 9" /></svg>
        </button>
      </div>
      <label className="va-check">
        <input type="checkbox" checked={st.mk} onChange={(e) => update({ mk: e.target.checked })} />
        Only subnets with a marked figure (stale, cross-check failed, unreviewed, break)
      </label>
      <label className="va-check">
        <input type="checkbox" checked={st.ur} onChange={(e) => update({ ur: e.target.checked })} />
        Only subnets with an unreviewed figure
      </label>
      <div className="va-fgrid">
        {COLS_BY_GROUP.map(({ group, cols }) => (
          <fieldset key={group}>
            <legend>{group}</legend>
            {cols.map((c) => (
              <div key={c.key} className={`va-frow ${st.rng[c.key] ? 'on' : ''}`}>
                <span title={c.help}>{c.label}</span>
                <NumField label={`${c.label} min`} value={st.rng[c.key]?.min} onCommit={(v) => setR(c.key, { ...st.rng[c.key], min: v })} />
                <NumField label={`${c.label} max`} value={st.rng[c.key]?.max} onCommit={(v) => setR(c.key, { ...st.rng[c.key], max: v })} />
              </div>
            ))}
          </fieldset>
        ))}
      </div>
    </div>
  );
}

function NumField({ label, value, onCommit }: { label: string; value?: number; onCommit: (v?: number) => void }) {
  const [draft, setDraft] = useState(value?.toString() ?? '');
  useEffect(() => {
    setDraft((d) => (d.trim() === '' && value == null) || Number(d) === value ? d : value?.toString() ?? '');
  }, [value]);
  return (
    <input
      type="text" inputMode="decimal" aria-label={label} placeholder={label.endsWith('min') ? 'min' : 'max'} value={draft}
      onChange={(e) => {
        const d = e.target.value.replace('−', '-');
        setDraft(d);
        if (d.trim() === '') onCommit(undefined);
        else if (!Number.isNaN(Number(d)) && !/[-.]$/.test(d)) onCommit(Number(d));
      }}
    />
  );
}

