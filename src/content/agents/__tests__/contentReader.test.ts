// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseCompactCount, readTweet } from '@/content/agents/contentReader';

function tweetFixture({
  text = 'TypeScript 6.0 beta is out — the new inference engine is 3x faster. #typescript',
  handle = 'devkat',
  name = 'Dev Kat',
  verified = true,
  likes = '1.2K',
} = {}): Element {
  const article = document.createElement('article');
  article.setAttribute('data-testid', 'tweet');
  article.setAttribute('role', 'article');
  article.innerHTML = `
    <div data-testid="User-Name">
      <span>${name}</span>
      ${verified ? '<svg data-testid="icon-verified"></svg>' : ''}
      <a href="/${handle}"><span>@${handle}</span></a>
    </div>
    <a href="/${handle}/status/1234567890"><time datetime="2026-07-01T10:00:00.000Z">1h</time></a>
    <div data-testid="tweetText" lang="en">${text}</div>
    <button data-testid="reply" aria-label="42 Replies. Reply"><span>42</span></button>
    <button data-testid="retweet" aria-label="311 reposts. Repost"><span>311</span></button>
    <button data-testid="like" aria-label="${likes} Likes. Like"><span>${likes}</span></button>
  `;
  document.body.appendChild(article);
  return article;
}

describe('parseCompactCount', () => {
  it('parses plain, comma and suffixed counts', () => {
    expect(parseCompactCount('42')).toBe(42);
    expect(parseCompactCount('1,234')).toBe(1234);
    expect(parseCompactCount('1.2K')).toBe(1200);
    expect(parseCompactCount('3.4M')).toBe(3_400_000);
    expect(parseCompactCount('nonsense')).toBeUndefined();
  });
});

describe('readTweet', () => {
  it('extracts author, text, id and metrics from a rendered tweet', () => {
    const tweet = readTweet(tweetFixture());
    expect(tweet).not.toBeNull();
    expect(tweet!.author.handle).toBe('devkat');
    expect(tweet!.author.name).toBe('Dev Kat');
    expect(tweet!.author.verified).toBe(true);
    expect(tweet!.id).toBe('1234567890');
    expect(tweet!.url).toBe('https://x.com/devkat/status/1234567890');
    expect(tweet!.timestamp).toBe('2026-07-01T10:00:00.000Z');
    expect(tweet!.text).toContain('TypeScript 6.0');
    expect(tweet!.hashtags).toContain('typescript');
    expect(tweet!.metrics.replies).toBe(42);
    expect(tweet!.metrics.reposts).toBe(311);
    expect(tweet!.metrics.likes).toBe(1200);
    expect(tweet!.contentHash.length).toBeGreaterThan(3);
  });

  it('returns null for articles without text or author', () => {
    const empty = document.createElement('article');
    empty.setAttribute('data-testid', 'tweet');
    expect(readTweet(empty)).toBeNull();
  });

  it('produces identical hashes for identical content (dedupe key)', () => {
    const a = readTweet(tweetFixture())!;
    const b = readTweet(tweetFixture())!;
    expect(a.contentHash).toBe(b.contentHash);
  });
});
