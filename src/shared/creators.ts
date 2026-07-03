import { LIMITS } from './constants';
import type { CreatorProfile, TweetAnalysis, TweetData } from './types';
import { clamp } from './types';

/**
 * Agent 8 — Creator Discovery.
 * Builds per-creator profiles from analyses as the user browses. Expertise is
 * a blend of content quality (technical/educational/originality averages) and
 * consistency (how often we have seen strong content from them).
 */

function runningAvg(currentAvg: number, count: number, newValue: number): number {
  return (currentAvg * count + newValue) / (count + 1);
}

export function updateCreatorProfile(
  existing: CreatorProfile | undefined,
  tweet: TweetData,
  analysis: TweetAnalysis,
): CreatorProfile {
  const seen = existing?.tweetsSeen ?? 0;
  const topics = { ...(existing?.topics ?? {}) };
  const topicKey = analysis.topic.toLowerCase();
  if (topicKey) topics[topicKey] = (topics[topicKey] ?? 0) + 1;

  const avgOverall = runningAvg(existing?.avgOverall ?? 0, seen, analysis.scores.overall);
  const avgTechnical = runningAvg(existing?.avgTechnical ?? 0, seen, analysis.scores.technical);
  const avgEducational = runningAvg(
    existing?.avgEducational ?? 0,
    seen,
    analysis.scores.educational,
  );
  const avgOriginality = runningAvg(
    existing?.avgOriginality ?? 0,
    seen,
    analysis.scores.originality,
  );

  // Consistency factor: full weight once we've seen 5+ tweets from them.
  const consistency = Math.min(1, (seen + 1) / 5);
  const quality = avgTechnical * 0.35 + avgEducational * 0.3 + avgOriginality * 0.35;
  const expertiseScore = clamp(quality * (0.6 + 0.4 * consistency));

  return {
    handle: tweet.author.handle,
    name: tweet.author.name,
    verified: tweet.author.verified,
    tweetsSeen: seen + 1,
    avgOverall,
    avgTechnical,
    avgEducational,
    avgOriginality,
    topics,
    expertiseScore,
    lastSeen: Date.now(),
  };
}

/** Top creators by expertise, pruned to the storage cap. */
export function topCreators(
  creators: Record<string, CreatorProfile>,
  count = 20,
): CreatorProfile[] {
  return Object.values(creators)
    .filter((c) => c.tweetsSeen >= 1)
    .sort((a, b) => b.expertiseScore - a.expertiseScore)
    .slice(0, count);
}

/** Keep the creators map bounded; drop the stalest low scorers. */
export function pruneCreators(
  creators: Record<string, CreatorProfile>,
): Record<string, CreatorProfile> {
  const entries = Object.entries(creators);
  if (entries.length <= LIMITS.creators) return creators;
  entries.sort(
    (a, b) => b[1].expertiseScore + b[1].lastSeen / 1e13 - (a[1].expertiseScore + a[1].lastSeen / 1e13),
  );
  return Object.fromEntries(entries.slice(0, LIMITS.creators));
}
