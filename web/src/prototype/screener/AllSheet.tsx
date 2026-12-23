// PROTOTYPE, throwaway (issue #28). Layout A, "Sheet": all 26 columns at once. The name and its 30-day chart stay
// pinned left, the group and column headers pinned on top; the figures scroll sideways under them.
import type { BodyProps } from './AllSubnets';
import { ACOLS, AGROUPS, Chart30, NameCell, SortGlyph, Value } from './AllParts';

export function AllSheet({ rows, pass, logos, watch, sort, onSort, open, sel, phone }: BodyProps) {
  const groupStart = new Set(AGROUPS.map((g) => g.cols[0].key));
  const ariaSort = (k: string) => (sort.key === k ? (sort.desc ? 'descending' : 'ascending') : undefined);
  return (
    <div className="as-scroll">
      <table className="as-table">
        <thead>
          <tr className="as-grp">
            <th className="as-stick" rowSpan={2} aria-sort={ariaSort('name')} scope="col">
              <button type="button" className="as-th" onClick={() => onSort('name')}>Subnet <SortGlyph on={sort.key === 'name'} desc={sort.desc} /></button>
            </th>
            {phone && <th rowSpan={2} className="as-chart-h" scope="col">30d</th>}
            {AGROUPS.map((g) => <th key={g.group} colSpan={g.cols.length} className="as-g" scope="colgroup">{g.group}</th>)}
          </tr>
          <tr className="as-colh">
            {ACOLS.map((c) => (
              <th key={c.key} scope="col" aria-sort={ariaSort(c.key)} className={groupStart.has(c.key) ? 'is-gs' : ''}>
                <button type="button" className="as-th" onClick={() => onSort(c.key)} title={`${c.label}: ${c.help}`}>
                  {c.short} <SortGlyph on={sort.key === c.key} desc={sort.desc} />
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.s.netuid} className={sel === r.s.netuid ? 'is-sel' : ''}
              onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) open(r.s.netuid); }}>
              <th scope="row" className="as-stick">
                <span className="as-stick-in">
                  <NameCell row={r} logos={logos} watch={watch} onOpen={open} star={!phone} />
                  {!phone && <Chart30 s={r.s} w={84} h={26} />}
                </span>
              </th>
              {phone && <td className="as-chart"><Chart30 s={r.s} w={64} h={24} /></td>}
              {ACOLS.map((c) => (
                <td key={c.key} className={groupStart.has(c.key) ? 'is-gs' : ''}><Value col={c} s={r.s} pass={pass} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
