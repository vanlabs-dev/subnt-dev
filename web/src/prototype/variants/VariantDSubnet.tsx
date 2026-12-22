// PROTOTYPE, throwaway (issue #15). Variant D Subnet view: big chart, statements, mark, then detail on demand.
import { useId, useState, type PointerEvent, type ReactNode } from 'react';
import { COLUMNS, FLAGS, GROUPS, STATUS_TEXT, fmt, statusNote } from '../columns';
import type { Mark, Statement } from '../signals';
import type { Change, Fig, Pass, Point, Subnet } from '../types';
import { linePath, Pill, StatementItem } from './VariantDParts';

const W = 1000;
const H = 300;

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

// The 7D chart takes its color from the 7d change so it agrees with the pill; 90D from its own run.
function BigChart({ pts, hourly, change }: { pts: Point[]; hourly: boolean; change: number | null }) {
  const gid = 'vdg' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const [hover, setHover] = useState<number | null>(null);
  const vals = pts.map((p) => p.price);
  const { d, min, max } = linePath(vals, W, H, 8);
  if (!d) return <div className="vd-chart vd-chart-empty">No price history for this range.</div>;
  const span = max - min || 1;
  const yOf = (v: number) => 8 + (H - 16) * (1 - (v - min) / span);
  const up = hourly && change != null ? change >= 0 : vals[vals.length - 1] >= vals[0];
  const label = (p: Point) => (hourly ? `${hourFmt.format(new Date(p.t))} UTC` : dateFmt.format(new Date(p.t)));
  const first = vals[0];
  const hv = hover != null ? pts[hover] : null;
  const chg = hv ? ((hv.price - first) / first) * 100 : null;

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setHover(Math.round(f * (pts.length - 1)));
  };

  return (
    <figure className={`vd-chart ${up ? 'up' : 'down'}`}>
      <figcaption className="vd-chart-read" aria-live="off">
        {hv ? (
          <><b>{fmt(hv.price, 'price')}</b> <span className={chg! >= 0 ? 'up' : 'down'}>{fmt(chg, 'signedPct')}</span> <span>{label(hv)}</span></>
        ) : (
          <span>{hourly ? 'Hourly, last 7 days' : 'Daily, last 90 days'}. Alpha price in TAO.</span>
        )}
      </figcaption>
      <div className="vd-chart-plot" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img"
        aria-label={`Alpha price ${hourly ? 'over 7 days' : 'over 90 days'}: from ${fmt(first, 'price')} to ${fmt(vals[vals.length - 1], 'price')} TAO, low ${fmt(min, 'price')}, high ${fmt(max, 'price')}`}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" className="vd-grad-a" />
              <stop offset="1" className="vd-grad-b" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((f) => <line key={f} className="vd-grid" x1="0" x2={W} y1={H * f} y2={H * f} vectorEffect="non-scaling-stroke" />)}
          <line className="vd-base" x1="0" x2={W} y1={yOf(first)} y2={yOf(first)} vectorEffect="non-scaling-stroke" />
          <path d={`${d}L${W} ${H}L0 ${H}Z`} fill={`url(#${gid})`} stroke="none" />
          <path className="vd-line" d={d} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="vd-ylab" style={{ top: 0 }}>{fmt(max, 'price')}</span>
        <span className="vd-ylab" style={{ bottom: 0 }}>{fmt(min, 'price')}</span>
        {hover != null && (
          <>
            <span className="vd-cross" style={{ left: `${(hover / (pts.length - 1)) * 100}%` }} />
            <span className="vd-knob" style={{ left: `${(hover / (pts.length - 1)) * 100}%`, top: `${(yOf(pts[hover].price) / H) * 100}%` }} />
          </>
        )}
      </div>
      <div className="vd-xlab" aria-hidden="true">
        <span>{label(pts[0])}</span><span>{label(pts[Math.floor(pts.length / 2)])}</span><span>{label(pts[pts.length - 1])}</span>
      </div>
    </figure>
  );
}

