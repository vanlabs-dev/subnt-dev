import './FigureValue.css'
import { direction, GLYPHS, show, signed, statusNote, type Format } from './format.ts'
import type { Figure } from './pass.ts'

/** A figure's value, with a mark when its status is not ok or it is an estimate. */
export function FigureValue({ figure, format }: { figure?: Figure; format: Format }) {
  const { status, reason } = figure ?? {}
  return (
    <span className="figure">
      <span className={format === signed ? direction(figure?.value) : undefined}>{show(figure, format)}</span>
      {status && (status !== 'ok' || reason) && <StatusMark status={status} reason={reason} />}
    </span>
  )
}

/** Shows the reason on hover, and on the focus that a tap gives. */
function StatusMark({ status, reason }: { status: string; reason?: string }) {
  const note = statusNote(status, reason)
  return (
    <button type="button" className="status-mark" aria-label={note} onClick={(event) => event.currentTarget.focus()}>
      {GLYPHS[status] ?? '?'}
      <span className="note" aria-hidden="true">
        {note}
      </span>
    </button>
  )
}
