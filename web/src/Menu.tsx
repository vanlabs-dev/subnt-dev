import { useId, type ReactNode } from 'react'
import './Menu.css'

type Props = { label: string; mark?: ReactNode; children: ReactNode; face?: ReactNode; className?: string }

/** A button that opens a menu over the page. A click outside the menu, or Escape, closes it.
 * `label` names the menu, and is on the button unless that has its own `face`. */
export function Menu({ label, mark, children, face = label, className = 'menu-button' }: Props) {
  const id = useId()
  return (
    <>
      <button type="button" className={className} popoverTarget={id}>
        {face}
        {mark}
      </button>
      <div id={id} popover="auto" className="menu" role="group" aria-label={label}>
        {children}
      </div>
    </>
  )
}
