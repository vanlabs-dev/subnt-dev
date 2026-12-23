// PROTOTYPE, throwaway (issue #30). Variant B, "Tab bar": four top-level places in a bottom tab bar,
// each a full screen: Map, Movers (Turning, Red flags, Changes), Watchlist and Search. No sheet.
// A subnet is a page pushed in from the right, with Back; the tab bar stays.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Pass } from '../types';
import type { Logos } from '../screener/Marks';
import { RailLists, searchRows, type Tab } from '../screener/Rail';
import { StarIcon } from '../screener/Parts';
import { PhoneSubnet, type Period } from './PhoneSubnet';
import { Post, type PostWhat } from './Post';
import { Band, Fresh, IconMap, IconMovers, IconSearch, IconShare, IconStar, MapBox, Row, useScreen } from './shared';

type Place = 'map' | 'movers' | 'watch' | 'search';
const PLACES: { k: Place; label: string; Icon: () => React.ReactNode }[] = [
  { k: 'map', label: 'Map', Icon: IconMap },
  { k: 'movers', label: 'Movers', Icon: IconMovers },
  { k: 'watch', label: 'Watchlist', Icon: IconStar },
  { k: 'search', label: 'Search', Icon: IconSearch },
];
const BACK: Record<Place, string> = { map: 'Map', movers: 'Movers', watch: 'Watchlist', search: 'Search' };

export function PhoneB({ pass, logos }: { pass: Pass; logos: Logos }) {
  const sc = useScreen(pass);
  const [place, setPlace] = useState<Place>('map');
  const [tab, setTab] = useState<Tab>('turn');
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<Period>('7D');
  const [post, setPost] = useState<PostWhat | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const act = useMemo(() => ({ onOpen: (n: number) => sc.open(n), onHover: () => {} }), [sc.open]);
  const last = useRef(sc.row);
  if (sc.row) last.current = sc.row;
  const shown = sc.row ?? last.current;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (post) setPost(null); else if (sc.sel != null) sc.close(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [post, sc]);

  const go = (p: Place) => {
    if (sc.sel != null) sc.close();
    setPlace(p);
    if (p === 'search') requestAnimationFrame(() => searchRef.current?.focus());
  };

  const watchRows = sc.watch.list.map((n) => sc.m.rows.find((r) => r.s.netuid === n)).filter((r) => r != null);
  const found = query ? searchRows(sc.m, query) : [...sc.m.rows].sort((a, b) => (b.s.cols.poolTao.v ?? 0) - (a.s.cols.poolTao.v ?? 0));

  return (
    <div className="ph ph-b">
      <section className="ph-b-place" hidden={place !== 'map'} aria-label="Map">
        <header className="ph-head">
          <span className="ph-title"><b>Subnets</b><Fresh pass={pass} /></span>
          <button type="button" className="ph-icon" aria-label="Post view of the map" onClick={() => setPost({ kind: 'map' })}><IconShare /></button>
        </header>
        <Band sc={sc} className="ph-b-band" />
        <MapBox sc={sc} logos={logos} className="ph-b-map" />
      </section>

      <section className="ph-b-place" hidden={place !== 'movers'} aria-label="Movers">
        <header className="ph-head"><span className="ph-title"><b>Movers</b><Fresh pass={pass} /></span></header>
        <div className="ph-b-lists">
          <RailLists m={sc.m} pass={pass} tab={tab} setTab={setTab} query="" setQuery={() => {}} searchRef={searchRef}
            watch={sc.watch} act={act} onEnter={() => {}} only={['turn', 'red', 'change']} noSearch />
        </div>
      </section>

      <section className="ph-b-place" hidden={place !== 'watch'} aria-label="Watchlist">
        <header className="ph-head"><span className="ph-title"><b>Watchlist</b><span className="ph-fresh">{watchRows.length}</span></span></header>
        <div className="ph-scroll">
          {watchRows.length ? (
            <ul className="ph-rows">{watchRows.map((r) => <Row key={r.s.netuid} row={r} logo={logos.src[r.s.netuid] ?? null} mode="plain" onOpen={sc.open} />)}</ul>
          ) : (
            <div className="mm-empty">
              <span className="mm-empty-star"><StarIcon on={false} /></span>
              <p><b>Nothing on your watchlist yet.</b></p>
              <p>Open a subnet and tap its star. The list stays in this browser only.</p>
            </div>
          )}
        </div>
      </section>

      <section className="ph-b-place" hidden={place !== 'search'} aria-label="Search">
        <header className="ph-head is-search">
          <label className="ph-search">
            <IconSearch />
            <input ref={searchRef} type="search" placeholder="Name or SN" aria-label="Search subnets by name or netuid"
              value={query} onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) sc.open(found[0].s.netuid); }} />
          </label>
        </header>
        <div className="ph-scroll">
          {!query && <p className="ph-list-h">All {sc.m.rows.length} subnets by pool TAO</p>}
          {found.length
            ? <ul className="ph-rows">{found.map((r) => <Row key={r.s.netuid} row={r} logo={logos.src[r.s.netuid] ?? null} mode="plain" onOpen={sc.open} />)}</ul>
            : <p className="mm-intro">No subnet matches “{query}”.</p>}
        </div>
      </section>

      <div className={`ph-b-push${sc.row ? ' is-open' : ''}`} aria-hidden={!sc.row}>
        {shown && (
          <PhoneSubnet
            key={shown.s.netuid}
            row={shown} pass={pass} logo={logos.src[shown.s.netuid] ?? null}
            starred={sc.watch.has(shown.s.netuid)} onStar={() => sc.watch.toggle(shown.s.netuid)}
            onBack={sc.close} backLabel={BACK[place]} onPost={() => setPost({ kind: 'subnet', n: shown.s.netuid, period })}
            period={period} setPeriod={setPeriod}
          />
        )}
      </div>

      <nav className="ph-tabbar" aria-label="Places">
        {PLACES.map(({ k, label, Icon }) => (
          <button key={k} type="button" className={place === k ? 'is-on' : ''} aria-current={place === k ? 'page' : undefined} onClick={() => go(k)}>
            <Icon />
            <span>{label}</span>
            {k === 'watch' && sc.watch.list.length > 0 && <i className="ph-tab-n">{sc.watch.list.length}</i>}
          </button>
        ))}
      </nav>

      {post && <Post what={post} sc={sc} logos={logos} onClose={() => setPost(null)} />}
    </div>
  );
}
