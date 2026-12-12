import { describe, expect, it } from 'vitest';
import { normaliseMenu } from '~/services/PortalService';
import type { MenuDef, MenuGroup, MenuOption, MenuView } from '~/types/menu';
import {
  adultMenus, canPick, chooseRule, dishGroups, guestDishLines, incompleteLines, isComplete, menuLock, plateSections, problemLines, pruneSelection,
  sameSelection, selectMenu, selectionProblems, showChildChoice, toggleOption,
} from '~/utils/menu';

const option = (id: string, tags: string[] = [], is_active = true): MenuOption => ({ id, name: id.toUpperCase(), description: null, tags, allergens: [], extra_price: null, is_active, photos: [] });

const starters: MenuGroup = { id: 'g-start', name: 'Starters', min_choices: 2, max_choices: 2, per_guest: false, is_active: true, options: [option('soup'), option('salad', ['vegan']), option('ham')] };
const mains: MenuGroup = { id: 'g-main', name: 'Main course', min_choices: 1, max_choices: 2, per_guest: true, is_active: true, options: [option('veal'), option('fish'), option('risotto', ['vegetarian'])] };
const dessert: MenuGroup = { id: 'g-dessert', name: 'Dessert', min_choices: 0, max_choices: 1, per_guest: false, is_active: true, options: [option('cake'), option('fruit')] };
const kidsMain: MenuGroup = { id: 'g-kids', name: 'Kids main', min_choices: 1, max_choices: 2, per_guest: true, is_active: true, options: [option('nuggets'), option('pasta')] };

const classic: MenuDef = { id: 'm-classic', name: 'Classic', description: null, photo_url: null, price_per_person: '85.00', for_children: false, is_active: true, groups: [starters, mains, dessert] };
const garden: MenuDef = { id: 'm-garden', name: 'Garden', description: null, photo_url: null, price_per_person: null, for_children: false, is_active: true, groups: [] };
const kids: MenuDef = { id: 'm-kids', name: 'Kids', description: null, photo_url: null, price_per_person: '30.00', for_children: true, is_active: true, groups: [kidsMain] };

const view = (over: Partial<MenuView> = {}): MenuView => ({
  state: 'draft', version: 3, editable: true, closes_at: null, locked: false, submitted_at: null, approved_at: null, currency: 'EUR',
  menus: [classic, garden, kids],
  selection: { menu_id: 'm-classic', child_menu_id: null, options: { 'g-start': ['soup', 'salad'], 'g-main': ['veal', 'risotto'] } },
  guests: [],
  summary: { adults: 0, children: 0, plates: [], estimated_total: null },
  ...over,
});

describe('chooseRule', () => {
  it('says "Choose N", "Choose up to N" or a range', () => {
    expect(chooseRule(starters)).toEqual({ key: 'menu.rule.exactly', params: { n: 2 } });
    expect(chooseRule(dessert)).toEqual({ key: 'menu.rule.upTo', params: { n: 1 } });
    expect(chooseRule({ min_choices: 1, max_choices: 3 })).toEqual({ key: 'menu.rule.between', params: { min: 1, max: 3 } });
  });
});

describe('the draft', () => {
  it('replaces the pick in a one-choice group, adds up to the maximum otherwise, and unpicks on a second tap', () => {
    let s = view().selection;
    s = toggleOption(s, dessert, dessert.options[0]!);
    s = toggleOption(s, dessert, dessert.options[1]!);
    expect(s.options['g-dessert']).toEqual(['fruit']);

    expect(toggleOption(s, starters, starters.options[2]!)).toBe(s); // full: nothing happens
    s = toggleOption(s, starters, starters.options[0]!);
    expect(s.options['g-start']).toEqual(['salad']);
    s = toggleOption(s, starters, starters.options[0]!);
    expect(s.options['g-start']).toEqual(['soup', 'salad']); // the business's order, not the tap order

    s = toggleOption(toggleOption(s, dessert, dessert.options[1]!), dessert, dessert.options[1]!);
    expect(s.options['g-dessert']).toEqual(['fruit']);
  });

  it('drops the picks of a menu left behind, and keeps the children\'s', () => {
    const v = view();
    const withKids = selectMenu(v, { ...v.selection, options: { ...v.selection.options, 'g-kids': ['pasta'] } }, 'm-kids', true);
    const moved = selectMenu(v, withKids, 'm-garden');
    expect(moved).toEqual({ menu_id: 'm-garden', child_menu_id: 'm-kids', options: { 'g-kids': ['pasta'] } });
    expect(pruneSelection(v, { menu_id: null, child_menu_id: null, options: { 'g-main': ['veal'] } }).options).toEqual({});
  });

  it('finds what is missing per course, and nothing once complete', () => {
    const v = view();
    expect(selectionProblems(v, { ...v.selection, options: { 'g-start': ['soup'] } })).toEqual({
      menu: null, child: false, groups: { 'g-start': 'too_few', 'g-main': 'too_few' },
    });
    expect(isComplete(v, v.selection)).toBe(true);
    expect(isComplete(v, { menu_id: null, child_menu_id: null, options: {} })).toBe(false);
    expect(isComplete(v, { ...v.selection, child_menu_id: 'm-kids' })).toBe(false); // the kids' main is unpicked
  });

  it('compares selections regardless of order', () => {
    const a = { menu_id: 'm', child_menu_id: null, options: { x: ['1', '2'], y: [] } };
    expect(sameSelection(a, { menu_id: 'm', child_menu_id: null, options: { x: ['2', '1'] } })).toBe(true);
    expect(sameSelection(a, { menu_id: 'm', child_menu_id: null, options: { x: ['2'] } })).toBe(false);
  });
});

