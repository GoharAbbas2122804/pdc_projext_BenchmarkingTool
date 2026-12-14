import { useCallback } from 'react';
import { toast as sonnerToast } from 'sonner';

export function useToast() {
  const toast = useCallback((titleOrOptions = {}, maybeOptions = {}) => {
    if (typeof titleOrOptions === 'string') {
      return sonnerToast(titleOrOptions, maybeOptions);
    }
    const { title, description, action, ...props } = titleOrOptions || {};
    return sonnerToast(title, {
      description,
      action,
      ...props,
    });
  }, []);
  return { toast };
}
