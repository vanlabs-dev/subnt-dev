import { useEffect, useState } from 'react'
import { AllSubnets } from './AllSubnets.tsx'
import { Band } from './Band.tsx'
import { CrossCheck } from './CrossCheck.tsx'
import { NetworkHead } from './NetworkHead.tsx'
import { loadPass, type Pass, type Subnet } from './pass.ts'
import { PhoneHome } from './PhoneHome.tsx'
import { PhoneLists } from './PhoneLists.tsx'
import { PhoneAllSubnets } from './PhoneAllSubnets.tsx'
import { Screener } from './Screener.tsx'
import { SubnetView } from './SubnetView.tsx'
import { usePage } from './url.ts'
import { usePhone } from './usePhone.ts'
import { useScale } from './useScale.ts'
import { checkStars } from './watchlist.ts'
import './Phone.css'

// A pass comes every 30 minutes. An open page follows, or it would turn Late while the data is new.
const RELOAD_MS = 5 * 60_000
const TICK_MS = 30_000

const NONE: Subnet[] = []

export default function App() {
  const { page, opened } = usePage()
  const phone = usePhone()
  useScale()
  const [pass, setPass] = useState<Pass>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const load = () => loadPass().then(setPass, () => setFailed(true))
    load()
    const timer = setInterval(load, RELOAD_MS)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => checkStars(pass?.subnets ?? NONE), [pass])

  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [])

  // A pass already on the page stays when a reload fails. It turns Late by itself.
  if (failed && !pass) return <p className="message">The latest pass could not be loaded.</p>
  if (!pass) return <p className="message">Loading the latest pass</p>

  const subnets = pass.subnets ?? NONE
  const hasPanel = !phone && (page.view === 'screener' || page.view === 'lists')
  return (
    <>
      {/* On a phone these pages have a head of their own. */}
      {phone && page.view !== 'subnet' && page.view !== 'lists' && <Band pass={pass} now={now} />}
      {!phone && !hasPanel && <NetworkHead pass={pass} now={now} />}
      {hasPanel && <Screener pass={pass} now={now} />}
      {phone && page.view === 'screener' && <PhoneHome subnets={subnets} time={pass.pass?.time} />}
      {phone && page.view === 'lists' && <PhoneLists pass={pass} now={now} opened={opened} />}
      {page.view === 'all' &&
        (phone ? <PhoneAllSubnets subnets={subnets} /> : <AllSubnets subnets={subnets} opened={opened} />)}
      {page.view === 'subnet' && <SubnetView pass={pass} netuid={page.netuid} opened={opened} now={now} phone={phone} />}
      {/* A wider screen has it behind the Network button. */}
      {phone && <CrossCheck pass={pass} />}
    </>
  )
}
