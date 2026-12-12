import type { MyBusiness } from '~/types/platform';

/**
 * The person's businesses and their level with each (docs/29 §6 screen 3).
 * Shared, so the business screens find their entry without asking again.
 */
export const useMyBusinesses = () => {
  const { $services } = useNuxtApp();
  const describe = useErrorText();
  const items = useState<MyBusiness[] | null>('my-businesses', () => null);
  const loading = useState<boolean>('my-businesses-loading', () => false);
  const error = ref<string | null>(null);

  const load = async (force = false): Promise<MyBusiness[]> => {
    if (items.value && !force) return items.value;
    loading.value = true;
    error.value = null;
    try {
      items.value = await $services.businesses.mine();
    } catch (e) {
      error.value = describe(e);
    } finally {
      loading.value = false;
    }
    return items.value ?? [];
  };

  const find = (tenant: string): MyBusiness | null => items.value?.find(b => b.tenant === tenant) ?? null;

  return { items, loading, error, load, find };
};
