import type { PlanElementType } from '~/types/plans';

/**
 * The business's furniture catalogue (`GET /element-types`): the palette
 * when a client rearranges an adaptable space, nothing more — readers never
 * need it (docs/28 §5). Loaded on demand, per business.
 */
export const useElementTypes = () => {
  const { $services } = useNuxtApp();
  const describe = useErrorText();
  const types = ref<PlanElementType[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);

  const load = async (tenant: string): Promise<void> => {
    loading.value = true;
    error.value = null;
    try {
      types.value = await $services.portal.elementTypes(tenant);
    } catch (e) {
      error.value = describe(e);
    } finally {
      loading.value = false;
    }
  };

  const byKey = computed(() => new Map(types.value.map(t => [t.key, t])));

  /** Seat fill per chair model, so a Tiffany chair is visibly not the standard one. */
  const chairColors = computed<Record<string, string>>(() => Object.fromEntries(
    types.value
      .filter(t => t.category === 'seating' && t.key !== 'chair' && t.style?.fill)
      .map(t => [t.key, t.style!.fill as string]),
  ));

  return { types, loading, error, load, byKey, chairColors };
};
