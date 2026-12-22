// PROTOTYPE, throwaway (issue #15). Variant E Subnet view: a full page pushed over the brief.
// Large chart first, then this subnet's statements, then the detail on demand.
import { useEffect, useRef, useState } from 'react';
import { COLUMNS, FLAGS, GROUPS, fmt, STATUS_TEXT, statusNote } from '../columns';
import type { Mark, Statement } from '../signals';
import type { Fig, Pass, Point, Subnet } from '../types';
import { BigChart, CHANGE_KIND, MarkControl, Pill, seriesChange, StatementCard, StatusMark } from './VariantEParts';

type Props = {
  pass: Pass; s: Subnet; mark: Mark | undefined; statements: Statement[];
  leaving: boolean; animate: boolean;
  onBack: () => void; onMark: (m: Mark | null) => void;
};

const SHARES = [
  { k: 'owner', label: 'Owner' }, { k: 'validator', label: 'Validators' }, { k: 'miner', label: 'Miners' },
  { k: 'burn', label: 'Burned' }, { k: 'recycle', label: 'Recycled' }, { k: 'gamma', label: 'Gamma' },
] as const;
const pct = (v: number) => `${Math.round(v * 100)}%`;

const fmtHour = (t: string) => new Date(t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const fmtDay = (t: string) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export function SubnetPage({ pass, s, mark, statements, leaving, animate, onBack, onMark }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState<'7d' | '90d'>('7d');
  const [read, setRead] = useState<Point | null>(null);
  const [detail, setDetail] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const pts = range === '7d' ? s.history.hourly : s.history.daily;
  const chg = seriesChange(pts);
  const now = s.cols.price.v ?? pts[pts.length - 1]?.price ?? null;
  const shownPrice = read ? read.price : now;
  const changes = pass.changes.filter((c) => c.netuid === s.netuid);
  const sh = s.shares;
  const usd = pass.strip.taoUsd.v;

  return (
    <div
      ref={ref}
      className={`ve-page${animate ? ' is-anim' : ''}${leaving ? ' is-leaving' : ''}`}
      role="dialog" aria-modal="true" aria-labelledby="ve-page-title" tabIndex={-1}
      onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 72)}
    >
      <header className={`ve-bar${scrolled ? ' is-scrolled' : ''}`}>
        <button className="ve-back" onClick={onBack}>
          <svg viewBox="0 0 10 18" aria-hidden="true"><path d="M8.5 1.5L1.5 9l7 7.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Brief
        </button>
        <span className="ve-bar-title" aria-hidden={!scrolled}>{s.name}</span>
        <span className="ve-bar-end" />
      </header>

      <div className="ve-col">
        <div className="ve-sub-head">
          <h1 id="ve-page-title">{s.name}</h1>
          <p className="ve-sub-meta">
            SN{s.netuid}{s.symbol ? ` · ${s.symbol}` : ''} · {Math.round(s.ageDays).toLocaleString("en-US")} days old{s.cols.immune ? ' · Immune' : ''}
          </p>
          <p className="ve-sub-price">
            <span className="ve-sub-num">{fmt(shownPrice, 'price') || 'no value'}<small> τ</small></span>
            {read ? (
              <span className="ve-sub-when">{range === '7d' ? fmtHour(read.t) : fmtDay(read.t)}</span>
            ) : (
              <>
                <Pill v={chg} big />
                <span className="ve-sub-when">past {range === '7d' ? '7 days' : '90 days'}</span>
              </>
            )}
          </p>
          {usd != null && shownPrice != null && !read && <p className="ve-sub-usd">About ${(shownPrice * usd).toFixed(2)} per alpha</p>}
        </div>

        <div className="ve-range" role="radiogroup" aria-label="Chart range">
          {(['7d', '90d'] as const).map((r) => (
            <button key={r} role="radio" aria-checked={range === r} className={range === r ? 'is-on' : ''} onClick={() => setRange(r)}>
              {r === '7d' ? '7 days' : '90 days'}
            </button>
          ))}
        </div>
        <BigChart pts={pts} fmtt={fmtDay} onRead={setRead} />

        <section className="ve-sec" aria-labelledby="ve-sub-says">
          <h2 id="ve-sub-says" className="ve-h2">What the brief says</h2>
          {statements.length ? (
            <div className="ve-cards">
              {statements.map((st) => <StatementCard key={st.id} st={st} title={null} item={false} />)}
            </div>
          ) : (
            <p className="ve-quiet">Nothing about {s.name} needs you today.</p>
          )}
        </section>

        <section className="ve-sec" aria-labelledby="ve-sub-mark">
          <h2 id="ve-sub-mark" className="ve-h2">Your mark</h2>
          <MarkControl value={mark} onChange={onMark} label={`Mark ${s.name}`} />
          <p className="ve-hint">Held subnets get exit and risk statements. Watching subnets get buy statements.</p>
        </section>

        {!detail ? (
          <button className="ve-more" onClick={() => setDetail(true)}>Show all figures and changes</button>
        ) : (
          <div className="ve-detail">
            <section className="ve-sec" aria-labelledby="ve-sub-flags">
              <h2 id="ve-sub-flags" className="ve-h2">Flags</h2>
              {s.flags.length ? (
                <ul className="ve-flags">
                  {s.flags.map((f) => <li key={f} className={`ve-flag is-${FLAGS[f].tone}`}>{FLAGS[f].label}</li>)}
                </ul>
              ) : <p className="ve-quiet">No flags set.</p>}
            </section>

            <section className="ve-sec" aria-labelledby="ve-sub-chg">
              <h2 id="ve-sub-chg" className="ve-h2">Changed in the last 24h</h2>
              {changes.length ? (
                <ul className="ve-changes">
                  {changes.map((c, i) => (
                    <li key={i}>
                      <span className="ve-chg-kind">{CHANGE_KIND[c.kind]}</span>
                      <span>{c.detail}</span>
                      {(c.old != null || c.new != null) && <span className="ve-chg-diff">{c.old ?? 'none'} to <b>{c.new ?? 'none'}</b></span>}
                    </li>
                  ))}
                </ul>
              ) : <p className="ve-quiet">Nothing changed.</p>}
            </section>

            <section className="ve-sec" aria-labelledby="ve-sub-depth">
              <h2 id="ve-sub-depth" className="ve-h2">Depth</h2>
              <p className="ve-prose">
                A buy of <b>{fmt(s.depth.buyTao, 'tao')} TAO</b> moves the price up 0.5%.
                A sell of <b>{fmt(s.depth.sellTao, 'tao')} TAO</b> moves it down 0.5%.
              </p>
            </section>

            <section className="ve-sec" aria-labelledby="ve-sub-sh">
              <h2 id="ve-sub-sh" className="ve-h2">Where emission goes</h2>
              <div className="ve-stack" role="img" aria-label={SHARES.map((x) => `${x.label} ${pct(sh[x.k])}`).join(', ')}>
                {SHARES.filter((x) => sh[x.k] > 0).map((x) => <i key={x.k} className={`sh-${x.k}`} style={{ flexGrow: sh[x.k] }} />)}
              </div>
              <ul className="ve-legend">
                {SHARES.filter((x) => sh[x.k] > 0).map((x) => (
                  <li key={x.k}><i className={`sh-${x.k}`} />{x.label}<b>{pct(sh[x.k])}</b></li>
                ))}
              </ul>
              {sh.minerBurned > 0 && <p className="ve-hint">{pct(sh.minerBurned)} of the miner share is burned.</p>}
            </section>

            <section className="ve-sec" aria-labelledby="ve-sub-figs">
              <h2 id="ve-sub-figs" className="ve-h2">All figures</h2>
              {GROUPS.map((g) => (
                <div key={g} className="ve-figgroup">
                  <h3>{g}</h3>
                  <dl>
                    {COLUMNS.filter((c) => c.group === g).map((c) => {
                      const fig = s.cols[c.key];
                      const immune = c.key === 'pruneRank' && s.cols.immune;
                      const val = immune ? 'Immune' : fig.v == null ? 'No value' : fmt(fig.v, c.fmt);
                      return (
                        <div key={c.key} className="ve-fig">
                          <dt title={c.help}>{c.label}</dt>
                          <dd className={fig.v == null && !immune ? 'is-blank' : ''}>{val}</dd>
                          <span className="ve-fig-mark">
                            {!immune && <StatusMark fig={fig} pass={pass} open={note === c.key} onToggle={() => setNote(note === c.key ? null : c.key)} />}
                          </span>
                          {note === c.key && fig.s !== 'ok' && <FigNote fig={fig} pass={pass} />}
                        </div>
                      );
                    })}
                    {g === 'Deregistration' && (
                      <div className="ve-fig">
                        <dt>Immune</dt><dd>{s.cols.immune ? 'Yes' : 'No'}</dd><span className="ve-fig-mark" />
                      </div>
                    )}
                  </dl>
                </div>
              ))}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function FigNote({ fig, pass }: { fig: Fig; pass: Pass }) {
  const word = STATUS_TEXT[fig.s];
  const note = statusNote(fig, pass.spec, pass.reviewedSpec);
  return <p className="ve-fig-note"><b>{word}.</b>{note !== word && <> {note}</>}</p>;
}
