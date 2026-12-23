// PROTOTYPE, throwaway (issue #28). All subnets on the screener design, three layouts on ?view=all&tv=:
// A "Sheet" every column at once, B "Lens" one group (phone: one figure) at a time, C "Chart rows" that open
// to every figure. Search, the watchlist filter, sort and the open subnet are shared; only the body differs.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { market } from '../market';
import type { Pass } from '../types';
import { useWatchlist } from '../useWatchlist';
import { PrototypeSwitcher } from '../PrototypeSwitcher';
import { wantsPhone } from '../phone/Phone';
import { PhoneSubnet, type Period } from '../phone/PhoneSubnet';
import '../phone/phone.css';
import './map-marks.css';
import './all-subnets.css';
import { ago } from './Parts';
import { useLogos } from './Marks';
import { SubnetView } from './Subnet';
import { tokenVars } from './tokens';
import { firstDesc, sortRows, type Sort } from './AllParts';
import { AllSheet } from './AllSheet';
import { AllLens } from './AllLens';
import { AllRows } from './AllRows';

const LAYOUTS = [
  { key: 'A', name: 'Sheet' },
  { key: 'B', name: 'Lens' },
  { key: 'C', name: 'Chart rows' },
];
const readTv = () => {
  const v = new URLSearchParams(location.search).get('tv');
  return LAYOUTS.some((l) => l.key === v) ? v! : 'A';
};

export function AllSubnets({ pass }: { pass: Pass }) {
  const logos = useLogos();
  const m = useMemo(() => market(pass), [pass]);
  const watch = useWatchlist();
  const phone = useMemo(() => wantsPhone(), []);
  const [tv, setTv] = useState(readTv);
  const [query, setQuery] = useState('');
  const [watchOnly, setWatchOnly] = useState(false);
  const [sort, setSort] = useState<Sort>({ key: 'poolTao', desc: true });
  const [sel, setSel] = useState<number | null>(null);
  const [period, setPeriod] = useState<Period>('7D');
  const opener = useRef<HTMLElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const changeTv = (k: string) => {
    const url = new URL(location.href);
    url.searchParams.set('tv', k);
    history.replaceState(history.state, '', url);
    setTv(k);
  };

  const onSort = useCallback((key: string) => {
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: firstDesc(key) }));
  }, []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const num = /^\d+$/.test(q) ? Number(q) : null;
    const out = m.rows.filter((r) => {
      if (watchOnly && !watch.has(r.s.netuid)) return false;
      if (!q) return true;
      return r.s.netuid === num || r.s.name.toLowerCase().includes(q) || `sn${r.s.netuid}` === q;
    });
    return sortRows(out, sort);
  }, [m, query, watchOnly, watch, sort]);

  const open = useCallback((n: number, el?: HTMLElement) => { opener.current = el ?? null; setSel(n); }, []);
  const close = useCallback(() => {
    setSel(null);
    const el = opener.current;
    requestAnimationFrame(() => el?.isConnected && el.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.closest('input, textarea, select, [contenteditable="true"]');
      if (e.key === 'Escape' && sel != null) { e.preventDefault(); close(); return; }
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel, close]);

  const back = () => {
    if ((history.state as { fromScreener?: boolean } | null)?.fromScreener) { history.back(); return; }
    history.pushState(null, '', '/');
    window.dispatchEvent(new Event('proto:nav'));
  };

  if (!logos) return null;
  const selRow = sel != null ? m.rows.find((r) => r.s.netuid === sel) : undefined;
  const a = ago(pass.time);
  const body = { rows, pass, logos, watch, sort, onSort, setSort, open, sel, phone };

  return (
    <div className={`mm as-root${phone ? ' ph-root is-phone' : ''}`} style={tokenVars}>
      <header className="as-head">
        <button type="button" className="as-back" onClick={back} aria-label="Back to the screener">
          <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M12.5 4.5L7 10l5.5 5.5" /></svg>
          {phone ? null : <span>Screener</span>}
        </button>
        <h1 className="as-title">All subnets <span>{rows.length === m.rows.length ? m.rows.length : `${rows.length} of ${m.rows.length}`}</span></h1>
        {!phone && <span className="as-pass">Block {pass.block.toLocaleString('en-US')} · {a.text}</span>}
        <div className="as-tools">
          <label className="as-search">
            <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.5" /></svg>
            <input ref={searchRef} type="search" placeholder={phone ? 'Name or SN' : 'Search name or SN'} aria-label="Search subnets by name or netuid"
              value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery(''); } }} />
            {!phone && <kbd aria-hidden>/</kbd>}
          </label>
          <button type="button" className={`as-toggle${watchOnly ? ' is-on' : ''}`} aria-pressed={watchOnly} onClick={() => setWatchOnly(!watchOnly)}
            title="Show only your watchlist">
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden><path d="M10 2.2l2.35 4.9 5.35.7-3.9 3.73.97 5.32L10 14.3l-4.77 2.55.97-5.32L2.3 7.8l5.35-.7z" fill={watchOnly ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
            {phone ? <span className="mm-sr">Watchlist only</span> : <span>Watchlist <small>{watch.list.length}</small></span>}
          </button>
        </div>
      </header>

      <main className={`as-main is-${tv}`}>
        {rows.length === 0 ? (
          <p className="as-none">{watchOnly && !query ? 'Nothing on your watchlist yet. Star a subnet to add it.' : `No subnet matches “${query}”.`}</p>
        ) : tv === 'A' ? <AllSheet {...body} />
          : tv === 'B' ? <AllLens {...body} />
          : <AllRows {...body} />}
      </main>

      {selRow && !phone && (
        <aside className="mm-rail is-wide as-panel" aria-label="Subnet view">
          <div className="mm-rail-pane mm-sub-pane is-anim" key={selRow.s.netuid}>
            <SubnetView row={selRow} pass={pass} logo={logos.src[selRow.s.netuid] ?? null} starred={watch.has(selRow.s.netuid)}
              onStar={() => watch.toggle(selRow.s.netuid)} onClose={close} backLabel="All subnets" focusBack />
          </div>
        </aside>
      )}
      {selRow && phone && (
        <div className="ph-layer is-top" role="dialog" aria-label={selRow.s.name}>
          <PhoneSubnet key={selRow.s.netuid} row={selRow} pass={pass} logo={logos.src[selRow.s.netuid] ?? null}
            starred={watch.has(selRow.s.netuid)} onStar={() => watch.toggle(selRow.s.netuid)} onBack={close} backLabel="All"
            onPost={() => {}} period={period} setPeriod={setPeriod} />
        </div>
      )}
      <PrototypeSwitcher variants={LAYOUTS} current={tv} onChange={changeTv} />
    </div>
  );
}

export type BodyProps = {
  rows: ReturnType<typeof market>['rows']; pass: Pass; logos: NonNullable<ReturnType<typeof useLogos>>;
  watch: ReturnType<typeof useWatchlist>; sort: Sort; onSort: (key: string) => void; setSort: (s: Sort) => void;
  open: (n: number, el?: HTMLElement) => void; sel: number | null; phone: boolean;
};
