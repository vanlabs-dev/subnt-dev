// PROTOTYPE, throwaway (issue #30). Variant C, "List first": one plain scrolling page, no sheet and no
// tab bar. A map card leads (tap it for the full map), then a sticky switch over rows with mini charts:
// Watchlist, Turning, Red flags, All. A subnet is an ordinary page; Back returns to the same scroll spot.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Pass } from '../types';
import type { Logos } from '../screener/Marks';
import { StarIcon } from '../screener/Parts';
import { searchRows } from '../screener/Rail';
import { T } from '../screener/tokens';
import { PhoneSubnet, type Period } from './PhoneSubnet';
import { Post, type PostWhat } from './Post';
import { AXIS_SHORT, Band, Fresh, IconClose, IconExpand, IconSearch, IconShare, MapBox, Row, useScreen, type RowMode } from './shared';

type List = 'watch' | 'turn' | 'red' | 'all';

export function PhoneC({ pass, logos }: { pass: Pass; logos: Logos }) {
  const sc = useScreen(pass);
  const [list, setList] = useState<List>(() => (sc.watch.list.length ? 'watch' : 'turn'));
  const [query, setQuery] = useState('');
  const [bigMap, setBigMap] = useState(false);
  const [period, setPeriod] = useState<Period>('7D');
  const [post, setPost] = useState<PostWhat | null>(null);
  const scrollY = useRef(0);

  // the page scrolls as a document, so the page behind the overscroll is map grey too
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.background;
    html.style.background = T.map;
    return () => { html.style.background = prev; };
  }, []);

  // remember the home scroll spot when a subnet opens, and put it back on return
  const wasSel = useRef(sc.sel);
  useLayoutEffect(() => {
    if (sc.sel != null && wasSel.current == null) window.scrollTo(0, 0);
    if (sc.sel == null && wasSel.current != null) window.scrollTo(0, scrollY.current);
    wasSel.current = sc.sel;
  }, [sc.sel]);
  const open = (n: number) => { if (sc.sel == null) scrollY.current = window.scrollY; setBigMap(false); sc.open(n); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (post) setPost(null); else if (bigMap) setBigMap(false); else if (sc.sel != null) sc.close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [post, bigMap, sc]);

  if (sc.row) {
    return (
      <div className="ph ph-c is-doc">
        <PhoneSubnet
          key={sc.row.s.netuid}
          row={sc.row} pass={pass} logo={logos.src[sc.row.s.netuid] ?? null}
          starred={sc.watch.has(sc.row.s.netuid)} onStar={() => sc.watch.toggle(sc.row!.s.netuid)}
          onBack={sc.close} backLabel="Subnets" onPost={() => setPost({ kind: 'subnet', n: sc.row!.s.netuid, period })}
          period={period} setPeriod={setPeriod}
        />
        {post && <Post what={post} sc={sc} logos={logos} onClose={() => setPost(null)} />}
      </div>
    );
  }

  const lists: { k: List; label: string; n: number }[] = [
    { k: 'watch', label: 'Watchlist', n: sc.watch.list.length },
    { k: 'turn', label: 'Turning', n: sc.m.turning.length },
    { k: 'red', label: 'Red flags', n: sc.m.redList.length },
    { k: 'all', label: 'All', n: sc.m.rows.length },
  ];
  const rows = list === 'watch'
    ? sc.watch.list.map((n) => sc.m.rows.find((r) => r.s.netuid === n)).filter((r) => r != null)
    : list === 'turn' ? sc.m.turning
    : list === 'red' ? sc.m.redList
    : query ? searchRows(sc.m, query) : [...sc.m.rows].sort((a, b) => (b.s.cols.poolTao.v ?? 0) - (a.s.cols.poolTao.v ?? 0));
  const mode: RowMode = list === 'turn' ? 'turn' : list === 'red' ? 'red' : 'plain';
  const q = sc.m.rows.reduce((acc, r) => { if (r.quadrant) acc[r.quadrant]++; return acc; }, { turningUp: 0, strong: 0, turningDown: 0, weak: 0 });

  return (
    <div className="ph ph-c is-doc">
      <header className="ph-head is-sticky">
        <span className="ph-title"><b>Subnets</b><Fresh pass={pass} /></span>
        <button type="button" className="ph-icon" aria-label="Search subnets" onClick={() => { setList('all'); requestAnimationFrame(() => document.getElementById('ph-c-q')?.focus()); }}><IconSearch /></button>
        <button type="button" className="ph-icon" aria-label="Post view of the map" onClick={() => setPost({ kind: 'map' })}><IconShare /></button>
      </header>

      <button type="button" className="ph-c-card" onClick={() => setBigMap(true)} aria-label="Open the full market map">
        <MapBox sc={sc} logos={logos} strip={false} controls={false} still top={36} />
        <span className="ph-c-card-tag"><IconExpand />Up: {AXIS_SHORT[sc.up]}</span>
      </button>
      <dl className="ph-c-quads" aria-label="Subnets per quadrant">
        <div><dt>Turning up</dt><dd className="is-up">{q.turningUp}</dd></div>
        <div><dt>Strong</dt><dd>{q.strong}</dd></div>
        <div><dt>Turning down</dt><dd className="is-down">{q.turningDown}</dd></div>
        <div><dt>Weak</dt><dd>{q.weak}</dd></div>
      </dl>

      <Band sc={sc} />

      <div className="ph-c-switch" role="tablist" aria-label="Lists">
        {lists.map((l) => (
          <button key={l.k} type="button" role="tab" aria-selected={list === l.k} className={list === l.k ? 'is-on' : ''}
            onClick={() => setList(l.k)}>
            {l.label}<span>{l.n}</span>
          </button>
        ))}
      </div>

      {list === 'all' && (
        <label className="ph-search is-inline">
          <IconSearch />
          <input id="ph-c-q" type="search" placeholder="Name or SN" aria-label="Search subnets by name or netuid" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      )}
      {list === 'watch' && !rows.length ? (
        <div className="mm-empty">
          <span className="mm-empty-star"><StarIcon on={false} /></span>
          <p><b>Nothing on your watchlist yet.</b></p>
          <p>Open a subnet and tap its star. The list stays in this browser only.</p>
        </div>
      ) : (
        <ul className="ph-rows">{rows.map((r) => <Row key={r.s.netuid} row={r} logo={logos.src[r.s.netuid] ?? null} mode={mode} onOpen={open} />)}</ul>
      )}

      {bigMap && (
        <div className="ph-c-big" role="dialog" aria-label="Market map">
          <header className="ph-head">
            <button type="button" className="ph-icon" aria-label="Close the map" onClick={() => setBigMap(false)}><IconClose /></button>
            <span className="ph-title"><b>Market map</b></span>
            <button type="button" className="ph-icon" aria-label="Post view of the map" onClick={() => setPost({ kind: 'map' })}><IconShare /></button>
          </header>
          <MapBox sc={{ ...sc, open }} logos={logos} className="ph-c-bigmap" />
        </div>
      )}
      {post && <Post what={post} sc={sc} logos={logos} onClose={() => setPost(null)} />}
    </div>
  );
}
