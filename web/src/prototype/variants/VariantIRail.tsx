// PROTOTYPE, throwaway (issue #15). Variant I rail: search, then three tabs of compact charted items.
import { useMemo, useState } from 'react';
import { RED_LABEL, RED_RULES, RISK_FLAGS, TURN, QUADRANT_LABEL, type Market, type MarketRow, type RedKind } from '../market';
import type { Pass } from '../types';
import { HEAT, HeatPips, QUAD_TONE, Spark, Star, StarIcon, StatusMark, heat, signed } from './VariantIParts';

export type Tab = 'turn' | 'red' | 'watch';
type Watch = { list: number[]; has: (n: number) => boolean; toggle: (n: number) => void };
type Act = { onOpen: (n: number, el: HTMLElement) => void; onHover: (n: number | null) => void };

const RED_KINDS: RedKind[] = [...RISK_FLAGS, 'shortsAtCap', 'pruneDanger', 'gateCrossed'];

function Item({ row, pass, watch, act, mode, why, onWhy }: {
  row: MarketRow; pass: Pass; watch: Watch; act: Act; mode: 'turn' | 'red' | 'plain';
  why?: boolean; onWhy?: () => void;
}) {
  const s = row.s;
  const ch7 = s.cols.ch7;
  const turnTone = row.turns[0] ? TURN[row.turns[0].kind].tone : null;
  return (
    <li className={`vi-item${why ? ' is-why' : ''}`} onPointerEnter={(e) => { if (e.pointerType === 'mouse') act.onHover(s.netuid); }}>
      <button type="button" className="vi-item-main" onClick={(e) => act.onOpen(s.netuid, e.currentTarget)} data-n={s.netuid}>
        <span className={`vi-item-chart${turnTone ? ` is-${turnTone}` : ''}`}>
          {mode === 'turn'
            ? <Spark points={s.history.daily.slice(-31)} tail={7} w={84} h={34} />
            : <Spark points={s.history.hourly} w={72} h={30} />}
        </span>
        <span className="vi-item-body">
          <span className="vi-item-name"><span className="vi-sn">SN{s.netuid}</span><b>{s.name}</b></span>
          {mode === 'turn' && (
            <span className="vi-item-sub">
              {row.turns.map((t) => <span key={t.kind} className={`vi-chip is-${TURN[t.kind].tone}`}>{TURN[t.kind].label}</span>)}
              <span className="vi-item-detail">{row.turns[0]?.detail}</span>
            </span>
          )}
          {mode === 'red' && (
            <span className="vi-item-sub">
              {row.reds.map((r) => <span key={r} className="vi-chip is-red" style={{ '--c': HEAT[heat(row.reds.length)] } as React.CSSProperties}>{RED_LABEL[r]}</span>)}
            </span>
          )}
          {mode === 'plain' && (
            <span className="vi-item-sub">
              {row.quadrant
                ? <span className="vi-q-dot" style={{ '--c': QUAD_TONE[row.quadrant] } as React.CSSProperties}>{QUADRANT_LABEL[row.quadrant]}</span>
                : <span className="vi-q-dot is-none">Too young to plot</span>}
              {row.turns.map((t) => <span key={t.kind} className={`vi-chip is-${TURN[t.kind].tone}`}>{TURN[t.kind].label}</span>)}
              {row.reds.length > 0 && <HeatPips n={row.reds.length} />}
            </span>
          )}
        </span>
        <span className="vi-item-fig">
          <b className={ch7.v == null ? '' : ch7.v >= 0 ? 'is-up' : 'is-down'}>{ch7.v == null ? '–' : signed(ch7.v)}</b>
          <i>7d</i>
        </span>
      </button>
      <span className="vi-item-side">
        {ch7.s !== 'ok' && <StatusMark fig={ch7} pass={pass} label={`SN${s.netuid} 7d change`} />}
        <Star on={watch.has(s.netuid)} onToggle={() => watch.toggle(s.netuid)} name={s.name} />
        {onWhy && <button type="button" className="vi-why" aria-expanded={why} onClick={onWhy}>Why?</button>}
      </span>
      {why && (
        <div className="vi-rule">
          {row.turns.map((t) => <p key={t.kind}><b>{TURN[t.kind].label}:</b> {TURN[t.kind].rule}.</p>)}
          {mode === 'red' && <ul>{RED_RULES.map((r) => <li key={r}>{r}</li>)}</ul>}
        </div>
      )}
    </li>
  );
}

