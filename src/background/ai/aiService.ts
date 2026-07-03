import { getCachedAnalysis, putCachedAnalysis } from '@/shared/cache';
import { LIMITS } from '@/shared/constants';
import { pruneCreators, updateCreatorProfile } from '@/shared/creators';
import { personalizeAnalysis } from '@/shared/scoring';
import { scanSensitiveTopics } from '@/shared/sensitive';
import * as store from '@/shared/storage';
import type {
  AnalysisDigest,
  RecommendedAction,
  ReplyStyle,
  ReplySuggestion,
  Sentiment,
  TweetAnalysis,
  TweetData,
} from '@/shared/types';
import { ALL_REPLY_STYLES, clamp } from '@/shared/types';
import { createLogger } from '@/shared/utils/logger';
import { getApiKey } from '../crypto';
import {
  ANALYSIS_SYSTEM_PROMPT,
  buildAnalysisUserPrompt,
  buildRepliesUserPrompt,
  REPLIES_SYSTEM_PROMPT,
} from './prompts';
import { chat } from './providers';

const log = createLogger('ai');

/**
 * AI service — the orchestrator behind Agents 3–7.
 * Responsibilities: caching, request queueing/rate limiting, daily limits,
 * strict JSON parsing, merging the local sensitive scan, personalization,
 * and updating creator profiles + usage stats after each analysis.
 */

// --- Simple serial queue with a minimum interval between requests -----------

let queueTail: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queueTail.then(async () => {
    const wait = lastRequestAt + LIMITS.minRequestIntervalMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();
    return task();
  });
  queueTail = run.catch(() => undefined);
  return run;
}

/** Dedupe concurrent requests for the same tweet. */
const inFlight = new Map<string, Promise<TweetAnalysis>>();

// --- JSON extraction ----------------------------------------------------------

/** Pull the first balanced JSON object out of a model response. */
export function extractJson(text: string): Record<string, unknown> {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  if (start === -1) throw new Error('Model response contained no JSON object.');
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escape) {
      escape = false;
    } else if (ch === '\\' && inString) {
      escape = true;
    } else if (ch === '"') {
      inString = !inString;
    } else if (!inString) {
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          return JSON.parse(cleaned.slice(start, i + 1)) as Record<string, unknown>;
        }
      }
    }
  }
  throw new Error('Model response contained an unterminated JSON object.');
}

// --- Response normalisation -----------------------------------------------------

const SENTIMENTS: Sentiment[] = ['positive', 'negative', 'neutral', 'mixed'];
const ACTIONS: RecommendedAction[] = ['reply', 'repost', 'like', 'skip'];

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

/**
 * Normalise reply suggestions from model output. Small models frequently
 * misbehave here — echoing the style name as the text, returning bare string
 * arrays, or keying an object by style — so this accepts every reasonable
 * shape and rejects anything that is not a real, postable reply.
 */
export function normalizeReplies(raw: unknown, maxLength: number): ReplySuggestion[] {
  const out: ReplySuggestion[] = [];
  const seen = new Set<string>();

  const push = (styleRaw: unknown, textRaw: unknown) => {
    if (typeof textRaw !== 'string') return;
    const text = textRaw.trim().slice(0, maxLength);
    const lower = text.toLowerCase();
    // Junk filters: style-name echoes, placeholders, fragments, duplicates.
    if (text.length < 15) return;
    if (ALL_REPLY_STYLES.some((s) => lower === s || lower === `${s} reply`)) return;
    if (/^(reply|text|placeholder|your reply|<.*>)$/i.test(text)) return;
    if (seen.has(lower)) return;
    seen.add(lower);
    const style =
      typeof styleRaw === 'string' && ALL_REPLY_STYLES.includes(styleRaw as ReplyStyle)
        ? (styleRaw as ReplyStyle)
        : 'professional';
    out.push({ style, text });
  };

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') {
        push(undefined, item);
      } else if (typeof item === 'object' && item !== null) {
        const rec = item as Record<string, unknown>;
        push(rec.style, rec.text ?? rec.reply ?? rec.content ?? rec.message);
      }
    }
  } else if (typeof raw === 'object' && raw !== null) {
    // e.g. { "technical": "reply text", "minimal": "reply text" }
    for (const [key, value] of Object.entries(raw)) push(key, value);
  }
  return out;
}

