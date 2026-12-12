import type { GuestTag } from '~/types/portal';

/** One icon per guest tag, shared by the guest list and the forms. */
export const TAG_ICON: Record<GuestTag, string> = {
  child: 'mdi-human-child',
  vegetarian: 'mdi-leaf',
  vegan: 'mdi-sprout-outline',
  accessible_seat: 'mdi-wheelchair-accessibility',
  high_chair: 'mdi-baby-face-outline',
};
