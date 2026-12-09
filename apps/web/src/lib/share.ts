export interface ShareResult {
  outcome: 'shared' | 'copied' | 'fallback' | 'aborted';
  message: string;
}

/**
 * Shares a URL via native Web Share API when available, falling back to Clipboard API.
 */
export async function shareOrCopyUrl(
  title: string,
  text: string,
  url: string,
): Promise<ShareResult> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return { outcome: 'shared', message: 'Paylaşıldı' };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { outcome: 'aborted', message: '' };
      }
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(url);
      return { outcome: 'copied', message: 'Bağlantı kopyalandı' };
    } catch {
      // Fallback below
    }
  }

  return { outcome: 'fallback', message: `Bağlantı: ${url}` };
}