function Turning({ m, pass, watch, act }: { m: Market; pass: Pass; watch: Watch; act: Act }) {
  const [why, setWhy] = useState<number | null>(null);
  return (
    <>
      <p className="vi-intro">
        <b>{m.turning.length}</b> subnets moved against their trend. The bright part of each line is the last 7 days.
      </p>
      <ul className="vi-list">
        {m.turning.map((r) => (
          <Item key={r.s.netuid} row={r} pass={pass} watch={watch} act={act} mode="turn"
            why={why === r.s.netuid} onWhy={() => setWhy(why === r.s.netuid ? null : r.s.netuid)} />
        ))}
      </ul>
    </>
  );
}

function Reds({ m, pass, watch, act }: { m: Market; pass: Pass; watch: Watch; act: Act }) {
  const [only, setOnly] = useState<RedKind | null>(null);
  const [rules, setRules] = useState(false);
  const counts = useMemo(() => {
    const c = Object.fromEntries(RED_KINDS.map((k) => [k, 0])) as Record<RedKind, number>;
    for (const r of m.redList) for (const k of r.reds) c[k] = (c[k] ?? 0) + 1;
    return c;
  }, [m]);
  const max = Math.max(1, ...Object.values(counts));
  const fullest = Math.max(0, ...m.rows.map((r) => r.s.cols.shortCapUsedPct.v ?? 0));
  const list = only ? m.redList.filter((r) => r.reds.includes(only)) : m.redList;
  const groups = [...new Set(list.map((r) => r.reds.length))].sort((a, b) => b - a);
  return (
    <>
      <div className="vi-hist" role="group" aria-label="Red signals across the market, tap one to filter">
        {RED_KINDS.map((k) => (
          <button key={k} type="button" className={`vi-hist-row${only === k ? ' is-on' : ''}${counts[k] ? '' : ' is-zero'}`}
            aria-pressed={only === k} disabled={!counts[k]} onClick={() => setOnly(only === k ? null : k)}>
            <span className="vi-hist-l">{RED_LABEL[k]}</span>
            <span className="vi-hist-bar"><i style={{ width: `${(counts[k] / max) * 100}%` }} /></span>
            <span className="vi-hist-n">{counts[k]}</span>
            {k === 'shortsAtCap' && !counts[k] && <span className="vi-hist-note">fullest {Math.round(fullest)}% used</span>}
          </button>
        ))}
      </div>
      <p className="vi-intro">
        <b>{m.redList.length}</b> subnets carry red signals. Ordered by how many apply, a count, not a score.{' '}
        <button type="button" className="vi-why" aria-expanded={rules} onClick={() => setRules(!rules)}>Rules</button>
      </p>
      {rules && <ul className="vi-rule vi-rule-top">{RED_RULES.map((r) => <li key={r}>{r}</li>)}</ul>}
      {groups.map((g) => (
        <section key={g} className="vi-group">
          <h3 className="vi-group-h"><HeatPips n={g} /> {g} signal{g === 1 ? '' : 's'} <span>{list.filter((r) => r.reds.length === g).length}</span></h3>
          <ul className="vi-list">
            {list.filter((r) => r.reds.length === g).map((r) => (
              <Item key={r.s.netuid} row={r} pass={pass} watch={watch} act={act} mode="red" />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Watchlist({ m, pass, watch, act }: { m: Market; pass: Pass; watch: Watch; act: Act }) {
  const rows = watch.list.map((n) => m.rows.find((r) => r.s.netuid === n)).filter((r): r is MarketRow => !!r);
  if (!rows.length) {
    return (
      <div className="vi-empty">
        <span className="vi-empty-star"><StarIcon on={false} /></span>
        <p><b>Nothing on your watchlist yet.</b></p>
        <p>Tap the star on any subnet to keep it here and ringed on the map. It stays in this browser only.</p>
      </div>
    );
  }
  return (
    <ul className="vi-list">
      {rows.map((r) => <Item key={r.s.netuid} row={r} pass={pass} watch={watch} act={act} mode="plain" />)}
    </ul>
  );
}

export function searchRows(m: Market, q: string): MarketRow[] {
  const t = q.trim().toLowerCase().replace(/^sn\s*/, '');
  if (!t) return [];
  const num = /^\d+$/.test(t) ? Number(t) : null;
  return m.rows
    .filter((r) => (num != null ? String(r.s.netuid).startsWith(t) : r.s.name.toLowerCase().includes(t)))
    .sort((a, b) => (num != null ? Number(b.s.netuid === num) - Number(a.s.netuid === num) || a.s.netuid - b.s.netuid : 0))
    .slice(0, 14);
}

export function RailLists({ m, pass, tab, setTab, query, setQuery, searchRef, watch, act, onEnter }: {
  m: Market; pass: Pass; tab: Tab; setTab: (t: Tab) => void; query: string; setQuery: (q: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>; watch: Watch; act: Act; onEnter: () => void;
}) {
  const tabs: { k: Tab; label: string; n: number }[] = [
    { k: 'turn', label: 'Turning points', n: m.turning.length },
    { k: 'red', label: 'Red flags', n: m.redList.length },
    { k: 'watch', label: 'Watchlist', n: watch.list.length },
  ];
  const found = searchRows(m, query);
  const idx = tabs.findIndex((t) => t.k === tab);
  return (
    <div className="vi-rail-lists">
      <div className="vi-rail-head" data-drag>
        <div className="vi-tabs" role="tablist" aria-label="Lists" style={{ '--i': idx } as React.CSSProperties}>
          <span className="vi-tabs-ind" aria-hidden />
          {tabs.map((t) => (
            <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} id={`vi-tab-${t.k}`} aria-controls="vi-tabpanel"
              className={tab === t.k ? 'is-on' : ''} onClick={() => { setTab(t.k); setQuery(''); }}>
              {t.label}<span className="vi-tab-n">{t.n}</span>
            </button>
          ))}
        </div>
        <label className="vi-search">
          <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.7" /><path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
          <input
            ref={searchRef}
            type="search"
            placeholder="Search name or SN"
            aria-label="Search subnets by name or netuid"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && found[0]) { e.preventDefault(); onEnter(); }
              if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery(''); }
            }}
          />
          <kbd aria-hidden>/</kbd>
        </label>
      </div>
      <div className="vi-rail-body" id="vi-tabpanel" role="tabpanel" aria-labelledby={query ? undefined : `vi-tab-${tab}`}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') act.onHover(null); }}>
        {query ? (
          found.length ? (
            <ul className="vi-list">{found.map((r) => <Item key={r.s.netuid} row={r} pass={pass} watch={watch} act={act} mode="plain" />)}</ul>
          ) : <p className="vi-intro">No subnet matches “{query}”.</p>
        ) : tab === 'turn' ? <Turning m={m} pass={pass} watch={watch} act={act} />
          : tab === 'red' ? <Reds m={m} pass={pass} watch={watch} act={act} />
          : <Watchlist m={m} pass={pass} watch={watch} act={act} />}
        <a
          className="vi-all"
          href={`?variant=I&view=all`}
          onClick={(e) => {
            e.preventDefault();
            history.pushState(null, '', '?variant=I&view=all');
            window.dispatchEvent(new Event('proto:nav'));
          }}
        >
          All {m.rows.length} subnets as a table →
        </a>
      </div>
    </div>
  );
}
