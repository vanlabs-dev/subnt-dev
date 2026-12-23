// PROTOTYPE, throwaway (issue #28). Layout C, "Chart rows": the 30-day chart leads each row, with four headline
// figures beside it. A row opens in place to all 26 figures in their groups. Sort by a header or the Sort menu.
import { useState } from 'react';
import type { MarketRow } from '../market';
import type { BodyProps } from './AllSubnets';
import { ACOL, ACOLS, AGROUPS, Chart30, Logo, NameCell, RED_SORT, SortGlyph, Value, firstDesc, text, toneOf } from './AllParts';
import { RiskPips } from './Parts';

const HEAD = ['poolTao', 'ch7', 'flow7', 'longPremium'];

export function AllRows(p: BodyProps) {
  const { rows, sort, onSort, setSort, phone } = p;
  const [openSet, setOpenSet] = useState<Set<number>>(() => new Set());
  const toggle = (n: number) => setOpenSet((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x; });
  return (
    <div className="as-scroll">
      <div className={`as-crow-head${phone ? ' is-phone' : ''}`}>
        {!phone && (
          <>
            <button type="button" className="as-th as-c-name" onClick={() => onSort('name')}>Subnet <SortGlyph on={sort.key === 'name'} desc={sort.desc} /></button>
            <span className="as-c-chart">30 days, last 7 in colour</span>
            {HEAD.map((k, i) => (
              <button key={k} type="button" className={`as-th as-c-fig${i >= 2 ? ' is-wide' : ''}`} onClick={() => onSort(k)} title={ACOL[k].help}>
                {ACOL[k].short} <SortGlyph on={sort.key === k} desc={sort.desc} />
              </button>
            ))}
          </>
        )}
        <label className="as-sortpick">
          <span>Sort</span>
          <select value={sort.key} onChange={(e) => setSort({ key: e.target.value, desc: firstDesc(e.target.value) })}>
            <option value={RED_SORT}>Red signals</option>
            <option value="name">Name</option>
            {AGROUPS.map((g) => (
              <optgroup key={g.group} label={g.group}>
                {g.cols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </optgroup>
            ))}
          </select>
          <button type="button" className="as-dir" onClick={() => setSort({ ...sort, desc: !sort.desc })} aria-label={sort.desc ? 'Largest first' : 'Smallest first'}>
            {sort.desc ? '↓' : '↑'}
          </button>
        </label>
      </div>
      <ul className="as-crows">
        {rows.map((r) => <ChartRow key={r.s.netuid} r={r} p={p} expanded={openSet.has(r.s.netuid)} onToggle={() => toggle(r.s.netuid)} />)}
      </ul>
    </div>
  );
}

function ChartRow({ r, p, expanded, onToggle }: { r: MarketRow; p: BodyProps; expanded: boolean; onToggle: () => void }) {
  const { pass, logos, watch, open, sel, phone, sort } = p;
  const s = r.s;
  // the sorted figure joins the headline when it is not one of them, so the order always shows
  const extra = !HEAD.includes(sort.key) && ACOL[sort.key] ? ACOL[sort.key] : null;
  const id = `as-figs-${s.netuid}`;
  return (
    <li className={`as-crow${expanded ? ' is-open' : ''}${sel === s.netuid ? ' is-sel' : ''}`}>
      {phone ? (
        <div className="as-crow-main">
          <button type="button" className="as-prow is-c" onClick={(e) => open(s.netuid, e.currentTarget)}>
            <Logo s={s} logos={logos} />
            <span className="as-prow-body">
              <span className="as-prow-name">{s.name}</span>
              <span className="as-name-sub"><span>SN{s.netuid}</span>{r.reds.length > 0 && <span className="as-reds"><RiskPips n={Math.min(3, r.reds.length)} /></span>}</span>
            </span>
            <span className="as-prow-fig">
              {extra && <span className="as-prow-extra">{extra.short} {text(extra, s) || '–'}</span>}
              <span className={`as-badge ${toneOf(ACOL.ch7, s)}`}>{text(ACOL.ch7, s) || '–'}</span>
            </span>
          </button>
          <span className="as-crow-chart"><Chart30 s={s} w={Math.round(Math.min(window.innerWidth, 600) - 28)} h={40} /></span>
        </div>
      ) : (
        <div className="as-crow-main" onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) open(s.netuid); }}>
          <span className="as-c-name"><NameCell row={r} logos={logos} watch={watch} onOpen={open} /></span>
          <span className="as-c-chart"><Chart30 s={s} w={260} h={40} /></span>
          {HEAD.map((k, i) => <span key={k} className={`as-c-fig${i >= 2 ? ' is-wide' : ''}`}><Value col={ACOL[k]} s={s} pass={pass} /></span>)}
          {extra && <span className="as-c-extra">{extra.short} <Value col={extra} s={s} pass={pass} /></span>}
        </div>
      )}
      <button type="button" className="as-more" aria-expanded={expanded} aria-controls={id} onClick={onToggle}>
        {expanded ? 'Fewer figures' : `All ${ACOLS.length} figures`}
        <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d={expanded ? 'M5 12.5L10 7.5l5 5' : 'M5 7.5l5 5 5-5'} /></svg>
      </button>
      {expanded && (
        <div className="as-sheet" id={id}>
          {AGROUPS.map((g) => (
            <section key={g.group} className="as-sheet-g">
              <h3>{g.group}</h3>
              <dl>
                {g.cols.map((c) => (
                  <div key={c.key} title={c.help}>
                    <dt>{c.label}</dt>
                    <dd><Value col={c} s={s} pass={pass} /></dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}
    </li>
  );
}
