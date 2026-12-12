<script setup lang="ts">
import MenuCourse from '~/components/menu/MenuCourse.vue';
import MenuTotals from '~/components/menu/MenuTotals.vue';
import type { EventMenuStore } from '~/composables/useEventMenu';
import type { PortalEventStore } from '~/composables/usePortalEvent';
import type { MenuDef, MenuGroup, MenuOption } from '~/types/menu';
import { formatDateTime, formatDeadline, formatMoney, safeImageUrl } from '~/utils/format';
import { adultMenus, childMenus, hasPrice, menuById, menuLock, selectionProblems, showChildChoice, type Phrase } from '~/utils/menu';

/**
 * The Menu tab (root docs/30 §6): the menus the business offers for this
 * event, the client's choice of courses and dishes, Save and "Send to
 * <business>", and the totals. Once the business approves it, or the
 * deadline passes, it is read-only and says why.
 */
const props = defineProps<{ menu: EventMenuStore; event: PortalEventStore; business: string }>();

const { t, locale } = useI18n();
const toast = useToast();

const view = computed(() => props.menu.view.value);
const draft = computed(() => props.menu.draft.value);
const editable = computed(() => props.menu.editable.value);
const lock = computed(() => (view.value ? menuLock(view.value) : null));

/** Every offered menu while the client may choose; once read-only, only the one chosen. */
const mains = computed(() => {
  const all = view.value ? adultMenus(view.value, draft.value.menu_id) : [];
  return editable.value || !draft.value.menu_id ? all : all.filter(item => item.id === draft.value.menu_id);
});
const kids = computed(() => (view.value ? childMenus(view.value, draft.value.child_menu_id) : []));
const showKids = computed(() => !!view.value && showChildChoice(view.value, props.event.detail.value?.guests ?? [], draft.value));
const chosenMain = computed(() => (view.value ? menuById(view.value, draft.value.menu_id) : undefined));
const chosenKids = computed(() => (view.value ? menuById(view.value, draft.value.child_menu_id) : undefined));

/** Once a send was refused as incomplete, courses that still break their rule are shown in red. */
const local = computed(() => (view.value ? selectionProblems(view.value, draft.value) : { menu: null, child: false, groups: {} as Record<string, string> }));
const flagged = (group: MenuGroup) => props.menu.problems.value.length > 0 && !!local.value.groups[group.id];

const phrase = (line: Phrase | string): string => {
  if (typeof line === 'string') return line;
  const params: Record<string, string | number> = { ...(line.params ?? {}) };
  if (line.rule) params.rule = t(line.rule.key, line.rule.params ?? {});
  return t(line.key, params);
};

const money = (value: string | null) => formatMoney(value, view.value?.currency, locale.value);
const photo = (menu: MenuDef) => safeImageUrl(menu.photo_url);
/** In the venue's wall-clock time, 00:00 read as the day before (`formatDeadline`). */
const deadline = computed(() => formatDeadline(view.value?.closes_at, locale.value));
/**
 * "Until <date>" while the menu is open, "the deadline was <date>" once it
 * passed. An approved menu is locked before its deadline: the approval says
 * why, and a future date would read as a mistake.
 */
const deadlinePassed = computed(() => !!view.value?.closes_at && new Date(view.value.closes_at).getTime() <= Date.now());

const choose = (menu: MenuDef | null, child = false) => {
  if (!editable.value) return;
  props.menu.choose(menu?.id ?? null, child);
};

const toggle = (group: MenuGroup, option: MenuOption) => {
  if (editable.value) props.menu.toggle(group, option);
};

const save = async () => {
  if (await props.menu.save()) toast.success(t('menu.saved'));
};

const send = async () => {
  if (await props.menu.submit()) toast.success(t('menu.sent', { business: props.business }));
};
</script>

