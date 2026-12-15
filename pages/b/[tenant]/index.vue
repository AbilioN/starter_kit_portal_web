<script setup lang="ts">
import BusinessAvatar from '~/components/BusinessAvatar.vue';
import EventCard from '~/components/EventCard.vue';
import ProposalListItem from '~/components/proposals/ProposalListItem.vue';
import type { HomeSection, PortalEventRow } from '~/types/portal';
import type { ProposalRow } from '~/types/proposals';

/**
 * A business's home (docs/29 §5.7 `GET /home`): the server says which
 * sections to show and in what order (`events`, `proposals`, `messages`). Known types
 * are rendered; an unknown one is skipped, so the CRM can add a section
 * before this app learns to draw it.
 *
 * A prospect's home (root docs/32 §5.1) lists only Proposals, or nothing:
 * the screen draws what the server lists, and never guesses from the
 * relationship.
 */
const { t } = useI18n();
const route = useRoute();
const { $services } = useNuxtApp();
const business = useBusiness();
const session = useSession();
const describe = useErrorText();

const tenant = computed(() => String(route.params.tenant));
const sections = ref<HomeSection[]>([]);
const events = ref<PortalEventRow[]>([]);
const proposals = ref<ProposalRow[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);

const KNOWN = ['events', 'proposals', 'messages'];
const shown = computed(() => sections.value.filter(s => KNOWN.includes(s.type)));

const load = async () => {
  loading.value = true;
  error.value = null;
  try {
    sections.value = await $services.portal.home(tenant.value);
    const has = (type: string) => sections.value.some(s => s.type === type);
    const [eventRows, proposalRows] = await Promise.all([
      has('events') ? $services.portal.events(tenant.value) : Promise.resolve([]),
      has('proposals') ? $services.portal.proposals(tenant.value) : Promise.resolve([]),
    ]);
    events.value = eventRows;
    proposals.value = proposalRows;
  } catch (e) {
    error.value = describe(e);
  } finally {
    loading.value = false;
  }
};

onMounted(load);
// Section titles and events are the business's words, in the app's language (docs/31 §2.3).
useOnLocaleChange(load);

const greetingName = computed(() => business.me.value?.contact?.name || session.account.value?.name || '');
const PREVIEW = 3;
const base = computed(() => `/b/${encodeURIComponent(tenant.value)}`);
const prospect = computed(() => business.relationship.value === 'prospect');
</script>

<template>
  <div>
    <v-card elevation="0" class="home-hero mb-4" data-testid="business-home">
      <div class="d-flex align-center ga-4 pa-4">
        <BusinessAvatar :name="business.brand.value?.name" :logo-url="business.brand.value?.logoUrl" :color="business.brand.value?.color" :size="64" />
        <div>
          <div class="text-body-2 home-hero__muted">{{ t('home.welcome', { name: greetingName }) }}</div>
          <h1 class="text-h5 font-weight-bold" data-testid="business-home-name">{{ business.brand.value?.name }}</h1>
        </div>
      </div>
    </v-card>

    <p v-if="prospect" class="text-body-2 text-medium-emphasis mb-4" data-testid="prospect-intro">
      {{ t('prospect.intro', { name: business.brand.value?.name ?? '' }) }}
    </p>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">
      {{ error }}
      <template #append><v-btn variant="text" @click="load">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <v-skeleton-loader v-if="loading" type="card, card" />

    <template v-else>
      <section v-for="(section, i) in shown" :key="`${section.type}-${i}`" class="mb-6" :data-testid="`home-section-${section.type}`">
        <template v-if="section.type === 'events'">
          <div class="d-flex align-center mb-2">
            <h2 class="text-h6 font-weight-bold">{{ section.title || t('home.events') }}</h2>
            <v-chip v-if="section.count !== undefined" size="small" variant="tonal" class="ml-2">{{ section.count }}</v-chip>
            <v-spacer />
            <v-btn v-if="events.length > PREVIEW" variant="text" color="primary" :to="`${base}/events`" data-testid="home-events-all">
              {{ t('home.seeAll') }}
            </v-btn>
          </div>
          <v-row v-if="events.length" dense>
            <v-col v-for="event in events.slice(0, PREVIEW)" :key="event.id" cols="12" md="6">
              <EventCard :event="event" :tenant="tenant" />
            </v-col>
          </v-row>
          <v-card v-else elevation="0" border class="pa-6 text-center text-body-2 text-medium-emphasis">{{ t('home.noEvents') }}</v-card>
        </template>

        <template v-else-if="section.type === 'proposals'">
          <div class="d-flex align-center mb-2">
            <h2 class="text-h6 font-weight-bold">{{ section.title || t('proposals.title') }}</h2>
            <v-chip v-if="section.count !== undefined" size="small" variant="tonal" class="ml-2">{{ section.count }}</v-chip>
            <v-spacer />
            <v-btn variant="text" color="primary" :to="`${base}/proposals`" data-testid="home-proposals-all">{{ t('home.seeAll') }}</v-btn>
          </div>
          <v-card v-if="proposals.length" elevation="0" border>
            <v-list>
              <ProposalListItem v-for="proposal in proposals.slice(0, PREVIEW)" :key="proposal.id" :proposal="proposal" :tenant="tenant" />
            </v-list>
          </v-card>
          <v-card v-else elevation="0" border class="pa-6 text-center text-body-2 text-medium-emphasis">{{ t('proposals.none', { name: business.brand.value?.name ?? '' }) }}</v-card>
        </template>

        <!-- The conversation (root docs/36): everyone who reaches the business has one; the count is unread. -->
        <template v-else-if="section.type === 'messages'">
          <div class="d-flex align-center mb-2">
            <h2 class="text-h6 font-weight-bold">{{ section.title || t('conversation.title') }}</h2>
            <v-chip v-if="section.count" size="small" color="primary" variant="flat" class="ml-2" data-testid="home-messages-unread">{{ section.count }}</v-chip>
          </div>
          <v-card elevation="0" border :to="`${base}/messages`" data-testid="home-messages-open">
            <div class="d-flex align-center pa-4 ga-3">
              <v-icon>mdi-forum-outline</v-icon>
              <div class="text-body-2">
                {{ section.count ? t('conversation.homeUnread', { n: section.count }) : t('conversation.homeHint', { name: business.brand.value?.name ?? '' }) }}
              </div>
              <v-spacer />
              <v-icon>mdi-chevron-right</v-icon>
            </div>
          </v-card>
        </template>
      </section>

      <v-card v-if="!shown.length && !error" elevation="0" border class="pa-6 text-center text-body-2 text-medium-emphasis" data-testid="home-empty">
        {{ t('home.empty') }}
      </v-card>
    </template>
  </div>
</template>

<style scoped>
.home-hero {
  background: linear-gradient(135deg, rgb(var(--v-theme-primary)) 0%, rgba(var(--v-theme-primary), 0.75) 100%);
  color: rgb(var(--v-theme-on-primary));
}

.home-hero__muted {
  opacity: 0.85;
}
</style>
