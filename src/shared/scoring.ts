import type {
  PersonalizationData,
  ScoreCard,
  Settings,
  TweetAnalysis,
  TweetData,
  TweetMetrics,
} from './types';
import { clamp } from './types';

/**
 * Agent 4 — Feed Ranking.
 * The AI provides raw dimension scores; this module derives the overall score,
 * blends in observable engagement signals, and applies the user's local
 * personalization so ranking reflects *their* interests, not a global average.
 */

const OVERALL_WEIGHTS: Record<Exclude<keyof ScoreCard, 'overall'>, number> = {
  technical: 0.2,
  educational: 0.2,
  business: 0.1,
  originality: 0.2,
  discussion: 0.1,
  virality: 0.1,
  engagement: 0.1,
};

/** Prior for virality/engagement from visible metrics (log scale). */
export function engagementPrior(metrics: TweetMetrics): number {
  const weighted =
    (metrics.likes ?? 0) + (metrics.reposts ?? 0) * 3 + (metrics.replies ?? 0) * 2;
  if (weighted <= 0) return 0;
  // ~0 at 0, ~50 at ~300 interactions, ~100 at ~100k interactions
  return clamp(Math.log10(weighted + 1) * 20);
}

export function computeOverall(scores: ScoreCard): number {
  let total = 0;
  for (const [key, weight] of Object.entries(OVERALL_WEIGHTS)) {
    total += clamp(scores[key as keyof ScoreCard]) * weight;
  }
  return clamp(total);
}

/**
 * Adjust an analysis with local knowledge:
 *  - boost topics the user cares about (settings.interests + learned affinity)
 *  - bury ignored/blocked topics and blocked creators
 *  - fold observable engagement into the virality dimension
 */
export function personalizeAnalysis(
  analysis: TweetAnalysis,
  tweet: TweetData,
  settings: Settings,
  personalization: PersonalizationData,
): TweetAnalysis {
  const scores = { ...analysis.scores };
  scores.engagement = Math.max(scores.engagement, engagementPrior(tweet.metrics));
  scores.overall = computeOverall(scores);

  const topicLower = analysis.topic.toLowerCase();
  const haystack = `${topicLower} ${analysis.category.toLowerCase()} ${tweet.text.toLowerCase()}`;

  let boost = 0;
  for (const interest of settings.interests) {
    if (interest && haystack.includes(interest.toLowerCase())) boost += 5;
  }
  const affinity = personalization.topicAffinity[topicLower] ?? 0;
  boost += Math.min(10, affinity * 2);

  let action = analysis.recommendedAction;
  const blockedTopic =
    settings.ignoredTopics.some((t) => t && haystack.includes(t.toLowerCase())) ||
    personalization.blockedTopics.some((t) => t && haystack.includes(t.toLowerCase()));
  const blockedCreator = personalization.blockedCreators.includes(tweet.author.handle);

  if (blockedTopic || blockedCreator) {
    scores.overall = clamp(scores.overall - 50);
    action = 'skip';
  } else {
    scores.overall = clamp(scores.overall + Math.min(15, boost));
  }

  // Spam always sinks and never earns a recommendation.
  if (analysis.spamLikelihood >= 70) {
    scores.overall = Math.min(scores.overall, 20);
    action = 'skip';
  }

  return { ...analysis, scores, recommendedAction: action };
}

/** Sort analyzed tweets for display: best first, spam last. */
export function rankAnalyses(analyses: TweetAnalysis[]): TweetAnalysis[] {
  return [...analyses].sort((a, b) => b.scores.overall - a.scores.overall);
}
