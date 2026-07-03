import { useEffect } from 'react';
import type { Theme } from '@/shared/types';

/** Applies the `dark` class to <html> according to the theme setting. */
export function useTheme(theme: Theme): void {
  useEffect(() => {
    const dark =
      theme === 'dark' ||
      (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
  }, [theme]);
}
