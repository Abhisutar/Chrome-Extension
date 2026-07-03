/**
 * Core domain types shared by every extension context
 * (content script, background service worker, popup, options).
 */

export type Provider = 'openai' | 'anthropic' | 'gemini' | 'ollama';

export type ReplyStyle =
  | 'technical'
  | 'professional'
  | 'friendly'
  | 'educational'
  | 'contrarian'
  | 'thought-provoking'
  | 'beginner-friendly'
  | 'expert-level'
  | 'humorous'
  | 'minimal';

export const ALL_REPLY_STYLES: ReplyStyle[] = [
  'technical',
  'professional',
  'friendly',
  'educational',
  'contrarian',
  'thought-provoking',
  'beginner-friendly',
  'expert-level',
  'humorous',
  'minimal',
];

export type RecommendedAction = 'reply' | 'repost' | 'like' | 'skip';
export type Sentiment = 'positive' | 'negative' | 'neutral' | 'mixed';
export type Theme = 'light' | 'dark' | 'system';

// ---------------------------------------------------------------------------
// Tweet extraction (Agent 2 — Content Reader)
// ---------------------------------------------------------------------------

export interface TweetAuthor {
  name: string;
  handle: string; // without the leading @
  verified: boolean;
}

export interface TweetMetrics {
  replies?: number;
  reposts?: number;
  likes?: number;
  views?: number;
  bookmarks?: number;
}

export interface TweetMedia {
  type: 'photo' | 'video' | 'gif' | 'unknown';
  alt?: string;
}

export interface QuotedTweet {
  text: string;
  handle?: string;
}

export interface TweetData {
  /** Status id when derivable from the permalink, otherwise a synthetic hash id. */
  id: string;
  url?: string;
  text: string;
  lang?: string;
  author: TweetAuthor;
  /** ISO timestamp from the <time> element when present. */
  timestamp?: string;
  hashtags: string[];
  mentions: string[];
  links: string[];
  media: TweetMedia[];
  metrics: TweetMetrics;
  quoted?: QuotedTweet;
  isReply: boolean;
  isAd: boolean;
  /** Stable hash of author+text used for caching and dedupe. */
  contentHash: string;
}

// ---------------------------------------------------------------------------
// AI understanding & ranking (Agents 3 + 4 + 6 + 7)
// ---------------------------------------------------------------------------

export interface ScoreCard {
  technical: number;
  educational: number;
  business: number;
  originality: number;
  discussion: number;
  virality: number;
  engagement: number;
  overall: number;
}

export interface RelevanceCard {
  ai: number;
  programming: number;
  startup: number;
  marketing: number;
  openSource: number;
}

export interface ReplySuggestion {
  style: ReplyStyle;
  text: string;
}

export interface TweetAnalysis {
  tweetId: string;
  contentHash: string;
  topic: string;
  category: string;
  intent: string;
  summary: string;
  sentiment: Sentiment;
  scores: ScoreCard;
  relevance: RelevanceCard;
  spamLikelihood: number; // 0-100
  isPromotional: boolean;
  isSensitive: boolean;
  sensitiveCategories: string[];
  sensitiveConfidence: number; // 0-100
  recommendedAction: RecommendedAction;
  repostReason?: string;
  replySuggestions: ReplySuggestion[];
  reasoning: string;
  confidence: number; // 0-100
  model: string;
  analyzedAt: number;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export interface Settings {
  provider: Provider;
  model: string;
  /** Base URL for local models (Ollama). */
  ollamaBaseUrl: string;
  temperature: number;
  preferredStyle: ReplyStyle;
  maxReplyLength: number;
  interests: string[];
  ignoredTopics: string[];
  dailyAnalysisLimit: number;
  sensitiveThreshold: number; // 0-100, confidence above which the warning gate engages
  autoAnalyze: boolean;
  theme: Theme;
}

export const DEFAULT_SETTINGS: Settings = {
  provider: 'anthropic',
  model: 'claude-haiku-4-5-20251001',
  ollamaBaseUrl: 'http://localhost:11434',
  temperature: 0.7,
  preferredStyle: 'professional',
  maxReplyLength: 240,
  interests: ['AI', 'LLMs', 'programming', 'startups', 'open source'],
  ignoredTopics: [],
  dailyAnalysisLimit: 200,
  sensitiveThreshold: 60,
  autoAnalyze: false,
  theme: 'system',
};

export const DEFAULT_MODELS: Record<Provider, string[]> = {
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
  anthropic: ['claude-haiku-4-5-20251001', 'claude-sonnet-5', 'claude-opus-4-8'],
  gemini: ['gemini-2.0-flash', 'gemini-2.5-pro'],
  ollama: ['llama3.1', 'qwen2.5', 'mistral'],
};

// ---------------------------------------------------------------------------
// Personalization (Agent 9), creators (Agent 8), dashboard data
// ---------------------------------------------------------------------------

export interface PersonalizationData {
  /** topic -> affinity weight, grown from what the user engages with. */
  topicAffinity: Record<string, number>;
  /** style -> number of times a suggestion in that style was used. */
  styleUsage: Record<string, number>;
  favoriteCreators: string[];
  blockedCreators: string[];
  blockedTopics: string[];
  /** Phrases the user likes to use; fed into the reply prompt. */
  phrases: string[];
}

export const DEFAULT_PERSONALIZATION: PersonalizationData = {
  topicAffinity: {},
  styleUsage: {},
  favoriteCreators: [],
  blockedCreators: [],
  blockedTopics: [],
  phrases: [],
};

export interface CreatorProfile {
  handle: string;
  name: string;
  verified: boolean;
  tweetsSeen: number;
  avgOverall: number;
  avgTechnical: number;
  avgEducational: number;
  avgOriginality: number;
  /** topic -> occurrences */
  topics: Record<string, number>;
  expertiseScore: number; // 0-100
  lastSeen: number;
}

export interface DailyStats {
  date: string; // YYYY-MM-DD
  analyzed: number;
  repliesGenerated: number;
  requests: number;
  estTokens: number;
}

export interface Draft {
  id: string;
  tweetId: string;
  tweetUrl?: string;
  author: string;
  text: string;
  style: ReplyStyle | 'custom';
  createdAt: number;
}

export interface ReplyRecord {
  id: string;
  tweetId: string;
  author: string;
  text: string;
  style: string;
  usedAt: number;
}

/** Compact summary kept for the popup "recommended posts" list. */
export interface AnalysisDigest {
  tweetId: string;
  url?: string;
  author: string;
  handle: string;
  summary: string;
  topic: string;
  overall: number;
  action: RecommendedAction;
  at: number;
}

export interface DashboardData {
  stats: DailyStats;
  creators: CreatorProfile[];
  recent: AnalysisDigest[];
  drafts: Draft[];
  replyHistory: ReplyRecord[];
  apiKeyStatus: Record<Provider, boolean>;
}

export function clamp(n: unknown, min = 0, max = 100): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return Math.min(max, Math.max(min, Math.round(v)));
}

export function todayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}
