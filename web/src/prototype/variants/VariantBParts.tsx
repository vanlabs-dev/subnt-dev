// PROTOTYPE, throwaway (issue #15). Variant B (Lens): shared pieces.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Change, ColKey, Fig, FlagKey, Pass, Status, Subnet } from '../types';
import { COLUMNS, FLAGS, STATUS_TEXT, fmt, statusNote } from '../columns';
import type { Col } from '../columns';

export const COL = Object.fromEntries(COLUMNS.map((c) => [c.key, c])) as Record<ColKey, Col>;
export const ANCHORS: ColKey[] = ['ch7', 'flowRank', 'gateMult', 'pruneRank'];

export type Viz = 'bar' | 'div' | 'log' | 'cap' | 'ratio' | 'none';
export type LensCol =
  | { k: ColKey; viz: Viz }
  | { k: 'spark' } | { k: 'flags' } | { k: 'age' } | { k: 'immune' };
export type LensId = 'overview' | 'price' | 'flow' | 'sell' | 'gate' | 'locks' | 'lending';
export type Lens = { id: LensId; label: string; short: string; cols: LensCol[] };

export const LENSES: Lens[] = [
  { id: 'overview', label: 'Overview', short: 'Overview', cols: [
    { k: 'spark' }, { k: 'poolTao', viz: 'log' }, { k: 'flow7', viz: 'div' },
    { k: 'sellSupplyPct', viz: 'bar' }, { k: 'openShortsPct', viz: 'bar' }, { k: 'flags' },
  ] },
  { id: 'price', label: 'Price', short: 'Price', cols: [
    { k: 'spark' }, { k: 'poolTao', viz: 'log' }, { k: 'price', viz: 'none' }, { k: 'ch30', viz: 'div' },
    { k: 'vsMed7', viz: 'div' }, { k: 'dd90', viz: 'bar' },
  ] },
  { id: 'flow', label: 'Flow', short: 'Flow', cols: [
    { k: 'flow7', viz: 'div' }, { k: 'flow30', viz: 'div' }, { k: 'rev30', viz: 'bar' },
  ] },
  { id: 'sell', label: 'Sell pressure', short: 'Sell', cols: [
    { k: 'sellSupplyPct', viz: 'bar' }, { k: 'chainBuysPct', viz: 'bar' },
  ] },
  { id: 'gate', label: 'Gate and deregistration', short: 'Gate', cols: [
    { k: 'liqRatio', viz: 'ratio' }, { k: 'immune' }, { k: 'age' },
  ] },
  { id: 'locks', label: 'Locks', short: 'Locks', cols: [
    { k: 'lockedPct', viz: 'bar' }, { k: 'unlock30Pct', viz: 'bar' },
  ] },
  { id: 'lending', label: 'Lending', short: 'Lending', cols: [
    { k: 'shortCapUsedPct', viz: 'cap' }, { k: 'longCapUsedPct', viz: 'cap' }, { k: 'openShortsPct', viz: 'bar' },
  ] },
];

// Subnet view groups, same order as the lenses, anchors back in their own group.
export const FIG_GROUPS: { label: string; keys: ColKey[] }[] = [
  { label: 'Price', keys: ['poolTao', 'price', 'ch7', 'ch30', 'vsMed7', 'dd90'] },
  { label: 'Flow', keys: ['flow7', 'flow30', 'flowRank', 'rev30'] },
  { label: 'Sell pressure', keys: ['sellSupplyPct', 'chainBuysPct'] },
  { label: 'Gate and deregistration', keys: ['gateMult', 'pruneRank', 'liqRatio'] },
  { label: 'Locks', keys: ['lockedPct', 'unlock30Pct'] },
  { label: 'Lending', keys: ['shortCapUsedPct', 'longCapUsedPct', 'openShortsPct'] },
];

export const MARKED: Status[] = ['stale', 'mismatch', 'unreviewed', 'break'];
export const isMarked = (s: Subnet) => COLUMNS.some((c) => MARKED.includes(s.cols[c.key].s));

