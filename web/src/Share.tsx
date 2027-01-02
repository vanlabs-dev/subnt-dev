import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { direction, signed, utcMinute } from './format.ts'
import { Logo } from './Logo.tsx'
import { MarketMap } from './MarketMap.tsx'
import { AXES, quadrantOf, type Placed, type Quadrant, type UpAxis } from './market.ts'
import { Late } from './PassTime.tsx'
import type { Figure, Subnet } from './pass.ts'
import './Share.css'
import './Star.css'

type Props = {
  /** With a title, the pass time is under it. Without, it is at the foot. */
  title?: ReactNode
  time?: string
  /** A frame of 1200 x 675, smaller only when the window is. Else the frame takes the width of a phone. */
  isWide?: boolean
  /** Under the frame, and so not in the screenshot. */
  controls?: ReactNode
  children: ReactNode
}

/** Opens the post view: a clean frame to screenshot, with no controls in it. A click or Escape closes it. */
export function Share(post: Props) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <button type="button" className="share" aria-label="Share" title="Share a screenshot" onClick={() => setIsOpen(true)}>
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path d="M10 12.5v-10M6.5 6L10 2.5 13.5 6M4 9.5v7.5h12V9.5" />
        </svg>
      </button>
      {isOpen && <Post {...post} onClose={() => setIsOpen(false)} />}
    </>
  )
}

function Post({ title, time, isWide, controls, children, onClose }: Props & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [now] = useState(Date.now)
  const fit = useSyncExternalStore(onResize, fitOf)
  // The page stays as it was under a modal dialog, and gets its focus back from it.
  useEffect(() => dialog.current!.showModal(), [])
  const passTime = time && (
    <p className="time">
      <time dateTime={time}>{utcMinute(time)}</time> <Late time={time} now={now} />
    </p>
  )
  return createPortal(
    <dialog ref={dialog} className="post" aria-label="Post view" onClick={() => dialog.current!.close()} onClose={onClose}>
      <div className={isWide ? 'frame wide' : 'frame'} style={isWide ? { zoom: fit } : undefined}>
        {title && <h2>{title}</h2>}
        {title && passTime}
        {children}
        <div className="foot">
          {!title && passTime}
          <p className="watermark">subnt.dev</p>
        </div>
      </div>
      <div className="bar">
        {controls && <div onClick={(event) => event.stopPropagation()}>{controls}</div>}
        {/* The click goes on to the dialog, which closes. */}
        <button type="button" className="hint">
          Take a screenshot. Tap or press Escape to close.
        </button>
      </div>
    </dialog>,
    document.body,
  )
}

/** The size of a wide frame, with the room round it and for the bar under it. In px. */
const WIDE = { width: 1200 + 32, height: 675 + 72 }

const onResize = (listener: () => void) => {
  addEventListener('resize', listener)
  return () => removeEventListener('resize', listener)
}
const fitOf = () => Math.min(1, innerWidth / WIDE.width, innerHeight / WIDE.height)

type HeadProps = { subnet: Subnet; name: ReactNode; under: ReactNode; change?: number | null; caption: ReactNode }

/** The head of a post of one subnet. Its move is in white, and only the arrow beside it says up or down in colour. */
export function PostHead({ subnet, name, under, change, caption }: HeadProps) {
  const way = direction(change)
  return (
    <header className="post-head">
      <Logo subnet={subnet} />
      <div>
        <h2>{name}</h2>
        <p>{under}</p>
      </div>
      <div className="post-move">
        <p className="move">
          {way && (
            <svg className={way} viewBox="0 0 30 26" aria-hidden="true">
              <path d={way === 'up' ? 'M15 0L30 26H0Z' : 'M15 26L0 0H30Z'} />
            </svg>
          )}
          {signed(change ?? undefined) || '–'}
        </p>
        <p>{caption}</p>
      </div>
    </header>
  )
}

/** The status of a figure that is not ok, in a word, where its mark has no room or cannot be pressed. */
export const Doubt = ({ figure }: { figure?: Figure }) => figure?.status && figure.status !== 'ok' && <small>{figure.status}</small>

type ShareMapProps = { placed: Placed[]; changed: Subnet[]; axis: UpAxis; time?: string; quadrant: Quadrant }

/** Shares one quadrant of the Market map, from a phone. */
export function ShareMap({ placed, changed, axis, time, quadrant }: ShareMapProps) {
  const count = placed.filter((mark) => quadrantOf(mark) === quadrant).length
  return (
    <Share
      time={time}
      title={
        <>
          {quadrant} <small>{`${count} ${count === 1 ? 'subnet' : 'subnets'}`}</small>
        </>
      }
    >
      <div className="map-box" inert>
        <MarketMap placed={placed} changed={changed} axis={axis} post={quadrant} />
      </div>
      <p>
        {count === 0 && 'No subnet is here in this pass. '}
        Up: {AXES[axis].label}. Across: {AXES[axis].title}. Amber: Red signals.
      </p>
    </Share>
  )
}
