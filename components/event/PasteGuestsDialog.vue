<script setup lang="ts">
import { useDisplay } from 'vuetify';

/** Many guests at once: one name per line, optionally all in one group. */
defineProps<{ saving: boolean; error: string | null }>();

const open = defineModel<boolean>({ required: true });
const emit = defineEmits<{ save: [names: string[], group: string | null] }>();

const MAX = 500;

const { t } = useI18n();
const { xs } = useDisplay();
const text = ref('');
const group = ref('');

watch(open, (on) => {
  if (!on) return;
  text.value = '';
  group.value = '';
});

const names = computed(() => text.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(s => s.slice(0, 120)));
const tooMany = computed(() => names.value.length > MAX);

const submit = () => {
  if (!names.value.length || tooMany.value) return;
  emit('save', names.value, group.value.trim() || null);
};
</script>

<template>
  <v-dialog v-model="open" max-width="520" :fullscreen="xs" scrollable>
    <v-card data-testid="paste-form">
      <v-card-title>{{ t('guests.pasteTitle') }}</v-card-title>
      <v-card-text>
        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3" data-testid="paste-error">{{ error }}</v-alert>
        <v-alert v-if="tooMany" type="warning" variant="tonal" density="compact" class="mb-3">{{ t('guests.tooMany', { max: MAX }) }}</v-alert>
        <v-textarea
          v-model="text"
          :label="t('guests.pasteField')"
          :hint="t('guests.pasteHint')"
          persistent-hint
          rows="8"
          autofocus
          data-testid="paste-text"
        />
        <v-text-field v-model="group" :label="t('guests.pasteGroup')" maxlength="80" class="mt-3" hide-details data-testid="paste-group" />
      </v-card-text>
      <v-card-actions>
        <span class="text-caption text-medium-emphasis ml-2" data-testid="paste-count">{{ t('guests.pasteCount', { n: names.length }, names.length) }}</span>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :disabled="!names.length || tooMany" :loading="saving" data-testid="paste-save" @click="submit">{{ t('guests.pasteAdd') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
