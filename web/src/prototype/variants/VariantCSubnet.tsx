// PROTOTYPE, throwaway (issue #15). Variant C Subnet view: centered sheet with tabs.
import { useEffect, useRef, useState } from 'react';
import type { Change, Pass, Subnet } from '../types';
import { COLUMNS, FLAGS, GROUPS, fmt, statusNote } from '../columns';
import { FigCell, LineChart, Mark, statusWord, type TipFn } from './VariantCParts';
import { changesFor, colOf, type LaneId, type LaneResult, type Tab } from './VariantCModel';

type Props = {
  pass: Pass; s: Subnet; tab: Tab; closing: boolean; starred: boolean;
  lanes: Record<LaneId, LaneResult>;
  onTab: (t: Tab) => void; onClose: () => void; onStar: () => void; onTip: TipFn;
};

const KEY_FIGS = ['price', 'ch7', 'ch30', 'dd90', 'poolTao', 'flowRank', 'gateMult', 'pruneRank', 'sellSupplyPct', 'chainBuysPct', 'liqRatio', 'openShortsPct'] as const;

export const CHANGE_KIND: Record<Change['kind'], string> = {
  flagSet: 'Flag set', flagCleared: 'Flag cleared', ownerShareRose: 'Owner share rose', ownerChanged: 'Owner changed',
  registered: 'Registered', renamed: 'Renamed', parameterChanged: 'Parameter change',
};

export function ChangeItem({ c }: { c: Change }) {
  return (
    <div className="vc-chg-body">
      <span className={`vc-chg-kind k-${c.kind}`}>{CHANGE_KIND[c.kind]}</span>
      <span className="vc-chg-detail">{c.detail}</span>
      {(c.old != null || c.new != null) && (
        <span className="vc-chg-diff">
          <s aria-label={`old value ${c.old ?? 'none'}`}>{c.old ?? '–'}</s>
          <span aria-hidden="true"> → </span>
          <b aria-label={`new value ${c.new ?? 'none'}`}>{c.new ?? '–'}</b>
        </span>
      )}
    </div>
  );
}