function StatusMark({ fig, label, pass, open, onToggle }: { fig: Fig; label: string; pass: Pass; open: boolean; onToggle: () => void }) {
  if (fig.s === 'ok') return null;
  const note = statusNote(fig, pass.spec, pass.reviewedSpec);
  return (
    <button className={`vd-mark s-${fig.s}`} title={note} aria-expanded={open} aria-label={`${STATUS_TEXT[fig.s]}: ${label}. ${note}`} onClick={onToggle}>
      <svg viewBox="0 0 12 12" aria-hidden="true">{GLYPH[fig.s]}</svg>
    </button>
  );
}

const GLYPH: Record<Exclude<Fig['s'], 'ok'>, ReactNode> = {
  blank: <><circle cx="6" cy="6" r="4.2" /><path d="M3.2 8.8l5.6-5.6" /></>,
  stale: <><circle cx="6" cy="6" r="4.2" /><path d="M6 3.6V6l1.6 1.2" /></>,
  mismatch: <path d="M2.5 4.6h7M2.5 7.4h7M7.6 2.2L4.4 9.8" />,
  unreviewed: <><circle cx="6" cy="6" r="4.2" strokeDasharray="1.6 1.4" /><circle cx="6" cy="6" r="0.9" className="fill" /></>,
  break: <path d="M2 8.5l2.6-5 2.8 5 2.6-5" />,
};

const CHANGE_KIND: Record<Change['kind'], string> = {
  flagSet: 'Flag set', flagCleared: 'Flag cleared', ownerShareRose: 'Owner share rose', ownerChanged: 'Owner changed',
  registered: 'Registered', renamed: 'Renamed', parameterChanged: 'Parameter change',
};

const pct = (v: number) => `${(v * 100).toFixed(v > 0 && v < 0.1 ? 1 : 0)}%`;

