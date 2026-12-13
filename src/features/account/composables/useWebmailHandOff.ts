import { onScopeDispose, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'

import { useSecretRequest } from '@/shared/composables/useSecretRequest'

import { createWebmailHandOff, webmailPath } from '../api/webmail'

// All hand-offs in this browser share one SOGo session cookie.
const handOffPending = ref(false)
const latestHandOff = ref(0)

/** Reserve the tab inside the click event; the asynchronous API call may then navigate it. */
export function useWebmailHandOff(
  enabled: MaybeRefOrGetter<boolean>,
  account: MaybeRefOrGetter<string>,
  onOpened: () => void = () => undefined,
  issue: (mailbox: string) => ReturnType<typeof createWebmailHandOff> = createWebmailHandOff,
) {
  const blockedUrl = ref<string | null>(null)
  let tab: Window | null = null
  let disposed = false
  let generation = 0
  const request = useSecretRequest(async () => {
    const result = await issue(toValue(account))
    if (result.mailbox !== toValue(account)) throw new Error('Mailbox changed during hand-off')
    return webmailPath(result.url)
  })

  function cancel() {
    generation += 1
    tab?.close()
    tab = null
    blockedUrl.value = null
    request.clear()
  }
  watch([() => toValue(enabled), () => toValue(account)], cancel, { flush: 'sync' })
  watch(
    latestHandOff,
    () => {
      blockedUrl.value = null
    },
    { flush: 'sync' },
  )
  onScopeDispose(() => {
    disposed = true
    cancel()
  })

  async function open() {
    if (disposed || handOffPending.value || !toValue(enabled)) return
    latestHandOff.value += 1
    const current = ++generation
    tab = window.open('', '_blank')
    // Do this before the request: a new document must never retain an opener.
    if (tab) tab.opener = null
    handOffPending.value = true
    const url = await request.run().finally(() => {
      handOffPending.value = false
    })
    if (disposed || current !== generation || !toValue(enabled)) {
      request.clear()
      return
    }
    if (!url) {
      tab?.close()
      tab = null
      return
    }
    if (tab) {
      tab.location.replace(url)
      tab = null
    } else {
      blockedUrl.value = url
    }
    onOpened()
    request.clear()
  }

  return { open, blockedUrl, pending: handOffPending, problem: request.problem }
}
