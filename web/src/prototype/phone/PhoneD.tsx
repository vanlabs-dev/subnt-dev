// PROTOTYPE, throwaway (issue #30). Variant D, "Quadrant tiles": the map's four quadrants as a 2x2 grid
// in the map's own places (up this week on top, up over 30 days on the right), each tile its count and
// its biggest movers with mini charts. Tap a tile for its full list. Below, the lists, as in C.
// Owner, 2026-12-23: the 142-dot map is too crammed to read on a phone.
import { useState } from 'react';
import { QUADRANT_LABEL, type Quadrant } from '../market';
import type { Pass } from '../types';
import type { Logos } from '../screener/Marks';
import { StarIcon } from '../screener/Parts';
import { searchRows } from '../screener/Rail';
import { PhoneSubnet, type Period } from './PhoneSubnet';
import { Post, type PostWhat } from './Post';
import { useDocPage } from './docPage';
import { AXIS_SHORT, Band, Fresh, IconSearch, IconShare, Row, useScreen, type RowMode } from './shared';
import { ListPage, Tiles, quadRows, useSubPage } from './tiles';

type List = 'watch' | 'turn' | 'red' | 'all';

export function PhoneD({ pass, logos }: { pass: Pass; logos: Logos }) {
  const sc = useScreen(pass);
  const [list, setList] = useState<List>(() => (sc.watch.list.length ? 'watch' : 'turn'));
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<Period>('7D');
  const [post, setPost] = useState<PostWhat | null>(null);
  const [quad, setQuad] = useSubPage<Quadrant>();
  const open = useDocPage(sc, () => { if (post) { setPost(null); return true; } if (quad && sc.sel == null) { setQuad(null); return true; } return false; });

  if (sc.row) {
    return (
      <div className="ph ph-c is-doc">
        <PhoneSubnet
          key={sc.row.s.netuid} row={sc.row} pass={pass} logo={logos.src[sc.row.s.netuid] ?? null}
          starred={sc.watch.has(sc.row.s.netuid)} onStar={() => sc.watch.toggle(sc.row!.s.netuid)}
          onBack={sc.close} backLabel={quad ? QUADRANT_LABEL[quad] : 'Subnets'}
          onPost={() => setPost({ kind: 'subnet', n: sc.row!.s.netuid, period })} period={period} setPeriod={setPeriod}
        />
        {post && <Post what={post} sc={sc} logos={logos} onClose={() => setPost(null)} />}
      </div>
    );
  }

  if (quad) {
    return (
      <div className="ph ph-c is-doc">
        <ListPage title={QUADRANT_LABEL[quad]} sub={`Biggest ${AXIS_SHORT[sc.up]} move first.`} rows={quadRows(sc, quad)} logos={logos} mode="plain" onBack={() => setQuad(null)} onOpen={open} />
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

  return (
    <div className="ph ph-c is-doc">
      <header className="ph-head is-sticky">
        <span className="ph-title"><b>Subnets</b><Fresh pass={pass} /></span>
        <button type="button" className="ph-icon" aria-label="Search subnets" onClick={() => { setList('all'); requestAnimationFrame(() => document.getElementById('ph-d-q')?.focus()); }}><IconSearch /></button>
        <button type="button" className="ph-icon" aria-label="Post view of the quadrants" onClick={() => setPost({ kind: 'tiles' })}><IconShare /></button>
      </header>
      <Band sc={sc} />
      <Tiles sc={sc} logos={logos} onTile={setQuad} onOpen={open} />

      <div className="ph-c-switch" role="tablist" aria-label="Lists">
        {lists.map((l) => (
          <button key={l.k} type="button" role="tab" aria-selected={list === l.k} className={list === l.k ? 'is-on' : ''} onClick={() => setList(l.k)}>
            {l.label}<span>{l.n}</span>
          </button>
        ))}
      </div>
      {list === 'all' && (
        <label className="ph-search is-inline">
          <IconSearch />
          <input id="ph-d-q" type="search" placeholder="Name or SN" aria-label="Search subnets by name or netuid" value={query} onChange={(e) => setQuery(e.target.value)} />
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
      {post && <Post what={post} sc={sc} logos={logos} onClose={() => setPost(null)} />}
    </div>
  );
}
