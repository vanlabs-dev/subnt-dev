// PROTOTYPE, throwaway (issue #15). Variant G Subnet view: a large sheet that rises over the page
// (phone: full screen). First impression: the price chart and why it is on the page.
import { useEffect, useRef, useState } from 'react';
import { COLUMNS, FLAGS, GROUPS, fmt } from '../columns';
import { QUADRANT_LABEL, RED_LABEL, TURN, type MarketRow } from '../market';
import type { Change, FlagKey, Pass } from '../types';
import { Mark, ScrubChart } from './VariantGCharts';
import { nx, ny } from './VariantGMap';
import { HeatChip, plural, RedIcon, redRule, Star, TurnGlyph } from './VariantGParts';

function changeText(c: Change) {
  if (c.kind === 'flagSet') return `Flag set: ${FLAGS[c.detail as FlagKey]?.label ?? c.detail}`;
  if (c.kind === 'flagCleared') return `Flag cleared: ${FLAGS[c.detail as FlagKey]?.label ?? c.detail}`;
  const d = c.detail.charAt(0).toUpperCase() + c.detail.slice(1);
  return c.old != null || c.new != null ? `${d}: ${c.old ?? '?'} → ${c.new ?? '?'}` : d;
}

const SHARES = [
  { k: 'owner', label: 'Owner' }, { k: 'validator', label: 'Validators' }, { k: 'miner', label: 'Miners' },
  { k: 'burn', label: 'Burn' }, { k: 'recycle', label: 'Recycle' }, { k: 'gamma', label: 'Gamma' },
] as const;

function QuadMini({ r }: { r: MarketRow }) {
  const c30 = r.s.cols.ch30.v, c7 = r.s.cols.ch7.v;
  const S = 96, c = S / 2;
  return (
    <div className="vg-qmini">
      <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} aria-hidden>
        <rect x={0} y={0} width={c} height={c} className="vg-qm vg-q-turningUp" />
        <rect x={c} y={0} width={c} height={c} className="vg-qm vg-q-strong" />
        <rect x={c} y={c} width={c} height={c} className="vg-qm vg-q-turningDown" />
        <rect x={0} y={c} width={c} height={c} className="vg-qm vg-q-weak" />
        <line x1={c} x2={c} y1={0} y2={S} className="vg-qm-axis" />
        <line y1={c} y2={c} x1={0} x2={S} className="vg-qm-axis" />
        {c30 != null && c7 != null && <circle cx={c + nx(c30) * (c - 8)} cy={c - ny(c7) * (c - 8)} r={6} className="vg-qm-dot" />}
      </svg>
      <div>
        <div className="vg-qmini-k">On the map</div>
        <div className="vg-qmini-v">{r.quadrant ? QUADRANT_LABEL[r.quadrant] : 'Too young to plot'}</div>
        <div className="vg-qmini-s">{r.quadrant ? `${fmt(c30, 'signedPct')} 30d, ${fmt(c7, 'signedPct')} 7d` : 'Needs 7d and 30d of price'}</div>
      </div>
    </div>
  );
}

