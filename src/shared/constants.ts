/** chrome.storage.local keys — single source of truth. */
export const STORAGE_KEYS = {
  settings: 'settings',
  personalization: 'personalization',
  creators: 'creators',
  stats: 'stats',
  drafts: 'drafts',
  replyHistory: 'replyHistory',
  recentAnalyses: 'recentAnalyses',
  analysisCache: 'analysisCache',
  deviceSecret: 'deviceSecret',
  apiKeys: 'apiKeys',
} as const;

export const LIMITS = {
  cacheEntries: 500,
  recentAnalyses: 100,
  drafts: 100,
  replyHistory: 200,
  creators: 300,
  /** Minimum ms between AI requests (simple client-side rate limit). */
  minRequestIntervalMs: 1200,
  /** Tweets shorter than this are not worth an AI call. */
  minTweetChars: 20,
} as const;

export const PANEL_HOST_ID = 'x-ai-copilot-host';
