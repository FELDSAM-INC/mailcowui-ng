// How a state looks, for its badge and for the count summary (FR-086): an icon and a tone next to
// its text, never the colour alone. Missing and different are problems, not verified is a
// warning, and an optional record that is not published is neutral, never a problem (FR-060).
import type { DnsCheckState } from '@/api'
import { CheckIcon, CloseIcon, DangerIcon, InfoIcon, WarningIcon } from '@/shared/icons'

const STYLES = {
  ok: {
    icon: CheckIcon,
    tone: 'success',
    text: 'text-green-700 dark:text-green-400',
    accent: 'border-s-green-600',
  },
  missing: {
    icon: CloseIcon,
    tone: 'error',
    text: 'text-red-700 dark:text-red-400',
    accent: 'border-s-red-600',
  },
  different: {
    icon: DangerIcon,
    tone: 'error',
    text: 'text-red-700 dark:text-red-400',
    accent: 'border-s-red-600',
  },
  optional: {
    icon: InfoIcon,
    tone: 'gray',
    text: 'text-gray-700 dark:text-gray-300',
    accent: 'border-s-gray-400',
  },
  notVerified: {
    icon: WarningIcon,
    tone: 'warning',
    text: 'text-amber-900 dark:text-amber-300',
    accent: 'border-s-amber-500',
  },
} as const

/** The style of a state; a state of a later release looks like "not verified". */
export function stateStyle(state: DnsCheckState): (typeof STYLES)[DnsCheckState] {
  return (STYLES as Partial<typeof STYLES>)[state] ?? STYLES.notVerified
}
