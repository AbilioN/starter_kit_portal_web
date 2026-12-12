<script setup lang="ts">
import BusinessAvatar from '~/components/BusinessAvatar.vue';
import type { LinkLevel, MyBusiness } from '~/types/platform';
import { opensPortal } from '~/utils/business';

/**
 * My businesses (docs/29 §6 screen 3): each link with its level. A
 * `client` link opens the business; an `interested` one is a request sent,
 * and opens too when the platform gives it a `portal` (prospect mode, root
 * docs/32 §5.1: the business's proposals); an `ended` one is history.
 */
definePageMeta({ middleware: 'auth' });

const { t } = useI18n();
const mine = useMyBusinesses();
const kindLabel = useKindLabel();

onMounted(() => mine.load(true));

const sorted = computed(() => {
  const order: Record<LinkLevel, number> = { client: 0, interested: 1, ended: 2 };
  return [...(mine.items.value ?? [])].sort((a, b) => (order[a.level] ?? 3) - (order[b.level] ?? 3) || a.business.name.localeCompare(b.business.name));
});

const levelChip: Record<LinkLevel, { color: string; icon: string; label: string }> = {
  client: { color: 'success', icon: 'mdi-check-circle-outline', label: 'businesses.level.client' },
  interested: { color: 'info', icon: 'mdi-send-check-outline', label: 'businesses.level.interested' },
  ended: { color: 'grey', icon: 'mdi-pause-circle-outline', label: 'businesses.level.ended' },
};

/** What the card says under the name: a prospect is told what they will find inside. */
const explainKey = (item: MyBusiness): string =>
  item.level === 'interested' && opensPortal(item) ? 'businesses.explain.prospect' : `businesses.explain.${item.level}`;

/* ── an invitation code ───────────────────────────────────────────────── */

const inviteOpen = ref(false);
const inviteCode = ref('');

/** The e-mail prints the token too; pasting it (or the whole link) opens the invitation. */
const openInvite = async () => {
  const raw = inviteCode.value.trim();
  if (!raw) return;
  const token = raw.includes('/invite/') ? raw.split('/invite/').pop()!.split(/[?#]/)[0] : raw;
  inviteOpen.value = false;
  await navigateTo(`/invite/${encodeURIComponent(token)}`);
};
</script>

<template>
  <div>
    <div class="d-flex align-center flex-wrap ga-2 mb-4">
      <div class="flex-grow-1">
        <h1 class="text-h5 font-weight-bold">{{ t('businesses.title') }}</h1>
        <p class="text-body-2 text-medium-emphasis mb-0">{{ t('businesses.subtitle') }}</p>
      </div>
      <v-btn variant="tonal" prepend-icon="mdi-email-open-outline" data-testid="have-invitation" @click="inviteOpen = true">{{ t('businesses.haveInvitation') }}</v-btn>
    </div>

    <v-alert v-if="mine.error.value" type="error" variant="tonal" class="mb-4">
      {{ mine.error.value }}
      <template #append><v-btn variant="text" @click="mine.load(true)">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <v-progress-linear v-if="mine.loading.value" indeterminate color="primary" class="mb-3" />

    <v-row v-if="sorted.length" dense>
      <v-col v-for="item in sorted" :key="item.tenant" cols="12" md="6">
        <v-card elevation="0" border class="h-100" :data-testid="`business-${item.tenant}`">
          <v-card-item>
            <template #prepend>
              <BusinessAvatar :name="item.business.name" :logo-url="item.business.logo_url" :color="item.business.primary_color" :size="52" />
            </template>
            <v-card-title class="text-subtitle-1 font-weight-bold">{{ item.business.name }}</v-card-title>
            <v-card-subtitle>
              <span v-if="item.business.kind">{{ kindLabel(item.business.kind) }}</span>
              <span v-if="item.business.kind && item.business.city"> · </span>
              <span v-if="item.business.city">{{ item.business.city }}</span>
            </v-card-subtitle>
            <template #append>
              <v-chip size="small" :color="levelChip[item.level]?.color ?? 'grey'" variant="tonal" :prepend-icon="levelChip[item.level]?.icon" :data-testid="`business-level-${item.tenant}`">
                {{ t(levelChip[item.level]?.label ?? 'businesses.level.ended') }}
              </v-chip>
            </template>
          </v-card-item>
          <v-card-text class="pt-0 text-body-2 text-medium-emphasis">
            {{ t(explainKey(item), { name: item.business.name }) }}
          </v-card-text>
          <v-card-actions v-if="opensPortal(item)">
            <v-spacer />
            <v-btn color="primary" variant="flat" append-icon="mdi-arrow-right" :to="`/b/${encodeURIComponent(item.tenant)}`" :data-testid="`business-open-${item.tenant}`">
              {{ t('businesses.open') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>

    <v-card v-else-if="!mine.loading.value && !mine.error.value" elevation="0" border class="pa-8 text-center" data-testid="businesses-empty">
      <v-icon size="48" color="medium-emphasis">mdi-briefcase-search-outline</v-icon>
      <p class="text-body-1 mt-2">{{ t('businesses.empty') }}</p>
      <v-btn color="primary" to="/directory">{{ t('businesses.browse') }}</v-btn>
    </v-card>

    <v-dialog v-model="inviteOpen" max-width="440">
      <v-card>
        <v-card-title>{{ t('businesses.haveInvitation') }}</v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-3">{{ t('businesses.invitationHint') }}</p>
          <v-text-field v-model="inviteCode" :label="t('businesses.invitationCode')" autofocus hide-details data-testid="invitation-code" @keydown.enter="openInvite" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="inviteOpen = false">{{ t('common.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!inviteCode.trim()" data-testid="invitation-open" @click="openInvite">{{ t('common.continue') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
