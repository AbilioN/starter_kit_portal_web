import type { PortalGuest } from '~/types/portal';
import type { MenuDef, MenuGroup, MenuOption, MenuSelection, MenuView } from '~/types/menu';

/**
 * What the Menu tab and the Guests tab show (root docs/30 §4.3–§4.8). The
 * server is the authority on every rule: these helpers only decide what to
 * draw, and check a draft so the screen can say what is missing before the
 * server does.
 */

/** A translation key and its parameters, for the caller's `t()`. `rule` fills the `{rule}` placeholder. */
export interface Phrase {
  key: string;
  params?: Record<string, string | number>;
  rule?: Phrase;
}

/** "Choose 2", "Choose up to 2", "Choose 1 to 3". */
export const chooseRule = (group: Pick<MenuGroup, 'min_choices' | 'max_choices'>): Phrase => {
  const { min_choices: min, max_choices: max } = group;
  if (min === max) return { key: 'menu.rule.exactly', params: { n: max } };
  if (min <= 0) return { key: 'menu.rule.upTo', params: { n: max } };
  return { key: 'menu.rule.between', params: { min, max } };
};

export const menuById = (view: Pick<MenuView, 'menus'>, id: string | null | undefined): MenuDef | undefined =>
  id ? view.menus.find(menu => menu.id === id) : undefined;

/**
 * The menus to show: the active ones, plus a retired one only while it is
 * `keep` (the chosen one). The server lists a retired chosen menu only so
 * the selection reads; it is never offered again (docs/30 §9).
 */
export const adultMenus = (view: Pick<MenuView, 'menus'>, keep?: string | null): MenuDef[] =>
  view.menus.filter(menu => !menu.for_children && (menu.is_active || menu.id === keep));
export const childMenus = (view: Pick<MenuView, 'menus'>, keep?: string | null): MenuDef[] =>
  view.menus.filter(menu => menu.for_children && (menu.is_active || menu.id === keep));

/** The children's menu choice appears when one is offered and the list has children (docs/30 §6). */
export const showChildChoice = (
  view: Pick<MenuView, 'menus' | 'guests'>,
  guests: Pick<PortalGuest, 'tags'>[] = [],
  selection?: Pick<MenuSelection, 'child_menu_id'>,
): boolean =>
  childMenus(view, selection?.child_menu_id).length > 0
  && (!!selection?.child_menu_id || view.guests.some(g => g.child) || guests.some(g => g.tags.includes('child')));

/** The menus a selection uses: the main one, then the children's. */
export const chosenMenus = (view: Pick<MenuView, 'menus'>, selection: MenuSelection): MenuDef[] =>
  [menuById(view, selection.menu_id), menuById(view, selection.child_menu_id)].filter((m): m is MenuDef => !!m);

export const emptySelection = (): MenuSelection => ({ menu_id: null, child_menu_id: null, options: {} });

export const copySelection = (selection: MenuSelection | null | undefined): MenuSelection => ({
  menu_id: selection?.menu_id ?? null,
  child_menu_id: selection?.child_menu_id ?? null,
  options: Object.fromEntries(Object.entries(selection?.options ?? {}).map(([group, ids]) => [group, [...(ids ?? [])]])),
});

/** Keeps only the picks of groups that belong to the chosen menus, in each group's own order. */
export const pruneSelection = (view: Pick<MenuView, 'menus'>, selection: MenuSelection): MenuSelection => {
  const options: Record<string, string[]> = {};
  for (const menu of chosenMenus(view, selection)) {
    for (const group of menu.groups) {
      const picked = new Set(selection.options[group.id] ?? []);
      const ids = group.options.filter(option => picked.has(option.id)).map(option => option.id);
      if (ids.length) options[group.id] = ids;
    }
  }
  return { ...selection, options };
};

/** Chooses the main menu (or, with `child`, the children's; null removes it). Picks of a menu left are dropped. */
export const selectMenu = (view: Pick<MenuView, 'menus'>, selection: MenuSelection, menuId: string | null, child = false): MenuSelection =>
  pruneSelection(view, child ? { ...selection, child_menu_id: menuId } : { ...selection, menu_id: menuId });

export const isPicked = (selection: MenuSelection, group: MenuGroup, option: MenuOption): boolean =>
  (selection.options[group.id] ?? []).includes(option.id);

/**
 * Whether tapping an option would do anything. A picked one can always be
 * unpicked; a retired dish or course is never picked again; a full group
 * swaps only when it takes one.
 */
export const canPick = (selection: MenuSelection, group: MenuGroup, option: MenuOption): boolean => {
  if (isPicked(selection, group, option)) return true;
  if (!group.is_active || !option.is_active) return false;
  return group.max_choices === 1 || (selection.options[group.id] ?? []).length < group.max_choices;
};

