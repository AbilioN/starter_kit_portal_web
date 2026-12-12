import type { PlanDocument, PlanElement, PlanVersion } from '~/types/plans';
import { emptyDocument, takenIds, withFreshIds } from '~/utils/plans/geometry';

const HISTORY_LIMIT = 100;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * The furniture editor's working copy of an event plan: undo and redo, the
 * selection, and whether anything is unsaved. Copied from
 * starter_kit_nuxt_admin/composables/usePlanEditor.ts and trimmed (no
 * duplicate, no z-order: the client rearranges, it does not design).
 *
 * A drag updates the document on every move without committing, and
 * commits once when it ends, so one gesture is one undo step. Per editor
 * instance — never shared state.
 */
export const usePlanEditor = () => {
  const doc = ref<PlanDocument>(emptyDocument());
  const version = ref(0);
  const selection = ref<string[]>([]);

  const undoStack = ref<string[]>([]);
  const redoStack = ref<string[]>([]);
  const current = ref('');
  const saved = ref('');
  const revision = ref(0);

  const dirty = computed(() => current.value !== saved.value);
  const canUndo = computed(() => undoStack.value.length > 0);
  const canRedo = computed(() => redoStack.value.length > 0);

  const pruneSelection = () => {
    const ids = takenIds(doc.value);
    selection.value = selection.value.filter(id => ids.has(id));
  };

  const load = (v: PlanVersion, adjust?: (doc: PlanDocument) => void) => {
    doc.value = clone(v.document);
    adjust?.(doc.value);
    version.value = v.version;
    current.value = JSON.stringify(doc.value);
    saved.value = current.value;
    undoStack.value = [];
    redoStack.value = [];
    selection.value = [];
    revision.value++;
  };

  /** After a save: the server's copy becomes the drawing (it normalises), history stays. */
  const markSaved = (v: PlanVersion) => {
    doc.value = clone(v.document);
    version.value = v.version;
    current.value = JSON.stringify(doc.value);
    saved.value = current.value;
    pruneSelection();
    revision.value++;
  };

  const commit = (): boolean => {
    const next = JSON.stringify(doc.value);
    if (next === current.value) return false;
    undoStack.value.push(current.value);
    if (undoStack.value.length > HISTORY_LIMIT) undoStack.value.shift();
    redoStack.value = [];
    current.value = next;
    revision.value++;
    return true;
  };

  const undo = () => {
    commit();
    const previous = undoStack.value.pop();
    if (previous === undefined) return;
    redoStack.value.push(current.value);
    current.value = previous;
    doc.value = JSON.parse(previous) as PlanDocument;
    pruneSelection();
    revision.value++;
  };

  const redo = () => {
    const next = redoStack.value.pop();
    if (next === undefined) return;
    undoStack.value.push(current.value);
    current.value = next;
    doc.value = JSON.parse(next) as PlanDocument;
    pruneSelection();
    revision.value++;
  };

  const byId = (id: string): PlanElement | undefined => doc.value.elements.find(e => e.id === id);

  const selected = computed<PlanElement[]>(() => {
    const ids = new Set(selection.value);
    return doc.value.elements.filter(e => ids.has(e.id));
  });

  const select = (ids: string[], add = false) => {
    selection.value = add ? [...new Set([...selection.value, ...ids])] : [...ids];
  };

  const toggle = (id: string) => {
    selection.value = selection.value.includes(id)
      ? selection.value.filter(x => x !== id)
      : [...selection.value, id];
  };

  /** Adds elements (fresh ids where they collide) and selects them. */
  const add = (elements: PlanElement[]): PlanElement[] => {
    const fresh = withFreshIds(elements, takenIds(doc.value));
    doc.value.elements.push(...fresh);
    selection.value = fresh.map(e => e.id);
    commit();
    return fresh;
  };

  const removeSelected = () => {
    if (selection.value.length === 0) return;
    const ids = new Set(selection.value);
    doc.value.elements = doc.value.elements.filter(e => !ids.has(e.id));
    selection.value = [];
    commit();
  };

  return {
    doc, version, selection, selected, dirty, canUndo, canRedo, revision,
    load, markSaved, commit, undo, redo, byId, select, toggle, add, removeSelected,
  };
};

export type PlanEditorState = ReturnType<typeof usePlanEditor>;
