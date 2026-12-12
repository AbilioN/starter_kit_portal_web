/**
 * A business's kind in the reader's language. Kinds are free text chosen
 * from suggestions (docs/29 §5.6): a known one is translated, anything else
 * is shown as the business wrote it.
 */
export const useKindLabel = () => {
  const { t, te } = useI18n();
  return (kind: string | null | undefined): string => {
    if (!kind) return '';
    if (te(`kinds.${kind}`)) return t(`kinds.${kind}`);
    const text = kind.replace(/_/g, ' ').trim();
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
};
