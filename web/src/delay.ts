import { useEffect, useRef, useState } from 'react'

export type SetLater<T> = (value: T | undefined, after?: number) => void

/** A value that can change after a wait, in ms. A new change cancels one that still waits. */
export function useDelayed<T>() {
  const [value, setValue] = useState<T>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const set: SetLater<T> = (next, after = 0) => {
    clearTimeout(timer.current)
    if (after) timer.current = setTimeout(() => setValue(next), after)
    else setValue(next)
  }
  return [value, set] as const
}
