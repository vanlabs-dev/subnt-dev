// PROTOTYPE, throwaway (issue #15). Variant A Subnet view: right side panel on desktop, full-height sheet on phone.
import { useEffect, useRef, useState } from 'react';
import type { Change, Pass, Subnet } from '../types';
import { FLAGS, fmt } from '../columns';
import { LineChart } from './VariantACharts';
import { COL, COLS_BY_GROUP, FigView, FlagIcon, fmtInt, Mark, noteFor } from './VariantAShared';

type Props = {
  pass: Pass; sn: Subnet; starred: boolean; onStar: () => void; onClose: () => void;
  onStep: (d: number) => void; changes: Change[];
};

const SHARES: { k: keyof Subnet['shares']; label: string }[] = [
  { k: 'owner', label: 'Owner' }, { k: 'validator', label: 'Validators' }, { k: 'miner', label: 'Miners' },
  { k: 'burn', label: 'Burn' }, { k: 'recycle', label: 'Recycle' }, { k: 'gamma', label: 'Gamma' },
];

export const KIND: Record<Change['kind'], string> = {
  flagSet: 'Flag set', flagCleared: 'Flag cleared', ownerShareRose: 'Owner share rose', ownerChanged: 'Owner changed',
  registered: 'Registered', renamed: 'Renamed', parameterChanged: 'Parameter change',
};

const day = (t: string) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const hour = (t: string) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