function normalizeAnalysis(
  raw: Record<string, unknown>,
  tweet: TweetData,
  model: string,
  maxReplyLength: number,
): TweetAnalysis {
  const scoresRaw = (raw.scores ?? {}) as Record<string, unknown>;
  const relRaw = (raw.relevance ?? {}) as Record<string, unknown>;
  const sentiment = SENTIMENTS.includes(raw.sentiment as Sentiment)
    ? (raw.sentiment as Sentiment)
    : 'neutral';
  const action = ACTIONS.includes(raw.recommendedAction as RecommendedAction)
    ? (raw.recommendedAction as RecommendedAction)
    : 'skip';

  return {
    tweetId: tweet.id,
    contentHash: tweet.contentHash,
    topic: str(raw.topic, 'unknown'),
    category: str(raw.category, 'other'),
    intent: str(raw.intent, 'inform'),
    summary: str(raw.summary),
    sentiment,
    scores: {
      technical: clamp(scoresRaw.technical),
      educational: clamp(scoresRaw.educational),
      business: clamp(scoresRaw.business),
      originality: clamp(scoresRaw.originality),
      discussion: clamp(scoresRaw.discussion),
      virality: clamp(scoresRaw.virality),
      engagement: clamp(scoresRaw.engagement),
      overall: 0, // derived below by personalizeAnalysis/computeOverall
    },
    relevance: {
      ai: clamp(relRaw.ai),
      programming: clamp(relRaw.programming),
      startup: clamp(relRaw.startup),
      marketing: clamp(relRaw.marketing),
      openSource: clamp(relRaw.openSource),
    },
    spamLikelihood: clamp(raw.spamLikelihood),
    isPromotional: raw.isPromotional === true || tweet.isAd,
    isSensitive: raw.isSensitive === true,
    sensitiveCategories: Array.isArray(raw.sensitiveCategories)
      ? raw.sensitiveCategories.filter((c): c is string => typeof c === 'string')
      : [],
    sensitiveConfidence: clamp(raw.sensitiveConfidence),
    recommendedAction: action,
    repostReason: str(raw.repostReason) || undefined,
    replySuggestions: normalizeReplies(raw.replySuggestions, maxReplyLength),
    reasoning: str(raw.reasoning),
    confidence: clamp(raw.confidence, 0, 100),
    model,
    analyzedAt: Date.now(),
  };
}

// --- Bookkeeping -----------------------------------------------------------------

function estimateTokens(...texts: string[]): number {
  return Math.ceil(texts.reduce((n, t) => n + t.length, 0) / 4);
}

async function recordUsage(kind: 'analysis' | 'replies', estTokens: number): Promise<void> {
  const stats = await store.getTodayStats();
  stats.requests += 1;
  stats.estTokens += estTokens;
  if (kind === 'analysis') stats.analyzed += 1;
  else stats.repliesGenerated += 1;
  await store.saveTodayStats(stats);
}

async function recordDigest(tweet: TweetData, analysis: TweetAnalysis): Promise<void> {
  const digest: AnalysisDigest = {
    tweetId: tweet.id,
    url: tweet.url,
    author: tweet.author.name,
    handle: tweet.author.handle,
    summary: analysis.summary,
    topic: analysis.topic,
    overall: analysis.scores.overall,
    action: analysis.recommendedAction,
    at: analysis.analyzedAt,
  };
  const recent = await store.getRecentAnalyses();
  const next = [digest, ...recent.filter((d) => d.tweetId !== tweet.id)].slice(
    0,
    LIMITS.recentAnalyses,
  );
  await store.saveRecentAnalyses(next);
}

async function updateCreators(tweet: TweetData, analysis: TweetAnalysis): Promise<void> {
  if (!tweet.author.handle) return;
  const creators = await store.getCreators();
  creators[tweet.author.handle] = updateCreatorProfile(
    creators[tweet.author.handle],
    tweet,
    analysis,
  );
  await store.saveCreators(pruneCreators(creators));
}

// --- Public API --------------------------------------------------------------------

