export interface Toast {
  text: string;
  color: 'success' | 'error' | 'info';
  id: number;
}

/** One message at the bottom of the screen; the default layout shows it. */
export const useToast = () => {
  const toast = useState<Toast | null>('toast', () => null);
  const show = (text: string, color: Toast['color']) => {
    toast.value = { text, color, id: Date.now() };
  };
  return {
    toast,
    success: (text: string) => show(text, 'success'),
    error: (text: string) => show(text, 'error'),
    info: (text: string) => show(text, 'info'),
  };
};