export function SubnetPanel({ pass, sn, starred, onStar, onClose, onStep, changes }: Props) {
  const [range, setRange] = useState<'90d' | '7d'>('90d');
  const ref = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const c = sn.cols;
  const pts = range === '90d' ? sn.history.daily : sn.history.hourly;
  const fmtt = range === '90d' ? day : hour;
  const { spec, reviewedSpec: rs } = pass;

  // move focus into the panel when it opens, not on j/k steps (focus stays on the row then)
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) {
      const a = document.activeElement as HTMLElement | null;
      if (!a || !a.classList.contains('va-rowlink')) titleRef.current?.focus({ preventScroll: true });
    }
  }, [sn.netuid]);

  useEffect(() => { ref.current?.querySelector('.va-panel-body')?.scrollTo({ top: 0 }); }, [sn.netuid]);

  const key = [
    { l: 'Alpha price', f: c.price, col: 'price' as const },
    { l: 'Pool TAO', f: c.poolTao, col: 'poolTao' as const },
    { l: '7d change', f: c.ch7, col: 'ch7' as const },
    { l: 'Flow rank', f: c.flowRank, col: 'flowRank' as const },
    { l: 'Gate multiplier', f: c.gateMult, col: 'gateMult' as const },
  ];

  return (
    <aside ref={ref} className="va-panel" aria-labelledby="va-panel-title" role="dialog" aria-modal="false">
      <header className="va-panel-head">
        <div className="va-panel-id">
          <span className="va-netuid va-netuid-lg">{sn.netuid}</span>
          <div className="va-panel-titles">
            <h2 id="va-panel-title" ref={titleRef} tabIndex={-1}>{sn.name}</h2>
            <p className="va-muted">
              {sn.symbol ? `${sn.symbol} · ` : ''}{sn.ageDays} days old · registered at block {fmtInt(sn.registeredAt)}
            </p>
          </div>
        </div>
        <div className="va-panel-actions">
          <button type="button" className={`va-ibtn va-starbtn ${starred ? 'on' : ''}`} aria-pressed={starred} onClick={onStar}
            aria-label={starred ? 'Remove from shortlist' : 'Add to shortlist'} title="Shortlist">
            <Star on={starred} />
          </button>
          <button type="button" className="va-ibtn" onClick={() => onStep(-1)} aria-label="Previous subnet (k)" title="Previous (k)">
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden><path d="M3 7.5 6 4.5l3 3" /></svg>
          </button>
          <button type="button" className="va-ibtn" onClick={() => onStep(1)} aria-label="Next subnet (j)" title="Next (j)">
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden><path d="M3 4.5 6 7.5l3-3" /></svg>
          </button>
          <button type="button" className="va-ibtn" onClick={onClose} aria-label="Close Subnet view (Esc)" title="Close (Esc)">
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden><path d="M3 3l6 6M9 3 3 9" /></svg>
          </button>
        </div>
      </header>

      <div className="va-panel-body">
        {sn.flags.length > 0 && (
          <ul className="va-pflags" aria-label="Flags">
            {sn.flags.map((f) => (
              <li key={f} className={`va-pflag va-tone-${FLAGS[f].tone}`}><FlagIcon k={f} /> {FLAGS[f].label}</li>
            ))}
          </ul>
        )}

        <dl className="va-keyfigs">
          {key.map((k) => (
            <div key={k.l}>
              <dt>{k.l}</dt>
              <dd><FigView fig={k.f} col={COL[k.col]} spec={spec} rs={rs} /></dd>
            </div>
          ))}
          <div>
            <dt>Prune rank</dt>
            <dd>{c.immune ? <span className="va-immune">Immune</span> : <FigView fig={c.pruneRank} col={COL.pruneRank} spec={spec} rs={rs} />}</dd>
          </div>
        </dl>

        <section className="va-sec">
          <div className="va-sec-head">
            <h3>History</h3>
            <div className="va-seg" role="group" aria-label="Range">
              {(['90d', '7d'] as const).map((r) => (
                <button key={r} type="button" aria-pressed={range === r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>
                  {r === '90d' ? '90d daily' : '7d hourly'}
                </button>
              ))}
            </div>
          </div>
          <LineChart points={pts} field="price" height={150} label="Alpha price, TAO" fmtv={(v) => fmt(v, 'price')} fmtt={fmtt} />
          <LineChart points={pts} field="poolTao" height={80} label="Pool TAO" fmtv={(v) => fmt(v, 'tao')} fmtt={fmtt} />
        </section>

        <section className="va-sec va-two">
          <div>
            <h3>Depth</h3>
            <p className="va-muted va-small">TAO to move price 0.5%</p>
            <div className="va-depth">
              <div><span className="va-muted">Buy</span><b>{fmt(sn.depth.buyTao, 'tao')}</b><span className="va-muted">TAO</span></div>
              <div><span className="va-muted">Sell</span><b>{fmt(sn.depth.sellTao, 'tao')}</b><span className="va-muted">TAO</span></div>
            </div>
          </div>
          <div>
            <h3>Emission shares</h3>
            <div className="va-shares" role="img" aria-label={SHARES.map((s) => `${s.label} ${Math.round(sn.shares[s.k] * 100)}%`).join(', ')}>
              {SHARES.filter((s) => sn.shares[s.k] > 0).map((s) => (
                <span key={s.k} className={`va-share va-share-${s.k}`} style={{ flexGrow: sn.shares[s.k] }} />
              ))}
            </div>
            <ul className="va-share-legend">
              {SHARES.map((s) => (
                <li key={s.k} className={sn.shares[s.k] ? '' : 'va-zero'}>
                  <i className={`va-share-${s.k}`} />{s.label}<b>{Math.round(sn.shares[s.k] * 100)}%</b>
                </li>
              ))}
            </ul>
            <p className="va-small va-muted">Miner emission burned: <b className="va-tx">{Math.round(sn.shares.minerBurned * 100)}%</b></p>
          </div>
        </section>

        <section className="va-sec">
          <h3>Change list <span className="va-muted va-small">since about 24h ago</span></h3>
          {changes.length === 0 ? (
            <p className="va-muted va-small">No changes on this subnet.</p>
          ) : (
            <ul className="va-pchanges">
              {changes.map((ch, i) => (
                <li key={i}>
                  <span className={`va-kind va-kind-${ch.kind}`}>{KIND[ch.kind]}</span>
                  <span>{ch.detail}</span>
                  {ch.old != null && <span className="va-oldnew"><s>{ch.old}</s> → <b>{ch.new}</b></span>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="va-sec">
          <h3>Every figure</h3>
          {COLS_BY_GROUP.map(({ group, cols }) => (
            <div key={group} className="va-figgroup">
              <h4>{group}</h4>
              <dl>
                {cols.map((col) => {
                  const f = c[col.key];
                  const note = col.key === 'pruneRank' && c.immune ? 'Immune: cannot be deregistered, so it has no Prune rank' : noteFor(f, spec, rs);
                  return (
                    <div key={col.key} className="va-figrow">
                      <dt title={col.help}>{col.label}<span className="va-help">{col.help}</span></dt>
                      <dd>
                        <FigView fig={f} col={col} spec={spec} rs={rs} immune={col.key === 'pruneRank' && c.immune} />
                        {note && <span className={`va-fignote va-fignote-${f.s}`} aria-hidden><Mark s={f.s} />{note}</span>}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          ))}
        </section>
        <p className="va-small va-muted va-panel-foot">Pass at block {fmtInt(pass.block)} · spec {pass.spec} · reviewed spec {pass.reviewedSpec}</p>
      </div>
    </aside>
  );
}

export function Star({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden className={on ? 'va-star on' : 'va-star'}>
      <path d="M7 1.4 8.7 5l3.9.4-2.9 2.7.8 3.9L7 10 3.5 12l.8-3.9L1.4 5.4 5.3 5z" />
    </svg>
  );
}
