import { useState } from 'react'
import { logoUrl, type Subnet } from './pass.ts'
import './Logo.css'

/** The logo, or the netuid when there is none or its file does not load. */
export function Logo({ subnet }: { subnet: Subnet }) {
  const [failed, setFailed] = useState(false)
  const url = logoUrl(subnet)
  if (!url || failed) return <span className="logo">{subnet.netuid}</span>
  return <img className="logo" src={url} alt="" onError={() => setFailed(true)} />
}
