import { useEffect, useState } from 'react'
import { loadPass, type Figure, type Pass } from './pass.ts'
import { Spark } from './Spark.tsx'

export default function App() {
  const [pass, setPass] = useState<Pass>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    loadPass().then(setPass, () => setFailed(true))
  }, [])

  if (failed) return <p className="message">The latest pass could not be loaded.</p>
  if (!pass) return <p className="message">Loading the latest pass</p>

  const { block, time, spec } = pass.pass ?? {}
  return (
    <main>
      <header>
        <h1>subnt.dev</h1>
        <p>
          <span>Pass {whole(block)}</span>
          <span>{utcMinute(time)}</span>
          <span>Spec {spec}</span>
        </p>
      </header>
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
            {pass.subnets?.map(({ netuid, registered_at, name, figures, series }) => (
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
      {format(figure?.value ?? undefined)}
    </td>
  )
}

const whole = (n?: number) => n?.toLocaleString('en-US', { maximumFractionDigits: 0 }) ?? ''

const price = (n?: number) => n?.toFixed(5) ?? ''

const percent = (n?: number) => (n === undefined ? '' : `${n.toFixed(1)}%`)

const signed = (n?: number) => {
  const text = percent(n === undefined ? n : Math.abs(n))
  // The sign follows the rounded figure, so a move that rounds to zero has none.
  if (!n || text === '0.0%') return text
  return (n > 0 ? '+' : '−') + text
}

/** `2026-12-23T18:59:24Z` as `2026-12-23 18:59 UTC`. */
const utcMinute = (time?: string) => (time ? `${time.slice(0, 16).replace('T', ' ')} UTC` : '')
