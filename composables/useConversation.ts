import type Pusher from 'pusher-js';
import type { ConversationMessage, RealtimeConfig } from '~/types/conversation';
import { mergeMessages, POLL_MS } from '~/utils/conversation';

/**
 * The person's conversation with one business (root docs/36), for the
 * Messages screen: the thread, older pages, sending, and the read marker.
 *
 * Live through the business's own Pusher app: `GET /realtime` names the key
 * and the person's private channel, and the CRM signs the subscription with
 * the portal token (`POST /broadcasting/auth`). The event is only a signal,
 * so the newest page is read again and merged by id. Without Pusher, or
 * while it cannot connect or subscribe, the thread is read every 30 seconds
 * instead (`mode` says which).
 *
 * What the business wrote is marked read only while the screen can be seen
 * (`markReadIfSeen`, called after every read and when the tab comes back).
 *
 * Explicit `open()` and `close()`: nothing is fetched or connected at call time.
 */
export const useConversation = () => {
  const { $services } = useNuxtApp();
  const describe = useErrorText();

  const tenant = ref('');
  const messages = ref<ConversationMessage[]>([]);
  const hasMore = ref(false);
  const unread = ref(0);
  const loading = ref(false);
  const loadingOlder = ref(false);
  const sending = ref(false);
  const error = ref<string | null>(null);
  /** The last refusal itself, for the screen to tell an ended access from a network error. */
  const failure = ref<unknown>(null);
  const mode = ref<'connecting' | 'live' | 'polling'>('connecting');

  let pusher: Pusher | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let open_ = false;

  const markReadIfSeen = async (): Promise<void> => {
    if (!open_ || unread.value === 0 || document.visibilityState !== 'visible') return;
    try {
      await $services.portal.markMessagesRead(tenant.value);
      unread.value = 0;
    } catch {
      // The count stays; the next read tries again.
    }
  };

  /** The newest page, merged into what is on screen. */
  const refresh = async (): Promise<void> => {
    if (!open_) return;
    try {
      const page = await $services.portal.messages(tenant.value);
      messages.value = mergeMessages(messages.value, page.data);
      unread.value = page.unread;
      error.value = null;
      await markReadIfSeen();
    } catch (e) {
      failure.value = e;
      error.value = describe(e);
    }
  };

  const startPolling = () => {
    if (!open_ || timer) return;
    mode.value = 'polling';
    timer = setInterval(() => void refresh(), POLL_MS);
  };

  const stopPolling = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  const connect = async (forTenant: string): Promise<void> => {
    let config: RealtimeConfig = { driver: null };
    try {
      config = await $services.portal.realtime(forTenant);
    } catch {
      // No real time today: the timer will do.
    }
    if (!open_ || tenant.value !== forTenant) return;
    if (config.driver !== 'pusher') return startPolling();

    try {
      const { default: PusherClient } = await import('pusher-js');
      if (!open_ || tenant.value !== forTenant) return;

      pusher = new PusherClient(config.key, {
        cluster: config.cluster || 'mt1',
        forceTLS: true,
        channelAuthorization: {
          // Unused with a custom handler, but required by the type.
          endpoint: '',
          transport: 'ajax',
          customHandler: ({ socketId, channelName }, callback) => {
            $services.portal.broadcastAuth(forTenant, socketId, channelName)
              .then(answer => callback(null, answer))
              .catch(e => callback(e instanceof Error ? e : new Error(String(e)), null));
          },
        },
      });

      const channel = pusher.subscribe(config.channel);
      channel.bind('pusher:subscription_succeeded', () => {
        stopPolling();
        mode.value = 'live';
        // Anything written between the first read and the subscription.
        void refresh();
      });
      channel.bind('pusher:subscription_error', () => startPolling());
      channel.bind(config.event, () => void refresh());
      pusher.connection.bind('state_change', ({ current }: { current: string }) => {
        if (current === 'unavailable' || current === 'failed' || current === 'disconnected') startPolling();
        else if (current === 'connected' && channel.subscribed) {
          stopPolling();
          mode.value = 'live';
        }
      });
    } catch {
      startPolling();
    }
  };

  const open = async (forTenant: string): Promise<void> => {
    close();
    open_ = true;
    tenant.value = forTenant;
    messages.value = [];
    hasMore.value = false;
    unread.value = 0;
    error.value = null;
    failure.value = null;
    mode.value = 'connecting';
    loading.value = true;
    try {
      const page = await $services.portal.messages(forTenant);
      messages.value = page.data;
      hasMore.value = page.has_more;
      unread.value = page.unread;
    } catch (e) {
      failure.value = e;
      error.value = describe(e);
      loading.value = false;
      return;
    }
    loading.value = false;
    await markReadIfSeen();
    void connect(forTenant);
  };

  const close = (): void => {
    open_ = false;
    stopPolling();
    pusher?.disconnect();
    pusher = null;
  };

  const loadOlder = async (): Promise<void> => {
    const oldest = messages.value[0];
    if (!oldest || loadingOlder.value) return;
    loadingOlder.value = true;
    try {
      const page = await $services.portal.messages(tenant.value, oldest.id);
      hasMore.value = page.has_more;
      messages.value = mergeMessages(messages.value, page.data);
    } catch (e) {
      error.value = describe(e);
    } finally {
      loadingOlder.value = false;
    }
  };

  /** True when it was sent; the text stays in the box otherwise. */
  const send = async (body: string): Promise<boolean> => {
    const text = body.trim();
    if (!text || sending.value) return false;
    sending.value = true;
    error.value = null;
    try {
      messages.value = mergeMessages(messages.value, [await $services.portal.sendMessage(tenant.value, text)]);
      return true;
    } catch (e) {
      failure.value = e;
      error.value = describe(e);
      return false;
    } finally {
      sending.value = false;
    }
  };

  return {
    tenant, messages, hasMore, unread, loading, loadingOlder, sending, error, failure, mode,
    open, close, refresh, loadOlder, send, markReadIfSeen,
  };
};
