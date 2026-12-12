import type { PortalEventDetail, PortalModule } from '~/types/portal';

/**
 * Which tabs an event screen draws (root docs/30 §3.3, §6; docs/31 §4.3): one per module
 * the server lists, in its order, skipping types this app does not know.
 * An event without `modules` comes from a server older than docs/30 and
 * gets the three tabs it always had, editable as `can` says.
 */
export const EVENT_TABS = ['plan', 'guests', 'seating', 'menu', 'payments'] as const;
export type EventTab = typeof EVENT_TABS[number];

export interface EventTabSpec {
  type: EventTab;
  editable: boolean;
  module: PortalModule | null;
}

const known = (type: string): type is EventTab => (EVENT_TABS as readonly string[]).includes(type);

export const eventTabs = (detail: Pick<PortalEventDetail, 'can' | 'modules'>): EventTabSpec[] => {
  if (!Array.isArray(detail.modules)) {
    return [
      { type: 'plan', editable: !!detail.can?.rearrange, module: null },
      { type: 'guests', editable: !!detail.can?.guests, module: null },
      { type: 'seating', editable: !!detail.can?.seat, module: null },
    ];
  }
  const seen = new Set<string>();
  const tabs: EventTabSpec[] = [];
  for (const module of detail.modules) {
    if (!module || typeof module.type !== 'string' || !known(module.type) || seen.has(module.type)) continue;
    seen.add(module.type);
    tabs.push({ type: module.type, editable: module.editable === true, module });
  }
  return tabs;
};

export const tabSpec = (tabs: EventTabSpec[], type: EventTab): EventTabSpec | undefined => tabs.find(tab => tab.type === type);
