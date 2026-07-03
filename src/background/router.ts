import { LIMITS } from '@/shared/constants';
import type { BgRequest, BgResponse } from '@/shared/messages';
import { validateRequest } from '@/shared/messages';
import { applyFeedback } from '@/shared/personalization';
import { topCreators } from '@/shared/creators';
import * as store from '@/shared/storage';
import type { DashboardData, Draft, ReplyRecord } from '@/shared/types';
import { randomId } from '@/shared/utils/hash';
import { createLogger } from '@/shared/utils/logger';
import { apiKeyStatus, storeApiKey } from './crypto';
import { analyzeTweet, generateReplies, testProvider } from './ai/aiService';

const log = createLogger('router');

/**
 * Message router for the background service worker.
 * Every message is validated for origin (must come from this extension) and
 * shape (validateRequest) before being dispatched.
 */

async function dispatch(req: BgRequest): Promise<unknown> {
  switch (req.type) {
    case 'ANALYZE_TWEET':
      return analyzeTweet(req.tweet, req.force);

    case 'GENERATE_REPLIES':
      return generateReplies(req.tweet, req.styles);

    case 'GET_SETTINGS':
      return store.getSettings();

    case 'GET_DASHBOARD': {
      const [stats, creators, recent, drafts, replyHistory, keys] = await Promise.all([
        store.getTodayStats(),
        store.getCreators(),
        store.getRecentAnalyses(),
        store.getDrafts(),
        store.getReplyHistory(),
        apiKeyStatus(),
      ]);
      const dashboard: DashboardData = {
        stats,
        creators: topCreators(creators, 20),
        recent,
        drafts,
        replyHistory,
        apiKeyStatus: keys,
      };
      return dashboard;
    }

    case 'SAVE_DRAFT': {
      const draft: Draft = { ...req.draft, id: randomId(), createdAt: Date.now() };
      const drafts = await store.getDrafts();
      await store.saveDrafts([draft, ...drafts].slice(0, LIMITS.drafts));
      return draft;
    }

    case 'DELETE_DRAFT': {
      const drafts = await store.getDrafts();
      await store.saveDrafts(drafts.filter((d) => d.id !== req.id));
      return null;
    }

    case 'RECORD_REPLY_USED': {
      const record: ReplyRecord = { ...req.record, id: randomId(), usedAt: Date.now() };
      const history = await store.getReplyHistory();
      await store.saveReplyHistory([record, ...history].slice(0, LIMITS.replyHistory));
      return null;
    }

    case 'RECORD_FEEDBACK': {
      const personalization = await store.getPersonalization();
      await store.savePersonalization(applyFeedback(personalization, req.feedback));
      return null;
    }

    case 'SET_API_KEY':
      await storeApiKey(req.provider, req.key);
      return null;

    case 'GET_API_KEY_STATUS':
      return apiKeyStatus();

    case 'TEST_PROVIDER':
      return testProvider();

    case 'OPEN_OPTIONS':
      await chrome.runtime.openOptionsPage();
      return null;
  }
}

export function registerRouter(): void {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Only accept messages from our own extension (content scripts, popup, options).
    if (sender.id !== chrome.runtime.id) {
      sendResponse({ ok: false, error: 'Rejected: unknown sender.' } satisfies BgResponse);
      return false;
    }
    if (!validateRequest(message)) {
      sendResponse({ ok: false, error: 'Rejected: malformed request.' } satisfies BgResponse);
      return false;
    }

    dispatch(message)
      .then((data) => sendResponse({ ok: true, data } satisfies BgResponse))
      .catch((e: unknown) => {
        const error = e instanceof Error ? e.message : String(e);
        log.warn(`${message.type} failed:`, error);
        sendResponse({ ok: false, error } satisfies BgResponse);
      });

    return true; // keep the message channel open for the async response
  });
}
