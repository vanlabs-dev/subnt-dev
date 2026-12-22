// PROTOTYPE, throwaway (issue #15). Variant H, "Bento": the whole market on one screen as a grid of
// tiles around the market map. Hovering anything lights its dot on the map and the reverse.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { market, type Quadrant } from '../market';
import type { Pass } from '../types';
import { useWatchlist } from '../useWatchlist';
import { ageText, type Hot } from './VariantHParts';
import { MapLegend, MarketMap } from './VariantHMap';
import { NetworkTile, QuadTile, RedTile, TurningTile, WatchTile } from './VariantHTiles';
import { SubnetView } from './VariantHSubnet';
import './VariantH.css';

const readSn = () => {
  const v = new URLSearchParams(location.search).get('sn');
  return v != null && v !== '' && !Number.isNaN(+v) ? +v : null;
};

function go(sn: number | null) {
  const url = new URL(location.href);
  url.searchParams.set('variant', 'H');
  if (sn == null) url.searchParams.delete('sn');
  else url.searchParams.set('sn', String(sn));
  history.pushState(null, '', url);
}

export function VariantH({ pass }: { pass: Pass }) {
  const m = useMemo(() => market(pass), [pass]);
  const w = useWatchlist();
  const [hover, setHover] = useState<Hot>(null);
  const [pin, setPin] = useState<Quadrant | null>(null);
  const [open, setOpen] = useState<number | null>(readSn);
  const [fromRect, setFromRect] = useState<DOMRect | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const mapTile = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const setHot = useCallback((ids: number[] | null, src: 'map' | 'tile' = 'tile') => {
    setHover(ids && ids.length ? { ids: new Set(ids), src } : null);
  }, []);
  const pinHot: Hot = useMemo(
    () => (pin ? { ids: new Set(m.rows.filter((r) => r.quadrant === pin).map((r) => r.s.netuid)), src: 'tile' } : null),
    [pin, m],
  );
  const hot = hover ?? pinHot;

  const onOpen = useCallback((n: number, from?: HTMLElement) => {
    opener.current = from ?? (document.activeElement as HTMLElement | null);
    setFromRect(mapTile.current?.getBoundingClientRect() ?? null);
    setHover(null);
    go(n);
    setOpen(n);
  }, []);

  const close = useCallback(() => {
    go(null);
    setOpen(null);
    const el = opener.current;
    requestAnimationFrame(() => el?.isConnected && el.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    const onPop = () => { setOpen(readSn()); setFromRect(null); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (e.key === 'Escape' && open != null) { e.preventDefault(); close(); return; }
      if (e.key === '/' && !typing && open == null) { e.preventDefault(); search.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  const openRow = open != null ? m.rows.find((r) => r.s.netuid === open) : undefined;
  const unplotted = m.rows.filter((r) => !r.quadrant).length;

  const allLink = (e: React.MouseEvent) => {
    e.preventDefault();
    history.pushState(null, '', '?variant=H&view=all');
    window.dispatchEvent(new Event('proto:nav'));
  };

  return (
    <div className="vh">
      <header className="vh-bar">
        <div className="vh-brand"><span className="vh-logo" aria-hidden />subnt</div>
        <div className="vh-pass">
          <span className="vh-live" aria-hidden />
          Block <b>{pass.block.toLocaleString('en-US')}</b>
          <span className="vh-pass-age">synced {ageText(pass.time)}</span>
        </div>
        <Search m={m} inputRef={search} onOpen={onOpen} setHot={setHot} />
        <a className="vh-all" href="?variant=H&view=all" onClick={allLink}>All subnets</a>
      </header>

      <main className="vh-grid" aria-hidden={open != null || undefined} inert={open != null}>
        <NetworkTile net={m.network} pass={pass} />
        <section className="vh-tile vh-a-map vh-maptile" ref={mapTile} aria-label="Market map">
          <header className="vh-tile-head">
            <h2>Market map<span className="vh-count">{m.rows.length - unplotted}</span></h2>
            <div className="vh-seg vh-axis-toggle" role="group" aria-label="Up axis">
              <button type="button" aria-pressed="true">7d price</button>
              <button type="button" aria-pressed="false" disabled title="Net flow 7d, from 22 Dec 18:00 UTC">Net flow 7d <small>from 22 Dec 18:00 UTC</small></button>
            </div>
          </header>
          <MarketMap rows={m.rows} hot={hot} setHot={setHot} onOpen={onOpen} has={w.has} />
          <MapLegend unplotted={unplotted} />
        </section>
        <TurningTile m={m} hot={hot} setHot={setHot} onOpen={onOpen} w={w} />
        <RedTile m={m} pass={pass} hot={hot} setHot={setHot} onOpen={onOpen} w={w} />
        <WatchTile rows={m.rows} hot={hot} setHot={setHot} onOpen={onOpen} w={w} />
        <QuadTile m={m} hot={hot} setHot={setHot} pin={pin} setPin={setPin} />
      </main>

      {openRow && (
        <div className="vh-scrim" onClick={(e) => e.target === e.currentTarget && close()}>
          <SubnetView key={openRow.s.netuid} r={openRow} pass={pass} starred={w.has(openRow.s.netuid)}
            onStar={() => w.toggle(openRow.s.netuid)} onClose={close} fromRect={fromRect} />
        </div>
      )}
    </div>
  );
}

function Search({ m, inputRef, onOpen, setHot }: {
  m: ReturnType<typeof market>; inputRef: React.RefObject<HTMLInputElement | null>;
  onOpen: (n: number, from?: HTMLElement) => void; setHot: (ids: number[] | null, src?: 'map' | 'tile') => void;
}) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const term = q.trim().toLowerCase();
  const hits = term
    ? m.rows.filter((r) => String(r.s.netuid) === term || r.s.name.toLowerCase().includes(term) || String(r.s.netuid).startsWith(term)).slice(0, 7)
    : [];
  useEffect(() => { setI(0); }, [term]);
  useEffect(() => { setHot(hits[i] ? [hits[i].s.netuid] : null, 'tile'); }, [hits[i]?.s.netuid]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (n: number) => { onOpen(n, inputRef.current ?? undefined); setQ(''); };
  return (
    <div className="vh-search">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
      <input ref={inputRef} value={q} placeholder="Find a subnet" aria-label="Find a subnet by name or number"
        role="combobox" aria-expanded={hits.length > 0} aria-controls="vh-search-list"
        aria-activedescendant={hits[i] ? `vh-hit-${hits[i].s.netuid}` : undefined}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setI((i + 1) % Math.max(1, hits.length)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setI((i - 1 + hits.length) % Math.max(1, hits.length)); }
          if (e.key === 'Enter' && hits[i]) pick(hits[i].s.netuid);
          if (e.key === 'Escape') { setQ(''); e.currentTarget.blur(); }
        }}
        onBlur={() => setTimeout(() => setQ(''), 150)} />
      <kbd aria-hidden>/</kbd>
      {hits.length > 0 && (
        <ul className="vh-hits" id="vh-search-list" role="listbox">
          {hits.map((r, k) => (
            <li key={r.s.netuid} id={`vh-hit-${r.s.netuid}`} role="option" aria-selected={k === i}
              className={k === i ? 'is-on' : ''} onPointerDown={(e) => { e.preventDefault(); pick(r.s.netuid); }} onPointerEnter={() => setI(k)}>
              <span className="vh-n">{r.s.netuid}</span>{r.s.name}
              {r.quadrant && <span className={`vh-hit-q is-${r.quadrant}`} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