<template>
  <div class="menu-tab">
    <v-skeleton-loader v-if="menu.loading.value && !view" type="card, card" />

    <v-alert v-else-if="!view" type="error" variant="tonal" data-testid="menu-error">
      {{ menu.error.value ?? t('errors.generic') }}
      <template #append><v-btn variant="text" @click="menu.load(menu.tenant.value, menu.eventId.value)">{{ t('common.retry') }}</v-btn></template>
    </v-alert>

    <template v-else>
      <!-- Where the menu stands, and until when it can change. -->
      <v-card elevation="0" border class="mb-4" data-testid="menu-status">
        <v-card-text class="d-flex align-center flex-wrap ga-3">
          <v-chip
            :color="view.state === 'approved' ? 'success' : view.state === 'submitted' ? 'info' : undefined"
            variant="tonal"
            data-testid="menu-state"
            :data-state="view.state"
          >{{ t(`menu.state.${view.state}`) }}</v-chip>
          <span v-if="view.closes_at && deadlinePassed" class="text-body-2 text-medium-emphasis" data-testid="menu-deadline">{{ t('menu.closedOn', { date: deadline }) }}</span>
          <span v-else-if="view.closes_at && view.state !== 'approved'" class="text-body-2" data-testid="menu-deadline">{{ t('menu.until', { date: deadline }) }}</span>
        </v-card-text>
        <v-alert v-if="lock" type="info" variant="tonal" density="compact" class="mx-4 mb-4" data-testid="menu-readonly" :data-reason="lock">
          {{ t(`menu.readonly.${lock}`, { business }) }}
        </v-alert>
        <v-alert
          v-else-if="view.state === 'submitted' && !menu.dirty.value"
          type="info"
          variant="tonal"
          density="compact"
          class="mx-4 mb-4"
          data-testid="menu-submitted"
        >{{ t('menu.waiting', { business, date: formatDateTime(view.submitted_at, locale) }) }}</v-alert>
      </v-card>

      <v-alert v-if="menu.error.value" type="error" variant="tonal" class="mb-4" closable data-testid="menu-error" @click:close="menu.clear()">
        {{ menu.error.value }}
        <ul v-if="menu.problems.value.length" class="mt-1 ml-4" data-testid="menu-problems">
          <li v-for="(line, i) in menu.problems.value" :key="i">{{ phrase(line) }}</li>
        </ul>
      </v-alert>

      <p v-if="!mains.length" class="text-body-2 text-medium-emphasis" data-testid="menu-none">{{ t('menu.noMenus', { business }) }}</p>

      <!-- The menus offered. -->
      <section v-if="mains.length" class="mb-6">
        <h2 class="text-h6 font-weight-bold mb-2">{{ editable ? t('menu.choose') : t('menu.yours') }}</h2>
        <v-row dense>
          <v-col v-for="item in mains" :key="item.id" cols="12" sm="6" lg="4">
            <v-card
              :variant="draft.menu_id === item.id ? 'outlined' : 'elevated'"
              :color="draft.menu_id === item.id ? 'primary' : undefined"
              :elevation="draft.menu_id === item.id ? 0 : 1"
              class="h-100 d-flex flex-column"
              :data-testid="`menu-card-${item.id}`"
              :data-menu="item.name"
            >
              <v-img v-if="photo(item)" :src="photo(item)!" height="150" cover :alt="item.name" />
              <v-card-item>
                <v-card-title class="text-wrap">{{ item.name }}</v-card-title>
                <v-chip v-if="!item.is_active" size="x-small" color="warning" variant="tonal" class="mt-1" data-testid="menu-retired">{{ t('menu.retired') }}</v-chip>
                <v-card-subtitle v-if="hasPrice(item.price_per_person)" class="opacity-100">
                  {{ t('menu.perPerson', { price: money(item.price_per_person) }) }}
                </v-card-subtitle>
              </v-card-item>
              <v-card-text v-if="item.description" class="menu-tab__description text-body-2">{{ item.description }}</v-card-text>
              <v-spacer />
              <v-card-actions>
                <v-chip v-if="draft.menu_id === item.id" color="primary" variant="flat" size="small" prepend-icon="mdi-check" data-testid="menu-chosen">{{ t('menu.chosen') }}</v-chip>
                <v-btn
                  v-else-if="editable"
                  color="primary"
                  variant="tonal"
                  :data-testid="`menu-choose-${item.id}`"
                  @click="choose(item)"
                >{{ t('menu.chooseThis') }}</v-btn>
              </v-card-actions>
            </v-card>
          </v-col>
        </v-row>
      </section>

      <!-- The chosen menu's courses. -->
      <v-card v-if="chosenMain" elevation="0" border class="mb-6" data-testid="menu-courses">
        <v-card-title class="text-subtitle-1 font-weight-bold text-wrap">{{ t('menu.coursesOf', { menu: chosenMain.name }) }}</v-card-title>
        <v-card-text>
          <MenuCourse
            v-for="group in chosenMain.groups"
            :key="group.id"
            :group="group"
            :selection="draft"
            :editable="editable"
            :currency="view.currency"
            :flagged="flagged(group)"
            @toggle="toggle"
          />
        </v-card-text>
      </v-card>

      <!-- The children's menu, when one is offered and the list has children. -->
      <section v-if="showKids" class="mb-6" data-testid="menu-children">
        <h2 class="text-h6 font-weight-bold">{{ t('menu.children.title') }}</h2>
        <p class="text-body-2 text-medium-emphasis mb-2">{{ t('menu.children.hint') }}</p>
        <v-radio-group
          :model-value="draft.child_menu_id ?? ''"
          :disabled="!editable"
          hide-details
          data-testid="menu-child-choice"
          @update:model-value="(id: string | null) => choose(kids.find(k => k.id === id) ?? null, true)"
        >
          <v-radio value="" :label="t('menu.children.none')" data-testid="menu-child-none" />
          <v-radio v-for="item in kids" :key="item.id" :value="item.id" :data-testid="`menu-child-${item.id}`">
            <template #label>
              <span>{{ item.name }}</span>
              <span v-if="hasPrice(item.price_per_person)" class="text-caption text-medium-emphasis ml-2">{{ t('menu.perPerson', { price: money(item.price_per_person) }) }}</span>
            </template>
          </v-radio>
        </v-radio-group>
        <v-card v-if="chosenKids" elevation="0" border class="mt-3" data-testid="menu-child-courses">
          <v-card-text>
            <p v-if="chosenKids.description" class="text-body-2 text-medium-emphasis menu-tab__description">{{ chosenKids.description }}</p>
            <MenuCourse
              v-for="group in chosenKids.groups"
              :key="group.id"
              :group="group"
              :selection="draft"
              :editable="editable"
              :currency="view.currency"
              :flagged="flagged(group)"
              @toggle="toggle"
            />
          </v-card-text>
        </v-card>
      </section>

      <!-- Save and send. -->
      <div v-if="editable && mains.length" class="menu-tab__actions d-flex align-center flex-wrap ga-2 mb-6" data-testid="menu-actions">
        <v-chip v-if="menu.dirty.value" size="small" color="warning" variant="tonal" data-testid="menu-dirty">{{ t('menu.unsaved') }}</v-chip>
        <v-spacer />
        <v-btn v-if="menu.dirty.value" variant="text" :disabled="menu.saving.value" data-testid="menu-discard" @click="menu.discard()">{{ t('menu.discard') }}</v-btn>
        <v-btn variant="tonal" :disabled="!menu.dirty.value" :loading="menu.saving.value" data-testid="menu-save" @click="save">{{ t('common.save') }}</v-btn>
        <v-btn
          color="primary"
          variant="flat"
          prepend-icon="mdi-send-outline"
          :disabled="view.state === 'submitted' && !menu.dirty.value"
          :loading="menu.saving.value"
          data-testid="menu-submit"
          @click="send"
        >{{ t('menu.send', { business }) }}</v-btn>
      </div>

      <MenuTotals :view="view" :business="business" />
    </template>
  </div>
</template>

<style scoped>
.menu-tab__description {
  white-space: pre-line;
}

.menu-tab__actions {
  position: sticky;
  bottom: 64px;
  z-index: 2;
  padding: 8px 12px;
  border-radius: 12px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.12);
}

@media (min-width: 960px) {
  .menu-tab__actions {
    bottom: 12px;
  }
}
</style>
