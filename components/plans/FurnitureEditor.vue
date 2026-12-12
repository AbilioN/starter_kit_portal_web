<script setup lang="ts">
import type { KonvaEventObject, Node as KonvaNode } from 'konva/lib/Node';
import type { Transformer } from 'konva/lib/shapes/Transformer';
import { useDisplay } from 'vuetify';
import type { EditorSaveOutcome, PlanConflict, PlanDocument, PlanElementType, PlanVersion, StagePointer } from '~/types/plans';
import PlanCanvas from '~/components/plans/PlanCanvas.vue';
import PlanPalette from '~/components/plans/PlanPalette.vue';
import { elementFromType } from '~/utils/plans/factory';
import { round1 } from '~/utils/plans/geometry';
import { reseatElement } from '~/utils/plans/seats';
import { formatDateTime } from '~/utils/format';

/**
 * The client's furniture editor (docs/29 §5.5, §6 screen 4), a restricted
 * cut of the panel's PlanEditor.vue
 * (starter_kit_nuxt_admin/components/plans/PlanEditor.vue).
 *
 * The client may move, rotate, resize, add and remove furniture in their
 * own event's plan, and nothing else: the room's structure is drawn locked
 * underneath, annotations are shown but never answer the pointer, and the
 * palette is the business's furniture catalogue. Built for a finger first:
 * one tap selects, a tap on the floor clears, a drag on the floor pans, a
 * pinch zooms; a new piece lands in the middle of what is on screen.
 *
 * The page owns the HTTP calls (`save`, `reload`) and what only an event
 * can refuse (guests losing their seats, sold seats). A save sends the
 * version it started from; a version conflict offers a reload.
 */
const props = withDefaults(defineProps<{
  initial: PlanVersion;
  base?: PlanDocument | null;
  types: PlanElementType[];
  typesLoading?: boolean;
  chairColors?: Record<string, string>;
  save: (doc: PlanDocument, baseVersion: number) => Promise<EditorSaveOutcome>;
  reload: () => Promise<PlanVersion>;
}>(), { base: null, typesLoading: false, chairColors: () => ({}) });

const emit = defineEmits<{ saved: [version: PlanVersion]; close: [] }>();

const { t, locale } = useI18n();
const { smAndDown } = useDisplay();
const toast = useToast();
const editor = usePlanEditor();

const canvasRef = ref<InstanceType<typeof PlanCanvas> | null>(null);
const trRef = ref<{ getNode: () => Transformer } | null>(null);

const typesByKey = computed(() => new Map(props.types.map(type => [type.key, type])));

const loadInitial = (v: PlanVersion) => editor.load(v, (doc) => {
  // An event plan's bounds are the room's; the server forces them on save too.
  if (props.base) doc.bounds = { ...props.base.bounds };
});

loadInitial(props.initial);

/* ── placing ──────────────────────────────────────────────────────────── */

const paletteOpen = ref(false);
const transforming = ref<string[]>([]);

const clampX = (x: number): number => Math.min(Math.max(x, 0), editor.doc.value.bounds.w);
const clampY = (y: number): number => Math.min(Math.max(y, 0), editor.doc.value.bounds.h);

const place = (type: PlanElementType) => {
  paletteOpen.value = false;
  const centre = canvasRef.value?.viewCentre() ?? { x: editor.doc.value.bounds.w / 2, y: editor.doc.value.bounds.h / 2 };
  const at = { x: round1(clampX(centre.x)), y: round1(clampY(centre.y)) };
  editor.add([elementFromType(type, at.x, at.y, editor.doc.value, typesByKey.value)]);
};

/* ── selecting and moving ─────────────────────────────────────────────── */

const onElementPointerDown = (id: string, e: KonvaEventObject<PointerEvent>) => {
  const evt = e.evt;
  if (evt.shiftKey || evt.ctrlKey || evt.metaKey) editor.toggle(id);
  else if (!editor.selection.value.includes(id)) editor.select([id]);
};

const onStageClick = (p: StagePointer) => {
  if (p.onEmpty) editor.select([]);
};

