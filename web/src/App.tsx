import { useEffect, useState } from 'react'
import { Band } from './Band.tsx'
import { percent, price, show, signed, whole } from './format.ts'
import { loadPass, type Figure, type Pass } from './pass.ts'
import { Spark } from './Spark.tsx'

// A pass comes every 30 minutes. An open page follows, or it would turn Late while the data is new.
const RELOAD_MS = 5 * 60_000
const TICK_MS = 30_000

export default function App() {
  const [pass, setPass] = useState<Pass>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const load = () => loadPass().then(setPass, () => setFailed(true))
    load()
    const timer = setInterval(load, RELOAD_MS)
    return () => clearInterval(timer)
  }, [])

  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [])

  // A pass already on the page stays when a reload fails. It turns Late by itself.
  if (failed && !pass) return <p className="message">The latest pass could not be loaded.</p>
  if (!pass) return <p className="message">Loading the latest pass</p>

  return (
    <>
      <Band pass={pass} now={now} />
      <main>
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
    </>
  )
}

function FigureCell({ figure, format }: { figure?: Figure; format: (n?: number) => string }) {
  return (
    <td className="number" title={figure?.reason}>
      {show(figure, format)}
    </td>
  )
}
