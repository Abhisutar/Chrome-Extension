import type { QuotedTweet, TweetData, TweetMedia, TweetMetrics } from '@/shared/types';
import { contentHash } from '@/shared/utils/hash';
import { queryFirst, WITHIN_TWEET } from './selectors';

/**
 * Agent 2 — Content Reader.
 * Turns a rendered tweet <article> into structured TweetData. Every field is
 * extracted defensively: a missing element degrades to an empty/undefined
 * value rather than throwing, so one UI change never kills the pipeline.
 */

/** Parse "1,234", "1.2K", "3.4M", "12 mil" style compact counts. */
export function parseCompactCount(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const text = raw.replace(/[,\s]/g, '').trim();
  const match = /^([\d.]+)([KkMmBb])?$/.exec(text);
  if (!match) return undefined;
  const base = parseFloat(match[1]);
  if (!Number.isFinite(base)) return undefined;
  const mult =
    match[2]?.toLowerCase() === 'k'
      ? 1e3
      : match[2]?.toLowerCase() === 'm'
        ? 1e6
        : match[2]?.toLowerCase() === 'b'
          ? 1e9
          : 1;
  return Math.round(base * mult);
}

function extractText(article: Element): string {
  const el = queryFirst(article, WITHIN_TWEET.text);
  return el?.textContent?.trim() ?? '';
}

function extractLang(article: Element): string | undefined {
  const el = queryFirst(article, WITHIN_TWEET.text);
  return el?.getAttribute('lang') ?? undefined;
}

function extractAuthor(article: Element): { name: string; handle: string; verified: boolean } {
  const nameBlock = queryFirst(article, WITHIN_TWEET.userName);
  let name = '';
  let handle = '';

  if (nameBlock) {
    // The user-name block contains the display name and an @handle link.
    const handleLink = [...nameBlock.querySelectorAll('a[href^="/"]')].find((a) =>
      a.textContent?.trim().startsWith('@'),
    );
    handle = handleLink?.textContent?.trim().replace(/^@/, '') ?? '';
    const spans = [...nameBlock.querySelectorAll('span')]
      .map((s) => s.textContent?.trim() ?? '')
      .filter((t) => t && !t.startsWith('@') && t !== '·');
    name = spans[0] ?? '';
  }

  // Fallback: derive handle from the status permalink (/<handle>/status/<id>).
  if (!handle) {
    const permalink = article.querySelector('a[href*="/status/"]');
    const m = /^\/([A-Za-z0-9_]+)\/status\//.exec(permalink?.getAttribute('href') ?? '');
    if (m) handle = m[1];
  }

  const verified = queryFirst(article, WITHIN_TWEET.verifiedIcon) !== null;
  return { name: name || handle, handle, verified };
}

function extractPermalink(article: Element): { id: string; url?: string; timestamp?: string } {
  // The tweet timestamp is wrapped in the permalink anchor.
  const time = queryFirst(article, WITHIN_TWEET.time);
  const timestamp = time?.getAttribute('datetime') ?? undefined;
  const anchor = time?.closest('a[href*="/status/"]') ?? article.querySelector('a[href*="/status/"]');
  const href = anchor?.getAttribute('href') ?? '';
  const m = /\/status\/(\d+)/.exec(href);
  if (m) {
    return { id: m[1], url: `https://x.com${href.split('?')[0]}`, timestamp };
  }
  return { id: '', timestamp };
}

function extractMetrics(article: Element): TweetMetrics {
  const metrics: TweetMetrics = {};
  const read = (candidates: readonly string[]): number | undefined => {
    const btn = queryFirst(article, candidates);
    if (!btn) return undefined;
    // Prefer the aria-label ("123 Replies. Reply") — it holds the exact count.
    const aria = btn.getAttribute('aria-label') ?? btn.closest('[aria-label]')?.getAttribute('aria-label');
    const ariaNum = /([\d,.]+[KkMmBb]?)/.exec(aria ?? '');
    const fromAria = parseCompactCount(ariaNum?.[1]);
    if (fromAria !== undefined) return fromAria;
    return parseCompactCount(btn.textContent);
  };

  metrics.replies = read(WITHIN_TWEET.replyButton);
  metrics.reposts = read(WITHIN_TWEET.repostButton);
  metrics.likes = read(WITHIN_TWEET.likeButton);

  const views = queryFirst(article, WITHIN_TWEET.viewsLink);
  if (views) {
    const m = /([\d,.]+[KkMmBb]?)/.exec(views.getAttribute('aria-label') ?? views.textContent ?? '');
    metrics.views = parseCompactCount(m?.[1]);
  }
  return metrics;
}

function extractMedia(article: Element): TweetMedia[] {
  const media: TweetMedia[] = [];
  for (const photo of article.querySelectorAll('[data-testid="tweetPhoto"] img')) {
    media.push({ type: 'photo', alt: photo.getAttribute('alt') ?? undefined });
  }
  if (queryFirst(article, WITHIN_TWEET.video)) media.push({ type: 'video' });
  return media;
}

function extractQuoted(article: Element, mainText: string): QuotedTweet | undefined {
  // A quoted tweet is a nested role="link" card containing its own tweetText.
  for (const el of article.querySelectorAll('div[role="link"] [data-testid="tweetText"]')) {
    const text = el.textContent?.trim() ?? '';
    if (text && text !== mainText) {
      const card = el.closest('div[role="link"]');
      const handleEl = [...(card?.querySelectorAll('span') ?? [])].find((s) =>
        s.textContent?.trim().startsWith('@'),
      );
      return { text, handle: handleEl?.textContent?.trim().replace(/^@/, '') };
    }
  }
  return undefined;
}

function extractEntities(text: string): { hashtags: string[]; mentions: string[]; links: string[] } {
  const hashtags = [...text.matchAll(/#(\w+)/g)].map((m) => m[1]);
  const mentions = [...text.matchAll(/@(\w+)/g)].map((m) => m[1]);
  const links = [...text.matchAll(/https?:\/\/\S+/g)].map((m) => m[0]);
  return { hashtags, mentions, links };
}

function detectAd(article: Element): boolean {
  const context = queryFirst(article, WITHIN_TWEET.socialContext)?.textContent ?? '';
  if (/^(Ad|Promoted)$/i.test(context.trim())) return true;
  // Fallback: a bare "Ad" span in the header area.
  return [...article.querySelectorAll('span')].some((s) => s.textContent?.trim() === 'Ad');
}

function detectReply(article: Element): boolean {
  return [...article.querySelectorAll('span')].some((s) =>
    /^Replying to\b/i.test(s.textContent?.trim() ?? ''),
  );
}

/**
 * Extract structured data from a tweet article element.
 * Returns null when the element does not contain enough signal to be useful
 * (e.g. media-only placeholder rows or not-yet-hydrated articles).
 */
export function readTweet(article: Element): TweetData | null {
  const text = extractText(article);
  const author = extractAuthor(article);
  if (!text || !author.handle) return null;

  const { id, url, timestamp } = extractPermalink(article);
  const { hashtags, mentions, links } = extractEntities(text);
  const hash = contentHash(`${author.handle}|${text}`);

  return {
    id: id || hash,
    url,
    text,
    lang: extractLang(article),
    author,
    timestamp,
    hashtags,
    mentions,
    links,
    media: extractMedia(article),
    metrics: extractMetrics(article),
    quoted: extractQuoted(article, text),
    isReply: detectReply(article),
    isAd: detectAd(article),
    contentHash: hash,
  };
}
