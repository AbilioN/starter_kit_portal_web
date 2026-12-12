import { ApiError } from '~/infrastructure/http/request';
import type { MenuGroup, MenuOption, MenuSelection, MenuView } from '~/types/menu';
import {
  copySelection, emptySelection, incompleteLines, isComplete, problemLines, pruneSelection, sameSelection, selectMenu, toggleOption,
  type Phrase,
} from '~/utils/menu';

export interface EventMenuOptions {
  /**
   * The event changed under the menu: the business switched the menu off
   * (403 `module_off`) or released the event (409 `released`). The event
   * screen reloads the event, and with it its tabs.
   */
  onEventChanged?: () => void;
}

/**
 * One event's menu (root docs/30 §4.6, §6): the server's view, the client's
 * draft of a selection, and the three writes. Shared by the Menu tab and the
 * Guests tab (each guest's dish), so both always read the same version.
 *
 * Refusals, each in this app's words:
 * - 409 `version_conflict`: someone saved in between; the menu is reloaded
 *   and the person is told their draft was replaced;
 * - 409 `menu_locked`: approved or past the deadline; reloaded read-only;
 * - 409 `released`: the event is closed; reloaded read-only;
 * - 403 `module_off`: the business switched the menu off;
 * - 422 `menu_incomplete` (or an invalid draft): one line per course that
 *   breaks its rule.
 *
 * Explicit `load()`: nothing is fetched at call time.
 */
export const useEventMenu = (options: EventMenuOptions = {}) => {
  const { $services } = useNuxtApp();
  const { t } = useI18n();
  const describe = useErrorText();

  const tenant = ref('');
  const eventId = ref('');
  const view = ref<MenuView | null>(null);
  const draft = ref<MenuSelection>(emptySelection());
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  const code = ref<string | null>(null);
  /** What the server said is missing, one line per course (422). */
  const problems = ref<(Phrase | string)[]>([]);

  const dirty = computed(() => !!view.value && !sameSelection(draft.value, view.value.selection));
  const complete = computed(() => !!view.value && isComplete(view.value, draft.value));
  /** The client may change the menu now. */
  const editable = computed(() => !!view.value && view.value.editable && !view.value.locked && view.value.state !== 'approved');

  const take = (fresh: MenuView, keepDraft = false) => {
    view.value = fresh;
    if (!keepDraft) draft.value = copySelection(fresh.selection);
  };

  const clear = () => {
    error.value = null;
    code.value = null;
    problems.value = [];
  };

  const load = async (business: string, id: string): Promise<void> => {
    tenant.value = business;
    eventId.value = id;
    loading.value = true;
    clear();
    try {
      take(await $services.portal.menu(business, id));
    } catch (e) {
      await refused(e);
    } finally {
      loading.value = false;
    }
  };

  /** Fetches the menu again; a draft with unsaved changes is kept unless `discard`. */
  const reload = async (discard = false): Promise<void> => {
    if (!eventId.value) return;
    try {
      const keep = !discard && dirty.value;
      take(await $services.portal.menu(tenant.value, eventId.value), keep);
    } catch (e) {
      // A read is never a conflict or a lock, so this cannot loop back into a reload.
      await refused(e);
    }
  };

  /**
   * Reads a refusal into `error`, `code` and `problems`, and reloads when
   * what is on screen is stale. The reload is awaited: a write stays
   * `saving` (its buttons disabled) until the fresh version is in hand, so a
   * second tap can never send the stale `base_version` again.
   */
  const refused = async (e: unknown): Promise<void> => {
    code.value = e instanceof ApiError ? e.code : null;
    switch (code.value) {
      case 'version_conflict':
        error.value = t('menu.conflictReloaded');
        await reload(true);
        break;
      case 'menu_locked':
        error.value = t('errors.menu_locked');
        await reload(true);
        break;
      case 'released':
        error.value = t('errors.released');
        options.onEventChanged?.();
        await reload(true);
        break;
      case 'module_off':
        error.value = t('errors.module_off');
        options.onEventChanged?.();
        break;
      default:
        if (e instanceof ApiError && e.status === 422 && view.value) {
          problems.value = problemLines(view.value, e.errors, draft.value);
          error.value = e.code === 'menu_incomplete' ? t('errors.menu_incomplete') : t('menu.invalid');
        } else {
          error.value = describe(e);
        }
    }
  };

  const write = async (action: () => Promise<MenuView>): Promise<boolean> => {
    saving.value = true;
    clear();
    try {
      take(await action());
      return true;
    } catch (e) {
      await refused(e);
      return false;
    } finally {
      saving.value = false;
    }
  };

  /* ── the draft ──────────────────────────────────────────────────────── */

  /** After an incomplete send, the lines follow the draft: each one goes once its course is right. */
  const recheck = () => {
    if (code.value !== 'menu_incomplete' || !view.value) return;
    problems.value = incompleteLines(view.value, draft.value);
    if (!problems.value.length) clear();
  };

  const choose = (menuId: string | null, child = false) => {
    if (!view.value) return;
    draft.value = selectMenu(view.value, draft.value, menuId, child);
    recheck();
  };

  const toggle = (group: MenuGroup, option: MenuOption) => {
    draft.value = toggleOption(draft.value, group, option);
    recheck();
  };

  const discard = () => {
    if (view.value) draft.value = copySelection(view.value.selection);
    clear();
  };

  /* ── the writes ─────────────────────────────────────────────────────── */

  const save = async (): Promise<boolean> => (saving.value ? false : write(() => {
    const selection = pruneSelection(view.value!, draft.value);
    return $services.portal.saveMenu(tenant.value, eventId.value, {
      base_version: view.value!.version,
      menu_id: selection.menu_id,
      child_menu_id: selection.child_menu_id,
      options: selection.options,
    });
  }));

  /**
   * Saves what is unsaved first, then sends the menu to the business. An
   * incomplete selection is not sent: the person gets the lines the server
   * would answer (422 `menu_incomplete`) without the round trip.
   */
  const submit = async (): Promise<boolean> => {
    // One write at a time: a second tap while one is in flight (or reloading after a refusal) does nothing.
    if (!view.value || saving.value) return false;
    if (!isComplete(view.value, draft.value)) {
      clear();
      code.value = 'menu_incomplete';
      error.value = t('errors.menu_incomplete');
      problems.value = incompleteLines(view.value, draft.value);
      return false;
    }
    if (dirty.value && !(await save())) return false;
    return write(() => $services.portal.submitMenu(tenant.value, eventId.value, view.value!.version));
  };

  /** One guest's dish in one course; null goes back to the suggestion. Keeps an unsaved draft. */
  const setDish = async (guestId: string, groupId: string, optionId: string | null): Promise<boolean> => {
    saving.value = true;
    clear();
    try {
      take(await $services.portal.setGuestDish(tenant.value, eventId.value, guestId, groupId, optionId), dirty.value);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        // Keyed by the bare group id (docs/30 §9): the server's own words, in the person's language.
        code.value = e.code;
        error.value = Object.values(e.errors ?? {})[0]?.[0] ?? describe(e);
      } else {
        await refused(e);
      }
      return false;
    } finally {
      saving.value = false;
    }
  };

  return {
    tenant, eventId, view, draft, loading, saving, error, code, problems,
    dirty, complete, editable,
    load, reload, choose, toggle, discard, save, submit, setDish, clear,
  };
};

export type EventMenuStore = ReturnType<typeof useEventMenu>;
