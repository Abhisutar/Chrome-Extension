import { useCallback, useEffect, useState } from 'react';
import { STORAGE_KEYS } from '@/shared/constants';
import { sendToBackground } from '@/shared/messages';
import { onStorageChanged } from '@/shared/storage';
import type { DashboardData } from '@/shared/types';

/** Loads the dashboard payload for the popup, with a manual refresh. */
export function useDashboard(): {
  data: DashboardData | null;
  error: string | null;
  reload: () => void;
} {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    void sendToBackground({ type: 'GET_DASHBOARD' }).then((res) => {
      if (res.ok) {
        setData(res.data);
        setError(null);
      } else {
        setError(res.error);
      }
    });
  }, []);

  useEffect(() => {
    reload();
    // Live-update the side panel as the copilot analyzes tweets in the tab.
    return onStorageChanged(
      [
        STORAGE_KEYS.stats,
        STORAGE_KEYS.recentAnalyses,
        STORAGE_KEYS.creators,
        STORAGE_KEYS.drafts,
        STORAGE_KEYS.replyHistory,
      ],
      reload,
    );
  }, [reload]);

  return { data, error, reload };
}
