// PROTOTYPE, throwaway (issue #15). Rail: search, then four tabs of compact charted items: Variant I's three plus Changes.
import { useMemo, useState } from 'react';
import { RED_LABEL, RED_RULES, RISK_FLAGS, TURN, QUADRANT_LABEL, type Market, type MarketRow, type RedKind } from '../market';
import { FLAGS } from '../columns';
import type { Change, FlagKey, Pass } from '../types';
import { RiskPips, Spark, Star, StarIcon, StatusMark, signed } from './Parts';

export type Tab = 'turn' | 'red' | 'change' | 'watch';
type Watch = { list: number[]; has: (n: number) => boolean; toggle: (n: number) => void };
type Act = { onOpen: (n: number, el: HTMLElement) => void; onHover: (n: number | null) => void };

const RED_KINDS: RedKind[] = [...RISK_FLAGS, 'shortsAtCap', 'longHeld', 'pruneDanger', 'gateCrossed'];

type Line = { chip: string; tone: 'up' | 'down' | 'red' | 'info'; detail?: string; rank: number };

// Amber only for flags that count as red signals (owner share high does not).
const risky = (f: string) => (RISK_FLAGS as string[]).includes(f);

// One plain line per change. Rank orders the list: owner and risk changes first.
function changeLine(c: Change): Line {
  const flag = FLAGS[c.detail as FlagKey];
  switch (c.kind) {
    case 'ownerChanged': return { chip: 'Owner changed', tone: 'red', rank: 0 };
    case 'flagSet': return { chip: `${flag?.label ?? c.detail} set`, tone: risky(c.detail) ? 'red' : 'info', rank: risky(c.detail) ? 1 : 3 };
    case 'ownerShareRose': return { chip: 'Owner share rose', tone: 'info', detail: `${c.old} → ${c.new}`, rank: 2 };
    case 'flagCleared': return { chip: `${flag?.label ?? c.detail} cleared`, tone: risky(c.detail) ? 'up' : 'info', rank: 3 };
    case 'registered': return { chip: 'Registered', tone: 'info', detail: c.detail.replace(/^registered /, ''), rank: 4 };
    case 'renamed': return { chip: 'Renamed', tone: 'info', detail: `${c.old} → ${c.new}`, rank: 5 };
    default: return { chip: c.detail, tone: 'info', rank: 6 };
  }
}

