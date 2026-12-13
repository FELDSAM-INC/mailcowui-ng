// Size fields with a unit choice (`MebibyteInput`): a quota starts in GiB when it is a round
// number there, and its label names the unit in use ("Quota (MiB)" or "Quota (GiB)"). These
// helpers find a field in either unit and switch it, so that a test can type the unit it means.
import type { Locator, Page } from '@playwright/test'

export type SizeUnit = 'MiB' | 'GiB'

const UNIT = / \((?:MiB|GiB)\)$/
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The field by its label, in whichever unit it shows ("Quota" finds both labels). */
export function sizeField(scope: Page | Locator, label: string): Locator {
  const name = new RegExp(`^${escaped(label.replace(UNIT, ''))}(?: \\((?:MiB|GiB)\\))?$`)
  return scope.getByRole('textbox', { name })
}

/** The unit choice next to a size field. */
export async function unitOf(field: Locator): Promise<Locator> {
  const id = await field.getAttribute('id')
  return field.page().locator(`[id="${id}-unit"]`)
}

/** Switches the field to a unit. Its value is converted, not changed. */
export async function setUnit(field: Locator, unit: SizeUnit): Promise<Locator> {
  await (await unitOf(field)).selectOption(unit)
  return field
}
