import type { ReactNode } from 'react'
import './Choice.css'

type Option<T> = { value: T; label: ReactNode; disabled?: boolean; title?: string }
type Props<T> = { name: string; legend: string; mark?: ReactNode; className?: string; options: Option<T>[]; value: T; onPick: (value: T) => void }

/** A row of options, of which one is on. `mark` is shown before them. */
export function Choice<T extends string>({ name, legend, mark, className = '', options, value, onPick }: Props<T>) {
  return (
    <fieldset className={`choice ${className}`}>
      <legend>{legend}</legend>
      {mark && <span aria-hidden="true">{mark}</span>}
      {options.map((option) => (
        <label key={option.value} title={option.title}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            disabled={option.disabled}
            onChange={() => onPick(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  )
}