export function SubnetSheet({ r, pass, watch, onClose, closing }: {
  r: MarketRow; pass: Pass; watch: { has: (n: number) => boolean; toggle: (n: number) => void }; onClose: () => void; closing: boolean;
}) {
  const s = r.s;
  const [range, setRange] = useState<'7d' | '90d'>('7d');
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => { sheetRef.current?.focus({ preventScroll: true }); }, [s.netuid]);
  const phone = matchMedia('(max-width: 640px)').matches;
  const pts = range === '7d' ? s.history.hourly : s.history.daily;
  const changes = pass.changes.filter((c) => c.netuid === s.netuid);
  const sum = SHARES.reduce((a, x) => a + (s.shares[x.k] ?? 0), 0) || 1;
  const dmax = Math.max(s.depth.buyTao, s.depth.sellTao, 1);
  const priceFmt = (v: number) => fmt(v, 'price');
  const flagsAll = s.flags;

  return (
    <div className={`vg-sheet-wrap${closing ? ' is-closing' : ''}`}>
      <div className="vg-scrim" onClick={onClose} aria-hidden />
      <div ref={sheetRef} tabIndex={-1} className="vg-sheet" role="dialog" aria-modal="true" aria-labelledby="vg-sheet-title">
        <div className="vg-grab" aria-hidden />
        <header className="vg-sheet-head">
          <span className="vg-sn vg-sn-big">SN{s.netuid}</span>
          <h2 id="vg-sheet-title" className="vg-sheet-title">{s.name}{s.symbol && <span className="vg-sym">{s.symbol}</span>}</h2>
          {r.quadrant && <span className={`vg-qbadge vg-q-${r.quadrant}`}>{QUADRANT_LABEL[r.quadrant]}</span>}
          <span className="vg-sheet-age">{s.ageDays < 60 ? `${plural(Math.max(1, Math.round(s.ageDays)), 'day')} old` : `${Math.round(s.ageDays / 30)} months old`}</span>
          <span className="vg-grow" />
          <Star on={watch.has(s.netuid)} onToggle={() => watch.toggle(s.netuid)} name={s.name} />
          <button type="button" className="vg-close" onClick={onClose} aria-label="Close subnet view">
            <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden><path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" /></svg>
          </button>
        </header>
        <div className="vg-sheet-body">
          <div className="vg-sheet-top">
            <div className="vg-sheet-charts">
              <div className="vg-range" role="group" aria-label="Chart range">
                {(['7d', '90d'] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={range === k} className={range === k ? 'is-on' : ''} onClick={() => setRange(k)}>
                    {k === '7d' ? '7 days, hourly' : '90 days, daily'}
                  </button>
                ))}
              </div>
              <ScrubChart big points={pts} field="price" h={phone ? 190 : 260} format={priceFmt} label="Alpha price, TAO" />
              <ScrubChart points={pts} field="poolTao" h={phone ? 80 : 110} format={(v) => fmt(v, 'tao')} label="Pool TAO" />
            </div>
            <aside className="vg-whyhere" aria-labelledby="vg-why-title">
              <h3 id="vg-why-title" className="vg-hd3">Why it's on the page</h3>
              {r.turns.length === 0 && r.reds.length === 0 && <p className="vg-quiet">No turning point and no red signal. It shows on the map only.</p>}
              {r.turns.map((t) => (
                <div key={t.kind} className={`vg-reason vg-t-${TURN[t.kind].tone}`}>
                  <span className="vg-reason-ico"><TurnGlyph kind={t.kind} /></span>
                  <div>
                    <b>{TURN[t.kind].label}</b>
                    <div className="vg-reason-d">{t.detail}</div>
                    <div className="vg-reason-rule">Rule: {TURN[t.kind].rule}.</div>
                  </div>
                </div>
              ))}
              {r.reds.length > 0 && (
                <div className="vg-reason-head"><HeatChip n={r.reds.length} /> {plural(r.reds.length, 'red signal')}</div>
              )}
              {r.reds.map((k) => (
                <div key={k} className="vg-reason vg-reason-red">
                  <span className="vg-reason-ico"><RedIcon kind={k} /></span>
                  <div>
                    <b>{RED_LABEL[k]}</b>
                    <div className="vg-reason-rule">Rule: {redRule(k)}.</div>
                  </div>
                </div>
              ))}
              <QuadMini r={r} />
            </aside>
          </div>

          <div className="vg-sheet-mid">
            <section className="vg-box">
              <h3 className="vg-hd3">Emission shares</h3>
              <div className="vg-shares" role="img" aria-label={SHARES.map((x) => `${x.label} ${Math.round((s.shares[x.k] / sum) * 100)}%`).join(', ')}>
                {SHARES.map((x) => s.shares[x.k] > 0 && <span key={x.k} className={`vg-share vg-share-${x.k}`} style={{ flexGrow: s.shares[x.k] }} />)}
              </div>
              <ul className="vg-shares-leg">
                {SHARES.map((x) => (
                  <li key={x.k} className={s.shares[x.k] > 0 ? '' : 'is-zero'}><span className={`vg-share-sw vg-share-${x.k}`} />{x.label}<b>{Math.round((s.shares[x.k] / sum) * 100)}%</b></li>
                ))}
              </ul>
              {s.shares.minerBurned > 0 && <p className="vg-quiet">Miners burn {Math.round(s.shares.minerBurned * 100)}% of their share.</p>}
            </section>
            <section className="vg-box">
              <h3 className="vg-hd3">Depth <small>TAO to move price 0.5%</small></h3>
              <div className="vg-depth">
                <span className="vg-depth-k">Buy</span>
                <span className="vg-depth-bar vg-t-up"><span style={{ width: `${(s.depth.buyTao / dmax) * 100}%` }} /></span>
                <b>{fmt(s.depth.buyTao, 'tao')}</b>
                <span className="vg-depth-k">Sell</span>
                <span className="vg-depth-bar vg-t-down"><span style={{ width: `${(s.depth.sellTao / dmax) * 100}%` }} /></span>
                <b>{fmt(s.depth.sellTao, 'tao')}</b>
              </div>
            </section>
            <section className="vg-box">
              <h3 className="vg-hd3">Flags</h3>
              {flagsAll.length ? (
                <ul className="vg-flags">
                  {flagsAll.map((f) => <li key={f} className={`vg-flag vg-flag-${FLAGS[f].tone}`}>{FLAGS[f].tone === 'risk' && <RedIcon kind={f} size={13} />}{FLAGS[f].label}</li>)}
                </ul>
              ) : <p className="vg-quiet">No flags.</p>}
              {s.cols.immune && <p className="vg-quiet">Immune from deregistration.</p>}
            </section>
          </div>

          <section className="vg-figs-all" aria-label="Figures">
            {GROUPS.map((g) => (
              <div key={g} className="vg-group">
                <h3 className="vg-hd3">{g}</h3>
                <dl>
                  {COLUMNS.filter((c) => c.group === g).map((c) => {
                    const f = s.cols[c.key];
                    return (
                      <div key={c.key} className="vg-row" title={c.help}>
                        <dt>{c.label}</dt>
                        <dd className={c.fmt === 'signedPct' ? `vg-t-${(f.v ?? 0) > 0 ? 'up' : (f.v ?? 0) < 0 ? 'down' : 'flat'}` : ''}>
                          {fmt(f.v, c.fmt) || <span className="vg-blank">–</span>}
                          <Mark fig={f} spec={pass.spec} reviewedSpec={pass.reviewedSpec} />
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            ))}
          </section>

          <section className="vg-box vg-changes">
            <h3 className="vg-hd3">Changes in this pass</h3>
            {changes.length ? <ul>{changes.map((c, i) => <li key={i}>{changeText(c)}</li>)}</ul> : <p className="vg-quiet">No changes for this subnet in this pass.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
