// PROTOTYPE, throwaway (issue #15). Variant G "Map hero": a scrolling page that opens big.
// A thin Network band of instruments, the Market map full-bleed and tall, then Turning points
// (cards with a turn chart) beside Red flags (rows with icons), then the Watchlist strip.
// The Subnet view is a sheet that rises over the page; URL ?variant=G&sn=42.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent } from 'react';
import { market, RED_RULES, TURN, type RedKind, type TurnKind } from '../market';
import type { Pass } from '../types';
import { useWatchlist } from '../useWatchlist';
import './VariantG.css';
import { NetworkBand } from './VariantGBand';
import { MarketMap } from './VariantGMap';
import { plural, RedKindBars, RedRow, TurningCard, Why, WatchTile } from './VariantGParts';
import { SubnetSheet } from './VariantGSubnet';

const RED_SHOWN = 10;

function readSn(): number | null {
  const v = new URLSearchParams(location.search).get('sn');
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function VariantG({ pass }: { pass: Pass }) {
  const m = useMemo(() => market(pass), [pass]);
  const stored = useWatchlist();
  // ?watch=8,86 renders a watchlist for review shots without touching the stored one
  const watch = useMemo(() => {
    const raw = new URLSearchParams(location.search).get('watch');
    if (!raw) return stored;
    const list = raw.split(',').map(Number).filter(Number.isFinite);
    return { list, has: (n: number) => list.includes(n), toggle: () => {} };
  }, [stored]);
  const byNet = useMemo(() => new Map(m.rows.map((r) => [r.s.netuid, r])), [m]);

  // ---------- Subnet view, in the URL ----------
  const [urlSn, setUrlSn] = useState<number | null>(readSn);
  const [shown, setShown] = useState<number | null>(() => readSn());
  const [closing, setClosing] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const pushed = useRef(false);

  useEffect(() => {
    const onPop = () => { pushed.current = false; setUrlSn(readSn()); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (urlSn != null) { setShown(urlSn); setClosing(false); return; }
    if (shown == null) return;
    setClosing(true);
    const t = window.setTimeout(() => {
      setShown(null);
      setClosing(false);
      opener.current?.focus({ preventScroll: true });
    }, 260);
    return () => window.clearTimeout(t);
    // shown is read, not tracked: only a URL change starts or ends the sheet
  }, [urlSn]);

  const open = useCallback((n: number, el: HTMLElement | null) => {
    opener.current = el ?? (document.activeElement as HTMLElement | null);
    const u = new URL(location.href);
    u.searchParams.set('variant', 'G');
    u.searchParams.set('sn', String(n));
    history.pushState(null, '', u);
    pushed.current = true;
    setUrlSn(n);
  }, []);

  const close = useCallback(() => {
    if (pushed.current) { history.back(); return; }
    const u = new URL(location.href);
    u.searchParams.delete('sn');
    history.replaceState(null, '', u);
    setUrlSn(null);
  }, []);

  const showAll = useCallback(() => {
    const u = new URL(location.href);
    u.search = '';
    u.searchParams.set('variant', 'G');
    u.searchParams.set('view', 'all');
    history.pushState(null, '', u);
    window.dispatchEvent(new Event('proto:nav'));
  }, []);

  useEffect(() => {
    if (shown == null) return;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = prev; };
  }, [shown]);

  // ---------- Search ----------
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/^sn\s*/, '');
    if (!t) return [];
    return m.rows
      .filter((r) => r.s.name.toLowerCase().includes(t) || String(r.s.netuid).startsWith(t))
      .sort((a, b) => Number(String(b.s.netuid) === t) - Number(String(a.s.netuid) === t) || a.s.netuid - b.s.netuid);
  }, [q, m]);
  const match = useMemo(() => (q.trim() ? new Set(results.map((r) => r.s.netuid)) : null), [q, results]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (e.key === 'Escape' && shown != null && !closing) { e.preventDefault(); close(); return; }
      if (e.key === '/' && !typing && shown == null) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown, closing, close]);

  const onSearchKey = (e: RKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, Math.min(results.length, 8) - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter' && results[active]) { e.preventDefault(); open(results[active].s.netuid, searchRef.current); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQ(''); searchRef.current?.blur(); }
  };

  const search = (
    <div className="vg-search">
      <svg width={14} height={14} viewBox="0 0 16 16" aria-hidden className="vg-search-ico"><circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      <input
        ref={searchRef}
        type="search"
        value={q}
        placeholder="Find a subnet"
        aria-label="Find a subnet by name or number"
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls="vg-results"
        aria-activedescendant={results[active] ? `vg-res-${results[active].s.netuid}` : undefined}
        onChange={(e) => { setQ(e.target.value); setActive(0); }}
        onKeyDown={onSearchKey}
      />
      <kbd className="vg-kbd" aria-hidden>/</kbd>
      {results.length > 0 && (
        <ul id="vg-results" className="vg-results" role="listbox">
          {results.slice(0, 8).map((r, i) => (
            <li key={r.s.netuid} id={`vg-res-${r.s.netuid}`} role="option" aria-selected={i === active} className={i === active ? 'is-active' : ''}
              onPointerDown={(e) => { e.preventDefault(); open(r.s.netuid, searchRef.current); }} onPointerEnter={() => setActive(i)}>
              <span className="vg-sn">SN{r.s.netuid}</span>
              <span className="vg-res-name">{r.s.name}</span>
              {r.reds.length > 0 && <span className={`vg-heat vg-h${Math.min(3, r.reds.length)}`}>{r.reds.length}</span>}
            </li>
          ))}
          {results.length > 8 && <li className="vg-res-more" aria-hidden>{results.length - 8} more lit on the map</li>}
        </ul>
      )}
    </div>
  );

  // ---------- Red flags ----------
  const [redKind, setRedKind] = useState<RedKind | null>(null);
  const [allReds, setAllReds] = useState(false);
  const reds = redKind ? m.redList.filter((r) => r.reds.includes(redKind)) : m.redList;
  const redsShown = allReds ? reds : reds.slice(0, RED_SHOWN);

  const watched = watch.list.map((n) => byNet.get(n)).filter((r): r is NonNullable<typeof r> => !!r);
  const sheetRow = shown != null ? byNet.get(shown) : undefined;

  return (
    <div className="vg">
      <div
        className={`vg-page${sheetRow && !closing ? ' is-under' : ''}`}
        style={sheetRow ? { transformOrigin: `50% ${window.scrollY + window.innerHeight / 2}px` } : undefined}
        aria-hidden={sheetRow && !closing ? true : undefined}
      >
        <NetworkBand net={m.network} pass={pass} rows={m.rows} search={search} onAll={showAll} />
        <main>
          <MarketMap rows={m.rows} pass={pass} has={watch.has} match={match} onOpen={open} />

          <div className="vg-cols">
            <section className="vg-sec vg-turning" aria-labelledby="vg-turn-title">
              <header className="vg-sec-head">
                <h2 id="vg-turn-title" className="vg-hd2">Turning points <span className="vg-count">{m.turning.length}</span></h2>
                <Why label="Rules">
                  {(Object.keys(TURN) as TurnKind[]).map((k) => <span key={k} className="vg-rule"><b>{TURN[k].label}:</b> {TURN[k].rule}.</span>)}
                </Why>
              </header>
              {m.turning.length ? (
                <div className="vg-cards">
                  {m.turning.map((r, i) => <TurningCard key={r.s.netuid} r={r} i={i} pass={pass} watch={watch} onOpen={open} />)}
                </div>
              ) : <p className="vg-quiet">No subnet meets a turning rule in this pass.</p>}
            </section>

            <section className="vg-sec vg-reds" aria-labelledby="vg-red-title">
              <header className="vg-sec-head">
                <h2 id="vg-red-title" className="vg-hd2">Red flags <span className="vg-count">{plural(m.redList.length, 'subnet')}</span></h2>
                <Why label="Rules">{RED_RULES.map((t) => <span key={t} className="vg-rule">{t}.</span>)}</Why>
              </header>
              <RedKindBars rows={m.redList} active={redKind} onPick={(k) => { setRedKind(k); setAllReds(false); }} />
              <ul className="vg-redlist">
                {redsShown.map((r, i) => <RedRow key={r.s.netuid} r={r} i={i} pass={pass} watch={watch} onOpen={open} />)}
              </ul>
              {reds.length > RED_SHOWN && (
                <button type="button" className="vg-more" onClick={() => setAllReds((a) => !a)}>
                  {allReds ? 'Show fewer' : `Show all ${reds.length}`}
                </button>
              )}
            </section>
          </div>

          <section className="vg-sec vg-watch" aria-labelledby="vg-watch-title">
            <header className="vg-sec-head">
              <h2 id="vg-watch-title" className="vg-hd2">Watchlist <span className="vg-count">{watched.length || ''}</span></h2>
              <span className="vg-quiet">Saved in this browser only</span>
            </header>
            {watched.length ? (
              <ul className="vg-strip">
                {watched.map((r) => <WatchTile key={r.s.netuid} r={r} pass={pass} watch={watch} onOpen={open} />)}
              </ul>
            ) : (
              <div className="vg-strip-empty">
                <div className="vg-ghosts" aria-hidden><span /><span /><span /></div>
                <p>Star a subnet on a card, a row or its page to keep it here with its 7 day chart. It gets a ring on the map.</p>
              </div>
            )}
          </section>

          <footer className="vg-foot">
            <button type="button" className="vg-link" onClick={showAll}>All {m.rows.length} subnets as a table →</button>
            <span>Block {pass.block.toLocaleString('en-US')} · {new Date(pass.time).toUTCString().replace(' GMT', ' UTC')}</span>
          </footer>
        </main>
      </div>
      {sheetRow && <SubnetSheet key={sheetRow.s.netuid} r={sheetRow} pass={pass} watch={watch} onClose={close} closing={closing} />}
    </div>
  );
}
