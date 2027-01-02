import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { utcMinute } from './format.ts'
import { MarketMap } from './MarketMap.tsx'
import { AXES, quadrantOf, type Placed, type Quadrant, type UpAxis } from './market.ts'
import { Late } from './PassTime.tsx'
import type { Subnet } from './pass.ts'
import './Share.css'
import './Star.css'

type Props = { title: ReactNode; time?: string; children: ReactNode }

/** Opens the post view: a clean frame to screenshot, with no controls in it. A click or Escape closes it. */
export function Share({ title, time, children }: Props) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <button type="button" className="share" aria-label="Share" title="Share a screenshot" onClick={() => setIsOpen(true)}>
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path d="M10 12.5v-10M6.5 6L10 2.5 13.5 6M4 9.5v7.5h12V9.5" />
        </svg>
      </button>
      {isOpen && (
        <Post title={title} time={time} onClose={() => setIsOpen(false)}>
          {children}
        </Post>
      )}
    </>
  )
}

function Post({ title, time, children, onClose }: Props & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [now] = useState(Date.now)
  // The page stays as it was under a modal dialog, and gets its focus back from it.
  useEffect(() => dialog.current!.showModal(), [])
  return createPortal(
    <dialog ref={dialog} className="post" aria-label="Post view" onClick={() => dialog.current!.close()} onClose={onClose}>
      <div className="frame">
        <h2>{title}</h2>
        {time && (
          <p className="time">
            <time dateTime={time}>{utcMinute(time)}</time> <Late time={time} now={now} />
          </p>
        )}
        {children}
        <p className="watermark">subnt.dev</p>
      </div>
      {/* The click goes on to the dialog, which closes. */}
      <button type="button" className="hint">
        Take a screenshot. Tap or press Escape to close.
      </button>
    </dialog>,
    document.body,
  )
}

type ShareMapProps = { placed: Placed[]; changed: Subnet[]; axis: UpAxis; time?: string; quadrant?: Quadrant }

/** Shares the Market map: one quadrant, or all four. */
export function ShareMap({ placed, changed, axis, time, quadrant }: ShareMapProps) {
  const count = quadrant ? placed.filter((mark) => quadrantOf(mark) === quadrant).length : placed.length
  const subnets = count === 1 ? 'subnet' : 'subnets'
  return (
    <Share
      time={time}
      title={
        <>
          {quadrant ?? 'Market map'} <small>{`${count} ${subnets}${quadrant ? '' : ' placed'}`}</small>
        </>
      }
    >
      <div className="map-box" inert>
        <MarketMap placed={placed} changed={changed} axis={axis} post={quadrant ?? 'all'} />
      </div>
      <p>
        {count === 0 && 'No subnet is here in this pass. '}
        Up: {AXES[axis].label}. Across: {AXES[axis].title}. Amber: Red signals.
      </p>
    </Share>
  )
}
