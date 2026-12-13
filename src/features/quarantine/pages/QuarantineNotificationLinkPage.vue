<script setup lang="ts">
// The confirmation page behind the release and delete links of a quarantine notification e-mail
// (legacy `qhandler.twig` with `qhandler.js`). It works signed out and signed in alike: the link is
// the credential. The link was taken out of the address before the router started
// (`captureQuarantineLink`), so its secret lives in this page's memory only.
//
// Opening the page only reads the message's headers and the filter's verdict, in legacy's order:
// result, subject, From header, SMTP sender, recipients, fuzzy hashes. The item is released or
// deleted when the visitor presses legacy's "Confirm", never before: mail clients and link scanners
// open links on their own. Afterwards legacy's `quarantine.qhandler_success` is shown and the link
// is forgotten. A link that is unknown, used or no longer permitted, and a page opened without a
// link (reload, back), say that the link is unavailable.
import { onMounted, onScopeDispose, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { problemOf, type ApiProblem, type QuarantineLinkPreview } from '@/api'
import { lt, text } from '@/i18n'
import PlainText from '@/shared/components/PlainText.vue'
import ProblemMessage from '@/shared/components/ProblemMessage.vue'
import { announce } from '@/shared/composables/useAnnouncer'
import { takeQuarantineLink } from '@/shared/platform/quarantine-link'
import { buttonVariants } from '@/shared/ui/button'

import ExpandableText from '../components/item/ExpandableText.vue'
import FilterResult from '../components/item/FilterResult.vue'
import FuzzyHashes from '../components/item/FuzzyHashes.vue'
import { confirmQuarantineLink, previewQuarantineLink } from '../notification-link'

type State = 'unavailable' | 'loading' | 'failed' | 'ready' | 'done'

const { t } = useI18n()
let link = takeQuarantineLink()
const action = link?.action ?? null
const state = ref<State>(link ? 'loading' : 'unavailable')
const details = shallowRef<QuarantineLinkPreview | null>(null)
const problem = ref<ApiProblem | null>(null)
const pending = ref(false)
let request: AbortController | null = null

function forget() {
  link = null
  details.value = null
}

/** `404`: the link is unknown, used or no longer permitted. Anything else can be tried again. */
function failed(error: unknown) {
  const found = problemOf(error)
  if (found?.status === 404) {
    forget()
    problem.value = null
    state.value = 'unavailable'
    announce(t('quarantineUi.link.unavailable'), { assertive: true })
    return
  }
  problem.value = found
}

async function load() {
  if (!link) return
  request?.abort()
  const current = (request = new AbortController())
  state.value = 'loading'
  problem.value = null
  try {
    details.value = await previewQuarantineLink(link, current.signal)
    state.value = 'ready'
  } catch (error) {
    if (current.signal.aborted) return
    state.value = 'failed'
    failed(error)
  }
}

async function confirm() {
  if (!link || state.value !== 'ready' || pending.value) return
  pending.value = true
  problem.value = null
  try {
    await confirmQuarantineLink(link)
    forget()
    state.value = 'done'
    announce(lt('quarantine.qhandler_success'))
  } catch (error) {
    failed(error)
  } finally {
    pending.value = false
  }
}

onMounted(load)
onScopeDispose(() => {
  request?.abort()
  forget()
})

const HEADING = 'text-lg font-semibold text-gray-900 dark:text-white'
const ALERT =
  'rounded-xl border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200'
</script>

<template>
  <section
    class="flex flex-col gap-5"
    aria-labelledby="quarantine-link-title"
    :data-quarantine-link="state"
    :data-link-action="action ?? undefined"
  >
    <div class="flex flex-col gap-1">
      <p v-if="action" class="text-sm font-medium text-gray-600 dark:text-gray-400">
        {{ lt('header.quarantine') }}
      </p>
      <h1
        id="quarantine-link-title"
        tabindex="-1"
        class="text-2xl font-semibold text-gray-900 focus:outline-none dark:text-white"
      >
        {{
          action === 'release'
            ? lt('quarantine.release')
            : action === 'delete'
              ? lt('quarantine.remove')
              : lt('header.quarantine')
        }}
      </h1>
    </div>

    <p v-if="state === 'unavailable'" role="alert" data-link-unavailable :class="ALERT">
      {{ t('quarantineUi.link.unavailable') }}
    </p>
    <p
      v-else-if="state === 'done'"
      role="status"
      data-link-done
      class="rounded-xl border border-green-200 bg-green-50 p-4 text-green-900 dark:border-green-900 dark:bg-green-950 dark:text-green-100"
    >
      {{ lt('quarantine.qhandler_success') }}
    </p>
    <div v-else-if="state === 'loading'" role="status" aria-busy="true">
      {{ lt('footer.loading') }}
    </div>
    <ProblemMessage v-else-if="state === 'failed'" :problem="problem" retry @retry="load" />
    <template v-else-if="details">
      <FilterResult :item="details" />
      <section aria-labelledby="qlink-subject" class="flex flex-col gap-1">
        <h2 id="qlink-subject" :class="HEADING">{{ lt('quarantine.subj') }}</h2>
        <p data-field="subject" class="text-gray-900 dark:text-white">
          <ExpandableText :value="details.subject || '-'" />
        </p>
      </section>
      <section aria-labelledby="qlink-from" class="flex flex-col gap-1">
        <h2 id="qlink-from" :class="HEADING">{{ lt('quarantine.sender_header') }}</h2>
        <p data-field="from" class="text-gray-900 dark:text-white">
          <ExpandableText :value="details.headerFrom || '-'" />
        </p>
      </section>
      <section aria-labelledby="qlink-sender" class="flex flex-col gap-1">
        <h2 id="qlink-sender" :class="HEADING">{{ lt('quarantine.sender') }}</h2>
        <p data-field="sender" class="break-words text-gray-900 dark:text-white">
          <PlainText :value="details.sender || '-'" />
        </p>
      </section>
      <section aria-labelledby="qlink-recipients" class="flex flex-col gap-1">
        <h2 id="qlink-recipients" :class="HEADING">{{ lt('quarantine.recipients') }}</h2>
        <ul data-field="recipients" class="flex flex-col gap-1">
          <li
            v-for="(recipient, index) in details.recipients"
            :key="index"
            :data-recipient-source="recipient.source"
            class="break-words text-gray-900 dark:text-white"
          >
            <PlainText :value="recipient.address" />
            {{ ` (${text(`enums.quarantineRecipientSource.${recipient.source}`)})` }}
          </li>
        </ul>
      </section>
      <FuzzyHashes :hashes="details.fuzzyHashes" />

      <p
        v-if="problem?.is('quarantine-delivery-refused')"
        role="alert"
        data-link-refused
        :class="ALERT"
      >
        {{ t('quarantineUi.link.refused') }}
      </p>
      <p v-else-if="problem?.is('quarantine-item-busy')" role="alert" data-link-busy :class="ALERT">
        {{ t('quarantineUi.link.busy') }}
      </p>
      <ProblemMessage v-else :problem="problem" />
      <p data-link-hint class="text-gray-800 dark:text-gray-200">
        {{
          t(action === 'delete' ? 'quarantineUi.link.deleteHint' : 'quarantineUi.link.releaseHint')
        }}
      </p>
      <button
        type="button"
        data-link-confirm
        :class="
          buttonVariants({
            variant: action === 'delete' ? 'destructive' : 'default',
            class: 'w-full',
          })
        "
        :disabled="pending"
        :aria-busy="pending ? 'true' : 'false'"
        @click="confirm"
      >
        {{ lt('quarantine.confirm') }}
      </button>
    </template>

    <RouterLink :to="{ name: 'sign-in' }" class="text-link self-start">
      {{ lt('login.back_to_mailcow') }}
    </RouterLink>
  </section>
</template>
