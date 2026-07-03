import { useCallback, useEffect, useState } from 'react';
import { STORAGE_KEYS } from '@/shared/constants';
import { getSettings, onStorageChanged, saveSettings } from '@/shared/storage';
import type { Settings } from '@/shared/types';
import { DEFAULT_SETTINGS } from '@/shared/types';

/**
 * Settings hook for popup/options. Reads from chrome.storage.local, stays in
 * sync with changes made in any other extension context, and exposes a
 * partial updater that persists immediately.
 */
export function useSettings(): {
  settings: Settings;
  loaded: boolean;
  update: (patch: Partial<Settings>) => void;
} {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    void getSettings().then((s) => {
      if (mounted) {
        setSettings(s);
        setLoaded(true);
      }
    });
    const unsubscribe = onStorageChanged([STORAGE_KEYS.settings], () => {
      void getSettings().then((s) => {
        if (mounted) setSettings(s);
      });
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);

  return { settings, loaded, update };
}
