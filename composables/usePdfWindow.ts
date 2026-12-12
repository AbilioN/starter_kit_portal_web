/**
 * Opens a PDF that only an authenticated call can fetch (a proposal's,
 * root docs/32 §5.2): the bytes come through the portal client with the
 * portal token, and the browser shows them from memory. A plain link to
 * the API would be refused, and would put the token in a URL if it were not.
 *
 * The tab is opened at the click, before the download: browsers block a
 * window opened after an `await` as a pop-up. If it was blocked anyway,
 * the file is downloaded instead.
 *
 * Nothing happens at call time.
 */
export const usePdfWindow = () => {
  const { t } = useI18n();
  const describe = useErrorText();
  const opening = ref<string | null>(null);
  const error = ref<string | null>(null);

  /** `key` says which document is opening, so its button alone spins. */
  const open = async (key: string, fetchPdf: () => Promise<Blob>, filename: string): Promise<boolean> => {
    if (opening.value) return false;
    opening.value = key;
    error.value = null;

    const win = window.open('', '_blank');
    if (win) {
      try {
        win.document.title = filename;
        win.document.body.textContent = t('proposals.pdf.loading');
      } catch {
        // A browser that isolates the new tab: it is still navigated below.
      }
    }

    try {
      const blob = await fetchPdf();
      const pdf = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
      const url = URL.createObjectURL(pdf);
      if (win && !win.closed) {
        // A browser that downloads PDFs instead of showing them leaves this tab as it is: it says where to look.
        try {
          win.document.body.textContent = t('proposals.pdf.elsewhere');
        } catch {
          // Isolated: nothing to say there.
        }
        win.location.href = url;
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      // Long enough for the tab to read it; the memory is freed afterwards.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return true;
    } catch (e) {
      win?.close();
      error.value = describe(e);
      return false;
    } finally {
      opening.value = null;
    }
  };

  return { opening, error, open };
};
