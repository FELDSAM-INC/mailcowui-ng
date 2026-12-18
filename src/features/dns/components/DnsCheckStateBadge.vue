<script setup lang="ts">
// The state of a diagnostics check as icon and text (FR-059, FR-086; feature 015), as mailcow's
// DNS check shows it since 2026-12: OK, Missing, Different and Optional with mailcow's own texts,
// and "not verified" for a check that could not be made.
import { computed } from 'vue'

import type { DnsCheck } from '@/api'
import { text } from '@/i18n'
import { Badge } from '@/shared/ui/badge'

import { stateStyle } from '../diagnostics/state-style'
import { stateLabelKey } from '../diagnostics/states'

const props = defineProps<{ check: Pick<DnsCheck, 'state'> }>()
const style = computed(() => stateStyle(props.check.state))
</script>

<template>
  <Badge data-check-state :data-state="check.state" :color="style.tone">
    <component :is="style.icon" class="size-4 shrink-0" />{{ text(stateLabelKey(check.state)) }}
  </Badge>
</template>
