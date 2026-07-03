import { STORAGE_KEYS } from '@/shared/constants';
import { sendToBackground } from '@/shared/messages';
import type { Settings } from '@/shared/types';
import { createLogger } from '@/shared/utils/logger';
import { PageObserver } from './agents/pageObserver';
import { mountPanel } from './panel/mount';
import { panelStore } from './panel/store';

const log = createLogger('content');

/**
 * Content-script entry point. Wires Agent 1 (Page Observer) and Agent 2
 * (Content Reader, invoked by the observer) to the panel store, and keeps
 * settings in sync. All AI work happens in the background worker.
 */

async function init(): Promise<void> {
  if (!/(^|\.)x\.com$|(^|\.)twitter\.com$/.test(location.hostname)) return;

  // Load settings (with defaults if the background is still waking up).
  const res = await sendToBackground({ type: 'GET_SETTINGS' });
  if (res.ok) panelStore.setSettings(res.data);

  // Surface a warning in the panel when the configured provider has no key.
  const refreshKeyStatus = async () => {
    const status = await sendToBackground({ type: 'GET_API_KEY_STATUS' });
    if (status.ok) {
      const provider = panelStore.getSnapshot().settings.provider;
      panelStore.setApiKeyMissing(!status.data[provider]);
    }
  };
  await refreshKeyStatus();

  // Stay in sync when the user changes settings or keys in the options page.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[STORAGE_KEYS.settings]) {
      const next = changes[STORAGE_KEYS.settings].newValue as Partial<Settings> | undefined;
      if (next) panelStore.setSettings({ ...panelStore.getSnapshot().settings, ...next });
    }
    if (changes[STORAGE_KEYS.settings] || changes[STORAGE_KEYS.apiKeys]) {
      void refreshKeyStatus();
    }
  });

  mountPanel();

  const observer = new PageObserver({
    onTweetVisible: (tweet, element) => {
      panelStore.addTweet(tweet, element);
      if (panelStore.getSnapshot().settings.autoAnalyze) {
        void panelStore.analyze(tweet.contentHash);
      }
    },
    onNavigate: () => {
      // New page context — keep analyses but let the same tweets re-register.
      observer.resetSeen();
    },
  });
  observer.start();
  log.info('X AI Copilot active.');
}

void init();