export function SubnetView({ pass, s, tab, closing, starred, lanes, onTab, onClose, onStar, onTip }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState<'7d' | '90d'>('90d');

  useEffect(() => {
    ref.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const trap = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab' || !ref.current) return;
    const f = [...ref.current.querySelectorAll<HTMLElement>('button, [href], input, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.hasAttribute('disabled'));
    if (!f.length) return;
    const first = f[0]; const last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const pts = range === '7d' ? s.history.hourly : s.history.daily;
  const changes = changesFor(pass, s.netuid);
  const inLanes = (Object.keys(lanes) as LaneId[]).map((id) => ({ id, row: lanes[id].rows.find((r) => r.s.netuid === s.netuid) })).filter((x) => x.row);
  const sh = s.shares;
  const tabs: { id: Tab; label: string; n?: number }[] = [
    { id: 'overview', label: 'Overview' }, { id: 'figures', label: 'Figures', n: 21 }, { id: 'changes', label: 'Changes', n: changes.length },
  ];

  return (
    <div className={`vc-scrim${closing ? ' closing' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="vc-sheet" role="dialog" aria-modal="true" aria-labelledby="vc-sheet-title" tabIndex={-1} ref={ref} onKeyDown={trap}>
        <header className="vc-sheet-head">
          <div className="vc-sheet-grab" aria-hidden="true" />
          <div className="vc-sheet-id">
            <button className={`vc-star${starred ? ' on' : ''}`} aria-pressed={starred} aria-label={starred ? 'Remove from Shortlist' : 'Add to Shortlist'} onClick={onStar}>
              <StarIcon />
            </button>
            <div>
              <h2 id="vc-sheet-title">{s.name} <span className="vc-sn">SN{s.netuid}</span>{s.symbol && <span className="vc-sym">{s.symbol}</span>}</h2>
              <p className="vc-sheet-meta">
                Registered at block {s.registeredAt.toLocaleString('en-US')} · {s.ageDays} days old
                {s.cols.immune && <> · <span className="vc-immune">Immune</span></>}
              </p>
            </div>
          </div>
          <div className="vc-sheet-tags">
            {inLanes.map((l) => <span key={l.id} className={`vc-lane-tag t-${l.id}`}>{lanes[l.id].lane.name}</span>)}
            {s.flags.map((f) => <span key={f} className={`vc-flag ${FLAGS[f].tone}`}>{FLAGS[f].label}</span>)}
          </div>
          <button className="vc-close" aria-label="Close Subnet view" onClick={onClose}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
          </button>
          <div className="vc-tabs" role="tablist" aria-label="Subnet view sections">
            {tabs.map((t) => (
              <button key={t.id} role="tab" id={`vc-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`vc-panel-${t.id}`} className={tab === t.id ? 'on' : ''} onClick={() => onTab(t.id)}>
                {t.label}{t.n != null && <span className="vc-tab-n">{t.n}</span>}
              </button>
            ))}
          </div>
        </header>

        <div className="vc-sheet-body" role="tabpanel" id={`vc-panel-${tab}`} aria-labelledby={`vc-tab-${tab}`}>
          {tab === 'overview' && (
            <div className="vc-ov">
              <section className="vc-ov-charts">
                <div className="vc-seg" role="group" aria-label="Price history range">
                  <button aria-pressed={range === '7d'} className={range === '7d' ? 'on' : ''} onClick={() => setRange('7d')}>7d hourly</button>
                  <button aria-pressed={range === '90d'} className={range === '90d' ? 'on' : ''} onClick={() => setRange('90d')}>90d daily</button>
                </div>
                <LineChart key={`p${range}`} pts={pts} field="price" hourly={range === '7d'} height={200} label="Alpha price (TAO)" format={(v) => fmt(v, 'price')} />
                <LineChart key={`t${range}`} pts={pts} field="poolTao" hourly={range === '7d'} height={110} label="Pool TAO" format={(v) => fmt(v, 'tao')} />
                {inLanes.length > 0 && (
                  <div className="vc-why">
                    {inLanes.map((l) => (
                      <p key={l.id}><span className={`vc-lane-tag t-${l.id}`}>{lanes[l.id].lane.name}</span> {l.row!.v.hits.join(' · ')}</p>
                    ))}
                  </div>
                )}
              </section>
              <section className="vc-ov-side">
                <div className="vc-kf">
                  {KEY_FIGS.map((k) => {
                    const col = colOf(k);
                    const imm = k === 'pruneRank' && s.cols.immune;
                    return (
                      <div key={k} className="vc-kf-item">
                        <span className="vc-kf-label" title={col.help}>{col.label}</span>
                        {imm ? <span className="vc-fig vc-immune">Immune</span> : <FigCell fig={s.cols[k]} col={col} spec={pass.spec} reviewed={pass.reviewedSpec} onTip={onTip} />}
                      </div>
                    );
                  })}
                </div>
                <div className="vc-block">
                  <h3>Depth <span>TAO to move price 0.5%</span></h3>
                  <div className="vc-depth">
                    <div><span className="up">Buy</span><b>{fmt(s.depth.buyTao, 'tao')} TAO</b></div>
                    <div><span className="down">Sell</span><b>{fmt(s.depth.sellTao, 'tao')} TAO</b></div>
                  </div>
                </div>
                <div className="vc-block">
                  <h3>Emission shares</h3>
                  <div className="vc-shares" aria-hidden="true">
                    <i className="sh-o" style={{ flexGrow: sh.owner }} /><i className="sh-v" style={{ flexGrow: sh.validator }} /><i className="sh-m" style={{ flexGrow: sh.miner }} />
                  </div>
                  <dl className="vc-shares-legend">
                    <div><dt><i className="sh-o" />Owner</dt><dd>{pct(sh.owner)}</dd></div>
                    <div><dt><i className="sh-v" />Validator</dt><dd>{pct(sh.validator)}</dd></div>
                    <div><dt><i className="sh-m" />Miner</dt><dd>{pct(sh.miner)}</dd></div>
                    <div><dt>Miner burned</dt><dd>{pct(sh.minerBurned)}</dd></div>
                    <div><dt>Burn</dt><dd>{pct(sh.burn)}</dd></div>
                    <div><dt>Recycle</dt><dd>{pct(sh.recycle)}</dd></div>
                    <div><dt>Gamma</dt><dd>{pct(sh.gamma)}</dd></div>
                  </dl>
                </div>
                {s.flags.length === 0 && <p className="vc-muted vc-noflags">No flags on this subnet.</p>}
              </section>
            </div>
          )}

          {tab === 'figures' && (
            <div className="vc-figs">
              {GROUPS.map((g) => (
                <section key={g}>
                  <h3>{g}</h3>
                  <table>
                    <tbody>
                      {COLUMNS.filter((c) => c.group === g).flatMap((c) => {
                        const f = s.cols[c.key];
                        const rows = [(
                          <tr key={c.key} className={`st-${f.s}`}>
                            <th scope="row"><span>{c.label}</span><small>{c.help}</small></th>
                            <td className="vc-figs-v">{c.key === 'pruneRank' && s.cols.immune ? <span className="vc-immune">Immune</span> : f.v == null ? <span className="vc-dash">–</span> : <span className={`vc-fig s-${f.s}`}>{fmt(f.v, c.fmt)}</span>}</td>
                            <td className="vc-figs-s"><span className={`vc-status s-${f.s}`}><Mark s={f.s} />{f.s === 'ok' ? 'OK' : statusWord(f.s)}</span></td>
                            <td className="vc-figs-n">{f.s === 'ok' ? '' : statusNote(f, pass.spec, pass.reviewedSpec)}</td>
                          </tr>
                        )];
                        if (c.key === 'pruneRank') rows.push(
                          <tr key="immune" className="st-ok">
                            <th scope="row"><span>Immune</span><small>Too young to deregister; no Prune rank</small></th>
                            <td className="vc-figs-v">{s.cols.immune ? 'Yes' : 'No'}</td>
                            <td className="vc-figs-s"><span className="vc-status s-ok">OK</span></td>
                            <td className="vc-figs-n" />
                          </tr>,
                        );
                        return rows;
                      })}
                    </tbody>
                  </table>
                </section>
              ))}
            </div>
          )}

          {tab === 'changes' && (
            <div className="vc-schg">
              {changes.length === 0 ? (
                <p className="vc-empty">No changes on SN{s.netuid} since the Pass about 24 hours ago.</p>
              ) : (
                <ol className="vc-timeline">{changes.map((c, i) => <li key={i}><ChangeItem c={c} /></li>)}</ol>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const pct = (v: number) => `${(v * 100).toFixed(v * 100 < 10 && v > 0 ? 1 : 0)}%`;

export function StarIcon() {
  return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.2l-3.9 2.2.9-4.3-3.3-3 4.4-.5z" /></svg>;
}
