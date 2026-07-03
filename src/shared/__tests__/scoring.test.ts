import { describe, expect, it } from 'vitest';
import { computeOverall, engagementPrior, personalizeAnalysis } from '@/shared/scoring';
import type { ScoreCard, TweetAnalysis, TweetData } from '@/shared/types';
import { DEFAULT_PERSONALIZATION, DEFAULT_SETTINGS } from '@/shared/types';

function makeScores(value: number): ScoreCard {
  return {
    technical: value,
    educational: value,
    business: value,
    originality: value,
    discussion: value,
    virality: value,
    engagement: value,
    overall: 0,
  };
}

function makeTweet(overrides: Partial<TweetData> = {}): TweetData {
  return {
    id: '1',
    text: 'A deep dive into transformer attention mechanisms and KV-cache optimization.',
    author: { name: 'Ada', handle: 'ada', verified: false },
    hashtags: [],
    mentions: [],
    links: [],
    media: [],
    metrics: {},
    isReply: false,
    isAd: false,
    contentHash: 'abc',
    ...overrides,
  };
}

function makeAnalysis(overrides: Partial<TweetAnalysis> = {}): TweetAnalysis {
  return {
    tweetId: '1',
    contentHash: 'abc',
    topic: 'machine learning',
    category: 'ai',
    intent: 'teach',
    summary: 'Explains attention.',
    sentiment: 'neutral',
    scores: makeScores(70),
    relevance: { ai: 90, programming: 80, startup: 10, marketing: 5, openSource: 40 },
    spamLikelihood: 5,
    isPromotional: false,
    isSensitive: false,
    sensitiveCategories: [],
    sensitiveConfidence: 0,
    recommendedAction: 'reply',
    replySuggestions: [],
    reasoning: '',
    confidence: 80,
    model: 'test',
    analyzedAt: 0,
    ...overrides,
  };
}

describe('computeOverall', () => {
  it('is bounded 0-100 and monotonic in inputs', () => {
    expect(computeOverall(makeScores(0))).toBe(0);
    expect(computeOverall(makeScores(100))).toBe(100);
    expect(computeOverall(makeScores(80))).toBeGreaterThan(computeOverall(makeScores(40)));
  });
});

describe('engagementPrior', () => {
  it('returns 0 for no engagement and grows with metrics', () => {
    expect(engagementPrior({})).toBe(0);
    const small = engagementPrior({ likes: 10 });
    const large = engagementPrior({ likes: 50_000, reposts: 5_000 });
    expect(small).toBeGreaterThan(0);
    expect(large).toBeGreaterThan(small);
    expect(large).toBeLessThanOrEqual(100);
  });
});

describe('personalizeAnalysis', () => {
  it('boosts tweets matching user interests', () => {
    const settings = { ...DEFAULT_SETTINGS, interests: ['machine learning'] };
    const boosted = personalizeAnalysis(
      makeAnalysis(),
      makeTweet(),
      settings,
      DEFAULT_PERSONALIZATION,
    );
    const neutral = personalizeAnalysis(
      makeAnalysis(),
      makeTweet(),
      { ...DEFAULT_SETTINGS, interests: [] },
      DEFAULT_PERSONALIZATION,
    );
    expect(boosted.scores.overall).toBeGreaterThan(neutral.scores.overall);
  });

  it('buries blocked topics and forces skip', () => {
    const settings = { ...DEFAULT_SETTINGS, ignoredTopics: ['machine learning'] };
    const result = personalizeAnalysis(
      makeAnalysis(),
      makeTweet(),
      settings,
      DEFAULT_PERSONALIZATION,
    );
    expect(result.recommendedAction).toBe('skip');
    expect(result.scores.overall).toBeLessThan(40);
  });

  it('sinks likely spam regardless of other scores', () => {
    const result = personalizeAnalysis(
      makeAnalysis({ spamLikelihood: 90 }),
      makeTweet(),
      DEFAULT_SETTINGS,
      DEFAULT_PERSONALIZATION,
    );
    expect(result.recommendedAction).toBe('skip');
    expect(result.scores.overall).toBeLessThanOrEqual(20);
  });
});
