import type { ComponentProps } from 'react'
import { follow } from './url.ts'

/** A link to a page of the app. */
export const Link = (props: Omit<ComponentProps<'a'>, 'onClick'>) => <a {...props} onClick={follow} />