// Per-column scale for in-cell bars, computed once per pass.
export type Scale = { max: number; lmin: number; lmax: number };
export function scales(pass: Pass): Record<ColKey, Scale> {
  const out = {} as Record<ColKey, Scale>;
  for (const c of COLUMNS) {
    const vs = pass.subnets.map((s) => s.cols[c.key].v).filter((v): v is number => v != null);
    const abs = vs.map(Math.abs).sort((a, b) => a - b);
    const p95 = abs.length ? abs[Math.floor(abs.length * 0.95)] || abs[abs.length - 1] : 1;
    const pos = vs.filter((v) => v > 0);
    out[c.key] = {
      max: p95 || 1,
      lmin: pos.length ? Math.log10(Math.min(...pos)) : 0,
      lmax: pos.length ? Math.log10(Math.max(...pos)) : 1,
    };
  }
  return out;
}

export function sparkPath(s: Subnet, w: number, h: number): { d: string; up: boolean } {
  const ps = s.history.hourly.map((p) => p.price);
  if (ps.length < 2) return { d: '', up: true };
  const min = Math.min(...ps), max = Math.max(...ps), span = max - min || 1;
  const d = ps.map((p, i) => `${i ? 'L' : 'M'}${((i / (ps.length - 1)) * w).toFixed(1)} ${(h - 1 - ((p - min) / span) * (h - 2)).toFixed(1)}`).join('');
  return { d, up: ps[ps.length - 1] >= ps[0] };
}

export function ago(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 60) return `${m}m ago`;
  if (m < 60 * 48) return `${Math.round(m / 60)}h ago`;
  if (m < 60 * 24 * 7) return `${Math.round(m / 1440)}d ago`;
  return new Date(iso).toISOString().slice(0, 10);
}

export const num = (n: number) => n.toLocaleString('en-US');

// ---------- Tooltip: one floating tip for the whole variant, hover or tap ----------
type TipState = { title: string; body: string; tone: Status | 'info'; x: number; y: number; below: boolean } | null;
let setTipGlobal: ((t: TipState) => void) | null = null;

export function showTip(el: Element, title: string, body: string, tone: Status | 'info') {
  const r = el.getBoundingClientRect();
  const below = r.top < 140;
  setTipGlobal?.({ title, body, tone, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below });
}
export const hideTip = () => setTipGlobal?.(null);

export function TipLayer() {
  const [tip, setTip] = useState<TipState>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [dx, setDx] = useState(0);
  useEffect(() => {
    setTipGlobal = setTip;
    const close = () => setTip(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('pointerdown', close);
    return () => {
      setTipGlobal = null;
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('pointerdown', close);
    };
  }, []);
  useLayoutEffect(() => {
    if (!tip || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const half = r.width / 2;
    const vw = document.documentElement.clientWidth;
    setDx(Math.min(Math.max(tip.x, half + 8), vw - half - 8) - tip.x);
  }, [tip]);
  if (!tip) return null;
  return (
    <div ref={ref} role="tooltip" className={`vb-tip vb-tip--${tip.tone} ${tip.below ? 'is-below' : ''}`}
      style={{ left: tip.x + dx, top: tip.y }}>
      {tip.title && <b>{tip.title}</b>}
      <span>{tip.body}</span>
    </div>
  );
}

// ---------- Status marks: four distinct shapes, one per cell ----------
export function MarkShape({ s }: { s: Status }) {
  if (s === 'mismatch') return <svg viewBox="0 0 10 10" aria-hidden><path d="M5 1 9.2 8.6H.8Z" /></svg>;
  if (s === 'unreviewed') return <svg viewBox="0 0 10 10" aria-hidden><circle cx="5" cy="5" r="3.3" fill="none" strokeWidth="1.6" /></svg>;
  if (s === 'break') return <svg viewBox="0 0 10 10" aria-hidden><rect x="1.6" y="1.6" width="6.8" height="6.8" fill="none" strokeWidth="1.4" /><path d="M2 8 8 2" fill="none" strokeWidth="1.4" /></svg>;
  if (s === 'stale') return <svg viewBox="0 0 10 10" aria-hidden><circle cx="5" cy="5" r="3.6" fill="none" strokeWidth="1.2" /><path d="M5 2.8V5h1.8" fill="none" strokeWidth="1.2" /></svg>;
  return null;
}

export function noteFor(fig: Fig, pass: Pass) {
  return statusNote(fig, pass.spec, pass.reviewedSpec);
}

// A figure: value, optional mark, status word in the accessible name, reason on hover or tap.
export function FigValue({ fig, col, pass, signed }: { fig: Fig; col: Col; pass: Pass; signed?: boolean }) {
  const text = fmt(fig.v, col.fmt);
  const tone = signed && fig.v != null ? (fig.v > 0 ? 'is-up' : fig.v < 0 ? 'is-down' : '') : '';
  if (fig.s === 'ok') return <span className={`vb-v ${tone}`}>{text}</span>;
  const word = STATUS_TEXT[fig.s];
  const note = noteFor(fig, pass);
  const body = fig.s === 'blank' ? note || 'No value in this Pass' : note;
  const open = (e: React.SyntheticEvent<HTMLButtonElement>) => showTip(e.currentTarget, `${col.label}: ${word}`, body === word ? '' : body, fig.s);
  return (
    <button type="button" tabIndex={-1} className={`vb-fig s-${fig.s}`}
      aria-label={`${col.label} ${text || ''} ${word}: ${body}`}
      onMouseEnter={open} onMouseLeave={hideTip}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); open(e); }}>
      {fig.s === 'blank' ? <span className="vb-v vb-dash" aria-hidden>–</span> : <span className={`vb-v ${tone}`} aria-hidden>{text}</span>}
      {fig.s !== 'blank' && <span className="vb-mark"><MarkShape s={fig.s} /></span>}
    </button>
  );
}

