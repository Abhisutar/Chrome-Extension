/**
 * Semantic selectors for X's DOM, each with fallbacks.
 * X's class names are generated and unstable, but its data-testid attributes
 * and ARIA structure have been stable for years — we lean on those first and
 * fall back to structural/ARIA selectors if a testid disappears.
 */

export const TWEET_SELECTORS = [
  'article[data-testid="tweet"]',
  'article[role="article"]',
] as const;

/** Combined selector usable in querySelectorAll / matches / closest. */
export const TWEET_SELECTOR = TWEET_SELECTORS.join(', ');

export const WITHIN_TWEET = {
  text: ['[data-testid="tweetText"]', 'div[lang]'],
  userName: ['[data-testid="User-Name"]'],
  time: ['time[datetime]'],
  verifiedIcon: ['[data-testid="icon-verified"]', 'svg[aria-label="Verified account"]'],
  photo: ['[data-testid="tweetPhoto"]'],
  video: ['[data-testid="videoPlayer"]', 'video'],
  quoted: ['div[role="link"] [data-testid="tweetText"]'],
  socialContext: ['[data-testid="socialContext"]'],
  replyButton: ['[data-testid="reply"]'],
  repostButton: ['[data-testid="retweet"]'],
  likeButton: ['[data-testid="like"]', '[data-testid="unlike"]'],
  viewsLink: ['a[href$="/analytics"]'],
} as const;

/** First element matching any of the candidate selectors, scoped to root. */
export function queryFirst(root: Element, candidates: readonly string[]): Element | null {
  for (const sel of candidates) {
    const el = root.querySelector(sel);
    if (el) return el;
  }
  return null;
}

export function queryAllFirst(root: Element, candidates: readonly string[]): Element[] {
  for (const sel of candidates) {
    const els = root.querySelectorAll(sel);
    if (els.length > 0) return [...els];
  }
  return [];
}
