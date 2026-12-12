import { ApiError } from '~/infrastructure/http/request';

/**
 * A refusal in the person's language. Codes the portal knows (docs/29 §3.1,
 * §4.2, docs/28 §15.6) have their own sentence; anything else shows what
 * the server said, which the CRM already writes in the person's language.
 */
export const useErrorText = () => {
  const { t, te } = useI18n();

  return (error: unknown): string => {
    if (error instanceof ApiError) {
      if (error.code && te(`errors.${error.code}`)) return t(`errors.${error.code}`);
      if (error.isNetwork) return t('errors.network');
      if (error.status >= 500) return t('errors.server');
      if (error.status === 404) return t('errors.not_found');
      return error.message || t('errors.generic');
    }
    return t('errors.generic');
  };
};