const stageNode = () => canvasRef.value?.stage() ?? null;
const findNode = (id: string): KonvaNode | null => (stageNode()?.findOne(`#${id}`) as KonvaNode | undefined) ?? null;

const syncPositions = (ids: string[]) => {
  for (const id of ids) {
    const node = findNode(id);
    const el = editor.byId(id);
    if (!node || !el) continue;
    el.x = round1(node.x());
    el.y = round1(node.y());
  }
};

const onElementDragMove = (id: string, e: KonvaEventObject<DragEvent>) => {
  const node = e.target;
  node.x(clampX(node.x()));
  node.y(clampY(node.y()));
  syncPositions([...new Set([id, ...editor.selection.value])]);
};

const onElementDragEnd = (id: string) => {
  syncPositions([...new Set([id, ...editor.selection.value])]);
  editor.commit();
};

/* ── transformer ──────────────────────────────────────────────────────── */

const singleCircle = computed(() => editor.selected.value.length === 1 && editor.selected.value[0]?.kind === 'circle');

/**
 * A piece whose type the catalogue no longer lists cannot be reseated, so
 * it can be moved and rotated but not resized: stretching it would leave
 * its chairs where they were.
 */
const resizable = computed(() => editor.selected.value.every(el => !el.seats?.length || (el.type && typesByKey.value.has(el.type))));

const ALL_ANCHORS = ['top-left', 'top-center', 'top-right', 'middle-right', 'middle-left', 'bottom-left', 'bottom-center', 'bottom-right'];
const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

const trConfig = computed(() => ({
  name: 'plan-overlay',
  rotationSnaps: [0, 45, 90, 135, 180, 225, 270, 315],
  rotationSnapTolerance: 5,
  ignoreStroke: true,
  flipEnabled: false,
  keepRatio: singleCircle.value,
  enabledAnchors: singleCircle.value ? CORNERS : ALL_ANCHORS,
  borderStroke: '#2563EB',
  anchorStroke: '#2563EB',
  anchorSize: 14,
  anchorCornerRadius: 7,
  rotateAnchorOffset: 32,
  resizeEnabled: resizable.value,
  rotateEnabled: true,
  boundBoxFunc: (oldBox: { width: number; height: number }, newBox: { width: number; height: number }) =>
    (Math.abs(newBox.width) < 4 || Math.abs(newBox.height) < 4 ? oldBox : newBox),
}));

const attachTransformer = () => {
  const tr = trRef.value?.getNode();
  if (!tr) return;
  tr.nodes(editor.selection.value.map(findNode).filter((n): n is KonvaNode => n !== null));
  tr.getLayer()?.batchDraw();
};

watch(
  () => [editor.selection.value, editor.doc.value, editor.doc.value.elements.length],
  () => nextTick(attachTransformer),
  { flush: 'post' },
);

const onTransformStart = () => {
  transforming.value = [...editor.selection.value];
};

/** Bakes the transformer's scale into sizes (and points), and reseats tables. */
const onTransformEnd = () => {
  const tr = trRef.value?.getNode();
  for (const node of tr?.nodes() ?? []) {
    const el = editor.byId(node.id());
    if (!el) continue;
    const sx = Math.abs(node.scaleX());
    const sy = Math.abs(node.scaleY());
    if (el.points) el.points = el.points.map(([px, py]) => [round1(px * sx), round1(py * sy)]);
    el.w = Math.max(1, round1(el.w * sx));
    el.h = Math.max(1, round1(el.h * sy));
    if (el.kind === 'polyline') el.h = Math.max(el.h, el.thickness ?? 1);
    el.x = round1(clampX(node.x()));
    el.y = round1(clampY(node.y()));
    node.position({ x: el.x, y: el.y });
    el.rotation = round1(((node.rotation() % 360) + 360) % 360);
    node.scaleX(1);
    node.scaleY(1);
    if (sx !== 1 || sy !== 1) {
      const seats = reseatElement(el, el.type ? typesByKey.value.get(el.type) : null);
      if (seats) el.seats = seats;
    }
  }
  transforming.value = [];
  editor.commit();
};

