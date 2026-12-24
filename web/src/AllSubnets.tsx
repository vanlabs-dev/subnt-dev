import { COLUMNS } from './columns.ts'
import { FigureValue } from './FigureValue.tsx'
import { Link } from './Link.tsx'
import type { Subnet } from './pass.ts'
import { Spark } from './Spark.tsx'
import { viewUrl } from './url.ts'

/** All subnets: the table of every subnet's figures. */
export function AllSubnets({ subnets }: { subnets: Subnet[] }) {
  return (
    <main className="all">
      <Link className="quiet" href={viewUrl()}>
        Market map
      </Link>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th className="number">Netuid</th>
              <th className="name">Subnet</th>
              <th>Price, 30d</th>
              {COLUMNS.map(({ name, label, help }) => (
                <th key={name} className="number" title={help}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {subnets.map(({ netuid, registered_at, name, figures, series }) => (
              <tr key={`${netuid}-${registered_at}`}>
                <td className="number netuid">{netuid}</td>
                <td>{netuid === undefined ? name : <Link href={`/sn/${netuid}`}>{name || `SN${netuid}`}</Link>}</td>
                <td>
                  <Spark label="Price" days={series?.daily?.alpha_price} now={figures?.alpha_price} />
                </td>
                {COLUMNS.map((column) => (
                  <td key={column.name} className="number">
                    <FigureValue figure={figures?.[column.name]} format={column.format} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}
