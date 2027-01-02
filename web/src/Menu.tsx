import { useId, type ReactNode } from 'react'
import './Menu.css'

type Props = { label: string; mark?: ReactNode; children: ReactNode }

/** A button that opens a menu over the page. A click outside the menu, or Escape, closes it. */
export function Menu({ label, mark, children }: Props) {
  const id = useId()
  return (
    <>
      <button type="button" className="menu-button" popoverTarget={id}>
        {label}
        {mark}
      </button>
      <div id={id} popover="auto" className="menu" role="group" aria-label={label}>
        {children}
      </div>
    </>
  )
}
