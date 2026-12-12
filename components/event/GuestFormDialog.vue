<script setup lang="ts">
import { useDisplay } from 'vuetify';
import { GUEST_RSVP, GUEST_TAGS, type GuestDraft, type GuestRsvp, type GuestTag, type PortalGuest } from '~/types/portal';
import { TAG_ICON } from '~/utils/guestTags';

/** Adds one guest, or edits one: name, group, needs, allergies and RSVP (docs/28 §9). */
const props = defineProps<{
  guest: PortalGuest | null;
  saving: boolean;
  error: string | null;
}>();

const open = defineModel<boolean>({ required: true });
const emit = defineEmits<{ save: [draft: GuestDraft] }>();

const { t } = useI18n();
const { xs } = useDisplay();

const draft = reactive<{ name: string; group_label: string; tags: GuestTag[]; allergy_note: string; rsvp: GuestRsvp }>({
  name: '', group_label: '', tags: [], allergy_note: '', rsvp: 'pending',
});

watch(open, (on) => {
  if (!on) return;
  draft.name = props.guest?.name ?? '';
  draft.group_label = props.guest?.group_label ?? '';
  draft.tags = [...(props.guest?.tags ?? [])];
  draft.allergy_note = props.guest?.allergy_note ?? '';
  draft.rsvp = props.guest?.rsvp ?? 'pending';
}, { immediate: true });

const submit = () => {
  if (!draft.name.trim()) return;
  emit('save', {
    name: draft.name.trim(),
    group_label: draft.group_label.trim() || null,
    tags: draft.tags,
    allergy_note: draft.allergy_note.trim() || null,
    rsvp: draft.rsvp,
  });
};

const rsvpItems = computed(() => GUEST_RSVP.map(r => ({ value: r, title: t(`guests.rsvp.${r}`) })));
</script>

<template>
  <v-dialog v-model="open" max-width="520" :fullscreen="xs" scrollable>
    <v-card data-testid="guest-form">
      <v-card-title>{{ guest ? t('guests.edit') : t('guests.add') }}</v-card-title>
      <v-card-text>
        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3" data-testid="guest-form-error">{{ error }}</v-alert>
        <v-form @submit.prevent="submit">
          <v-text-field v-model="draft.name" :label="t('guests.name') + ' *'" maxlength="120" autofocus data-testid="guest-name" />
          <v-text-field v-model="draft.group_label" :label="t('guests.group')" :hint="t('guests.groupHint')" persistent-hint maxlength="80" class="mb-3" data-testid="guest-group" />
          <div class="text-caption text-medium-emphasis mb-1">{{ t('guests.tagsLabel') }}</div>
          <v-chip-group v-model="draft.tags" multiple column selected-class="text-primary" data-testid="guest-tags">
            <v-chip v-for="tag in GUEST_TAGS" :key="tag" :value="tag" filter variant="outlined" :data-testid="`guest-tag-${tag}`">
              <v-icon start size="16">{{ TAG_ICON[tag] }}</v-icon>{{ t(`guests.tags.${tag}`) }}
            </v-chip>
          </v-chip-group>
          <v-textarea
            v-model="draft.allergy_note"
            :label="t('guests.allergy')"
            :hint="t('guests.allergyHint')"
            persistent-hint
            rows="2"
            auto-grow
            maxlength="500"
            class="mt-3 mb-3"
            data-testid="guest-allergy"
          />
          <v-select v-model="draft.rsvp" :items="rsvpItems" :label="t('guests.rsvpLabel')" hide-details data-testid="guest-rsvp" />
        </v-form>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :disabled="!draft.name.trim()" :loading="saving" data-testid="guest-save" @click="submit">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