/**
 * Taps an option: a picked one is unpicked; in a one-choice group the new
 * one replaces the old; otherwise it is added while there is room.
 */
export const toggleOption = (selection: MenuSelection, group: MenuGroup, option: MenuOption): MenuSelection => {
  const current = selection.options[group.id] ?? [];
  let next: string[];
  if (current.includes(option.id)) next = current.filter(id => id !== option.id);
  else if (!canPick(selection, group, option)) return selection;
  else if (group.max_choices === 1) next = [option.id];
  else if (current.length < group.max_choices) next = [...current, option.id];
  else return selection;
  const order = group.options.map(o => o.id);
  next.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const options = { ...selection.options };
  if (next.length) options[group.id] = next;
  else delete options[group.id];
  return { ...selection, options };
};

/** `retired`: a dish (or the whole course) picked here was retired since, and must be replaced. */
export type GroupProblem = 'too_few' | 'too_many' | 'retired';
/** `missing`: no menu chosen; `retired`: the chosen menu was retired since. */
export type MenuProblem = 'missing' | 'retired' | null;

/** What keeps a selection from being complete (docs/30 §4.3, §9: complete also means still valid). */
export const selectionProblems = (
  view: Pick<MenuView, 'menus'>,
  selection: MenuSelection,
): { menu: MenuProblem; child: boolean; groups: Record<string, GroupProblem> } => {
  const groups: Record<string, GroupProblem> = {};
  for (const menu of chosenMenus(view, selection)) {
    for (const group of menu.groups) {
      const picked = new Set(selection.options[group.id] ?? []);
      const retired = group.options.some(option => picked.has(option.id) && (!option.is_active || !group.is_active));
      if (retired) {
        groups[group.id] = 'retired';
        continue;
      }
      if (!group.is_active) continue;
      if (picked.size < group.min_choices) groups[group.id] = 'too_few';
      else if (picked.size > group.max_choices) groups[group.id] = 'too_many';
    }
  }
  const main = menuById(view, selection.menu_id);
  const kids = menuById(view, selection.child_menu_id);
  return {
    menu: !main ? 'missing' : main.is_active ? null : 'retired',
    child: !!selection.child_menu_id && (!kids || !kids.is_active),
    groups,
  };
};

const groupLine = (group: MenuGroup, problem: GroupProblem | undefined): Phrase =>
  problem === 'retired'
    ? { key: 'menu.problems.retired', params: { group: group.name } }
    : { key: 'menu.problems.group', params: { group: group.name }, rule: chooseRule(group) };

/** The same lines as a server's 422 `menu_incomplete`, found before sending. */
export const incompleteLines = (view: Pick<MenuView, 'menus'>, selection: MenuSelection): Phrase[] => {
  const problems = selectionProblems(view, selection);
  const groups = new Map(view.menus.flatMap(menu => menu.groups.map(group => [group.id, group] as const)));
  const lines: Phrase[] = [];
  if (problems.menu === 'missing') lines.push({ key: 'menu.problems.chooseMenu' });
  if (problems.menu === 'retired') lines.push({ key: 'menu.problems.menuRetired' });
  if (problems.child) lines.push({ key: 'menu.problems.childMenu' });
  for (const [id, problem] of Object.entries(problems.groups)) lines.push(groupLine(groups.get(id)!, problem));
  return lines;
};

export const isComplete = (view: Pick<MenuView, 'menus'>, selection: MenuSelection): boolean => {
  const problems = selectionProblems(view, selection);
  return !problems.menu && !problems.child && Object.keys(problems.groups).length === 0;
};

/** Order-insensitive comparison of two selections: is there anything to save? */
export const sameSelection = (a: MenuSelection, b: MenuSelection): boolean => {
  if ((a.menu_id ?? null) !== (b.menu_id ?? null) || (a.child_menu_id ?? null) !== (b.child_menu_id ?? null)) return false;
  const norm = (s: MenuSelection) => Object.entries(s.options)
    .filter(([, ids]) => ids.length)
    .map(([group, ids]) => `${group}=${[...ids].sort().join(',')}`)
    .sort()
    .join('|');
  return norm(a) === norm(b);
};

/**
 * A 422 (`menu_incomplete`, or `validation_failed` on a draft) as lines in
 * this app's own words. Keys are `menu_id`, `child_menu_id` and
 * `options.<group_id>` (docs/30 §9); a course is named by the business's
 * name for it, with its rule, or as no longer offered when the `sent`
 * selection picked something retired. A key this app does not know keeps
 * the server's message.
 */
