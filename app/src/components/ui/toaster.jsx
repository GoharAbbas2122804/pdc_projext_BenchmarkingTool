import { Toaster as SonnerToaster } from 'sonner';

export function Toaster({ className, theme = 'light', ...props }) {
  return (
    <SonnerToaster
      position="bottom-right"
      theme={theme}
      richColors
      closeButton
      toastOptions={{
        style: {
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-hairline)',
          color: 'var(--text-primary)',
        },
      }}
      className={className}
      {...props}
    />
  );
}
