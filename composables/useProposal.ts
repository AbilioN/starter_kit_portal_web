import { ApiError } from '~/infrastructure/http/request';
import type { AcceptResult, ProposalDetail } from '~/types/proposals';
import { isProposalRefusal } from '~/utils/proposals';

/**
 * One proposal as the person reads, accepts or declines it (root docs/32
 * §5.2, §8). A proposal is also the contract: accepting it is signing it,
 * with the name typed, the box ticked, and the SHA-256 of the document the
 * screen showed (`shownSha`), so the business can prove which text was
 * accepted.
 *
 * Refusals, each in this app's words, all followed by a reload while the
 * buttons stay busy (`busy`), so nobody signs twice or signs what is no
 * longer on screen:
 * - 409 `proposal_changed`: the document changed since it was shown;
 * - 409 `proposal_expired`: `valid_until` passed;
 * - 409 `proposal_closed`: withdrawn, accepted or declined meanwhile;
 * - 409 `date_taken`: the date is no longer free (the business is told);
 * - 404: withdrawn (a withdrawn proposal is not shown), so `missing`.
 *
 * Explicit `load()`: nothing is fetched at call time.
 */
export const useProposal = () => {
  const { $services } = useNuxtApp();
  const { t } = useI18n();
  const describe = useErrorText();

  const tenant = ref('');
  const id = ref('');
  const detail = ref<ProposalDetail | null>(null);
  const loading = ref(false);
  const busy = ref(false);
  const missing = ref(false);
  const error = ref<string | null>(null);
  /** The machine reason of the last refusal (`proposal_changed`, `not_a_client`, …). */
  const code = ref<string | null>(null);
  /** The last refusal itself, for the screen to tell a prospect's gate from an ended access. */
  const failure = ref<unknown>(null);

  const fetchDetail = async (): Promise<void> => {
    try {
      detail.value = await $services.portal.proposal(tenant.value, id.value);
      missing.value = false;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        missing.value = true;
        detail.value = null;
        return;
      }
      throw e;
    }
  };

  const load = async (business: string, proposalId: string): Promise<void> => {
    tenant.value = business;
    id.value = proposalId;
    loading.value = true;
    error.value = null;
    code.value = null;
    failure.value = null;
    missing.value = false;
    try {
      await fetchDetail();
    } catch (e) {
      failure.value = e;
      code.value = e instanceof ApiError ? e.code : null;
      error.value = describe(e);
    } finally {
      loading.value = false;
    }
  };

  /** Fetches it again; a refusal's message stays on screen. */
  const reload = async (): Promise<void> => {
    if (!id.value) return;
    try {
      await fetchDetail();
    } catch (e) {
      error.value = describe(e);
    }
  };

  const refused = async (e: unknown): Promise<void> => {
    failure.value = e;
    code.value = e instanceof ApiError ? e.code : null;
    error.value = isProposalRefusal(code.value) ? t(`proposals.refused.${code.value}`) : describe(e);
    if (e instanceof ApiError && e.status === 404) {
      missing.value = true;
      detail.value = null;
      return;
    }
    // Awaited: `busy` holds the buttons until the proposal on screen is the fresh one.
    if (isProposalRefusal(code.value)) await reload();
  };

  /**
   * Accepts and signs. `shownSha` is the document's hash as the screen
   * showed it when the person opened the dialog, never a fresher one.
   */
  const accept = async (signerName: string, shownSha: string): Promise<AcceptResult | null> => {
    if (busy.value || !detail.value) return null;
    busy.value = true;
    error.value = null;
    code.value = null;
    failure.value = null;
    try {
      const result = await $services.portal.acceptProposal(tenant.value, id.value, signerName, shownSha);
      detail.value = result.proposal;
      return result;
    } catch (e) {
      await refused(e);
      return null;
    } finally {
      busy.value = false;
    }
  };

  const decline = async (reason: string | null): Promise<ProposalDetail | null> => {
    if (busy.value || !detail.value) return null;
    busy.value = true;
    error.value = null;
    code.value = null;
    failure.value = null;
    try {
      detail.value = await $services.portal.declineProposal(tenant.value, id.value, reason);
      return detail.value;
    } catch (e) {
      await refused(e);
      return null;
    } finally {
      busy.value = false;
    }
  };

  /** The document as sent, or the signed copy, as bytes (it needs the portal token). */
  const fetchPdf = (proposalId: string, signed: boolean): Promise<Blob> =>
    $services.portal.proposalPdf(tenant.value, proposalId, signed);

  /** The 422 field messages of the last refusal (`signer_name`, `reason`). */
  const fieldErrors = computed<Record<string, string[]>>(() =>
    (failure.value instanceof ApiError && failure.value.status === 422 ? failure.value.errors : {}));

  return { tenant, id, detail, loading, busy, missing, error, code, failure, fieldErrors, load, reload, accept, decline, fetchPdf };
};

export type ProposalStore = ReturnType<typeof useProposal>;
