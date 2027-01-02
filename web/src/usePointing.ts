// An item under the mouse, which the map flies to.
import { useEffect, useEffectEvent, type PointerEvent } from 'react'

/** The mouse came to an item, or left it. */
export type Pointing = { onPoint?: (netuid?: number) => void; onLeave?: (netuid?: number) => void }

/** The handlers of an item, for the mouse only. */
export function usePointing(netuid: number | undefined, { onPoint, onLeave }: Pointing) {
  // The mouse does not leave an item that goes from under it.
  const gone = useEffectEvent(() => onLeave?.(netuid))
  useEffect(() => () => gone(), [])
  return {
    onPointerEnter: (event: PointerEvent) => event.pointerType === 'mouse' && onPoint?.(netuid),
    onPointerLeave: () => onLeave?.(netuid),
  }
}
