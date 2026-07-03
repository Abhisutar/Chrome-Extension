import { STORAGE_KEYS } from './constants';
import type {
  AnalysisDigest,
  CreatorProfile,
  DailyStats,
  Draft,
  PersonalizationData,
  ReplyRecord,
  Settings,
} from './types';
import { DEFAULT_PERSONALIZATION, DEFAULT_SETTINGS, todayKey } from './types';

/**
 * Storage service — the only module that talks to chrome.storage directly.
 * All values live in chrome.storage.local; API keys are stored encrypted by
 * the background worker (see background/crypto.ts) and never leave it.
 */

async function get<T>(key: string, fallback: T): Promise<T> {
  const res = await chrome.storage.local.get(key);
  const value = res[key];
  return value === undefined ? fallback : (value as T);
}

async function set(key: string, value: unknown): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

// --- Settings ---------------------------------------------------------------

export async function getSettings(): Promise<Settings> {
  const stored = await get<Partial<Settings>>(STORAGE_KEYS.settings, {});
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await set(STORAGE_KEYS.settings, settings);
}

// --- Personalization ---------------------------------------------------------

export async function getPersonalization(): Promise<PersonalizationData> {
  const stored = await get<Partial<PersonalizationData>>(STORAGE_KEYS.personalization, {});
  return { ...DEFAULT_PERSONALIZATION, ...stored };
}

export async function savePersonalization(data: PersonalizationData): Promise<void> {
  await set(STORAGE_KEYS.personalization, data);
}

// --- Creators ----------------------------------------------------------------

export async function getCreators(): Promise<Record<string, CreatorProfile>> {
  return get<Record<string, CreatorProfile>>(STORAGE_KEYS.creators, {});
}

export async function saveCreators(creators: Record<string, CreatorProfile>): Promise<void> {
  await set(STORAGE_KEYS.creators, creators);
}

// --- Daily stats ---------------------------------------------------------------

export async function getTodayStats(): Promise<DailyStats> {
  const stored = await get<DailyStats | undefined>(STORAGE_KEYS.stats, undefined);
  const date = todayKey();
  if (!stored || stored.date !== date) {
    return { date, analyzed: 0, repliesGenerated: 0, requests: 0, estTokens: 0 };
  }
  return stored;
}

export async function saveTodayStats(stats: DailyStats): Promise<void> {
  await set(STORAGE_KEYS.stats, stats);
}

// --- Drafts / history / recent analyses -----------------------------------------

export async function getDrafts(): Promise<Draft[]> {
  return get<Draft[]>(STORAGE_KEYS.drafts, []);
}

export async function saveDrafts(drafts: Draft[]): Promise<void> {
  await set(STORAGE_KEYS.drafts, drafts);
}

export async function getReplyHistory(): Promise<ReplyRecord[]> {
  return get<ReplyRecord[]>(STORAGE_KEYS.replyHistory, []);
}

export async function saveReplyHistory(history: ReplyRecord[]): Promise<void> {
  await set(STORAGE_KEYS.replyHistory, history);
}

export async function getRecentAnalyses(): Promise<AnalysisDigest[]> {
  return get<AnalysisDigest[]>(STORAGE_KEYS.recentAnalyses, []);
}

export async function saveRecentAnalyses(list: AnalysisDigest[]): Promise<void> {
  await set(STORAGE_KEYS.recentAnalyses, list);
}

// --- Change subscription (used by React hooks) ----------------------------------

export function onStorageChanged(
  keys: string[],
  callback: (changes: Record<string, chrome.storage.StorageChange>) => void,
): () => void {
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    area: chrome.storage.AreaName,
  ) => {
    if (area !== 'local') return;
    const relevant = Object.fromEntries(
      Object.entries(changes).filter(([k]) => keys.includes(k)),
    );
    if (Object.keys(relevant).length > 0) callback(relevant);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
