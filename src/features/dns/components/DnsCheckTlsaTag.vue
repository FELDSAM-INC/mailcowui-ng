<script setup lang="ts">
// The tag of a TLSA check (feature 015), as on mailcow's DNS check since 2026-12: the record of
// the key the server presents is "Active", the record of the other key is the one "For
// switching", each with its key type.
import type { DnsCheckTlsa } from '@/api'
import { Badge } from '@/shared/ui/badge'

import { tlsaTag } from '../diagnostics/tlsa'

defineProps<{ tlsa: DnsCheckTlsa }>()
</script>

<template>
  <Badge
    data-check-tlsa
    :data-role="tlsa.role"
    :color="tlsa.role === 'active' ? 'success' : 'gray'"
  >
    {{ tlsaTag(tlsa) }}
  </Badge>
</template>
