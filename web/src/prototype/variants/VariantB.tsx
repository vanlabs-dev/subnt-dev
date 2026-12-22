// PROTOTYPE, throwaway (issue #15). Variant B, "Lens": one column group at a time, four anchors always on.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ColKey, FlagKey, Pass, Subnet } from '../types';
import { COLUMNS, FLAGS } from '../columns';
import './VariantB.css';
import {
  ANCHORS, Bar, COL, ChangeList, FigValue, FlagChips, LENSES, Star, Strip, TipLayer,
  hideTip, isMarked, scales, sparkPath,
} from './VariantBParts';
import type { LensCol, LensId } from './VariantBParts';
import { SubnetView } from './VariantBSubnet';

type SortKey = ColKey | 'netuid' | 'name' | 'age';
type Range = [string, string];
type St = {
  lens: LensId; sort: SortKey; dir: 'asc' | 'desc'; q: string;
  f: Partial<Record<ColKey, Range>>; inc: FlagKey[]; exc: FlagKey[];
  sl: boolean; marked: boolean; sn: number | null; tab: 'screener' | 'changes'; rng: '7d' | '90d';
};

const SHORTLIST_KEY = 'proto-b-shortlist';
const FLAG_KEYS = Object.keys(FLAGS) as FlagKey[];
const COL_KEYS = new Set<string>(COLUMNS.map((c) => c.key));

function readUrl(): St {
  const p = new URLSearchParams(location.search);
  const lens = (LENSES.find((l) => l.id === p.get('lens'))?.id ?? 'overview') as LensId;
  const sortRaw = p.get('sort') ?? 'flowRank';
  const sort = (COL_KEYS.has(sortRaw) || ['netuid', 'name', 'age'].includes(sortRaw) ? sortRaw : 'flowRank') as SortKey;
  const f: St['f'] = {};
  for (const part of (p.get('f') ?? '').split(',')) {
    const [k, lo = '', hi = ''] = part.split(':');
    if (COL_KEYS.has(k) && (lo || hi)) f[k as ColKey] = [lo, hi];
  }
  const flags = (k: string) => (p.get(k) ?? '').split(',').filter((x): x is FlagKey => (FLAG_KEYS as string[]).includes(x));
  const sn = p.get('sn');
  return {
    lens, sort, dir: p.get('dir') === 'desc' ? 'desc' : p.get('dir') === 'asc' ? 'asc' : sort === 'flowRank' ? 'asc' : 'desc',
    q: p.get('q') ?? '', f, inc: flags('inc'), exc: flags('exc'),
    sl: p.get('sl') === '1', marked: p.get('marked') === '1',
    sn: sn != null && /^\d+$/.test(sn) ? Number(sn) : null,
    tab: p.get('tab') === 'changes' ? 'changes' : 'screener',
    rng: p.get('rng') === '90d' ? '90d' : '7d',
  };
}

function writeUrl(s: St, push: boolean) {
  const cur = new URLSearchParams(location.search);
  const p = new URLSearchParams();
  p.set('variant', 'B');
  if (cur.get('data')) p.set('data', cur.get('data')!);
  if (s.lens !== 'overview') p.set('lens', s.lens);
  p.set('sort', s.sort);
  p.set('dir', s.dir);
  if (s.q) p.set('q', s.q);
  const f = Object.entries(s.f).filter(([, r]) => r && (r[0] || r[1])).map(([k, r]) => `${k}:${r![0]}:${r![1]}`);
  if (f.length) p.set('f', f.join(','));
  if (s.inc.length) p.set('inc', s.inc.join(','));
  if (s.exc.length) p.set('exc', s.exc.join(','));
  if (s.sl) p.set('sl', '1');
  if (s.marked) p.set('marked', '1');
  if (s.tab === 'changes') p.set('tab', 'changes');
  if (s.sn != null) { p.set('sn', String(s.sn)); if (s.rng !== '7d') p.set('rng', s.rng); }
  const qs = p.toString().replace(/%3A/g, ':').replace(/%2C/g, ',');
  const url = `${location.pathname}?${qs}`;
  if (push) history.pushState({ vbDetail: true }, '', url);
  else history.replaceState({ vbDetail: s.sn != null && history.state?.vbDetail === true }, '', url);
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

function useShortlist() {
  const [set, setSet] = useState<Set<number>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(SHORTLIST_KEY) ?? '[]')); } catch { return new Set(); }
  });
  const toggle = useCallback((n: number) => {
    setSet((old) => {
      const s = new Set(old);
      if (s.has(n)) s.delete(n); else s.add(n);
      localStorage.setItem(SHORTLIST_KEY, JSON.stringify([...s]));
      return s;
    });
  }, []);
  return [set, toggle] as const;
}

