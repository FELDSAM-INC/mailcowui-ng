// The two operations behind a quarantine notification link (API 006 `previewQuarantineLink`,
// `confirmQuarantineLink`; legacy `qhandler.php`). The link's secret travels only in their JSON
// bodies. It is captured from the address before the app starts
// (`src/shared/platform/quarantine-link.ts`).
import { api, requireData, type QuarantineLinkPreview } from '@/api'
import type { QuarantineLink } from '@/shared/platform/quarantine-link'

/** The message's headers and the filter's verdict. Read-only: nothing changes. */
export async function previewQuarantineLink(
  link: QuarantineLink,
  signal?: AbortSignal,
): Promise<QuarantineLinkPreview> {
  return requireData(await api.POST('/quarantine-links/preview', { body: link, signal })).data
}

/** Releases (without learning) or deletes the link's item. A failure throws its ApiProblem. */
export async function confirmQuarantineLink(link: QuarantineLink): Promise<void> {
  await api.POST('/quarantine-links/confirmation', { body: link })
}