export async function analyzeTweet(tweet: TweetData, force = false): Promise<TweetAnalysis> {
  const settings = await store.getSettings();
  const personalization = await store.getPersonalization();

  // Never spend an AI call on blocked creators.
  if (personalization.blockedCreators.includes(tweet.author.handle)) {
    throw new Error(`@${tweet.author.handle} is on your blocked creators list.`);
  }

  if (!force) {
    const cached = await getCachedAnalysis(tweet.contentHash, settings.model);
    if (cached) {
      log.debug('cache hit', tweet.id);
      // Re-filter suggestions so entries cached before the junk filter
      // existed (e.g. style-name echoes) are cleaned up on read.
      cached.replySuggestions = normalizeReplies(cached.replySuggestions, settings.maxReplyLength);
      return personalizeAnalysis(cached, tweet, settings, personalization);
    }
  }

  const stats = await store.getTodayStats();
  if (stats.analyzed >= settings.dailyAnalysisLimit) {
    throw new Error(
      `Daily analysis limit reached (${settings.dailyAnalysisLimit}). Raise it in the options page.`,
    );
  }

  const existing = inFlight.get(tweet.contentHash);
  if (existing) return existing;

  const promise = enqueue(async () => {
    const apiKey = await getApiKey(settings.provider);
    const system = ANALYSIS_SYSTEM_PROMPT;
    const user = buildAnalysisUserPrompt(tweet, settings, personalization);

    const result = await chat(settings.provider, {
      system,
      user,
      model: settings.model,
      temperature: Math.min(settings.temperature, 0.4), // analysis wants consistency
      maxTokens: 1500,
      apiKey,
      baseUrl: settings.ollamaBaseUrl,
    });

    const raw = extractJson(result.text);
    let analysis = normalizeAnalysis(raw, tweet, settings.model, settings.maxReplyLength);

    // Merge the local heuristic scan — the more cautious verdict wins.
    const localScan = scanSensitiveTopics(`${tweet.text} ${tweet.quoted?.text ?? ''}`);
    analysis.sensitiveConfidence = Math.max(analysis.sensitiveConfidence, localScan.confidence);
    analysis.sensitiveCategories = [
      ...new Set([...analysis.sensitiveCategories, ...localScan.categories]),
    ];
    analysis.isSensitive =
      analysis.isSensitive || analysis.sensitiveConfidence >= settings.sensitiveThreshold;

    analysis = personalizeAnalysis(analysis, tweet, settings, personalization);

    await putCachedAnalysis(analysis);
    await recordUsage(
      'analysis',
      result.inputTokens && result.outputTokens
        ? result.inputTokens + result.outputTokens
        : estimateTokens(system, user, result.text),
    );
    await recordDigest(tweet, analysis);
    await updateCreators(tweet, analysis);

    return analysis;
  }).finally(() => inFlight.delete(tweet.contentHash));

  inFlight.set(tweet.contentHash, promise);
  return promise;
}

export async function generateReplies(
  tweet: TweetData,
  styles: ReplyStyle[],
): Promise<ReplySuggestion[]> {
  const settings = await store.getSettings();
  const personalization = await store.getPersonalization();
  const requested = styles.filter((s) => ALL_REPLY_STYLES.includes(s));
  if (requested.length === 0) requested.push(settings.preferredStyle);

  return enqueue(async () => {
    const apiKey = await getApiKey(settings.provider);
    const system = REPLIES_SYSTEM_PROMPT;
    const baseUser = buildRepliesUserPrompt(tweet, requested, settings, personalization);

    const attempt = async (extraInstruction = ''): Promise<ReplySuggestion[]> => {
      const user = baseUser + extraInstruction;
      const result = await chat(settings.provider, {
        system,
        user,
        model: settings.model,
        temperature: settings.temperature,
        maxTokens: 1000,
        apiKey,
        baseUrl: settings.ollamaBaseUrl,
      });
      await recordUsage(
        'replies',
        result.inputTokens && result.outputTokens
          ? result.inputTokens + result.outputTokens
          : estimateTokens(system, user, result.text),
      );
      try {
        const raw = extractJson(result.text);
        return normalizeReplies(raw.replies ?? raw.replySuggestions ?? raw, settings.maxReplyLength);
      } catch {
        return [];
      }
    };

    let replies = await attempt();
    // Small models often echo the style name as the text; one corrective
    // retry with an explicit reminder usually fixes it.
    if (replies.length === 0) {
      replies = await attempt(
        '\n\nIMPORTANT: your previous answer was invalid. The "text" field must contain the actual reply message — a complete sentence of at least 8 words that someone could post. Do NOT write the style name as the text.',
      );
    }
    if (replies.length === 0) {
      throw new Error(
        `The model (${settings.model}) did not produce usable replies. Small models often fail this — try a larger model in the options page.`,
      );
    }
    return replies;
  });
}

/** Cheap connectivity check used by the options page "Test" button. */
export async function testProvider(): Promise<string> {
  const settings = await store.getSettings();
  const apiKey = await getApiKey(settings.provider);
  // Note: some providers are configured for JSON-mode output, so ask for JSON.
  const result = await chat(settings.provider, {
    system: 'Reply with exactly this JSON object: {"status":"ok"}',
    user: 'ping',
    model: settings.model,
    temperature: 0,
    maxTokens: 10,
    apiKey,
    baseUrl: settings.ollamaBaseUrl,
  });
  return `Connected to ${settings.provider} (${settings.model}) — response: ${result.text.trim().slice(0, 40)}`;
}
