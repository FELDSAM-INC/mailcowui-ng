// Sizes held in whole MiB and shown in MiB or GiB (owner request 2026-12-13): which unit a value
// starts in, exact conversion in both directions, and labels that name the unit in use.
import { describe, expect, it } from 'vitest'

import {
  fromUnitText,
  labelForUnit,
  preferredUnit,
  toUnitText,
  wholeMib,
} from '@/shared/utils/mebibytes'

describe('preferredUnit', () => {
  it.each(['1024', '1536', '3072', '10240', '1152', '2176', ' 2048 '])(
    'shows %s MiB in GiB: 1 GiB or more with at most three decimals',
    (mib) => expect(preferredUnit(mib)).toBe('GiB'),
  )

  it.each(['0', '1', '512', '1023', '1025', '1100', '5000', '10241', '', 'abc', '1.5', '-1024'])(
    'keeps %j in MiB: small, not round in GiB, or not a number',
    (mib) => expect(preferredUnit(mib)).toBe('MiB'),
  )
})

describe('toUnitText and fromUnitText', () => {
  it('shows a value in GiB exactly, with the locale decimal separator and no grouping', () => {
    expect(toUnitText('10240', 'GiB', 'en-gb')).toBe('10')
    expect(toUnitText('1536', 'GiB', 'en-gb')).toBe('1.5')
    expect(toUnitText('1536', 'GiB', 'cs-cz')).toBe('1,5')
    expect(toUnitText('1100', 'GiB', 'en-gb')).toBe('1.07421875')
    expect(toUnitText('1', 'GiB', 'en-gb')).toBe('0.0009765625')
    expect(toUnitText('2097152', 'GiB', 'en-gb')).toBe('2048')
    expect(toUnitText('0', 'GiB', 'en-gb')).toBe('0')
  })

  it('leaves the MiB text and anything that is not a whole MiB unchanged', () => {
    expect(toUnitText('10240', 'MiB', 'en-gb')).toBe('10240')
    for (const text of ['', 'abc', '1.5', '12 MiB']) {
      expect(toUnitText(text, 'GiB', 'en-gb')).toBe(text)
      expect(fromUnitText(text, 'MiB', 'en-gb')).toBe(text)
    }
  })

  it('turns an entry in GiB into whole MiB, with either decimal separator', () => {
    expect(fromUnitText('10', 'GiB', 'en-gb')).toBe('10240')
    expect(fromUnitText('1.5', 'GiB', 'en-gb')).toBe('1536')
    expect(fromUnitText('1,5', 'GiB', 'cs-cz')).toBe('1536')
    expect(fromUnitText('1.5', 'GiB', 'cs-cz')).toBe('1536')
    expect(fromUnitText('0', 'GiB', 'en-gb')).toBe('0')
    expect(fromUnitText(' 2 ', 'GiB', 'en-gb')).toBe('2048')
    // Not a whole MiB: the nearest one.
    expect(fromUnitText('1.0001', 'GiB', 'en-gb')).toBe('1024')
    expect(fromUnitText('0.3', 'GiB', 'en-gb')).toBe('307')
  })

  it('passes an entry that is not a number through, for the form to report', () => {
    for (const text of ['', 'abc', '1.', '-1', '1.5.5', '1 GiB', '1e3']) {
      expect(fromUnitText(text, 'GiB', 'en-gb')).toBe(text)
    }
  })

  it('returns every whole MiB unchanged through GiB and back', () => {
    for (const locale of ['en-gb', 'cs-cz', 'de-de']) {
      for (const mib of [0, 1, 127, 128, 1023, 1024, 1025, 1100, 3072, 10240, 999_999, 4_194_304]) {
        const shown = toUnitText(String(mib), 'GiB', locale)
        expect(fromUnitText(shown, 'GiB', locale), `${mib} as ${shown} (${locale})`).toBe(
          String(mib),
        )
      }
    }
  })
})

describe('wholeMib', () => {
  it('reads whole, non-negative numbers only', () => {
    expect(wholeMib('3072')).toBe(3072)
    expect(wholeMib(' 0 ')).toBe(0)
    for (const text of ['', '1.5', '-1', 'abc', '1e3', '99999999999999999999']) {
      expect(wholeMib(text)).toBeNull()
    }
  })
})

describe('labelForUnit', () => {
  it("keeps mailcow's own label in MiB", () => {
    for (const label of ['Quota (MiB)', 'Quota (Mio)', 'Domain quota']) {
      expect(labelForUnit(label, 'MiB')).toBe(label)
    }
  })

  it('names GiB in place of the unit that ends the label, in every bracket style', () => {
    expect(labelForUnit('Quota (MiB)', 'GiB')).toBe('Quota (GiB)')
    expect(labelForUnit('Max. quota per mailbox (MiB)', 'GiB')).toBe('Max. quota per mailbox (GiB)')
    expect(labelForUnit('Quota (Mio)', 'GiB')).toBe('Quota (GiB)')
    expect(labelForUnit('Kvota (Mb)', 'GiB')).toBe('Kvota (GiB)')
    expect(labelForUnit('Квота (МіБ)', 'GiB')).toBe('Квота (GiB)')
    expect(labelForUnit('クォータ（MiB）', 'GiB')).toBe('クォータ（GiB）')
  })

  it('leaves a label without a unit, or with brackets elsewhere, alone', () => {
    expect(labelForUnit('Domain quota', 'GiB')).toBe('Domain quota')
    expect(labelForUnit('Quota (MiB) per mailbox', 'GiB')).toBe('Quota (MiB) per mailbox')
    expect(labelForUnit('Quota (larger elements are discarded)', 'GiB')).toBe(
      'Quota (larger elements are discarded)',
    )
  })
})