const parseNum = (x: string) => (x.trim() === '' ? null : Number(x.replace('−', '-')));

export function VariantB({ pass }: { pass: Pass }) {
  const [st, setSt] = useState<St>(readUrl);
  const [shortlist, toggleStar] = useShortlist();
  const [focusSn, setFocusSn] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(() => Object.keys(readUrl().f).length > 0);
  const fromPop = useRef(false);
  const prevSn = useRef<number | null>(st.sn);
  const urlSn = useRef<number | null>(st.sn);
  const saved = useRef({ win: 0, wrap: 0 });
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const set = useCallback((patch: Partial<St>) => setSt((s) => ({ ...s, ...patch })), []);

  const sc = useMemo(() => scales(pass), [pass]);
  const sparks = useMemo(() => new Map(pass.subnets.map((s) => [s.netuid, sparkPath(s, 72, 22)])), [pass]);
  const byId = useMemo(() => new Map(pass.subnets.map((s) => [s.netuid, s])), [pass]);
  const markedCount = useMemo(() => pass.subnets.filter(isMarked).length, [pass]);
  const lens = LENSES.find((l) => l.id === st.lens)!;

  const rows = useMemo(() => {
    const q = st.q.trim().toLowerCase();
    const ranges = Object.entries(st.f).map(([k, r]) => [k as ColKey, parseNum(r![0]), parseNum(r![1])] as const)
      .filter(([, lo, hi]) => (lo != null && !Number.isNaN(lo)) || (hi != null && !Number.isNaN(hi)));
    const out = pass.subnets.filter((s) => {
      if (q && !(s.name.toLowerCase().includes(q) || String(s.netuid).startsWith(q.replace(/^sn/, '')))) return false;
      if (st.sl && !shortlist.has(s.netuid)) return false;
      if (st.marked && !isMarked(s)) return false;
      if (st.inc.some((f) => !s.flags.includes(f))) return false;
      if (st.exc.some((f) => s.flags.includes(f))) return false;
      for (const [k, lo, hi] of ranges) {
        const v = s.cols[k].v;
        if (v == null) return false;
        if (lo != null && !Number.isNaN(lo) && v < lo) return false;
        if (hi != null && !Number.isNaN(hi) && v > hi) return false;
      }
      return true;
    });
    const val = (s: Subnet): number | string | null =>
      st.sort === 'netuid' ? s.netuid : st.sort === 'name' ? s.name.toLowerCase() : st.sort === 'age' ? s.ageDays : s.cols[st.sort].v;
    const m = st.dir === 'asc' ? 1 : -1;
    return out.sort((a, b) => {
      const va = val(a), vb = val(b);
      if (va == null && vb == null) return a.netuid - b.netuid;
      if (va == null) return 1; // blanks last in both directions
      if (vb == null) return -1;
      if (va < vb) return -m;
      if (va > vb) return m;
      return a.netuid - b.netuid;
    });
  }, [pass, st.q, st.f, st.sl, st.marked, st.inc, st.exc, st.sort, st.dir, shortlist]);

  // URL: replaceState for everything, pushState only when the Subnet view first opens.
  useEffect(() => {
    const push = urlSn.current == null && st.sn != null;
    urlSn.current = st.sn;
    if (fromPop.current) { fromPop.current = false; return; }
    writeUrl(st, push);
  }, [st]);

  useEffect(() => {
    const onPop = () => {
      if (new URLSearchParams(location.search).get('variant') !== 'B') return;
      fromPop.current = true;
      setSt(readUrl());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Open: save scroll, go to the top. Close: restore scroll, focus the row you ended on.
  useLayoutEffect(() => {
    const was = prevSn.current;
    prevSn.current = st.sn;
    if (was == null && st.sn != null) {
      saved.current = { win: window.scrollY, wrap: wrapRef.current?.scrollTop ?? 0 };
      window.scrollTo(0, 0);
      hideTip();
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.vb .vb-back')?.focus({ preventScroll: true }));
    } else if (was != null && st.sn == null) {
      window.scrollTo(0, saved.current.win);
      if (wrapRef.current) wrapRef.current.scrollTop = saved.current.wrap;
      setFocusSn(was);
      const tr = document.querySelector<HTMLElement>(`.vb tr[data-sn="${was}"]`);
      tr?.focus({ preventScroll: true });
      tr?.scrollIntoView({ block: 'nearest' });
    } else if (st.sn != null && was !== st.sn) {
      window.scrollTo(0, 0);
    }
  }, [st.sn]);

  const open = useCallback((n: number) => { setFocusSn(n); set({ sn: n }); }, [set]);
  const close = useCallback(() => {
    if (history.state?.vbDetail) history.back();
    else setSt((s) => ({ ...s, sn: null }));
  }, []);

  const focusRow = useCallback((n: number) => {
    setFocusSn(n);
    const tr = document.querySelector<HTMLElement>(`.vb tr[data-sn="${n}"]`);
    tr?.focus({ preventScroll: true });
    tr?.scrollIntoView({ block: 'nearest' });
  }, []);

  // The list j/k walks in the Subnet view: the current sorted, filtered rows; all subnets if the open one is filtered out.
  const walk = useMemo(() => (st.sn != null && !rows.some((r) => r.netuid === st.sn) ? [...pass.subnets].sort((a, b) => a.netuid - b.netuid) : rows), [rows, st.sn, pass]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (typing(e.target)) {
        if (e.key === 'Escape') (e.target as HTMLElement).blur();
        return;
      }
      const k = e.key;
      if (k === 'Escape') { hideTip(); if (st.sn != null) { e.preventDefault(); close(); } return; }
      if (k === '/') {
        e.preventDefault();
        if (st.sn != null) close();
        setTimeout(() => searchRef.current?.focus(), 0);
        return;
      }
      if (k === 'j' || k === 'k') {
        e.preventDefault();
        const list = st.sn != null ? walk : rows;
        if (!list.length) return;
        const cur = st.sn ?? focusSn;
        const i = list.findIndex((r) => r.netuid === cur);
        const ni = i < 0 ? 0 : Math.max(0, Math.min(list.length - 1, i + (k === 'j' ? 1 : -1)));
        if (st.sn != null) set({ sn: list[ni].netuid });
        else focusRow(list[ni].netuid);
        return;
      }
      if (k === 's' && st.sn == null && focusSn != null) { toggleStar(focusSn); return; }
      if (st.sn == null && (k === '[' || k === ']')) {
        const i = LENSES.findIndex((l) => l.id === st.lens);
        set({ lens: LENSES[(i + (k === ']' ? 1 : -1) + LENSES.length) % LENSES.length].id });
        return;
      }
      if (st.sn == null && /^[1-7]$/.test(k)) set({ lens: LENSES[Number(k) - 1].id });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [st.sn, st.lens, rows, walk, focusSn, close, focusRow, set, toggleStar]);

  // Keep the active lens tab in view inside its own scroller (phone), without moving the page.
  const lensBar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = lensBar.current;
    const tab = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!bar || !tab) return;
    const fit = () => {
      if (tab.offsetLeft < bar.scrollLeft || tab.offsetLeft + tab.offsetWidth > bar.scrollLeft + bar.clientWidth) {
        bar.scrollLeft = tab.offsetLeft + tab.offsetWidth - bar.clientWidth + 16;
      }
    };
    fit();
    const raf = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(raf);
  }, [st.lens, st.sn, st.tab]);

  const sortBy = (key: SortKey) => {
    if (st.sort === key) set({ dir: st.dir === 'asc' ? 'desc' : 'asc' });
    else {
      const c = COL_KEYS.has(key) ? COL[key as ColKey] : null;
      const asc = key === 'name' || key === 'netuid' || (c && (c.fmt === 'rank' || c.good === 'down'));
      set({ sort: key, dir: asc ? 'asc' : 'desc' });
    }
  };

  const filterCount = Object.values(st.f).filter((r) => r && (r[0] || r[1])).length + st.inc.length + st.exc.length;
  const filterKeys: ColKey[] = [...ANCHORS, ...lens.cols.flatMap((c) => (COL_KEYS.has(c.k) ? [c.k as ColKey] : []))];

  const cur = st.sn != null ? byId.get(st.sn) : undefined;
  const wi = cur ? walk.findIndex((r) => r.netuid === cur.netuid) : -1;

  const th = (key: SortKey, label: string, title: string, cls = '') => {
    const active = st.sort === key;
    return (
      <th key={key} scope="col" className={cls} aria-sort={active ? (st.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
        <button type="button" className={active ? 'is-sorted' : ''} title={title} onClick={() => sortBy(key)}>
          <span>{label}</span>
          <svg viewBox="0 0 10 10" aria-hidden className={active && st.dir === 'asc' ? 'is-asc' : ''}><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
        </button>
      </th>
    );
  };

  const lensCell = (s: Subnet, c: LensCol, i: number) => {
    if (c.k === 'spark') {
      const sp = sparks.get(s.netuid)!;
      return (
        <td key="spark" className="vb-td-spark">
          <svg viewBox="0 0 72 22" width="72" height="22" aria-label={`7d hourly price, ${sp.up ? 'up' : 'down'}`} role="img">
            <path d={sp.d} fill="none" stroke={sp.up ? 'var(--up)' : 'var(--down)'} strokeWidth="1.3" strokeLinejoin="round" />
          </svg>
        </td>
      );
    }
    if (c.k === 'flags') return <td key="flags" className="vb-td-flags"><FlagChips flags={s.flags} max={1} /></td>;
    if (c.k === 'age') return <td key="age" className="vb-num"><span className="vb-v">{s.ageDays}d</span></td>;
    if (c.k === 'immune') return <td key="immune" className="vb-td-imm">{s.cols.immune ? <span className="vb-immune">Immune</span> : <span className="vb-none">No</span>}</td>;
    const col = COL[c.k];
    const fig = s.cols[c.k];
    return (
      <td key={c.k + i} className={`vb-num s-${fig.s}`}>
        <div className="vb-cell">
          <FigValue fig={fig} col={col} pass={pass} signed={col.fmt === 'signedPct'} />
          <Bar fig={fig} viz={c.viz} sc={sc[c.k]} />
        </div>
      </td>
    );
  };

  const anchorCell = (s: Subnet, k: ColKey) => {
    const fig = s.cols[k];
    const col = COL[k];
    if (k === 'pruneRank' && s.cols.immune) {
      return <td key={k} className="vb-num vb-anc vb-anc-3 vb-anc-last"><span className="vb-immune" aria-label="Prune rank: Immune">Immune</span></td>;
    }
    const danger = k === 'pruneRank' && fig.v != null && fig.v <= 10;
    return (
      <td key={k} className={`vb-num vb-anc vb-anc-${ANCHORS.indexOf(k)} s-${fig.s} ${k === 'pruneRank' ? 'vb-anc-last' : ''} ${danger ? 'is-danger' : ''}`}>
        <div className="vb-cell">
          <FigValue fig={fig} col={col} pass={pass} signed={col.fmt === 'signedPct'} />
          {k === 'gateMult' && <Bar fig={fig} viz="cap" sc={sc[k]} />}
          {k === 'ch7' && <Bar fig={fig} viz="div" sc={sc[k]} />}
        </div>
      </td>
    );
  };

  const lensColLabel = (c: LensCol) =>
    c.k === 'spark' ? '7d hourly' : c.k === 'flags' ? 'Flags' : c.k === 'age' ? 'Age' : c.k === 'immune' ? 'Immune' : COL[c.k].label;

  return (
    <div className={`vb ${cur ? 'vb--detail' : ''}`}>
      <TipLayer />
      <div className="vb-shell" hidden={!!cur}>
        <header className="vb-top">
          <div className="vb-brand"><span className="vb-logo" aria-hidden>τ</span>subnt<span>/</span><b>Screener</b></div>
          <div className="vb-keys" aria-hidden><kbd>/</kbd> search <kbd>j</kbd><kbd>k</kbd> move <kbd>↵</kbd> open <kbd>[</kbd><kbd>]</kbd> lens <kbd>s</kbd> star</div>
        </header>

        <Strip pass={pass} markedCount={markedCount} markedOn={st.marked} onMarked={() => set({ marked: !st.marked })} />

        <div className="vb-narrowtabs" role="tablist" aria-label="Screener or Change list">
          <button type="button" role="tab" aria-selected={st.tab === 'screener'} onClick={() => set({ tab: 'screener' })}>Screener <span className="vb-count">{rows.length}</span></button>
          <button type="button" role="tab" aria-selected={st.tab === 'changes'} onClick={() => set({ tab: 'changes' })}>Change list <span className="vb-count">{pass.changes.length}</span></button>
        </div>

        <div className={`vb-main is-tab-${st.tab}`}>
          <section className="vb-screener" aria-label="Screener">
            <div className="vb-lenses" role="tablist" aria-label="Lens" ref={lensBar}>
              {LENSES.map((l, i) => (
                <button key={l.id} type="button" role="tab" aria-selected={st.lens === l.id} aria-controls="vb-table"
                  className={st.lens === l.id ? 'is-on' : ''} onClick={() => set({ lens: l.id })}>
                  {l.label}<kbd aria-hidden>{i + 1}</kbd>
                </button>
              ))}
            </div>

            <div className="vb-tools">
              <label className="vb-search">
                <svg viewBox="0 0 16 16" aria-hidden><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" /></svg>
                <input ref={searchRef} type="search" placeholder="Name or netuid" aria-label="Search by name or netuid" value={st.q}
                  onChange={(e) => set({ q: e.target.value })} />
                <kbd aria-hidden>/</kbd>
              </label>
              <button type="button" className={`vb-btn ${filtersOpen ? 'is-on' : ''}`} aria-expanded={filtersOpen} aria-controls="vb-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
                <svg viewBox="0 0 16 16" aria-hidden><path d="M2 4h12M4.5 8h7M7 12h2" stroke="currentColor" strokeWidth="1.6" /></svg>
                Filters{filterCount ? <span className="vb-count is-acc">{filterCount}</span> : null}
              </button>
              <button type="button" className={`vb-btn ${st.sl ? 'is-on' : ''}`} aria-pressed={st.sl} onClick={() => set({ sl: !st.sl })}>
                <svg viewBox="0 0 16 16" aria-hidden className="vb-ico-star"><path d="M8 1.6l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.2l-3.9 2.2.9-4.3-3.3-3 4.4-.5z" /></svg>
                Shortlist <span className="vb-count">{shortlist.size}</span>
              </button>
              {st.marked && <button type="button" className="vb-btn is-on" onClick={() => set({ marked: false })}>Marked only ×</button>}
              <span className="vb-shown">{rows.length} <small>of {pass.subnets.length}</small></span>
            </div>

            {filtersOpen && (
              <div className="vb-filters" id="vb-filters">
                <div className="vb-ranges">
                  {filterKeys.map((k) => {
                    const r = st.f[k] ?? ['', ''];
                    const upd = (i: 0 | 1, v: string) => {
                      const nr: Range = [r[0], r[1]]; nr[i] = v;
                      const f = { ...st.f, [k]: nr };
                      if (!nr[0] && !nr[1]) delete f[k];
                      set({ f });
                    };
                    return (
                      <div key={k} className={`vb-range ${r[0] || r[1] ? 'is-set' : ''}`}>
                        <span>{COL[k].label}</span>
                        <input inputMode="decimal" placeholder="min" aria-label={`${COL[k].label} minimum`} value={r[0]} onChange={(e) => upd(0, e.target.value)} />
                        <i aria-hidden>–</i>
                        <input inputMode="decimal" placeholder="max" aria-label={`${COL[k].label} maximum`} value={r[1]} onChange={(e) => upd(1, e.target.value)} />
                      </div>
                    );
                  })}
                </div>
                <div className="vb-flagfilter" role="group" aria-label="Flags: tap to require, again to exclude">
                  <span className="vb-fl-l">Flags</span>
                  {FLAG_KEYS.map((fk) => {
                    const mode = st.inc.includes(fk) ? 'inc' : st.exc.includes(fk) ? 'exc' : '';
                    const cycle = () => {
                      const inc = st.inc.filter((x) => x !== fk), exc = st.exc.filter((x) => x !== fk);
                      if (mode === '') inc.push(fk); else if (mode === 'inc') exc.push(fk);
                      set({ inc, exc });
                    };
                    return (
                      <button key={fk} type="button" className={`vb-ff is-${mode || 'any'}`} onClick={cycle}
                        aria-label={`${FLAGS[fk].label}: ${mode === 'inc' ? 'required' : mode === 'exc' ? 'excluded' : 'any'}`}>
                        <i aria-hidden>{mode === 'inc' ? '+' : mode === 'exc' ? '−' : ''}</i>{FLAGS[fk].label}
                      </button>
                    );
                  })}
                </div>
                <div className="vb-filters-f">
                  <span className="vb-muted">Ranges cover the anchors and the {lens.label} lens. Blank means open. Tap a flag to require it, again to exclude it.</span>
                  <button type="button" className="vb-link" disabled={!filterCount} onClick={() => set({ f: {}, inc: [], exc: [] })}>Clear filters</button>
                </div>
              </div>
            )}

            <div className="vb-wrap" ref={wrapRef}>
              <table className="vb-table" id="vb-table" aria-label={`Screener, ${lens.label} lens`}>
                <colgroup>
                  <col className="vb-c-name" />
                  {ANCHORS.map((k) => <col key={k} className="vb-c-anc" />)}
                  {lens.cols.map((c, i) => <col key={i} className={`vb-c-${c.k === 'spark' ? 'spark' : c.k === 'flags' ? 'flags' : 'lens'}`} />)}
                </colgroup>
                <thead>
                  <tr className="vb-grp">
                    <th scope="colgroup" className="vb-th-name" />
                    <th scope="colgroup" colSpan={ANCHORS.length} className="vb-grp-anc">Anchors</th>
                    <th scope="colgroup" colSpan={lens.cols.length} className="vb-grp-lens">{lens.label}</th>
                  </tr>
                  <tr>
                    {th('netuid', 'Subnet', 'Sort by netuid', 'vb-th-name')}
                    {ANCHORS.map((k) => th(k, COL[k].short, `${COL[k].label}: ${COL[k].help}`, `vb-anc vb-anc-${ANCHORS.indexOf(k)} ${k === 'pruneRank' ? 'vb-anc-last' : ''}`))}
                    {lens.cols.map((c) => {
                      if (COL_KEYS.has(c.k)) { const col = COL[c.k as ColKey]; return th(col.key, col.label, col.help, 'vb-th-lens'); }
                      if (c.k === 'age') return th('age', 'Age', 'Days since registration', 'vb-th-lens');
                      return <th key={c.k} scope="col" className={`vb-th-lens vb-th-plain ${c.k === 'flags' ? 'is-left' : ''}`}><span>{lensColLabel(c)}</span></th>;
                    })}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const on = shortlist.has(s.netuid);
                    return (
                      <tr key={s.netuid} data-sn={s.netuid} tabIndex={focusSn === s.netuid || (focusSn == null && s === rows[0]) ? 0 : -1}
                        className={focusSn === s.netuid ? 'is-focus' : ''}
                        aria-label={`${s.netuid} ${s.name}`}
                        onClick={() => open(s.netuid)}
                        onFocus={() => setFocusSn(s.netuid)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); open(s.netuid); } }}>
                        <th scope="row" className="vb-th-name">
                          <div className="vb-name">
                            <Star on={on} onToggle={() => toggleStar(s.netuid)} label={`${s.netuid} ${s.name}`} />
                            <span className="vb-uid">{s.netuid}</span>
                            <span className="vb-nm">{s.name}</span>
                            {s.flags.some((f) => FLAGS[f].tone === 'risk') && <span className="vb-riskdot" title="Has a risk flag" aria-label="Has a risk flag" />}
                          </div>
                        </th>
                        {ANCHORS.map((k) => anchorCell(s, k))}
                        {lens.cols.map((c, i) => lensCell(s, c, i))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length === 0 && (
                <div className="vb-emptyrow">
                  <p>No subnets match.</p>
                  <button type="button" className="vb-link" onClick={() => set({ f: {}, inc: [], exc: [], q: '', sl: false, marked: false })}>Clear search and filters</button>
                </div>
              )}
            </div>
          </section>

          <aside className="vb-rail">
            <ChangeList pass={pass} onOpen={open} />
          </aside>
        </div>
      </div>

      {cur && (
        <SubnetView pass={pass} s={cur} idx={wi} total={walk.length}
          prev={wi > 0 ? walk[wi - 1] : null} next={wi >= 0 && wi < walk.length - 1 ? walk[wi + 1] : null}
          onBack={close} onGo={(n) => set({ sn: n })}
          starred={shortlist.has(cur.netuid)} onStar={() => toggleStar(cur.netuid)}
          range={st.rng} onRange={(r) => set({ rng: r })} />
      )}
      {st.sn != null && !cur && (
        <div className="vb-sv vb-missing">
          <p>Subnet {st.sn} is not in this Pass.</p>
          <button type="button" className="vb-btn" onClick={close}>Back to the Screener</button>
        </div>
      )}
    </div>
  );
}