/** A quarter turn of what is selected: a finger's way to rotate precisely. */
const rotateSelected = (by: number) => {
  for (const el of editor.selected.value) {
    el.rotation = round1((((el.rotation || 0) + by) % 360 + 360) % 360);
  }
  editor.commit();
};

/* ── keyboard (desktop) ───────────────────────────────────────────────── */

const root = ref<HTMLElement | null>(null);
const shown = () => !!root.value && root.value.offsetParent !== null;

const isTyping = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

const onKeyDown = (e: KeyboardEvent) => {
  if (isTyping(e.target) || !shown() || paletteOpen.value) return;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (key === 'escape') editor.select([]);
  else if (mod && key === 's') {
    e.preventDefault();
    void save();
  } else if (mod && key === 'z' && !e.shiftKey) {
    e.preventDefault();
    editor.undo();
  } else if (mod && ((key === 'z' && e.shiftKey) || key === 'y')) {
    e.preventDefault();
    editor.redo();
  } else if ((key === 'delete' || key === 'backspace') && editor.selection.value.length) {
    e.preventDefault();
    editor.removeSelected();
  }
};

/* ── save ─────────────────────────────────────────────────────────────── */

const saving = ref(false);
const saveError = ref<string | null>(null);
const conflict = ref<PlanConflict | null>(null);
const conflictOpen = ref(false);
const reloading = ref(false);

const save = async () => {
  if (saving.value || !editor.dirty.value) return;
  editor.commit();
  saving.value = true;
  saveError.value = null;
  try {
    const result = await props.save(JSON.parse(JSON.stringify(editor.doc.value)) as PlanDocument, editor.version.value);
    if (result.ok) {
      editor.markSaved(result.version);
      toast.success(t('plan.editor.saved'));
      emit('saved', result.version);
    } else if (result.conflict !== undefined) {
      conflict.value = result.conflict;
      conflictOpen.value = true;
    } else {
      saveError.value = result.message;
    }
  } catch (e) {
    saveError.value = e instanceof Error ? e.message : String(e);
  } finally {
    saving.value = false;
  }
};

const reloadFromServer = async () => {
  reloading.value = true;
  try {
    loadInitial(await props.reload());
    conflictOpen.value = false;
    saveError.value = null;
  } catch (e) {
    saveError.value = e instanceof Error ? e.message : String(e);
  } finally {
    reloading.value = false;
  }
};

/** Leaving edit mode: unsaved work is thrown away only when the person says so. */
const close = () => {
  if (editor.dirty.value && !window.confirm(t('plan.editor.discardConfirm'))) return;
  emit('close');
};

/* ── leaving with unsaved work ────────────────────────────────────────── */

const onBeforeUnload = (e: BeforeUnloadEvent) => {
  if (!editor.dirty.value) return;
  e.preventDefault();
  e.returnValue = '';
};

onBeforeRouteLeave(() => {
  if (editor.dirty.value && !window.confirm(t('plan.editor.unsavedConfirm'))) return false;
  return true;
});

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('beforeunload', onBeforeUnload);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('beforeunload', onBeforeUnload);
});

const selectedLabel = computed(() => {
  const sel = editor.selected.value;
  if (sel.length !== 1) return sel.length > 1 ? t('plan.editor.selectedCount', { n: sel.length }) : '';
  const el = sel[0]!;
  const name = (el.type && typesByKey.value.get(el.type)?.label) || el.label || el.type || '';
  return `${name} · ${Math.round(el.w)} × ${Math.round(el.h)} cm`;
});

defineExpose({ editor, save });
</script>