describe('the children\'s menu choice', () => {
  it('appears when one is offered and the list has a child', () => {
    const v = view();
    expect(showChildChoice(v, [{ tags: ['vegan'] }])).toBe(false);
    expect(showChildChoice(v, [{ tags: ['child'] }])).toBe(true);
    expect(showChildChoice({ ...v, guests: [{ guest_id: 'g', name: 'Kid', child: true, menu_id: 'm-kids', dishes: {} }] })).toBe(true);
    expect(showChildChoice({ ...v, menus: [classic] }, [{ tags: ['child'] }])).toBe(false);
  });
});

describe('a 422 in the client\'s words', () => {
  it('names each course by its name and rule, and keeps an unknown message', () => {
    const lines = problemLines(view(), {
      'options.g-start': ['raw'],
      menu_id: ['raw'],
      something: ['The server said so.'],
    });
    expect(lines).toEqual([
      { key: 'menu.problems.group', params: { group: 'Starters' }, rule: { key: 'menu.rule.exactly', params: { n: 2 } } },
      { key: 'menu.problems.chooseMenu' },
      'The server said so.',
    ]);
  });
});

describe('an incomplete send, found before the round trip', () => {
  it('gives the lines a 422 menu_incomplete would', () => {
    const v = view();
    expect(incompleteLines(v, { menu_id: null, child_menu_id: null, options: {} })).toEqual([{ key: 'menu.problems.chooseMenu' }]);
    expect(incompleteLines(v, { ...v.selection, options: { 'g-main': ['veal'] } })).toEqual([
      { key: 'menu.problems.group', params: { group: 'Starters' }, rule: { key: 'menu.rule.exactly', params: { n: 2 } } },
    ]);
    expect(incompleteLines(v, v.selection)).toEqual([]);
  });
});

describe('each guest\'s dish (docs/30 §4.5, §6)', () => {
  const v = view({
    guests: [
      { guest_id: 'ana', name: 'Ana', child: false, menu_id: 'm-classic', dishes: { 'g-main': { option_id: 'risotto', suggested: true } } },
      { guest_id: 'rui', name: 'Rui', child: false, menu_id: 'm-classic', dishes: { 'g-main': { option_id: 'veal', suggested: false } } },
      { guest_id: 'kid', name: 'Kid', child: true, menu_id: 'm-kids', dishes: {} },
    ],
  });

  it('shows dishes only for a per_guest course with more than one dish picked', () => {
    expect(dishGroups(v).map(d => [d.group.id, d.picked.map(o => o.id)])).toEqual([['g-main', ['veal', 'risotto']]]);
    expect(dishGroups(view({ selection: { menu_id: 'm-classic', child_menu_id: null, options: { 'g-main': ['veal'] } } }))).toEqual([]);
  });

  it('marks a suggested dish, and a chosen one as chosen', () => {
    const ana = guestDishLines(v, 'ana');
    expect(ana.map(l => [l.group.id, l.option?.id, l.suggested])).toEqual([['g-main', 'risotto', true]]);
    expect(guestDishLines(v, 'rui').map(l => [l.option?.id, l.suggested])).toEqual([['veal', false]]);
  });

  it('shows nothing for a guest on another menu, or one not counted', () => {
    expect(guestDishLines(v, 'kid')).toEqual([]);
    expect(guestDishLines(v, 'nobody')).toEqual([]);
  });

  it('reads the dish of a stale choice as missing rather than inventing one', () => {
    const stale = view({ guests: [{ guest_id: 'ana', name: 'Ana', child: false, menu_id: 'm-classic', dishes: { 'g-main': { option_id: 'fish', suggested: false } } }] });
    expect(guestDishLines(stale, 'ana').map(l => [l.option, l.suggested])).toEqual([[null, true]]);
  });
});

