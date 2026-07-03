import type { FeedbackAction } from './messages';
import type { PersonalizationData, ReplyStyle } from './types';

/**
 * Agent 9 — Personalization.
 * Learns entirely locally from explicit user actions (copying a reply,
 * saving a draft, dismissing an analysis). Nothing here ever leaves the
 * device, and everything remains editable from the options page.
 */

const AFFINITY_DELTAS: Record<FeedbackAction, number> = {
  posted: 2,
  copied: 1.5,
  saved: 1,
  'approved-sensitive': 0.5,
  dismissed: -1,
};

export function applyFeedback(
  data: PersonalizationData,
  feedback: { topic?: string; style?: ReplyStyle; action: FeedbackAction },
): PersonalizationData {
  const next: PersonalizationData = {
    ...data,
    topicAffinity: { ...data.topicAffinity },
    styleUsage: { ...data.styleUsage },
  };

  if (feedback.topic) {
    const key = feedback.topic.toLowerCase();
    const current = next.topicAffinity[key] ?? 0;
    next.topicAffinity[key] = Math.max(-5, Math.min(10, current + AFFINITY_DELTAS[feedback.action]));
  }

  if (
    feedback.style &&
    (feedback.action === 'copied' || feedback.action === 'saved' || feedback.action === 'posted')
  ) {
    next.styleUsage[feedback.style] = (next.styleUsage[feedback.style] ?? 0) + 1;
  }

  return next;
}

/** The user's demonstrated favorite reply style, falling back to their setting. */
export function preferredStyle(
  data: PersonalizationData,
  fallback: ReplyStyle,
): ReplyStyle {
  const entries = Object.entries(data.styleUsage) as [ReplyStyle, number][];
  if (entries.length === 0) return fallback;
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][1] > 0 ? entries[0][0] : fallback;
}

/** Topics with the strongest learned affinity, for prompts and the dashboard. */
export function topAffinityTopics(data: PersonalizationData, count = 5): string[] {
  return Object.entries(data.topicAffinity)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([k]) => k);
}
