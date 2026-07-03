import { LIMITS, STORAGE_KEYS } from './constants';
import type { TweetAnalysis } from './types';

/**
 * Analysis cache — LRU persisted to chrome.storage.local, fronted by an
 * in-memory map inside the background worker. Keyed by contentHash + model,
 * so an edited tweet or a model switch triggers a fresh analysis while
 * scrolling past the same tweet twice never re-bills the user.
 */

interface CacheEntry {
  analysis: TweetAnalysis;
  usedAt: number;
}

type CacheShape = Record<string, CacheEntry>;

const memory = new Map<string, CacheEntry>();
let loaded = false;

function cacheKey(contentHash: string, model: string): string {
  return `${contentHash}::${model}`;
}

async function load(): Promise<void> {
  if (loaded) return;
  const res = await chrome.storage.local.get(STORAGE_KEYS.analysisCache);
  const stored = (res[STORAGE_KEYS.analysisCache] ?? {}) as CacheShape;
  for (const [k, v] of Object.entries(stored)) memory.set(k, v);
  loaded = true;
}

async function persist(): Promise<void> {
  // Evict least-recently-used entries beyond the cap before persisting.
  if (memory.size > LIMITS.cacheEntries) {
    const sorted = [...memory.entries()].sort((a, b) => b[1].usedAt - a[1].usedAt);
    memory.clear();
    for (const [k, v] of sorted.slice(0, LIMITS.cacheEntries)) memory.set(k, v);
  }
  await chrome.storage.local.set({
    [STORAGE_KEYS.analysisCache]: Object.fromEntries(memory),
  });
}

export async function getCachedAnalysis(
  contentHash: string,
  model: string,
): Promise<TweetAnalysis | undefined> {
  await load();
  const entry = memory.get(cacheKey(contentHash, model));
  if (!entry) return undefined;
  entry.usedAt = Date.now();
  return entry.analysis;
}

export async function putCachedAnalysis(analysis: TweetAnalysis): Promise<void> {
  await load();
  memory.set(cacheKey(analysis.contentHash, analysis.model), {
    analysis,
    usedAt: Date.now(),
  });
  await persist();
}
