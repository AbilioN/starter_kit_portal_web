/**
 * The event's menu as the portal API shows it (root docs/30 §4.8). Under
 * the hood a menu is a choice catalogue: groups ("courses") with options
 * ("dishes") and a rule for how many to pick. Names, descriptions and
 * prices are the business's own words; tags and allergens are fixed keys
 * this app translates.
 */

/** Diet tags a dish may carry (docs/30 §4.1). */
export const MENU_TAGS = ['vegetarian', 'vegan', 'gluten_free', 'lactose_free'] as const;
export type MenuTag = typeof MENU_TAGS[number];

/** The 14 allergens of EU Regulation 1169/2011 (docs/30 §4.1). */
export const ALLERGENS = [
  'gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk',
  'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs',
] as const;
export type Allergen = typeof ALLERGENS[number];

export type MenuState = 'draft' | 'submitted' | 'approved';

export interface MenuOption {
  id: string;
  name: string;
  description: string | null;
  tags: string[];
  allergens: string[];
  /** Per person, a decimal string; null = no supplement. */
  extra_price: string | null;
  /** False once the business retired it: listed only while still picked, never offered again. */
  is_active: boolean;
  position?: number;
  /** Up to 6, in the business's order (root docs/31 §3). Only http(s) addresses are kept. */
  photos: MenuPhoto[];
}

export interface MenuPhoto {
  id: string;
  url: string;
}

export interface MenuGroup {
  id: string;
  name: string;
  min_choices: number;
  max_choices: number;
  /** Each guest gets ONE of the options picked here; otherwise all are served to everyone. */
  per_guest: boolean;
  /** False once retired: listed only while one of its dishes is still picked. */
  is_active: boolean;
  position?: number;
  options: MenuOption[];
}

export interface MenuDef {
  id: string;
  name: string;
  description: string | null;
  photo_url: string | null;
  price_per_person: string | null;
  for_children: boolean;
  /** False once retired: listed only while it is the chosen one. */
  is_active: boolean;
  position?: number;
  groups: MenuGroup[];
}

export interface MenuSelection {
  menu_id: string | null;
  child_menu_id: string | null;
  /** Picked option ids per group id. */
  options: Record<string, string[]>;
}

export interface GuestDish {
  option_id: string;
  /** True when nobody chose it: the server suggested it from the guest's tags. */
  suggested: boolean;
}

export interface MenuGuest {
  guest_id: string;
  name: string;
  child: boolean;
  menu_id: string | null;
  dishes: Record<string, GuestDish>;
}

export interface MenuPlate {
  menu_id: string;
  group_id: string;
  option_id: string;
  name: string;
  count: number;
}

export interface MenuSummary {
  adults: number;
  children: number;
  /** Every picked dish, zeros included, adult menu first, in the menus' own order (docs/30 §9). */
  plates: MenuPlate[];
  /** A decimal string, or null when no menu has a price. An estimate, never an invoice. */
  estimated_total: string | null;
}

export interface MenuView {
  state: MenuState;
  version: number;
  editable: boolean;
  closes_at: string | null;
  locked: boolean;
  submitted_at: string | null;
  approved_at: string | null;
  currency: string | null;
  menus: MenuDef[];
  selection: MenuSelection;
  guests: MenuGuest[];
  summary: MenuSummary;
}

export interface MenuSaveBody {
  base_version: number;
  menu_id: string | null;
  child_menu_id: string | null;
  options: Record<string, string[]>;
}
