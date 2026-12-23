// PROTOTYPE, throwaway (issue #30). Layers over the phone screener: the watchlist and search lists, the subnet
// page and the post view. Each layer slides in from the right over the page and scrolls on its own.
import { useEffect, useState } from 'react';
import type { Logos } from '../screener/Marks';
import { StarIcon } from '../screener/Parts';
import { searchRows } from '../screener/Rail';
import { PhoneSubnet, type Period } from './PhoneSubnet';
import { Post, type PostWhat } from './Post';
import { IconSearch, IconShare, IconStar, type Screen } from './shared';
import { ListPage } from './lists';

export type Extra = 'watch' | 'all' | null;

export function useOverlays() {
  const [extra, setExtra] = useState<Extra>(null);
  const [post, setPost] = useState<PostWhat | null>(null);
  const [period, setPeriod] = useState<Period>('7D');
  return { extra, setExtra, post, setPost, period, setPeriod };
}
export type Ov = ReturnType<typeof useOverlays>;

// the header's watchlist, search and share buttons
export function HeadTools({ ov, post }: { ov: Ov; post: PostWhat }) {
  return (
    <>
      <button type="button" className="ph-icon" aria-label="Watchlist" onClick={() => ov.setExtra('watch')}><IconStar /></button>
      <button type="button" className="ph-icon" aria-label="Search subnets" onClick={() => { ov.setExtra('all'); requestAnimationFrame(() => document.getElementById('ph-ov-q')?.focus()); }}><IconSearch /></button>
      <button type="button" className="ph-icon" aria-label="Post view" onClick={() => ov.setPost(post)}><IconShare /></button>
    </>
  );
}

export function Overlays({ sc, logos, ov, home }: { sc: Screen; logos: Logos; ov: Ov; home: string }) {
  const [query, setQuery] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (ov.post) ov.setPost(null); else if (sc.sel != null) sc.close(); else if (ov.extra) ov.setExtra(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ov, sc]);

  const watchRows = sc.watch.list.map((n) => sc.m.rows.find((r) => r.s.netuid === n)).filter((r) => r != null);
  const allRows = query ? searchRows(sc.m, query) : [...sc.m.rows].sort((a, b) => (b.s.cols.poolTao.v ?? 0) - (a.s.cols.poolTao.v ?? 0));

  return (
    <>
      {ov.extra && (
        <div className="ph-layer" role="dialog" aria-label={ov.extra === 'watch' ? 'Watchlist' : 'All subnets'}>
          {ov.extra === 'watch' ? (
            <ListPage title="Watchlist" sub="Your starred subnets, in this browser only." rows={watchRows} logos={logos} mode="plain" onBack={() => ov.setExtra(null)} onOpen={sc.open} wide>
              {!watchRows.length && (
                <div className="mm-empty">
                  <span className="mm-empty-star"><StarIcon on={false} /></span>
                  <p><b>Nothing on your watchlist yet.</b></p>
                  <p>Open a subnet and tap its star.</p>
                </div>
              )}
            </ListPage>
          ) : (
            <ListPage title="All subnets" sub={query ? `Matching “${query}”.` : 'Largest pool first.'} rows={allRows} logos={logos} mode="plain" onBack={() => ov.setExtra(null)} onOpen={sc.open} wide>
              <label className="ph-search is-inline">
                <IconSearch />
                <input id="ph-ov-q" type="search" placeholder="Name or SN" aria-label="Search subnets by name or netuid" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <a className="mm-all" href="?view=all" onClick={(e) => {
                e.preventDefault();
                history.pushState({ fromScreener: true }, '', '?view=all');
                window.dispatchEvent(new Event('proto:nav'));
              }}>Every figure, all {sc.m.rows.length} subnets →</a>
            </ListPage>
          )}
        </div>
      )}
      {sc.row && (
        <div className="ph-layer is-top" role="dialog" aria-label={sc.row.s.name}>
          <PhoneSubnet
            key={sc.row.s.netuid} row={sc.row} pass={sc.pass} logo={logos.src[sc.row.s.netuid] ?? null}
            starred={sc.watch.has(sc.row.s.netuid)} onStar={() => sc.watch.toggle(sc.row!.s.netuid)}
            onBack={sc.close} backLabel={ov.extra === 'watch' ? 'Watchlist' : ov.extra === 'all' ? 'All' : home}
            onPost={() => ov.setPost({ kind: 'subnet', n: sc.row!.s.netuid, period: ov.period })} period={ov.period} setPeriod={ov.setPeriod}
          />
        </div>
      )}
      {ov.post && <Post what={ov.post} sc={sc} logos={logos} onClose={() => ov.setPost(null)} />}
    </>
  );
}
