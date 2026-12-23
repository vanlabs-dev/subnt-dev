// PROTOTYPE, throwaway (issue #28). All subnets, "Lens" as picked by the owner on 2026-12-23: one column group
// at a time behind a switch, so the table never scrolls sideways. The name, a wide 30-day chart, price and 7d stay;
// the group's figures follow. The header is pinned in two rows like the rejected Sheet: group over column.
// On a phone it narrows to one figure at a time: pick a group, then a figure; the list sorts by it.
// The group switch and the figure picker stay pinned while the list scrolls.
import { useEffect, useState } from 'react';
import type { MarketRow } from '../market';
import type { BodyProps } from './AllSubnets';
import { ACOL, AGROUPS, Chart30, Logo, NameCell, SortGlyph, Value, firstDesc, ownerFlags, text, toneOf, type ACol } from './AllParts';
import { RiskPips } from './Parts';

const ANCHORS = ['price', 'ch7'];

export function AllLens(p: BodyProps) {
  const [gi, setGi] = useState(0);
  const g = AGROUPS[gi];
  const fig = g.cols.find((c) => c.key === p.sort.key) ?? g.cols[0];
  const { phone, sort, setSort } = p;
  // on a phone a figure from this group drives the order; picking the group alone sorts by its first figure
  useEffect(() => {
    if (phone && sort.key !== fig.key) setSort({ key: fig.key, desc: firstDesc(fig.key) });
  }, [phone, sort.key, fig.key, setSort]);
  const pick = (c: ACol) => setSort(sort.key === c.key ? { key: c.key, desc: !sort.desc } : { key: c.key, desc: firstDesc(c.key) });
  return (
    <>
      <div className="as-lens-pin">
      <div className="as-lens-bar">
        <div className="as-lens-tabs" role="tablist" aria-label="Column group">
          {AGROUPS.map((x, i) => (
            <button key={x.group} type="button" role="tab" aria-selected={i === gi} className={i === gi ? 'is-on' : ''}
              onClick={() => setGi(i)}>
              {x.group}{!p.phone && <span className="as-tab-n">{x.cols.length}</span>}
            </button>
          ))}
        </div>
      </div>
      {phone && (
        <>
          <div className="as-figs" role="radiogroup" aria-label="Figure">
            {g.cols.map((c) => (
              <button key={c.key} type="button" role="radio" aria-checked={c.key === fig.key} className={c.key === fig.key ? 'is-on' : ''} onClick={() => pick(c)}>
                {c.short}{c.key === fig.key && <SortGlyph on desc={sort.desc} />}
              </button>
            ))}
          </div>
          <p className="as-fig-help">{fig.label}: {fig.help}.</p>
        </>
      )}
      </div>
      {phone ? (
        <ul className="as-plist">
          {p.rows.map((r) => <PhoneLensRow key={r.s.netuid} r={r} logos={p.logos} fig={fig} open={p.open} />)}
        </ul>
      ) : <LensTable {...p} cols={g.cols} group={g.group} />}
    </>
  );
}

function LensTable({ rows, pass, logos, watch, sort, onSort, open, sel, cols, group }: BodyProps & { cols: ACol[]; group: string }) {
  const anchors = cols.some((c) => c.group === 'Price') ? [] : ANCHORS.map((k) => ACOL[k]);
  const shown = [...anchors, ...cols];
  const ariaSort = (k: string) => (sort.key === k ? (sort.desc ? 'descending' : 'ascending') : undefined);
  const hidden = sort.key !== 'name' && !shown.some((c) => c.key === sort.key);
  return (
    <div className="as-scroll">
      {hidden && <p className="as-sorted">Sorted by {ACOL[sort.key].label}, in another group. <button type="button" onClick={() => onSort('poolTao')}>Sort by pool</button></p>}
      <table className="as-table is-lens">
        <thead>
          <tr className="as-grp">
            <th className="as-stick" rowSpan={2} scope="col" aria-sort={ariaSort('name')}>
              <button type="button" className="as-th" onClick={() => onSort('name')}>Subnet <SortGlyph on={sort.key === 'name'} desc={sort.desc} /></button>
            </th>
            <th rowSpan={2} scope="col" className="as-chart-h">30 days</th>
            {anchors.length > 0 && <th colSpan={anchors.length} scope="colgroup" className="as-g is-anchor">Price</th>}
            <th colSpan={cols.length} scope="colgroup" className="as-g">{group}</th>
          </tr>
          <tr className="as-colh">
            {shown.map((c, i) => (
              <th key={c.key} scope="col" aria-sort={ariaSort(c.key)} className={`${i === anchors.length && anchors.length ? 'is-gs' : ''}${anchors.includes(c) ? ' is-anchor' : ''}`}>
                <button type="button" className="as-th" onClick={() => onSort(c.key)} title={`${c.label}: ${c.help}`}>
                  <span className="as-l">{c.label}</span><span className="as-s">{c.short}</span> <SortGlyph on={sort.key === c.key} desc={sort.desc} />
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.s.netuid} className={sel === r.s.netuid ? 'is-sel' : ''}
              onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) open(r.s.netuid); }}>
              <th scope="row" className="as-stick"><NameCell row={r} logos={logos} watch={watch} onOpen={open} /></th>
              <td className="as-chart"><Chart30 s={r.s} w={148} h={30} /></td>
              {shown.map((c, i) => (
                <td key={c.key} className={`${i === anchors.length && anchors.length ? 'is-gs' : ''}${anchors.includes(c) ? ' is-anchor' : ''}`}>
                  <Value col={c} s={r.s} pass={pass} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PhoneLensRow({ r, logos, fig, open }: { r: MarketRow; logos: BodyProps['logos']; fig: ACol; open: BodyProps['open'] }) {
  const s = r.s;
  const f = fig.fig(s);
  const t = text(fig, s);
  const flags = ownerFlags(s);
  return (
    <li>
      <button type="button" className="as-prow" onClick={(e) => open(s.netuid, e.currentTarget)}>
        <Logo s={s} logos={logos} />
        <span className="as-prow-body">
          <span className="as-prow-name">{s.name}</span>
          <span className="as-name-sub">
            <span>SN{s.netuid}</span>
            {r.reds.length > 0 && <span className="as-reds"><RiskPips n={Math.min(3, r.reds.length)} /></span>}
            {flags.length > 0 && <span className="as-flag">{flags.length === 1 ? flags[0].label : `${flags.length} owner flags`}</span>}
          </span>
        </span>
        <Chart30 s={s} w={88} h={30} />
        <span className={`as-badge ${toneOf(fig, s)}`}>{t || (f.s === 'blank' ? '–' : t)}</span>
      </button>
    </li>
  );
}
