<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQueryClient } from '@tanstack/vue-query'

import { queryKeys, type Mailbox, type Readable } from '@/api'
import { useIdentityQuery, useSessionQuery } from '@/app/session/queries'
import { canSignInAs } from '@/features/acting'
import { lt } from '@/i18n'
import ProblemMessage from '@/shared/components/ProblemMessage.vue'
import { ExternalLinkIcon } from '@/shared/icons'
import { Button, buttonVariants } from '@/shared/ui/button'

import { useWebmailHandOff } from '../../composables/useWebmailHandOff'
import { createMailboxWebmailHandOff, createWebmailHandOff } from '../../api/webmail'

const props = defineProps<{
  enabled: boolean
  mailbox?: Pick<Readable<Mailbox>, 'address' | 'domain' | 'status' | 'shared'>
}>()
const { t } = useI18n()
const identity = useIdentityQuery()
const session = useSessionQuery()
const queryClient = useQueryClient()
const allowed = computed(
  () =>
    props.enabled &&
    session.data.value?.state === 'active' &&
    session.data.value.pendingActions.length === 0 &&
    (props.mailbox
      ? identity.data.value?.webmailOnBehalfEnabled === true &&
        props.mailbox.status === 'active' &&
        !props.mailbox.shared &&
        canSignInAs(identity.data.value, {
          kind: 'mailboxUser',
          address: props.mailbox.address,
          domain: props.mailbox.domain,
        })
      : identity.data.value?.role === 'mailboxUser' &&
        !identity.data.value.impersonation &&
        identity.data.value.pendingActions.length === 0),
)
const action = useWebmailHandOff(
  allowed,
  () => props.mailbox?.address ?? identity.data.value?.username ?? '',
  () => {
    const mailbox = identity.data.value?.username
    if (mailbox && !props.mailbox)
      void queryClient.invalidateQueries({ queryKey: queryKeys.selfService.recentLogins(mailbox) })
    void queryClient.invalidateQueries({ queryKey: queryKeys.auditEvents.all() })
  },
  (mailbox) => (props.mailbox ? createMailboxWebmailHandOff(mailbox) : createWebmailHandOff()),
)
</script>

<template>
  <div
    v-if="allowed || $slots.default"
    class="flex flex-col gap-3"
    :class="$slots.default ? 'items-end' : 'items-start'"
    :data-webmail-action="allowed ? '' : undefined"
  >
    <slot :allowed="allowed" :pending="action.pending.value" :open="action.open">
      <Button
        :variant="mailbox ? 'outline' : 'default'"
        :disabled="action.pending.value"
        :aria-busy="action.pending.value"
        @click="action.open"
      >
        {{ lt('user.open_webmail_sso') }}
        <ExternalLinkIcon class="size-4" />
      </Button>
    </slot>
    <div v-if="action.blockedUrl.value" role="status" class="flex flex-col items-start gap-2">
      <p>{{ t('account.webmail.blocked') }}</p>
      <a
        :href="action.blockedUrl.value"
        target="_blank"
        rel="noopener noreferrer"
        :class="buttonVariants({ variant: 'outline' })"
      >
        {{ lt('user.open_webmail_sso') }}
        <ExternalLinkIcon class="size-4" />
      </a>
    </div>
    <ProblemMessage :problem="action.problem.value" />
  </div>
</template>