function Detail({ pass, s }: { pass: Pass; s: Subnet }) {
  const [openNote, setOpenNote] = useState<string | null>(null);
  const changes = pass.changes.filter((c) => c.netuid === s.netuid);
  const sh = s.shares;
  const shares: [string, number, string][] = [
    ['Owner', sh.owner, 'o'], ['Validators', sh.validator, 'v'], ['Miners', sh.miner, 'm'],
  ];
  return (
    <div className="vd-detail">
      <section>
        <h3>Figures</h3>
        <div className="vd-figs">
          {GROUPS.map((g) => (
            <div key={g} className="vd-fig-group">
              <h4>{g}</h4>
              <dl>
                {COLUMNS.filter((c) => c.group === g).flatMap((c) => {
                  const f = s.cols[c.key];
                  const imm = c.key === 'pruneRank' && s.cols.immune;
                  const rows = [
                    <div key={c.key} className="vd-fig">
                      <dt title={c.help}>{c.label}</dt>
                      <dd>
                        <span className={f.s === 'ok' ? '' : `s-${f.s}`}>{imm ? 'Immune' : fmt(f.v, c.fmt) || '–'}</span>
                        <StatusMark fig={f} label={c.label} pass={pass} open={openNote === c.key} onToggle={() => setOpenNote(openNote === c.key ? null : c.key)} />
                      </dd>
                      {openNote === c.key && <p className="vd-fig-note">{statusNote(f, pass.spec, pass.reviewedSpec)}</p>}
                    </div>,
                  ];
                  if (c.key === 'pruneRank') {
                    rows.push(
                      <div key="immune" className="vd-fig">
                        <dt title="Too young to deregister; no Prune rank">Immune</dt>
                        <dd><span>{s.cols.immune ? 'Yes' : 'No'}</span></dd>
                      </div>,
                    );
                  }
                  return rows;
                })}
              </dl>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3>Flags</h3>
        {s.flags.length ? (
          <ul className="vd-flags">{s.flags.map((f) => <li key={f} className={FLAGS[f].tone}>{FLAGS[f].label}</li>)}</ul>
        ) : <p className="vd-muted">No flags.</p>}
      </section>

      <section>
        <h3>Emission shares</h3>
        <div className="vd-shares" aria-hidden="true">
          {shares.map(([k, v, c]) => <i key={k} className={`sh-${c}`} style={{ flexGrow: v }} />)}
        </div>
        <dl className="vd-kv">
          {shares.map(([k, v, c]) => <div key={k}><dt><i className={`sh-${c}`} />{k}</dt><dd>{pct(v)}</dd></div>)}
          <div><dt>Miner emission burned</dt><dd>{pct(sh.minerBurned)}</dd></div>
          <div><dt>Burn</dt><dd>{pct(sh.burn)}</dd></div>
          <div><dt>Recycle</dt><dd>{pct(sh.recycle)}</dd></div>
          <div><dt>Gamma</dt><dd>{pct(sh.gamma)}</dd></div>
        </dl>
      </section>

      <section>
        <h3>Depth <span>TAO to move price 0.5%</span></h3>
        <dl className="vd-kv">
          <div><dt>Buy</dt><dd>{fmt(s.depth.buyTao, 'tao')} TAO</dd></div>
          <div><dt>Sell</dt><dd>{fmt(s.depth.sellTao, 'tao')} TAO</dd></div>
        </dl>
      </section>

      <section>
        <h3>Change list <span>since the Pass about 24h ago</span></h3>
        {changes.length ? (
          <ul className="vd-changes">
            {changes.map((c, i) => (
              <li key={i}>
                <span className="vd-chg-kind">{CHANGE_KIND[c.kind]}</span> {c.detail}
                {(c.old != null || c.new != null) && <span className="vd-chg-diff"> {c.old ?? '–'} <span aria-label="to">→</span> {c.new ?? '–'}</span>}
              </li>
            ))}
          </ul>
        ) : <p className="vd-muted">No changes on SN{s.netuid}.</p>}
      </section>
    </div>
  );
}

type Props = {
  pass: Pass; s: Subnet; mark: Mark | null; sts: Statement[]; titleId: string;
  setMark: (netuid: number, m: Mark | null) => void; onClose: () => void;
};

export function SubnetView({ pass, s, mark, sts, titleId, setMark, onClose }: Props) {
  const [range, setRange] = useState<'7d' | '90d'>('7d');
  const [detail, setDetail] = useState(false);
  const detailId = useId();
  const pts = range === '7d' ? s.history.hourly : s.history.daily;
  const marks: [Mark | null, string][] = [['held', 'Held'], ['watching', 'Watching'], [null, 'Not marked']];

  return (
    <article className="vd-sv">
      <header className="vd-sv-head">
        <div className="vd-sv-id">
          <h2 id={titleId}>{s.name}</h2>
          <p>SN{s.netuid}{s.symbol ? ` · ${s.symbol}` : ''}{s.cols.immune ? ' · Immune' : ''}</p>
        </div>
        <button className="vd-close" aria-label="Close Subnet view" onClick={onClose}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
        </button>
        <div className="vd-sv-px">
          <span className="vd-sv-price">{fmt(s.cols.price.v, 'price') || '–'}<small> TAO</small></span>
          <Pill v={s.cols.ch7.v} big />
        </div>
        <div className="vd-seg vd-sv-mark" role="group" aria-label="Mark">
          {marks.map(([m, l]) => (
            <button key={l} aria-pressed={mark === m} onClick={() => setMark(s.netuid, m)}>{l}</button>
          ))}
        </div>
      </header>

      <div className="vd-seg vd-range" role="group" aria-label="Chart range">
        <button aria-pressed={range === '7d'} onClick={() => setRange('7d')}>7D</button>
        <button aria-pressed={range === '90d'} onClick={() => setRange('90d')}>90D</button>
      </div>
      <BigChart key={range} pts={pts} hourly={range === '7d'} change={s.cols.ch7.v} />

      <section className="vd-sv-sts" aria-label="What needs you here">
        {sts.length ? (
          <ol className="vd-sts">{sts.map((st) => <StatementItem key={st.id} st={st} showSubnet={false} />)}</ol>
        ) : (
          <p className="vd-sv-calm">Nothing on this subnet needs you.</p>
        )}
      </section>

      <button className="vd-more vd-detail-toggle" aria-expanded={detail} aria-controls={detailId} onClick={() => setDetail((d) => !d)}>
        {detail ? 'Hide details' : 'Show details'}
        <span>All 21 figures, flags, emission shares, Depth, Change list</span>
      </button>
      <div id={detailId} hidden={!detail}>{detail && <Detail pass={pass} s={s} />}</div>
    </article>
  );
}