export function Bar({ fig, viz, sc }: { fig: Fig; viz: Viz; sc: Scale }) {
  const v = fig.v;
  if (v == null || viz === 'none') return null;
  if (viz === 'div') {
    const w = Math.min(1, Math.abs(v) / sc.max) * 50;
    return <span className="vb-bar vb-bar--div" aria-hidden><i className={v >= 0 ? 'up' : 'down'} style={{ left: v >= 0 ? '50%' : `${50 - w}%`, width: `${w}%` }} /></span>;
  }
  if (viz === 'ratio') {
    const d = Math.max(-1, Math.min(1, (v - 1) / 0.4)) * 50;
    return <span className="vb-bar vb-bar--div" aria-hidden><i className={d >= 0 ? 'up' : 'down'} style={{ left: d >= 0 ? '50%' : `${50 + d}%`, width: `${Math.abs(d)}%` }} /></span>;
  }
  let w: number;
  if (viz === 'log') w = v > 0 ? (Math.log10(v) - sc.lmin) / (sc.lmax - sc.lmin || 1) : 0;
  else if (viz === 'cap') w = v / 100;
  else w = v / sc.max;
  w = Math.max(0, Math.min(1, w));
  const hot = viz === 'cap' && v >= 80;
  return <span className="vb-bar" aria-hidden><i className={hot ? 'hot' : ''} style={{ width: `${Math.max(w * 100, v > 0 ? 2 : 0)}%` }} /></span>;
}

export function FlagChips({ flags, max }: { flags: FlagKey[]; max?: number }) {
  if (!flags.length) return <span className="vb-none">None</span>;
  const shown = max ? flags.slice(0, max) : flags;
  const rest = flags.length - shown.length;
  return (
    <span className="vb-flags">
      {shown.map((f) => <span key={f} className={`vb-flag is-${FLAGS[f].tone}`}>{FLAGS[f].label}</span>)}
      {rest > 0 && (
        <button type="button" tabIndex={-1} className="vb-flag is-more"
          aria-label={`${rest} more: ${flags.slice(shown.length).map((f) => FLAGS[f].label).join(', ')}`}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseEnter={(e) => showTip(e.currentTarget, 'Flags', flags.map((f) => FLAGS[f].label).join(', '), 'info')}
          onMouseLeave={hideTip}
          onClick={(e) => { e.stopPropagation(); showTip(e.currentTarget, 'Flags', flags.map((f) => FLAGS[f].label).join(', '), 'info'); }}>
          +{rest}
        </button>
      )}
    </span>
  );
}

export function Star({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button type="button" tabIndex={-1} className={`vb-star ${on ? 'is-on' : ''}`} aria-pressed={on}
      aria-label={on ? `Remove ${label} from shortlist` : `Add ${label} to shortlist`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}>
      <svg viewBox="0 0 16 16" aria-hidden><path d="M8 1.6l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.2l-3.9 2.2.9-4.3-3.3-3 4.4-.5z" /></svg>
    </button>
  );
}

