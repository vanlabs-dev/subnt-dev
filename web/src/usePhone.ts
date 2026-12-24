import { useSyncExternalStore } from 'react'

// A phone on its side is wider, and gets the sheet layout. Never read the user agent.
const query = () => window.matchMedia?.('(pointer: coarse) and (max-width: 600px)')

const subscribe = (listener: () => void) => {
  const phone = query()
  phone?.addEventListener('change', listener)
  return () => phone?.removeEventListener('change', listener)
}

export const usePhone = () => useSyncExternalStore(subscribe, () => query()?.matches ?? false)
