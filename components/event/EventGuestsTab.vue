<script setup lang="ts">
import GuestFormDialog from '~/components/event/GuestFormDialog.vue';
import PasteGuestsDialog from '~/components/event/PasteGuestsDialog.vue';
import type { PortalEventStore } from '~/composables/usePortalEvent';
import type { GuestDraft, PortalGuest } from '~/types/portal';
import { TAG_ICON } from '~/utils/guestTags';
import { seatIndex } from '~/utils/seating';

/**
 * The Guests tab (docs/29 §6 screen 4): the client's guest list — add one,
 * paste a list, edit, delete, search. These are third parties' personal
 * data, and an allergy note is health data (docs/28 §9): the note is shown
 * only here, to the client who wrote it.
 */
const props = defineProps<{ store: PortalEventStore }>();

const { t } = useI18n();
const toast = useToast();

const detail = computed(() => props.store.detail.value!);
const guests = computed(() => detail.value.guests);
const editable = computed(() => detail.value.can.guests);
const seatedCount = computed(() => guests.value.filter(g => g.seat_id).length);
const index = computed(() => seatIndex(detail.value.plan?.document));
const labelOf = (seatId: string | null) => (seatId ? index.value.seats.get(seatId)?.label ?? seatId : '');

/* ── search ───────────────────────────────────────────────────────────── */

const search = ref('');
const matches = computed(() => {
  const q = search.value.trim().toLowerCase();
  const sorted = [...guests.value].sort((a, b) => a.name.localeCompare(b.name));
  if (!q) return sorted;
  return sorted.filter(g => g.name.toLowerCase().includes(q) || (g.group_label ?? '').toLowerCase().includes(q));
});

/* ── add / edit ───────────────────────────────────────────────────────── */

const formOpen = ref(false);
const editing = ref<PortalGuest | null>(null);
const formError = ref<string | null>(null);

const openForm = (guest: PortalGuest | null) => {
  editing.value = guest;
  formError.value = null;
  formOpen.value = true;
};

const saveGuest = async (draft: GuestDraft) => {
  const ok = editing.value
    ? await props.store.updateGuest(editing.value.id, draft)
    : (await props.store.addGuests([draft])) !== null;
  if (!ok) {
    formError.value = props.store.error.value;
    return;
  }
  formOpen.value = false;
  toast.success(editing.value ? t('common.saved') : t('guests.added', { n: 1 }, 1));
};

/* ── paste ────────────────────────────────────────────────────────────── */

const pasteOpen = ref(false);
const pasteError = ref<string | null>(null);

const openPaste = () => {
  pasteError.value = null;
  pasteOpen.value = true;
};

const savePaste = async (names: string[], group: string | null) => {
  const created = await props.store.addGuests(names.map(name => ({ name, group_label: group })));
  if (!created) {
    pasteError.value = props.store.error.value;
    return;
  }
  pasteOpen.value = false;
  const n = created.length || names.length;
  toast.success(t('guests.added', { n }, n));
};

/* ── delete ───────────────────────────────────────────────────────────── */

const deleting = ref<PortalGuest | null>(null);

const removeGuest = async () => {
  if (!deleting.value) return;
  const ok = await props.store.removeGuest(deleting.value.id);
  deleting.value = null;
  if (ok) toast.success(t('guests.removed'));
  else toast.error(props.store.error.value ?? t('errors.generic'));
};
</script>

<template>
  <v-card elevation="0" border>
    <v-card-title class="d-flex align-center flex-wrap ga-2">
      <span class="text-subtitle-1 font-weight-bold">{{ t('guests.title') }}</span>
      <v-chip size="small" variant="tonal" data-testid="guests-counter">{{ t('guests.counter', { guests: guests.length, seated: seatedCount }) }}</v-chip>
      <v-spacer />
      <template v-if="editable">
        <v-btn color="primary" variant="flat" prepend-icon="mdi-account-plus-outline" data-testid="guest-add" @click="openForm(null)">{{ t('guests.add') }}</v-btn>
        <v-btn variant="tonal" prepend-icon="mdi-clipboard-text-outline" data-testid="guest-paste" @click="openPaste">{{ t('guests.paste') }}</v-btn>
      </template>
    </v-card-title>

    <v-card-text class="pb-0">
      <v-text-field
        v-model="search"
        :placeholder="t('guests.search')"
        prepend-inner-icon="mdi-magnify"
        density="compact"
        hide-details
        clearable
        data-testid="guest-search"
      />
    </v-card-text>

    <v-list class="guests-list" lines="two">
      <v-list-item v-for="guest in matches" :key="guest.id" data-testid="guest-row" :data-guest="guest.name">
        <v-list-item-title class="d-flex align-center flex-wrap ga-1">
          <span class="font-weight-medium" data-testid="guest-row-name">{{ guest.name }}</span>
          <v-icon v-for="tag in guest.tags" :key="tag" size="16" :title="t(`guests.tags.${tag}`)">{{ TAG_ICON[tag] }}</v-icon>
          <v-icon v-if="guest.rsvp === 'yes'" size="16" color="success" :title="t('guests.rsvp.yes')">mdi-check-circle-outline</v-icon>
          <v-icon v-else-if="guest.rsvp === 'no'" size="16" color="error" :title="t('guests.rsvp.no')">mdi-close-circle-outline</v-icon>
        </v-list-item-title>
        <v-list-item-subtitle>
          <span v-if="guest.group_label">{{ guest.group_label }} · </span>
          <span v-if="guest.seat_id" data-testid="guest-seat-label">{{ t('seating.seatLabel', { seat: labelOf(guest.seat_id) }) }}</span>
          <span v-else>{{ t('seating.notSeated') }}</span>
          <div v-if="guest.allergy_note" class="text-caption text-error"><v-icon size="12">mdi-alert-outline</v-icon> {{ guest.allergy_note }}</div>
        </v-list-item-subtitle>
        <template v-if="editable" #append>
          <v-btn icon="mdi-pencil-outline" size="small" variant="text" :aria-label="t('guests.edit')" data-testid="guest-edit" @click="openForm(guest)" />
          <v-btn icon="mdi-delete-outline" size="small" variant="text" color="error" :aria-label="t('common.delete')" data-testid="guest-delete" @click="deleting = guest" />
        </template>
      </v-list-item>
      <v-list-item v-if="!matches.length">
        <v-list-item-subtitle data-testid="guests-empty">{{ search ? t('guests.noMatch') : t('guests.none') }}</v-list-item-subtitle>
      </v-list-item>
    </v-list>

    <GuestFormDialog v-model="formOpen" :guest="editing" :saving="store.saving.value" :error="formError" @save="saveGuest" />
    <PasteGuestsDialog v-model="pasteOpen" :saving="store.saving.value" :error="pasteError" @save="savePaste" />

    <v-dialog :model-value="!!deleting" max-width="420" @update:model-value="deleting = null">
      <v-card data-testid="guest-delete-dialog">
        <v-card-title>{{ t('guests.deleteTitle') }}</v-card-title>
        <v-card-text>{{ t('guests.deleteBody', { name: deleting?.name ?? '' }) }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="deleting = null">{{ t('common.cancel') }}</v-btn>
          <v-btn color="error" variant="flat" :loading="store.saving.value" data-testid="guest-delete-confirm" @click="removeGuest">{{ t('common.delete') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>
