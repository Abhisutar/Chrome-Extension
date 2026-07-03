import type { PersonalizationData, ReplyStyle, Settings, TweetData } from '@/shared/types';
import { topAffinityTopics } from '@/shared/personalization';

/**
 * Prompt construction for Agent 3 (understanding), Agent 4 (scoring inputs),
 * Agent 5 (replies), Agent 6 (sensitivity) and Agent 7 (repost reasoning).
 * A single analysis call covers 3/4/6/7 to keep cost and latency low;
 * reply generation is a separate on-demand call.
 */

export const ANALYSIS_SYSTEM_PROMPT = `You are the analysis engine of a browser copilot that helps a user read X (Twitter).
You receive one tweet and must return ONLY a JSON object — no markdown fences, no prose — with exactly this shape:

{
  "topic": "short main topic, 1-4 words",
  "category": "one of: technology, ai, programming, startup, business, marketing, open-source, science, news, politics, entertainment, sports, personal, finance, health, other",
  "intent": "one of: inform, teach, promote, ask, entertain, opine, announce, rant, sell",
  "summary": "one-sentence neutral summary",
  "sentiment": "positive | negative | neutral | mixed",
  "scores": {
    "technical": 0-100, "educational": 0-100, "business": 0-100,
    "originality": 0-100, "discussion": 0-100, "virality": 0-100, "engagement": 0-100
  },
  "relevance": { "ai": 0-100, "programming": 0-100, "startup": 0-100, "marketing": 0-100, "openSource": 0-100 },
  "spamLikelihood": 0-100,
  "isPromotional": true|false,
  "isSensitive": true|false,
  "sensitiveCategories": ["politics"|"religion"|"war"|"violence"|"hate speech"|"health"|"finance"|"legal"],
  "sensitiveConfidence": 0-100,
  "recommendedAction": "reply" | "repost" | "like" | "skip",
  "repostReason": "if recommendedAction is repost: one sentence explaining why it is worth amplifying, else empty string",
  "replySuggestions": [
    { "style": "<style name>", "text": "reply text" },
    { "style": "<style name>", "text": "reply text" },
    { "style": "<style name>", "text": "reply text" }
  ],
  "reasoning": "2-3 sentences explaining your scores and recommendation",
  "confidence": 0-100
}

Scoring guidance:
- technical: depth of engineering/scientific substance. educational: how much a reader learns.
- originality: novel insight vs recycled takes. discussion: how much genuine conversation it invites.
- Recommend "repost" only for original, credible, useful content. Recommend "skip" for spam, bait, or low value.
- Be strict about spam: engagement bait, follow-for-follow, crypto shilling, thread-bro filler.

Reply rules (critical):
- Sound like a thoughtful human peer, never an AI. No "Great post!", no generic praise, no clichés, no hashtags, no emojis unless the style is humorous.
- Add new information, a concrete example, or a sharp question that continues the discussion.
- Stay under the length limit given by the user message.
- The "text" field must contain the actual reply message — a complete sentence someone could post. NEVER output the style name, a placeholder, or an empty string as the text.`;

export function buildAnalysisUserPrompt(
  tweet: TweetData,
  settings: Settings,
  personalization: PersonalizationData,
): string {
  const learned = topAffinityTopics(personalization);
  const lines = [
    `TWEET by @${tweet.author.handle} (${tweet.author.name}${tweet.author.verified ? ', verified' : ''}):`,
    `"""${tweet.text}"""`,
  ];
  if (tweet.quoted) lines.push(`QUOTED TWEET${tweet.quoted.handle ? ` by @${tweet.quoted.handle}` : ''}: """${tweet.quoted.text}"""`);
  if (tweet.hashtags.length) lines.push(`Hashtags: ${tweet.hashtags.join(', ')}`);
  if (tweet.media.length) lines.push(`Media: ${tweet.media.map((m) => m.type).join(', ')}`);
  const m = tweet.metrics;
  const metricBits = [
    m.replies !== undefined ? `${m.replies} replies` : '',
    m.reposts !== undefined ? `${m.reposts} reposts` : '',
    m.likes !== undefined ? `${m.likes} likes` : '',
    m.views !== undefined ? `${m.views} views` : '',
  ].filter(Boolean);
  if (metricBits.length) lines.push(`Visible engagement: ${metricBits.join(', ')}`);
  if (tweet.isReply) lines.push('This tweet is itself a reply in a conversation.');
  if (tweet.isAd) lines.push('This tweet is a promoted ad.');

  lines.push(
    '',
    `USER CONTEXT (use to judge relevance and to write replies in their voice):`,
    `- Interests: ${settings.interests.join(', ') || 'not specified'}`,
    learned.length ? `- Topics they engage with most: ${learned.join(', ')}` : '',
    `- Preferred reply style: ${settings.preferredStyle}`,
    personalization.phrases.length
      ? `- Phrases they naturally use: ${personalization.phrases.slice(0, 5).join(' | ')}`
      : '',
    `- Max reply length: ${settings.maxReplyLength} characters`,
    '',
    `For replySuggestions, produce exactly 3 options: one "${settings.preferredStyle}", one "thought-provoking", one "minimal".`,
    'Return ONLY the JSON object.',
  );
  return lines.filter((l) => l !== '').join('\n');
}

export const REPLIES_SYSTEM_PROMPT = `You write reply options for a user browsing X (Twitter).
Return ONLY a JSON object: { "replies": [ { "style": "<style>", "text": "<reply>" }, ... ] } — one entry per requested style, no markdown fences.

Example of the required shape (write your own content about the given tweet, do not copy this):
{ "replies": [ { "style": "technical", "text": "Curious why you went with SSE over WebSockets here — in my tests reconnection handling was the deciding factor. Did you hit that too?" } ] }

Rules for every reply:
- The "text" value is the full reply message itself — a complete sentence someone could post. NEVER put the style name, a label, or a placeholder in "text".
- Sound like a smart human peer. Never generic praise, never "Great post!", never clichés, no hashtags.
- Add value: new information, a concrete example, a nuanced counterpoint, or a thoughtful question.
- Match the requested style precisely (e.g. "contrarian" pushes back respectfully with a reason; "beginner-friendly" avoids jargon; "minimal" is one short punchy sentence).
- Respect the character limit given in the user message.`;

export function buildRepliesUserPrompt(
  tweet: TweetData,
  styles: ReplyStyle[],
  settings: Settings,
  personalization: PersonalizationData,
): string {
  return [
    `TWEET by @${tweet.author.handle}: """${tweet.text}"""`,
    tweet.quoted ? `QUOTED: """${tweet.quoted.text}"""` : '',
    '',
    `Write one reply for each of these styles: ${styles.join(', ')}.`,
    `Max ${settings.maxReplyLength} characters each.`,
    `The user's interests: ${settings.interests.join(', ')}.`,
    personalization.phrases.length
      ? `Phrases in the user's voice you may draw on: ${personalization.phrases.slice(0, 5).join(' | ')}`
      : '',
    'Return ONLY the JSON object.',
  ]
    .filter(Boolean)
    .join('\n');
}
