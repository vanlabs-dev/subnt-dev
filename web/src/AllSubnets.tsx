import { percent, price, show, signed, whole } from './format.ts'
import type { Figure, Subnet } from './pass.ts'
import { Spark } from './Spark.tsx'
import { viewUrl } from './url.ts'

/** All subnets: the table of every subnet's figures. */
export function AllSubnets({ subnets }: { subnets: Subnet[] }) {
  return (
    <main className="all">
      <a className="quiet" href={viewUrl()}>
        Market map
      </a>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th className="number">Netuid</th>
              <th className="name">Subnet</th>
              <th>Price, 30d</th>
              <th className="number">Alpha price, TAO</th>
              <th className="number">7d change</th>
              <th className="number">30d change</th>
              <th className="number">7d against median</th>
              <th className="number">90d drawdown</th>
              <th>Pool, 30d</th>
              <th className="number">Pool TAO</th>
            </tr>
          </thead>
          <tbody>
            {subnets.map(({ netuid, registered_at, name, figures, series }) => (
              <tr key={`${netuid}-${registered_at}`}>
                <td className="number netuid">{netuid}</td>
                <td>{name}</td>
                <td>
                  <Spark label="Price" days={series?.daily?.alpha_price} now={figures?.alpha_price} />
                </td>
                <FigureCell figure={figures?.alpha_price} format={price} />
                <FigureCell figure={figures?.change_7d} format={signed} />
                <FigureCell figure={figures?.change_30d} format={signed} />
                <FigureCell figure={figures?.against_median_7d} format={signed} />
                <FigureCell figure={figures?.drawdown_90d} format={percent} />
                <td>
                  <Spark label="Pool" days={series?.daily?.pool_tao} now={figures?.pool_tao} />
                </td>
                <FigureCell figure={figures?.pool_tao} format={whole} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}

function FigureCell({ figure, format }: { figure?: Figure; format: (n?: number) => string }) {
  return (
    <td className="number" title={figure?.reason}>
      {show(figure, format)}
    </td>
  )
}