<template>
  <div ref="root" class="furniture-editor" data-testid="furniture-editor">
    <div class="furniture-editor__toolbar">
      <v-btn color="primary" variant="flat" prepend-icon="mdi-plus" :loading="typesLoading" data-testid="editor-add" @click="paletteOpen = true">
        {{ t('plan.editor.add') }}
      </v-btn>
      <v-btn icon="mdi-undo" variant="text" size="small" :disabled="!editor.canUndo.value" :aria-label="t('plan.editor.undo')" data-testid="editor-undo" @click="editor.undo()" />
      <v-btn icon="mdi-redo" variant="text" size="small" :disabled="!editor.canRedo.value" :aria-label="t('plan.editor.redo')" @click="editor.redo()" />
      <v-btn icon="mdi-rotate-right" variant="text" size="small" :disabled="!editor.selection.value.length" :aria-label="t('plan.editor.rotate')" data-testid="editor-rotate" @click="rotateSelected(45)" />
      <v-btn icon="mdi-delete-outline" variant="text" size="small" color="error" :disabled="!editor.selection.value.length" :aria-label="t('plan.editor.remove')" data-testid="editor-delete" @click="editor.removeSelected()" />
      <v-spacer />
      <v-chip v-if="editor.dirty.value" size="small" color="warning" variant="tonal" data-testid="editor-dirty">{{ t('plan.editor.unsaved') }}</v-chip>
      <v-btn variant="text" data-testid="editor-close" @click="close">{{ t('plan.editor.done') }}</v-btn>
      <v-btn color="primary" variant="flat" prepend-icon="mdi-content-save-outline" :loading="saving" :disabled="!editor.dirty.value" data-testid="editor-save" @click="save">
        {{ t('common.save') }}
      </v-btn>
    </div>

    <v-alert v-if="saveError" type="error" variant="tonal" density="compact" class="ma-2" closable data-testid="editor-error" @click:close="saveError = null">
      {{ saveError }}
    </v-alert>

    <div class="furniture-editor__canvas">
      <PlanCanvas
        ref="canvasRef"
        :document="editor.doc.value"
        :base="base"
        interactive
        :interactive-layers="['furniture']"
        draggable
        :chair-colors="chairColors"
        :hidden-seats-for="transforming"
        controls
        @element-pointerdown="onElementPointerDown"
        @element-dragmove="onElementDragMove"
        @element-dragend="onElementDragEnd"
        @stage-click="onStageClick"
      >
        <template #overlay>
          <konva-transformer ref="trRef" :config="trConfig" @transformstart="onTransformStart" @transformend="onTransformEnd" />
        </template>
      </PlanCanvas>
      <div class="furniture-editor__hint">{{ selectedLabel || t('plan.editor.hint') }}</div>
    </div>

    <v-dialog v-model="paletteOpen" :fullscreen="smAndDown" max-width="520" scrollable>
      <v-card data-testid="editor-palette">
        <v-card-title class="d-flex align-center">
          {{ t('plan.editor.paletteTitle') }}
          <v-spacer />
          <v-btn icon="mdi-close" variant="text" size="small" :aria-label="t('common.close')" @click="paletteOpen = false" />
        </v-card-title>
        <v-card-text>
          <PlanPalette :types="types" @pick="place" />
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-dialog v-model="conflictOpen" max-width="480" persistent>
      <v-card data-testid="editor-conflict">
        <v-card-title>{{ t('plan.editor.conflictTitle') }}</v-card-title>
        <v-card-text>
          <p v-if="conflict?.updated_by?.name">
            {{ t('plan.editor.conflictBy', { name: conflict.updated_by.name, at: formatDateTime(conflict.updated_at, locale) }) }}
          </p>
          <p v-else>{{ t('plan.editor.conflictUnknown') }}</p>
          <p class="text-body-2 text-medium-emphasis mb-0">{{ t('plan.editor.conflictHint') }}</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="conflictOpen = false">{{ t('plan.editor.keepEditing') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="reloading" data-testid="editor-reload" @click="reloadFromServer">{{ t('plan.editor.reload') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.furniture-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.furniture-editor__toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  padding: 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.furniture-editor__canvas {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
}

.furniture-editor__hint {
  position: absolute;
  top: 8px;
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100% - 24px);
  padding: 4px 10px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.7);
  color: #FFFFFF;
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}
</style>