// ---------- The Strip ----------
function Tile({ label, children, wide, className }: { label: string; children: ReactNode; wide?: boolean; className?: string }) {
  return (
    <div className={`vb-tile ${wide ? 'is-wide' : ''} ${className ?? ''}`}>
      <div className="vb-tile-l">{label}</div>
      {children}
    </div>
  );
}

function OnOff({ on, label }: { on: boolean; label: string }) {
  return <span className={`vb-sw ${on ? 'is-on' : ''}`}><i aria-hidden />{label} <b>{on ? 'On' : 'Off'}</b></span>;
}

function StripFig({ fig, children, pass, label }: { fig: Fig; children: ReactNode; pass: Pass; label: string }) {
  if (fig.s === 'ok') return <>{children}</>;
  const word = STATUS_TEXT[fig.s];
  const body = noteFor(fig, pass);
  return (
    <button type="button" className={`vb-fig vb-fig--strip s-${fig.s}`} aria-label={`${label} ${word}: ${body}`}
      onMouseEnter={(e) => showTip(e.currentTarget, `${label}: ${word}`, body, fig.s)} onMouseLeave={hideTip}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => showTip(e.currentTarget, `${label}: ${word}`, body, fig.s)}>
      {fig.s === 'blank' ? '–' : children}{fig.s !== 'blank' && <span className="vb-mark"><MarkShape s={fig.s} /></span>}
    </button>
  );
}

export function Strip({ pass, markedCount, markedOn, onMarked }: { pass: Pass; markedCount: number; markedOn: boolean; onMarked: () => void }) {
  const st = pass.strip;
  const med = st.median7dPct.v;
  const fill = Math.min(1, st.subnetCount / st.subnetLimit);
  return (
    <section className="vb-strip" aria-label="Strip">
      <Tile label="Subnets">
        <div className="vb-big">{st.subnetCount}<small> / {st.subnetLimit}</small></div>
        <div className="vb-meter" aria-hidden><i style={{ width: `${fill * 100}%` }} /></div>
        <div className="vb-sub">{st.subnetLimit - st.subnetCount} slots free</div>
      </Tile>
      <Tile label="Median 7d change">
        <div className={`vb-big ${med == null ? '' : med > 0 ? 'is-up' : med < 0 ? 'is-down' : ''}`}>
          <StripFig fig={st.median7dPct} pass={pass} label="Median 7d change">{fmt(med, 'signedPct')}</StripFig>
        </div>
        <div className="vb-sub is-aux">across all subnets</div>
      </Tile>
      <Tile label="TAO / USD">
        <div className="vb-big"><StripFig fig={st.taoUsd} pass={pass} label="TAO/USD"><small>$</small>{st.taoUsd.v?.toFixed(2)}</StripFig></div>
        <div className="vb-sub is-aux">at the Pass block</div>
      </Tile>
      <Tile label="Gates">
        <div className="vb-sws">
          <OnOff on={st.flowGateOn} label="Flow" />
          <OnOff on={st.priceGateOn} label="Price" />
        </div>
      </Tile>
      <Tile label="Lending caps" wide className="vb-tile--lend">
        <div className="vb-caps">
          <div><span className="vb-big">{(st.shortCapBps / 100).toFixed(st.shortCapBps % 100 ? 2 : 0)}<small>%</small></span><span className="vb-sub">Short cap</span></div>
          <div><span className="vb-big">{(st.longCapBps / 100).toFixed(st.longCapBps % 100 ? 2 : 0)}<small>%</small></span><span className="vb-sub">Long cap</span></div>
        </div>
        <div className="vb-sws is-row">
          <OnOff on={st.shortingOn} label="Shorting" />
          <OnOff on={st.plainLongsOn} label="Plain longs" />
          <OnOff on={st.buyLongsOn} label="Buy longs" />
        </div>
      </Tile>
      <Tile label="Spec" className="vb-tile--spec">
        <div className="vb-big">{pass.spec}<small> live</small></div>
        <div className="vb-sub">Reviewed spec {pass.reviewedSpec}</div>
        <button type="button" className={`vb-chip ${markedOn ? 'is-on' : ''}`} aria-pressed={markedOn} onClick={onMarked}
          aria-label={`${st.unreviewedCount} unreviewed figures. Show only the ${markedCount} rows with a marked figure`}>
          <span className="vb-chip-a"><span className="vb-mark s-unreviewed"><MarkShape s="unreviewed" /></span>{st.unreviewedCount} unreviewed</span>
          <span className="vb-chip-b">{markedCount} rows marked</span>
        </button>
      </Tile>
      <Tile label="Pass">
        <div className="vb-big vb-mono">#{num(pass.block)}</div>
        <div className="vb-sub"><span className="vb-live" aria-hidden />{ago(pass.time)}</div>
        <div className="vb-sub is-aux">{pass.time.slice(0, 16).replace('T', ' ')} UTC</div>
      </Tile>
    </section>
  );
}

