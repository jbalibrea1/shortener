import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

const RESET_AFTER_MS = 2000;

/** Copies text to the clipboard with a toast, exposing a short-lived `copied` flag for the UI. */
export function useCopyToClipboard() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = useCallback(async (text: string, successMessage = 'Enlace copiado') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API is unavailable on insecure origins or when permission is denied.
      toast.error('No se ha podido copiar. Cópialo manualmente.');
      return;
    }
    toast.success(successMessage);
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), RESET_AFTER_MS);
  }, []);

  return { copied, copy };
}