export const problemLines = (view: Pick<MenuView, 'menus'>, errors: Record<string, string[]>, sent?: MenuSelection): (Phrase | string)[] => {
  const groups = new Map(view.menus.flatMap(menu => menu.groups.map(group => [group.id, group] as const)));
  const local = sent ? selectionProblems(view, sent) : null;
  const lines: (Phrase | string)[] = [];
  for (const [key, messages] of Object.entries(errors ?? {})) {
    if (key === 'menu_id') {
      lines.push({ key: local?.menu === 'retired' ? 'menu.problems.menuRetired' : 'menu.problems.chooseMenu' });
      continue;
    }
    if (key === 'child_menu_id') {
      lines.push({ key: 'menu.problems.childMenu' });
      continue;
    }
    const group = key.startsWith('options.') ? groups.get(key.slice('options.'.length).split('.')[0]!) : undefined;
    if (group) lines.push(groupLine(group, local?.groups[group.id]));
    else if (messages?.[0]) lines.push(messages[0]);
  }
  return lines;
};

/** A `per_guest` group whose picked options give the guests a real choice (more than one). */
export interface DishGroup {
  menuId: string;
  group: MenuGroup;
  picked: MenuOption[];
}

/**
 * The groups where each guest gets one of several picked dishes, from the
 * SAVED selection (docs/30 §6: the Guests tab shows a dish only then).
 */
export const dishGroups = (view: Pick<MenuView, 'menus' | 'selection'>): DishGroup[] => {
  const out: DishGroup[] = [];
  for (const menu of chosenMenus(view, view.selection)) {
    for (const group of menu.groups) {
      if (!group.per_guest) continue;
      const picked = new Set(view.selection.options[group.id] ?? []);
      const options = group.options.filter(option => picked.has(option.id));
      if (options.length > 1) out.push({ menuId: menu.id, group, picked: options });
    }
  }
  return out;
};

/** One guest's dish in one such group, as the Guests tab shows it. */
export interface GuestDishLine {
  group: MenuGroup;
  options: MenuOption[];
  option: MenuOption | null;
  suggested: boolean;
}

/** The dishes to show for a guest: their menu's choice groups, each with the dish the server gave them. */
export const guestDishLines = (view: Pick<MenuView, 'menus' | 'selection' | 'guests'>, guestId: string): GuestDishLine[] => {
  const guest = view.guests.find(g => g.guest_id === guestId);
  if (!guest) return [];
  return dishGroups(view)
    .filter(entry => entry.menuId === guest.menu_id)
    .map(({ group, picked }) => {
      const dish = guest.dishes?.[group.id];
      const option = picked.find(o => o.id === dish?.option_id) ?? null;
      return { group, options: picked, option, suggested: option ? dish!.suggested !== false : true };
    });
};

/** The totals' plates, grouped as the menus and their courses are. */
export interface PlateSection {
  menuId: string;
  menuName: string;
  groups: { groupId: string; groupName: string; plates: { optionId: string; name: string; count: number }[] }[];
}

/**
 * The server's plates grouped for display, in the server's order (adult
 * menu first, then the children's, each in its own order) and with zeros:
 * a dish nobody eats is worth seeing (docs/30 §9).
 */
export const plateSections = (view: Pick<MenuView, 'menus' | 'summary'>): PlateSection[] => {
  const sections: PlateSection[] = [];
  for (const plate of view.summary?.plates ?? []) {
    if (!plate) continue;
    let section = sections.find(s => s.menuId === plate.menu_id);
    if (!section) {
      section = { menuId: plate.menu_id, menuName: menuById(view, plate.menu_id)?.name ?? '', groups: [] };
      sections.push(section);
    }
    let entry = section.groups.find(g => g.groupId === plate.group_id);
    if (!entry) {
      const group = menuById(view, plate.menu_id)?.groups.find(g => g.id === plate.group_id);
      entry = { groupId: plate.group_id, groupName: group?.name ?? '', plates: [] };
      section.groups.push(entry);
    }
    entry.plates.push({ optionId: plate.option_id, name: plate.name, count: Number(plate.count) || 0 });
  }
  return sections;
};

/** Why a menu cannot be changed by the client, if it cannot. */
export type MenuLock = 'approved' | 'deadline' | 'closed' | null;

export const menuLock = (view: Pick<MenuView, 'state' | 'locked' | 'editable'>): MenuLock => {
  if (view.state === 'approved') return 'approved';
  if (view.locked) return 'deadline';
  if (!view.editable) return 'closed';
  return null;
};

/** A price worth showing: a positive number. */
export const hasPrice = (value: string | null | undefined): boolean => value !== null && value !== undefined && Number(value) > 0;