describe('totals', () => {
  it('groups the plates by menu and course in the server\'s order, zeros included', () => {
    const v = view({
      summary: {
        adults: 3, children: 1, estimated_total: '285.00',
        plates: [
          { menu_id: 'm-classic', group_id: 'g-start', option_id: 'soup', name: 'SOUP', count: 3 },
          { menu_id: 'm-classic', group_id: 'g-start', option_id: 'ham', name: 'HAM', count: 3 },
          { menu_id: 'm-classic', group_id: 'g-main', option_id: 'veal', name: 'VEAL', count: 0 },
          { menu_id: 'm-classic', group_id: 'g-main', option_id: 'risotto', name: 'RISOTTO', count: 3 },
          { menu_id: 'm-kids', group_id: 'g-kids', option_id: 'pasta', name: 'PASTA', count: 1 },
          { menu_id: 'm-gone', group_id: 'g-gone', option_id: 'x', name: 'X', count: 1 },
          { menu_id: 'm-gone', group_id: 'g-gone', option_id: 'y', name: 'Y', count: 2 },
        ],
      },
    });
    const sections = plateSections(v);
    expect(sections.map(s => s.menuName)).toEqual(['Classic', 'Kids', '']);
    expect(sections[0]!.groups.map(g => [g.groupName, g.plates.map(p => `${p.name}×${p.count}`)])).toEqual([
      ['Starters', ['SOUP×3', 'HAM×3']],
      ['Main course', ['VEAL×0', 'RISOTTO×3']],
    ]);
    expect(sections[2]!.groups).toHaveLength(1); // a menu the view lacks still groups once
  });
});

describe('retired menus and dishes (docs/30 §9)', () => {
  const retiredVeal = { ...mains, options: [option('veal', [], false), option('fish'), option('risotto', ['vegetarian'])] };
  const oldClassic: MenuDef = { ...classic, is_active: false, groups: [starters, retiredVeal, dessert] };
  const v = view({ menus: [oldClassic, garden, kids] });

  it('shows a retired menu only while it is the one chosen', () => {
    expect(adultMenus(v, 'm-classic').map(m => m.id)).toEqual(['m-classic', 'm-garden']);
    expect(adultMenus(v, 'm-garden').map(m => m.id)).toEqual(['m-garden']);
  });

  it('never offers a retired dish again, but lets it be unpicked', () => {
    const s = v.selection;
    expect(canPick(s, retiredVeal, retiredVeal.options[0]!)).toBe(true); // picked: can be unpicked
    const without = toggleOption(s, retiredVeal, retiredVeal.options[0]!);
    expect(without.options['g-main']).toEqual(['risotto']);
    expect(canPick(without, retiredVeal, retiredVeal.options[0]!)).toBe(false);
    expect(toggleOption(without, retiredVeal, retiredVeal.options[0]!)).toBe(without);
  });

  it('calls a retired pick by its name, locally and in a 422', () => {
    const selection = { menu_id: 'm-classic', child_menu_id: null, options: { 'g-start': ['soup', 'salad'], 'g-main': ['veal'] } };
    expect(isComplete(v, selection)).toBe(false);
    expect(incompleteLines(v, selection)).toEqual([
      { key: 'menu.problems.menuRetired' },
      { key: 'menu.problems.retired', params: { group: 'Main course' } },
    ]);
    expect(problemLines(v, { menu_id: ['x'], 'options.g-main': ['x'] }, selection)).toEqual([
      { key: 'menu.problems.menuRetired' },
      { key: 'menu.problems.retired', params: { group: 'Main course' } },
    ]);
  });
});

describe('menuLock', () => {
  it('says why the client cannot change the menu', () => {
    expect(menuLock({ state: 'approved', locked: true, editable: false })).toBe('approved');
    expect(menuLock({ state: 'submitted', locked: true, editable: false })).toBe('deadline');
    expect(menuLock({ state: 'draft', locked: false, editable: false })).toBe('closed');
    expect(menuLock({ state: 'submitted', locked: false, editable: true })).toBeNull();
  });
});

describe('normaliseMenu', () => {
  it('fills defaults and reads PHP\'s empty list as an empty map', () => {
    const raw = {
      state: 'weird', version: '4', editable: true, closes_at: '', locked: false, currency: 'EUR',
      menus: [{ id: 'm', name: 'M', price_per_person: '', groups: [{ id: 'g', name: 'G', min_choices: '1', max_choices: 0, options: [
        { id: 'o', name: 'O' },
        { id: 'p', name: 'P', photos: [{ id: 1, url: 'https://cdn.example/a.jpg' }, { id: 2, url: 'javascript:alert(1)' }, { id: 3, url: '' }] },
      ] }] }],
      selection: { menu_id: 'm', options: [] },
      guests: [{ guest_id: 'a', name: 'A', dishes: [] }],
      summary: { adults: 2, plates: null, estimated_total: null },
    } as unknown as MenuView;
    const v = normaliseMenu(raw);
    expect(v.state).toBe('draft');
    expect(v.version).toBe(4);
    expect(v.closes_at).toBeNull();
    expect(v.selection).toEqual({ menu_id: 'm', child_menu_id: null, options: {} });
    expect(v.menus[0]!.price_per_person).toBeNull();
    expect(v.menus[0]!.groups[0]).toMatchObject({ min_choices: 1, max_choices: 1, per_guest: false });
    expect(v.menus[0]!.groups[0]!.options[0]).toMatchObject({ tags: [], allergens: [], extra_price: null, description: null, photos: [] });
    expect(v.menus[0]!.groups[0]!.options[1]!.photos).toEqual([{ id: '1', url: 'https://cdn.example/a.jpg' }]);
    expect(v.guests[0]).toMatchObject({ child: false, menu_id: null, dishes: {} });
    expect(v.summary).toEqual({ adults: 2, children: 0, plates: [], estimated_total: null });
  });
});
