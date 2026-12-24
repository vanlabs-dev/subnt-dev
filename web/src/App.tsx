import { useEffect, useState } from 'react'
import { AllSubnets } from './AllSubnets.tsx'
import { Band } from './Band.tsx'
import { loadPass, type Pass, type Subnet } from './pass.ts'
import { Screener } from './Screener.tsx'
import { SubnetView } from './SubnetView.tsx'
import { usePage } from './url.ts'
import { dropOldStars } from './watchlist.ts'

// A pass comes every 30 minutes. An open page follows, or it would turn Late while the data is new.
const RELOAD_MS = 5 * 60_000
const TICK_MS = 30_000

const NONE: Subnet[] = []

export default function App() {
  const { page, opened } = usePage()
  const [pass, setPass] = useState<Pass>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const load = () => loadPass().then(setPass, () => setFailed(true))
    load()
    const timer = setInterval(load, RELOAD_MS)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => dropOldStars(pass?.subnets ?? NONE), [pass])

  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [])

  // A pass already on the page stays when a reload fails. It turns Late by itself.
  if (failed && !pass) return <p className="message">The latest pass could not be loaded.</p>
  if (!pass) return <p className="message">Loading the latest pass</p>

  const subnets = pass.subnets ?? NONE
  return (
    <>
      <Band pass={pass} now={now} />
      {page.view === 'screener' && <Screener subnets={subnets} />}
      {page.view === 'all' && <AllSubnets subnets={subnets} opened={opened} />}
      {page.view === 'subnet' && <SubnetView pass={pass} netuid={page.netuid} opened={opened} />}
    </>
  )
}
