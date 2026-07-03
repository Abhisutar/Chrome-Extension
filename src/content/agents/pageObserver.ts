import type { TweetData } from '@/shared/types';
import { LIMITS } from '@/shared/constants';
import { debounce } from '@/shared/utils/debounce';
import { createLogger } from '@/shared/utils/logger';
import { readTweet } from './contentReader';
import { TWEET_SELECTOR } from './selectors';

const log = createLogger('observer');

/**
 * Agent 1 — Page Observer.
 *
 * - MutationObserver watches the timeline for newly attached tweet articles
 *   (X renders infinite scroll by adding/removing article nodes).
 * - IntersectionObserver defers extraction until a tweet is actually ≥40%
 *   visible, so off-screen content costs nothing.
 * - A WeakSet of processed elements plus a Set of seen content hashes
 *   prevents duplicate processing (X recycles DOM nodes while scrolling).
 * - SPA navigation (pushState) is detected by polling location.href — the
 *   isolated world cannot see the page's History API calls directly.
 */

export interface PageObserverEvents {
  onTweetVisible: (tweet: TweetData, element: Element) => void;
  onNavigate: (url: string) => void;
}

export class PageObserver {
  private mutationObserver?: MutationObserver;
  private intersectionObserver?: IntersectionObserver;
  private navTimer?: ReturnType<typeof setInterval>;
  private observedElements = new WeakSet<Element>();
  private seenHashes = new Set<string>();
  private lastUrl = location.href;

  constructor(private events: PageObserverEvents) {}

  start(): void {
    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          this.intersectionObserver?.unobserve(entry.target);
          this.processVisibleTweet(entry.target);
        }
      },
      { threshold: 0.4 },
    );

    const scan = debounce(() => this.scanForTweets(), 250);
    this.mutationObserver = new MutationObserver((mutations) => {
      // Only rescan when element nodes were actually added.
      const hasNewElements = mutations.some((m) =>
        [...m.addedNodes].some((n) => n.nodeType === Node.ELEMENT_NODE),
      );
      if (hasNewElements) scan();
    });
    this.mutationObserver.observe(document.body, { childList: true, subtree: true });

    // SPA navigation detection.
    this.navTimer = setInterval(() => {
      if (location.href !== this.lastUrl) {
        this.lastUrl = location.href;
        log.debug('navigated to', this.lastUrl);
        this.events.onNavigate(this.lastUrl);
        this.scanForTweets();
      }
    }, 500);

    this.scanForTweets();
    log.debug('started');
  }

  stop(): void {
    this.mutationObserver?.disconnect();
    this.intersectionObserver?.disconnect();
    if (this.navTimer !== undefined) clearInterval(this.navTimer);
  }

  /** Forget seen hashes (e.g. after navigation) so revisits re-surface tweets. */
  resetSeen(): void {
    this.seenHashes.clear();
  }

  private scanForTweets(): void {
    for (const article of document.querySelectorAll(TWEET_SELECTOR)) {
      if (this.observedElements.has(article)) continue;
      this.observedElements.add(article);
      this.intersectionObserver?.observe(article);
    }
  }

  private processVisibleTweet(element: Element): void {
    const tweet = readTweet(element);
    if (!tweet) return;
    if (tweet.text.length < LIMITS.minTweetChars) return;
    if (this.seenHashes.has(tweet.contentHash)) return;
    this.seenHashes.add(tweet.contentHash);
    // Bound memory: the set only grows while the tab lives.
    if (this.seenHashes.size > 2000) {
      this.seenHashes = new Set([...this.seenHashes].slice(-1000));
    }
    this.events.onTweetVisible(tweet, element);
  }
}
