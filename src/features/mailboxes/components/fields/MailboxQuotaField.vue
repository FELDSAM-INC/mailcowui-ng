<script setup lang="ts">
// The quota as the classic forms enter it: MiB, with "0 = ∞" under the field and legacy's
// "max. … MiB" badge under the label (hard-coded in legacy). Before a domain is chosen on the add
// form the field waits for a domain. Only show the unlimited option when permitted. The value can
// be typed in MiB or GiB (`MebibyteInput`); the form's value stays MiB and the label names the unit.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { lt, type LegacyKey } from '@/i18n'
import { useFormat } from '@/i18n/format'
import FormField from '@/shared/components/FormField.vue'
import MebibyteInput from '@/shared/components/MebibyteInput.vue'
import { labelForUnit, preferredUnit, type SizeUnit } from '@/shared/utils/mebibytes'

import { MIB } from '../../quota'

const props = withDefaults(
  defineProps<{
    id: string
    labelKey: LegacyKey
    modelValue: string
    /** The largest quota in bytes; null shows no badge. */
    max?: number | null
    /** The add form before a domain is chosen. */
    awaitingDomain?: boolean
    unlimitedAllowed?: boolean
    /** No whole MiB can be assigned to a new mailbox in this domain. */
    exhausted?: boolean
    errors?: readonly string[]
  }>(),
  { max: null, awaitingDomain: false, exhausted: false, unlimitedAllowed: true, errors: () => [] },
)
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const { t } = useI18n()
const fmt = useFormat()
// The unit the field starts in, so that the label is right from the first render on.
const unit = ref<SizeUnit>(preferredUnit(props.modelValue))
const badge = computed(() =>
  props.max === null
    ? null
    : t('mailboxes.quota.max', { max: fmt.number(Math.floor(props.max / MIB)) }),
)
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <FormField
      :id="id"
      :label="labelForUnit(lt(labelKey), unit)"
      :description="badge ?? undefined"
      :errors="errors"
    >
      <template #default="control">
        <MebibyteInput
          v-bind="control"
          :model-value="modelValue"
          :blank="awaitingDomain || (exhausted && !unlimitedAllowed)"
          :placeholder="awaitingDomain ? lt('add.select_domain') : undefined"
          :disabled="awaitingDomain || exhausted"
          :aria-describedby="
            [
              control['aria-describedby'],
              unlimitedAllowed && !exhausted && `${id}-unlimited`,
              exhausted && `${id}-notice`,
            ]
              .filter(Boolean)
              .join(' ') || undefined
          "
          @update:model-value="emit('update:modelValue', $event)"
          @update:unit="unit = $event"
        />
      </template>
    </FormField>
    <p
      v-if="unlimitedAllowed && !exhausted"
      :id="`${id}-unlimited`"
      class="text-sm text-gray-600 dark:text-gray-400"
    >
      {{ t('mailboxes.quota.unlimitedHint') }}
    </p>
  </div>
</template>
