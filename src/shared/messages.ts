import type {
  DashboardData,
  Draft,
  Provider,
  ReplyRecord,
  ReplyStyle,
  Settings,
  TweetAnalysis,
  TweetData,
} from './types';

/**
 * Typed message protocol between extension contexts.
 * Every message that reaches the background router is validated at runtime
 * before it is dispatched — never trust a message shape blindly.
 */

export type FeedbackAction = 'copied' | 'posted' | 'dismissed' | 'saved' | 'approved-sensitive';

export type BgRequest =
  | { type: 'ANALYZE_TWEET'; tweet: TweetData; force?: boolean }
  | { type: 'GENERATE_REPLIES'; tweet: TweetData; styles: ReplyStyle[] }
  | { type: 'GET_SETTINGS' }
  | { type: 'GET_DASHBOARD' }
  | { type: 'SAVE_DRAFT'; draft: Omit<Draft, 'id' | 'createdAt'> }
  | { type: 'DELETE_DRAFT'; id: string }
  | { type: 'RECORD_REPLY_USED'; record: Omit<ReplyRecord, 'id' | 'usedAt'> }
  | {
      type: 'RECORD_FEEDBACK';
      feedback: { tweetId: string; topic?: string; style?: ReplyStyle; action: FeedbackAction };
    }
  | { type: 'SET_API_KEY'; provider: Provider; key: string }
  | { type: 'GET_API_KEY_STATUS' }
  | { type: 'TEST_PROVIDER' }
  | { type: 'OPEN_OPTIONS' };

export type BgOk<T> = { ok: true; data: T };
export type BgErr = { ok: false; error: string };
export type BgResponse<T = unknown> = BgOk<T> | BgErr;

/** Response payload types keyed by request type, for callers that want them. */
export interface ResponseMap {
  ANALYZE_TWEET: TweetAnalysis;
  GENERATE_REPLIES: TweetAnalysis['replySuggestions'];
  GET_SETTINGS: Settings;
  GET_DASHBOARD: DashboardData;
  SAVE_DRAFT: Draft;
  DELETE_DRAFT: null;
  RECORD_REPLY_USED: null;
  RECORD_FEEDBACK: null;
  SET_API_KEY: null;
  GET_API_KEY_STATUS: Record<Provider, boolean>;
  TEST_PROVIDER: string;
  OPEN_OPTIONS: null;
}

const REQUEST_TYPES = new Set<BgRequest['type']>([
  'ANALYZE_TWEET',
  'GENERATE_REPLIES',
  'GET_SETTINGS',
  'GET_DASHBOARD',
  'SAVE_DRAFT',
  'DELETE_DRAFT',
  'RECORD_REPLY_USED',
  'RECORD_FEEDBACK',
  'SET_API_KEY',
  'GET_API_KEY_STATUS',
  'TEST_PROVIDER',
  'OPEN_OPTIONS',
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function isTweetData(v: unknown): v is TweetData {
  if (!isRecord(v)) return false;
  return (
    typeof v.id === 'string' &&
    typeof v.text === 'string' &&
    typeof v.contentHash === 'string' &&
    isRecord(v.author) &&
    typeof (v.author as Record<string, unknown>).handle === 'string'
  );
}

/** Runtime validation of anything claiming to be a BgRequest. */
export function validateRequest(msg: unknown): msg is BgRequest {
  if (!isRecord(msg) || typeof msg.type !== 'string') return false;
  if (!REQUEST_TYPES.has(msg.type as BgRequest['type'])) return false;

  switch (msg.type as BgRequest['type']) {
    case 'ANALYZE_TWEET':
      return isTweetData(msg.tweet);
    case 'GENERATE_REPLIES':
      return isTweetData(msg.tweet) && Array.isArray(msg.styles);
    case 'SAVE_DRAFT':
      return isRecord(msg.draft) && typeof (msg.draft as Record<string, unknown>).text === 'string';
    case 'DELETE_DRAFT':
      return typeof msg.id === 'string';
    case 'RECORD_REPLY_USED':
      return isRecord(msg.record);
    case 'RECORD_FEEDBACK':
      return isRecord(msg.feedback) && typeof (msg.feedback as Record<string, unknown>).action === 'string';
    case 'SET_API_KEY':
      return typeof msg.provider === 'string' && typeof msg.key === 'string';
    default:
      return true; // parameterless requests
  }
}

/**
 * Typed helper for content/popup/options → background messaging.
 * Never throws; connection errors are surfaced as `{ ok: false }`.
 */
export async function sendToBackground<K extends BgRequest['type']>(
  req: Extract<BgRequest, { type: K }>,
): Promise<BgResponse<ResponseMap[K]>> {
  try {
    const res = (await chrome.runtime.sendMessage(req)) as BgResponse<ResponseMap[K]> | undefined;
    if (!res || typeof res.ok !== 'boolean') {
      return { ok: false, error: 'No response from background service worker.' };
    }
    return res;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
