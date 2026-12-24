import './FigureValue.css'
import { direction, show, signed, type Format } from './format.ts'
import type { Figure } from './pass.ts'

export const GLYPHS: Record<string, string> = { blank: '?', stale: '◷', mismatch: '≠', unreviewed: '!', break: '¦' }

/** A figure's value, with a mark when its status is not ok. */
export function FigureValue({ figure, format }: { figure?: Figure; format: Format }) {
  const { status, reason } = figure ?? {}
  return (
    <span className="figure">
      <span className={format === signed ? direction(figure?.value) : undefined}>{show(figure, format)}</span>
      {status && status !== 'ok' && <StatusMark status={status} reason={reason} />}
    </span>
  )
}

/** Shows the reason on hover, and on the focus that a tap gives. */
function StatusMark({ status, reason }: { status: string; reason?: string }) {
  const word = status[0].toUpperCase() + status.slice(1)
  const note = reason ? `${word}: ${reason}` : word
  return (
    <button type="button" className="status-mark" aria-label={note} onClick={(event) => event.currentTarget.focus()}>
      {GLYPHS[status] ?? '?'}
      <span className="note" aria-hidden="true">
        {note}
      </span>
    </button>
  )
}