// ---------- The Change list ----------
const KIND: Record<Change['kind'], string> = {
  flagSet: 'Flag set', flagCleared: 'Flag cleared', ownerShareRose: 'Owner share rose', ownerChanged: 'Owner changed',
  registered: 'Registered', renamed: 'Renamed', parameterChanged: 'Parameter change',
};

export function KindIcon({ kind }: { kind: Change['kind'] }) {
  const p: Record<Change['kind'], ReactNode> = {
    flagSet: <path d="M4 13V3h7l-1.5 2.5L11 8H4" fill="currentColor" />,
    flagCleared: <path d="M4 13V3h7l-1.5 2.5L11 8H4" fill="none" stroke="currentColor" strokeWidth="1.4" />,
    ownerShareRose: <path d="M8 13V3M4 7l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />,
    ownerChanged: <path d="M3 5h9l-2.5-2.5M13 11H4l2.5 2.5" fill="none" stroke="currentColor" strokeWidth="1.4" />,
    registered: <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.6" />,
    renamed: <path d="M3 13l1-3 6.5-6.5 2 2L6 12zM9.5 4.5l2 2" fill="none" stroke="currentColor" strokeWidth="1.3" />,
    parameterChanged: <path d="M3 4.5h10M3 11.5h10M6 3v3M10 10v3" fill="none" stroke="currentColor" strokeWidth="1.4" />,
  };
  return <svg className={`vb-kind k-${kind}`} viewBox="0 0 16 16" aria-hidden>{p[kind]}</svg>;
}

export function ChangeItem({ c, name, onOpen }: { c: Change; name?: string; onOpen?: (n: number) => void }) {
  return (
    <li className="vb-chg">
      <KindIcon kind={c.kind} />
      <div className="vb-chg-b">
        <div className="vb-chg-h">
          {c.netuid == null
            ? <span className="vb-sn is-net">Network</span>
            : onOpen
              ? <button type="button" className="vb-sn" onClick={() => onOpen(c.netuid!)}>{c.netuid}<span>{name}</span></button>
              : null}
          <span className="vb-chg-k">{KIND[c.kind]}</span>
        </div>
        <div className="vb-chg-d">{c.detail}</div>
        {(c.old != null || c.new != null) && (
          <div className="vb-chg-v"><s>{c.old ?? '–'}</s><span aria-label="to">→</span><b>{c.new ?? '–'}</b></div>
        )}
      </div>
    </li>
  );
}

export function ChangeList({ pass, onOpen }: { pass: Pass; onOpen: (n: number) => void }) {
  const names = new Map(pass.subnets.map((s) => [s.netuid, s.name]));
  const net = pass.changes.filter((c) => c.netuid == null);
  const per = pass.changes.filter((c) => c.netuid != null);
  return (
    <section className="vb-changes" aria-label="Change list">
      <header>
        <h2>Change list <span className="vb-count">{pass.changes.length}</span></h2>
        <p>Since the Pass of about 24 hours ago</p>
      </header>
      {pass.changes.length === 0 && <p className="vb-empty">Nothing changed since the last day's Pass.</p>}
      {net.length > 0 && <><h3>Parameter changes</h3><ul>{net.map((c, i) => <ChangeItem key={`n${i}`} c={c} />)}</ul></>}
      {per.length > 0 && <><h3>Subnets</h3><ul>{per.map((c, i) => <ChangeItem key={`s${i}`} c={c} name={names.get(c.netuid!)} onOpen={onOpen} />)}</ul></>}
    </section>
  );
}
