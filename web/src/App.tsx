import { useEffect, useState } from 'react'
import { loadPass, type Figure, type Pass } from './pass.ts'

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
      <table>
        <thead>
          <tr>
            <th className="number">Netuid</th>
            <th>Subnet</th>
            <th className="number">Alpha price, TAO</th>
            <th className="number">Pool TAO</th>
          </tr>
        </thead>
        <tbody>
          {pass.subnets?.map(({ netuid, registered_at, name, figures }) => (
            <tr key={`${netuid}-${registered_at}`}>
              <td className="number netuid">{netuid}</td>
              <td>{name}</td>
              <FigureCell figure={figures?.alpha_price} format={price} />
              <FigureCell figure={figures?.pool_tao} format={whole} />
            </tr>
          ))}
        </tbody>
      </table>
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

/** `2026-12-23T18:59:24Z` as `2026-12-23 18:59 UTC`. */
const utcMinute = (time?: string) => (time ? `${time.slice(0, 16).replace('T', ' ')} UTC` : '')
