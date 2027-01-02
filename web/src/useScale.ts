import { useLayoutEffect } from 'react'

/** What the page is drawn for, in px, and the most it grows. */
const DRAWN = { width: 1680, height: 1000 }
const MOST = 2.4

/** Keeps `--scale` on the document: how much larger than drawn the page shows. index.css applies it. A smaller window
 * is never scaled down. */
export function useScale() {
  useLayoutEffect(() => {
    const set = () => {
      const scale = Math.min(MOST, Math.max(1, Math.min(innerWidth / DRAWN.width, innerHeight / DRAWN.height)))
      document.documentElement.style.setProperty('--scale', String(scale))
    }
    set()
    addEventListener('resize', set)
    return () => removeEventListener('resize', set)
  }, [])
}