function Item({ row, pass, watch, act, mode, why, onWhy, lines }: {
  row: MarketRow; pass: Pass; watch: Watch; act: Act; mode: 'turn' | 'red' | 'plain' | 'change';
  why?: boolean; onWhy?: () => void; lines?: Line[];
}) {
  const s = row.s;
  const ch7 = s.cols.ch7;
  return (
    <li className={`mm-item${why ? ' is-why' : ''}`} onPointerEnter={(e) => { if (e.pointerType === 'mouse') act.onHover(s.netuid); }}>
      <button type="button" className="mm-item-main" onClick={(e) => act.onOpen(s.netuid, e.currentTarget)} data-n={s.netuid}>
        <span className="mm-item-chart">
          {mode === 'turn'
            ? <Spark points={s.history.daily.slice(-31)} tail={7} w={84} h={34} />
            : <Spark points={s.history.hourly} w={72} h={30} />}
        </span>
        <span className="mm-item-body">
          <span className="mm-item-name"><span className="mm-sn">SN{s.netuid}</span><b>{s.name}</b></span>
          {mode === 'turn' && (
            <span className="mm-item-sub">
              {row.turns.map((t) => <span key={t.kind} className={`mm-chip is-${TURN[t.kind].tone}`}>{TURN[t.kind].label}</span>)}
              <span className="mm-item-detail">{row.turns[0]?.detail}</span>
            </span>
          )}
          {mode === 'red' && (
            <span className="mm-item-sub">
              {row.reds.map((r) => <span key={r} className="mm-chip is-red">{RED_LABEL[r]}</span>)}
            </span>
          )}
          {mode === 'change' && lines && (
            <span className="mm-item-sub">
              {lines.map((l) => <span key={l.chip} className={`mm-chip is-${l.tone}`}>{l.chip}</span>)}
              <span className="mm-item-detail">{lines.map((l) => l.detail).filter(Boolean).join(' · ')}</span>
            </span>
          )}
          {mode === 'plain' && (
            <span className="mm-item-sub">
              {row.quadrant
                ? <span className="mm-q-dot">{QUADRANT_LABEL[row.quadrant]}</span>
                : <span className="mm-q-dot is-none">Too young to plot</span>}
              {row.turns.map((t) => <span key={t.kind} className={`mm-chip is-${TURN[t.kind].tone}`}>{TURN[t.kind].label}</span>)}
              {row.reds.length > 0 && <RiskPips n={row.reds.length} />}
            </span>
          )}
        </span>
        <span className="mm-item-fig">
          <b className={ch7.v == null ? '' : ch7.v >= 0 ? 'is-up' : 'is-down'}>{ch7.v == null ? '–' : signed(ch7.v)}</b>
          <i>7d</i>
        </span>
      </button>
      <span className="mm-item-side">
        {ch7.s !== 'ok' && <StatusMark fig={ch7} pass={pass} label={`SN${s.netuid} 7d change`} />}
        <Star on={watch.has(s.netuid)} onToggle={() => watch.toggle(s.netuid)} name={s.name} />
        {onWhy && <button type="button" className="mm-why" aria-expanded={why} onClick={onWhy}>Why?</button>}
      </span>
      {why && (
        <div className="mm-rule">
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
      <p className="mm-intro">
        <b>{m.turning.length}</b> subnets moved against their trend. The coloured part of each line is the last 7 days.
      </p>
      <ul className="mm-list">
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
      <div className="mm-hist" role="group" aria-label="Red signals across the market, tap one to filter">
        {RED_KINDS.map((k) => (
          <button key={k} type="button" className={`mm-hist-row${only === k ? ' is-on' : ''}${counts[k] ? '' : ' is-zero'}`}
            aria-pressed={only === k} disabled={!counts[k]} onClick={() => setOnly(only === k ? null : k)}>
            <span className="mm-hist-l">{RED_LABEL[k]}</span>
            <span className="mm-hist-bar"><i style={{ width: `${(counts[k] / max) * 100}%` }} /></span>
            <span className="mm-hist-n">{counts[k]}</span>
            {k === 'shortsAtCap' && !counts[k] && <span className="mm-hist-note">fullest {Math.round(fullest)}% used</span>}
          </button>
        ))}
      </div>
      <p className="mm-intro">
        <b>{m.redList.length}</b> subnets carry red signals. Ordered by how many apply, a count, not a score.{' '}
        <button type="button" className="mm-why" aria-expanded={rules} onClick={() => setRules(!rules)}>Rules</button>
      </p>
      {rules && <ul className="mm-rule mm-rule-top">{RED_RULES.map((r) => <li key={r}>{r}</li>)}</ul>}
      {groups.map((g) => (
        <section key={g} className="mm-group">
          <h3 className="mm-group-h"><RiskPips n={g} /> {g} signal{g === 1 ? '' : 's'} <span>{list.filter((r) => r.reds.length === g).length}</span></h3>
          <ul className="mm-list">
            {list.filter((r) => r.reds.length === g).map((r) => (
              <Item key={r.s.netuid} row={r} pass={pass} watch={watch} act={act} mode="red" />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Changes({ m, pass, watch, act }: { m: Market; pass: Pass; watch: Watch; act: Act }) {
  const groups = useMemo(() => {
    const by = new Map<number, Line[]>();
    for (const c of pass.changes) {
      if (c.netuid == null) continue;
      by.set(c.netuid, [...(by.get(c.netuid) ?? []), changeLine(c)]);
    }
    return [...by.entries()]
      .map(([n, lines]) => ({ row: m.rows.find((r) => r.s.netuid === n), lines: lines.sort((a, b) => a.rank - b.rank) }))
      .filter((g): g is { row: MarketRow; lines: Line[] } => !!g.row)
      .sort((a, b) => a.lines[0].rank - b.lines[0].rank || a.row.s.netuid - b.row.s.netuid);
  }, [m, pass]);
  const net = m.network.paramChanges;
  if (!groups.length && !net.length) {
    return <div className="mm-empty"><p><b>Nothing changed in the last 24 hours.</b></p></div>;
  }
  return (
    <>
      <p className="mm-intro">What changed on chain since about 24 hours before this pass.</p>
      {net.length > 0 && (
        <section className="mm-group">
          <h3 className="mm-group-h">Network <span>{net.length}</span></h3>
          <ul className="mm-net">
            {net.map((t) => {
              const [body, when] = t.split(/, (?=\d{4}-\d{2}-\d{2}$)/);
              return <li key={t}>{body}{when && <span className="mm-net-when">{when}</span>}</li>;
            })}
          </ul>
        </section>
      )}
      {groups.length > 0 && (
        <section className="mm-group">
          <h3 className="mm-group-h">Subnets <span>{groups.length}</span></h3>
          <ul className="mm-list">
            {groups.map((g) => <Item key={g.row.s.netuid} row={g.row} pass={pass} watch={watch} act={act} mode="change" lines={g.lines} />)}
          </ul>
        </section>
      )}
    </>
  );
}

function Watchlist({ m, pass, watch, act }: { m: Market; pass: Pass; watch: Watch; act: Act }) {
  const rows = watch.list.map((n) => m.rows.find((r) => r.s.netuid === n)).filter((r): r is MarketRow => !!r);
  if (!rows.length) {
    return (
      <div className="mm-empty">
        <span className="mm-empty-star"><StarIcon on={false} /></span>
        <p><b>Nothing on your watchlist yet.</b></p>
        <p>Tap the star on any subnet to keep it here and ringed on the map. It stays in this browser only.</p>
      </div>
    );
  }
  return (
    <ul className="mm-list">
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

export function RailLists({ m, pass, tab, setTab, query, setQuery, searchRef, watch, act, onEnter, only, noSearch }: {
  m: Market; pass: Pass; tab: Tab; setTab: (t: Tab) => void; query: string; setQuery: (q: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>; watch: Watch; act: Act; onEnter: () => void;
  // issue #30: a phone variant can show a subset of the tabs and keep search elsewhere
  only?: Tab[]; noSearch?: boolean;
}) {
  const allTabs: { k: Tab; label: string; n: number }[] = [
    { k: 'turn', label: 'Turning', n: m.turning.length },
    { k: 'red', label: 'Red flags', n: m.redList.length },
    { k: 'change', label: 'Changes', n: m.network.paramChanges.length + new Set(pass.changes.flatMap((c) => (c.netuid == null ? [] : [c.netuid]))).size },
    { k: 'watch', label: 'Watchlist', n: watch.list.length },
  ];
  const tabs = only ? allTabs.filter((t) => only.includes(t.k)) : allTabs;
  const found = searchRows(m, query);
  const idx = tabs.findIndex((t) => t.k === tab);
  return (
    <div className="mm-rail-lists">
      <div className="mm-rail-head" data-drag>
        <div className="mm-tabs" role="tablist" aria-label="Lists" style={{ '--i': idx, '--n': tabs.length, gridTemplateColumns: `repeat(${tabs.length}, 1fr)` } as React.CSSProperties}>
          <span className="mm-tabs-ind" aria-hidden />
          {tabs.map((t) => (
            <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} id={`mm-tab-${t.k}`} aria-controls="mm-tabpanel"
              className={tab === t.k ? 'is-on' : ''} onClick={() => { setTab(t.k); setQuery(''); }}>
              {t.label}<span className="mm-tab-n">{t.n}</span>
            </button>
          ))}
        </div>
        {!noSearch && <label className="mm-search">
          <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.5" /></svg>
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
        </label>}
      </div>
      <div className="mm-rail-body" id="mm-tabpanel" role="tabpanel" aria-labelledby={query ? undefined : `mm-tab-${tab}`}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') act.onHover(null); }}>
        {query ? (
          found.length ? (
            <ul className="mm-list">{found.map((r) => <Item key={r.s.netuid} row={r} pass={pass} watch={watch} act={act} mode="plain" />)}</ul>
          ) : <p className="mm-intro">No subnet matches “{query}”.</p>
        ) : tab === 'turn' ? <Turning m={m} pass={pass} watch={watch} act={act} />
          : tab === 'red' ? <Reds m={m} pass={pass} watch={watch} act={act} />
          : tab === 'change' ? <Changes m={m} pass={pass} watch={watch} act={act} />
          : <Watchlist m={m} pass={pass} watch={watch} act={act} />}
        <a
          className="mm-all"
          href="?variant=I&view=all"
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
