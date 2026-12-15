<script setup lang="ts">
import NotYetClient from '~/components/NotYetClient.vue';
import { formatDateTime } from '~/utils/format';
import { MESSAGE_MAX } from '~/utils/conversation';

/**
 * The conversation with the business (root docs/36 §8): what the person
 * wrote, from the first inquiry on, and the team's answers. Prospects and
 * clients alike. Live through the business's Pusher app, or read again every
 * 30 seconds when that is not available (`useConversation`).
 */
const { t, locale } = useI18n();
const route = useRoute();
const business = useBusiness();
const conversation = useConversation();
const { messages, hasMore, loading, loadingOlder, sending, error, mode } = conversation;

const tenant = computed(() => String(route.params.tenant));
const name = computed(() => business.brand.value?.name || tenant.value);
const draft = ref('');
const scroller = ref<HTMLElement | null>(null);
const gate = ref(false);

// A 403 `not_a_client`: for a prospect, a screen they cannot have yet; for a
// client, access ended (useBusiness handles that one). Read once per refusal.
watch(conversation.failure, failure => {
  if (failure && business.refusedAsNotClient(failure) === 'gate') gate.value = true;
});

const atBottom = () => {
  const el = scroller.value;
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 60;
};

const scrollToBottom = async () => {
  await nextTick();
  const el = scroller.value;
  if (el) el.scrollTop = el.scrollHeight;
};

// New messages at the end keep the view on them when it was there already;
// older ones loaded at the top keep the reader where they were.
watch(() => messages.value.at(-1)?.id, async (last, previous) => {
  if (last && last !== previous && (previous === undefined || atBottom())) await scrollToBottom();
});

const loadOlder = async () => {
  const el = scroller.value;
  const before = el?.scrollHeight ?? 0;
  await conversation.loadOlder();
  await nextTick();
  if (el) el.scrollTop = el.scrollHeight - before;
};

const send = async () => {
  if (await conversation.send(draft.value)) {
    draft.value = '';
    await scrollToBottom();
  }
};

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void send();
  }
};

const onVisibility = () => {
  if (document.visibilityState === 'visible') void conversation.markReadIfSeen();
};

onMounted(() => {
  void conversation.open(tenant.value);
  document.addEventListener('visibilitychange', onVisibility);
});

watch(tenant, value => void conversation.open(value));

onBeforeUnmount(() => {
  conversation.close();
  document.removeEventListener('visibilitychange', onVisibility);
});
</script>

<template>
  <div>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" class="mb-2 px-1" :to="`/b/${encodeURIComponent(tenant)}`">{{ t('home.back') }}</v-btn>
    <h1 class="text-h5 font-weight-bold mb-4">{{ t('conversation.title') }}</h1>

    <NotYetClient v-if="gate" :tenant="tenant" :name="name" />

    <template v-else>
      <v-skeleton-loader v-if="loading" type="list-item-two-line@3" />

      <v-card v-else elevation="0" border data-testid="conversation" :data-mode="mode">
        <div ref="scroller" class="conversation-scroll pa-4">
          <div v-if="hasMore" class="text-center mb-2">
            <v-btn size="small" variant="text" :loading="loadingOlder" data-testid="conversation-older" @click="loadOlder">{{ t('conversation.older') }}</v-btn>
          </div>

          <p v-if="!messages.length" class="text-body-2 text-medium-emphasis text-center my-6" data-testid="conversation-empty">
            {{ t('conversation.empty', { name }) }}
          </p>

          <div
            v-for="m in messages"
            :key="m.id"
            class="bubble-row"
            :class="{ mine: m.mine }"
            data-testid="conversation-message"
            :data-mine="m.mine ? 'yes' : 'no'"
          >
            <div class="bubble">
              <div class="bubble-meta">{{ m.mine ? t('conversation.you') : (m.author_name || name) }} · {{ formatDateTime(m.sent_at, locale) }}</div>
              <div class="bubble-body">{{ m.body }}</div>
              <div v-if="m.mine && m.read_at" class="bubble-foot" data-testid="conversation-read">
                <v-icon size="12">mdi-check-all</v-icon> {{ t('conversation.read') }}
              </div>
            </div>
          </div>
        </div>

        <v-divider />

        <div class="pa-4">
          <v-textarea
            v-model="draft"
            :placeholder="t('conversation.placeholder')"
            rows="2"
            auto-grow
            max-rows="8"
            :counter="MESSAGE_MAX"
            :maxlength="MESSAGE_MAX"
            variant="outlined"
            density="compact"
            hide-details="auto"
            data-testid="conversation-input"
            @keydown="onKeydown"
          />
          <div class="d-flex align-center mt-2 ga-2">
            <span class="text-caption text-medium-emphasis">
              {{ mode === 'polling' ? t('conversation.polling') : t('conversation.sendHint') }}
            </span>
            <v-spacer />
            <v-btn color="primary" variant="flat" prepend-icon="mdi-send" :disabled="!draft.trim()" :loading="sending" data-testid="conversation-send" @click="send">
              {{ t('conversation.send') }}
            </v-btn>
          </div>
        </div>
      </v-card>

      <v-alert v-if="error" type="error" variant="tonal" class="mt-4" data-testid="conversation-error">{{ error }}</v-alert>
    </template>
  </div>
</template>

<style scoped>
.conversation-scroll {
  height: min(60vh, 560px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bubble-row {
  display: flex;
}

.bubble-row.mine {
  justify-content: flex-end;
}

.bubble {
  max-width: 80%;
  border-radius: 14px;
  padding: 8px 12px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.bubble-row.mine .bubble {
  background: rgba(var(--v-theme-primary), 0.14);
}

.bubble-meta {
  font-size: 0.75rem;
  opacity: 0.7;
  margin-bottom: 2px;
}

.bubble-body {
  white-space: pre-wrap;
  word-break: break-word;
}

.bubble-foot {
  font-size: 0.7rem;
  opacity: 0.7;
  margin-top: 4px;
}
</style>
