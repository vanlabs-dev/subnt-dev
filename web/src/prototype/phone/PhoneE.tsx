// PROTOTYPE, throwaway (issue #30). Variant E, "Mini-chart list": no map on the phone. The page is short
// sections of rows, each row a wide 30-day mini chart with the last 7 days in colour: Watchlist, Turning,
// Biggest moves, Red flags. "See all" opens the full list. The map stays one link away for wide screens.
// Owner, 2026-12-23: the 142-dot map is too crammed to read on a phone.
import { useState } from 'react';
import type { MarketRow } from '../market';
import type { Pass } from '../types';
import type { Logos } from '../screener/Marks';
import { searchRows } from '../screener/Rail';
import { PhoneSubnet, type Period } from './PhoneSubnet';
import { Post, type PostWhat } from './Post';
import { useDocPage } from './docPage';
import { Band, Fresh, IconClose, IconMap, IconSearch, IconShare, MapBox, Row, useScreen, type RowMode } from './shared';
import { ListPage, useSubPage } from './tiles';

type Sec = { k: string; title: string; sub: string; rows: MarketRow[]; mode: RowMode; empty?: string };
const SHOW = 5;

export function PhoneE({ pass, logos }: { pass: Pass; logos: Logos }) {
  const sc = useScreen(pass);
  const [period, setPeriod] = useState<Period>('7D');
  const [post, setPost] = useState<PostWhat | null>(null);
  const [bigMap, setBigMap] = useState(false);
  const [query, setQuery] = useState('');
  const [more, setMore] = useSubPage<string>();
  const open = useDocPage(sc, () => {
    if (post) { setPost(null); return true; }
    if (bigMap) { setBigMap(false); return true; }
    if (more && sc.sel == null) { setMore(null); return true; }
    return false;
  });
  const openRow = (n: number) => { setBigMap(false); open(n); };

  const by7 = sc.m.rows.filter((r) => r.s.cols.ch7.v != null).sort((a, b) => (b.s.cols.ch7.v ?? 0) - (a.s.cols.ch7.v ?? 0));
  const secs: Sec[] = [
    { k: 'watch', title: 'Watchlist', sub: 'Your starred subnets, in this browser only.', mode: 'plain',
      rows: sc.watch.list.map((n) => sc.m.rows.find((r) => r.s.netuid === n)).filter((r) => r != null), empty: 'Open a subnet and tap its star to keep it here.' },
    { k: 'turn', title: 'Turning', sub: 'Moved against their 30-day trend this week.', mode: 'turn', rows: sc.m.turning },
    { k: 'up', title: 'Up most, 7d', sub: 'Largest 7-day price rise.', mode: 'plain', rows: by7 },
    { k: 'down', title: 'Down most, 7d', sub: 'Largest 7-day price fall.', mode: 'plain', rows: [...by7].reverse() },
    { k: 'red', title: 'Red flags', sub: 'Most red signals first. A count, not a score.', mode: 'red', rows: sc.m.redList },
  ];

  if (sc.row) {
    return (
      <div className="ph ph-c is-doc">
        <PhoneSubnet
          key={sc.row.s.netuid} row={sc.row} pass={pass} logo={logos.src[sc.row.s.netuid] ?? null}
          starred={sc.watch.has(sc.row.s.netuid)} onStar={() => sc.watch.toggle(sc.row!.s.netuid)}
          onBack={sc.close} backLabel={more ? secs.find((x) => x.k === more)?.title ?? 'All subnets' : 'Subnets'}
          onPost={() => setPost({ kind: 'subnet', n: sc.row!.s.netuid, period })} period={period} setPeriod={setPeriod}
        />
        {post && <Post what={post} sc={sc} logos={logos} onClose={() => setPost(null)} />}
      </div>
    );
  }

  if (more === 'all') {
    const rows = query ? searchRows(sc.m, query) : [...sc.m.rows].sort((a, b) => (b.s.cols.poolTao.v ?? 0) - (a.s.cols.poolTao.v ?? 0));
    return (
      <div className="ph ph-c is-doc">
        <ListPage title="All subnets" sub={query ? `Matching “${query}”.` : 'Largest pool first.'} rows={rows} logos={logos} mode="plain" onBack={() => setMore(null)} onOpen={open} wide>
          <label className="ph-search is-inline">
            <IconSearch />
            <input id="ph-e-q" type="search" placeholder="Name or SN" aria-label="Search subnets by name or netuid" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </ListPage>
      </div>
    );
  }
  const sec = secs.find((x) => x.k === more);
  if (sec) {
    return (
      <div className="ph ph-c is-doc">
        <ListPage title={sec.title} sub={sec.sub} rows={sec.rows} logos={logos} mode={sec.mode} onBack={() => setMore(null)} onOpen={open} wide />
      </div>
    );
  }

  return (
    <div className="ph ph-c is-doc">
      <header className="ph-head is-sticky">
        <span className="ph-title"><b>Subnets</b><Fresh pass={pass} /></span>
        <button type="button" className="ph-icon" aria-label="Search subnets" onClick={() => { setMore('all'); requestAnimationFrame(() => document.getElementById('ph-e-q')?.focus()); }}><IconSearch /></button>
        <button type="button" className="ph-icon" aria-label="Post view of the quadrants" onClick={() => setPost({ kind: 'tiles' })}><IconShare /></button>
      </header>
      <Band sc={sc} />

      {secs.map((x) => (
        (x.rows.length || x.empty) ? (
          <section key={x.k} className="ph-e-sec" aria-label={x.title}>
            <div className="ph-e-h">
              <h3>{x.title}<span>{x.rows.length}</span></h3>
              {x.rows.length > SHOW && <button type="button" onClick={() => setMore(x.k)}>See all ›</button>}
            </div>
            {x.rows.length
              ? <ul className="ph-rows">{x.rows.slice(0, SHOW).map((r) => <Row key={r.s.netuid} row={r} logo={logos.src[r.s.netuid] ?? null} mode={x.mode} onOpen={openRow} wide />)}</ul>
              : <p className="ph-list-h">{x.empty}</p>}
          </section>
        ) : null
      ))}

      <div className="ph-e-links">
        <button type="button" onClick={() => setMore('all')}>All {sc.m.rows.length} subnets <span>›</span></button>
        <button type="button" onClick={() => setBigMap(true)}><span className="ph-e-ico"><IconMap /></span>Market map, best on a wide screen <span>›</span></button>
      </div>

      {bigMap && (
        <div className="ph-c-big" role="dialog" aria-label="Market map">
          <header className="ph-head">
            <button type="button" className="ph-icon" aria-label="Close the map" onClick={() => setBigMap(false)}><IconClose /></button>
            <span className="ph-title"><b>Market map</b></span>
          </header>
          <MapBox sc={{ ...sc, open: openRow }} logos={logos} className="ph-c-bigmap" />
        </div>
      )}
      {post && <Post what={post} sc={sc} logos={logos} onClose={() => setPost(null)} />}
    </div>
  );
}
