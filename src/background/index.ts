import { STORAGE_KEYS } from '@/shared/constants';
import { createLogger } from '@/shared/utils/logger';
import { registerRouter } from './router';

const log = createLogger('background');

/**
 * Background service worker entry point.
 * Owns all AI requests and API keys; content scripts only exchange
 * validated messages with it (see router.ts).
 */

registerRouter();

// Open the dashboard as a side panel (persists while browsing, unlike a
// popup, which Chrome force-closes the moment the page regains focus).
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((e) => log.warn('sidePanel behavior:', e));

/**
 * Ollama rejects browser requests whose Origin it doesn't recognise, and
 * extension fetches always carry "Origin: chrome-extension://…" — yielding an
 * empty 403. Stripping the Origin header on localhost requests makes the
 * request look like any local client (curl, a native app), which Ollama
 * allows. Scoped to localhost only; cloud providers are untouched.
 */
const STRIP_ORIGIN_RULE_ID = 1;

function allowLocalOllama(): void {
  void chrome.declarativeNetRequest
    .updateSessionRules({
      removeRuleIds: [STRIP_ORIGIN_RULE_ID],
      addRules: [
        {
          id: STRIP_ORIGIN_RULE_ID,
          priority: 1,
          action: {
            type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
            requestHeaders: [
              {
                header: 'origin',
                operation: 'remove' as chrome.declarativeNetRequest.HeaderOperation,
              },
            ],
          },
          condition: {
            requestDomains: ['localhost', '127.0.0.1'],
            resourceTypes: [
              'xmlhttprequest' as chrome.declarativeNetRequest.ResourceType,
            ],
          },
        },
      ],
    })
    .catch((e) => log.warn('Could not register Ollama origin rule:', e));
}

allowLocalOllama();

chrome.runtime.onInstalled.addListener((details) => {
  log.info(`Installed/updated (${details.reason}).`);
  // Daily cache hygiene alarm.
  chrome.alarms.create('daily-cleanup', { periodInMinutes: 60 * 24 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== 'daily-cleanup') return;
  void (async () => {
    // Drop cached analyses older than 7 days to keep storage lean.
    const res = await chrome.storage.local.get(STORAGE_KEYS.analysisCache);
    const cache = (res[STORAGE_KEYS.analysisCache] ?? {}) as Record<string, { usedAt: number }>;
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const kept = Object.fromEntries(Object.entries(cache).filter(([, v]) => v.usedAt > cutoff));
    await chrome.storage.local.set({ [STORAGE_KEYS.analysisCache]: kept });
    log.info(`Cache cleanup: kept ${Object.keys(kept).length} of ${Object.keys(cache).length}.`);
  })();
});
