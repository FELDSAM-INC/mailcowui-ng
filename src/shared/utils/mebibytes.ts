// Sizes that the forms hold in whole MiB, as the classic forms enter them, shown and typed in MiB
// or GiB (owner request 2026-12-13). The form's value never changes its meaning: it stays the MiB
// text that the form checks and sends. Only the field converts, so every rule, message and request
// of the forms keeps working in MiB.
//
//  - A stored value is shown in GiB from 1 GiB on, when it is a round number there: at most three
//    decimals, which is every multiple of 128 MiB (1.5, 2.125, 10). Anything else stays in MiB, so
//    the field never shows a rounded value.
//  - The other unit is always available. A value moved to GiB by hand is shown exactly, with as many
//    decimals as it needs (1,100 MiB is 1.07421875 GiB).
//  - An entry in GiB takes the locale's decimal separator or a point and becomes the nearest whole
//    MiB. Text that is not a number is passed through unchanged, so the form's own check reports it.
import { formatEditableNumber, parseLocaleDecimal } from '@/i18n/parse'

export type SizeUnit = 'MiB' | 'GiB'
export const SIZE_UNITS: readonly SizeUnit[] = ['MiB', 'GiB']

const MIB_PER_GIB = 1024
/** A whole MiB divided by 1,024 never needs more decimals than this. */
const EXACT_DECIMALS = 10
/** Multiples of 128 MiB are the GiB values with at most three decimals. */
const ROUND_STEP = 128

/** The whole, non-negative MiB a form value holds, or null for any other text. */
export function wholeMib(text: string): number | null {
  const value = text.trim()
  if (!/^\d+$/.test(value)) return null
  const number = Number(value)
  return Number.isSafeInteger(number) ? number : null
}

/** The unit a stored value is best shown in. */
export function preferredUnit(mibText: string): SizeUnit {
  const mib = wholeMib(mibText)
  return mib !== null && mib >= MIB_PER_GIB && mib % ROUND_STEP === 0 ? 'GiB' : 'MiB'
}

/** The form's MiB text as the text of the field in a unit. Other text is returned unchanged. */
export function toUnitText(mibText: string, unit: SizeUnit, locale: string): string {
  const mib = wholeMib(mibText)
  if (mib === null || unit === 'MiB') return mibText
  return formatEditableNumber(mib / MIB_PER_GIB, locale, EXACT_DECIMALS)
}

/** The text typed in a unit as the form's MiB text. Text that is not a number is unchanged. */
export function fromUnitText(text: string, unit: SizeUnit, locale: string): string {
  if (unit === 'MiB') return text
  const parsed = parseLocaleDecimal(text, locale, { maxFractionDigits: EXACT_DECIMALS })
  if (!parsed.ok || parsed.empty) return text
  const mib = Math.round(parsed.value * MIB_PER_GIB)
  return Number.isSafeInteger(mib) ? String(mib) : text
}

/**
 * A legacy label for the unit in use. mailcow's labels end with the unit in brackets ("Quota
 * (MiB)", "Quota (Mio)", "クォータ（MiB）"): in MiB the label is mailcow's own, and in GiB its
 * unit is replaced. A label without a unit gets none.
 */
export function labelForUnit(label: string, unit: SizeUnit): string {
  if (unit === 'MiB') return label
  return label.replace(/([(（])[^()（）]{1,6}([)）])(\s*)$/u, `$1${unit}$2$3`)
}
