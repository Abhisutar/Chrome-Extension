import { sendToBackground } from '@/shared/messages';
import type { ReplyStyle, Settings, TweetAnalysis, TweetData } from '@/shared/types';
import { DEFAULT_SETTINGS } from '@/shared/types';

/**
 * Minimal external store for the injected panel (consumed via
 * useSyncExternalStore). Redux/Zustand would be overkill for one panel and
 * would grow the content-script bundle.
 */

export type ItemStatus = 'pending' | 'analyzing' | 'done' | 'error';

export interface TweetItem {
  tweet: TweetData;
  status: ItemStatus;
  analysis?: TweetAnalysis;
  error?: string;
  /** User explicitly approved viewing suggestions on a sensitive tweet. */
  sensitiveApproved: boolean;
  /** Extra replies fetched on demand, newest first. */
  extraReplies: TweetAnalysis['replySuggestions'];
  addedAt: number;
}

export interface PanelState {
  open: boolean;
  settings: Settings;
  items: TweetItem[];
  analyzedToday: number;
  /** Number of AI requests currently in flight — drives the activity bar. */
  pendingCalls: number;
  /** The configured provider has no API key saved. */
  apiKeyMissing: boolean;
  toast?: string;
}

const MAX_ITEMS = 30;

let state: PanelState = {
  open: false,
  settings: DEFAULT_SETTINGS,
  items: [],
  analyzedToday: 0,
  pendingCalls: 0,
  apiKeyMissing: false,
};

const listeners = new Set<() => void>();
const elements = new Map<string, Element>(); // contentHash -> live article element

// --- Helpers for driving X's own reply composer ------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForElement(selectors: string[], timeoutMs: number): Promise<HTMLElement | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const sel of selectors) {
      const el = document.querySelector<HTMLElement>(sel);
      if (el) return el;
    }
    await sleep(100);
  }
  return null;
}

function composerHasText(editor: HTMLElement, text: string): boolean {
  return (editor.textContent ?? '').includes(text.slice(0, Math.min(20, text.length)));
}

/**
 * Insert text into X's contenteditable composer. execCommand('insertText')
 * fires the input events X's editor listens for; a synthetic paste event is
 * the fallback. Returns false if neither visibly landed the text.
 */
async function insertIntoComposer(editor: HTMLElement, text: string): Promise<boolean> {
  editor.focus();
  document.execCommand('insertText', false, text);
  await sleep(150);
  if (composerHasText(editor, text)) return true;

  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  editor.dispatchEvent(
    new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
  );
  await sleep(150);
  return composerHasText(editor, text);
}

async function copyFallback(text: string, reason: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    panelStore.showToast(`${reason} — reply copied, press Ctrl+V in the reply box`);
  } catch {
    panelStore.showToast(reason);
  }
}

function emit() {
  for (const l of listeners) l();
}

function setState(partial: Partial<PanelState>) {
  state = { ...state, ...partial };
  emit();
}

function updateItem(hash: string, patch: Partial<TweetItem>) {
  setState({
    items: state.items.map((it) => (it.tweet.contentHash === hash ? { ...it, ...patch } : it)),
  });
}

export const panelStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot(): PanelState {
    return state;
  },

  setSettings(settings: Settings) {
    setState({ settings });
  },

  setApiKeyMissing(apiKeyMissing: boolean) {
    setState({ apiKeyMissing });
  },

  toggleOpen(open?: boolean) {
    setState({ open: open ?? !state.open });
  },

  showToast(toast: string) {
    setState({ toast });
    setTimeout(() => {
      if (state.toast === toast) setState({ toast: undefined });
    }, 2500);
  },

  addTweet(tweet: TweetData, element: Element) {
    if (state.items.some((it) => it.tweet.contentHash === tweet.contentHash)) return;
    elements.set(tweet.contentHash, element);
    const item: TweetItem = {
      tweet,
      status: 'pending',
      sensitiveApproved: false,
      extraReplies: [],
      addedAt: Date.now(),
    };
    const items = [item, ...state.items].slice(0, MAX_ITEMS);
    // Drop element refs for evicted items so DOM nodes can be collected.
    const kept = new Set(items.map((it) => it.tweet.contentHash));
    for (const key of elements.keys()) if (!kept.has(key)) elements.delete(key);
    setState({ items });
  },

  clearItems() {
    elements.clear();
    setState({ items: [] });
  },

  async analyze(hash: string, force = false) {
    const item = state.items.find((it) => it.tweet.contentHash === hash);
    if (!item || item.status === 'analyzing') return;
    updateItem(hash, { status: 'analyzing', error: undefined });
    setState({ pendingCalls: state.pendingCalls + 1 });
    try {
      const res = await sendToBackground({ type: 'ANALYZE_TWEET', tweet: item.tweet, force });
      if (res.ok) {
        updateItem(hash, { status: 'done', analysis: res.data, extraReplies: [] });
        setState({ analyzedToday: state.analyzedToday + 1 });
      } else {
        updateItem(hash, { status: 'error', error: res.error });
        panelStore.showToast(`Analysis failed: ${res.error}`);
      }
    } finally {
      setState({ pendingCalls: Math.max(0, state.pendingCalls - 1) });
    }
  },

  /** Analyze every visible tweet that has not been analyzed yet. */
  analyzeAllPending() {
    const pending = state.items.filter((it) => it.status === 'pending' || it.status === 'error');
    if (pending.length === 0) {
      panelStore.showToast('Nothing to analyze — scroll to load more tweets');
      return;
    }
    for (const it of pending) void panelStore.analyze(it.tweet.contentHash);
  },

  async generateReplies(hash: string, styles: ReplyStyle[]) {
    const item = state.items.find((it) => it.tweet.contentHash === hash);
    if (!item) return;
    setState({ pendingCalls: state.pendingCalls + 1 });
    try {
      const res = await sendToBackground({ type: 'GENERATE_REPLIES', tweet: item.tweet, styles });
      if (res.ok) {
        updateItem(hash, { extraReplies: [...res.data, ...item.extraReplies] });
      } else {
        panelStore.showToast(`Reply generation failed: ${res.error}`);
      }
    } finally {
      setState({ pendingCalls: Math.max(0, state.pendingCalls - 1) });
    }
  },

  approveSensitive(hash: string) {
    updateItem(hash, { sensitiveApproved: true });
    const item = state.items.find((it) => it.tweet.contentHash === hash);
    void sendToBackground({
      type: 'RECORD_FEEDBACK',
      feedback: {
        tweetId: item?.tweet.id ?? hash,
        topic: item?.analysis?.topic,
        action: 'approved-sensitive',
      },
    });
  },

  dismiss(hash: string) {
    const item = state.items.find((it) => it.tweet.contentHash === hash);
    elements.delete(hash);
    setState({ items: state.items.filter((it) => it.tweet.contentHash !== hash) });
    if (item?.analysis) {
      void sendToBackground({
        type: 'RECORD_FEEDBACK',
        feedback: { tweetId: item.tweet.id, topic: item.analysis.topic, action: 'dismissed' },
      });
    }
  },

  async copyReply(hash: string, text: string, style: ReplyStyle) {
    const item = state.items.find((it) => it.tweet.contentHash === hash);
    if (!item) return;
    try {
      await navigator.clipboard.writeText(text);
      panelStore.showToast('Reply copied to clipboard');
    } catch {
      panelStore.showToast('Could not access the clipboard');
      return;
    }
    void sendToBackground({
      type: 'RECORD_REPLY_USED',
      record: { tweetId: item.tweet.id, author: item.tweet.author.handle, text, style },
    });
    void sendToBackground({
      type: 'RECORD_FEEDBACK',
      feedback: { tweetId: item.tweet.id, topic: item.analysis?.topic, style, action: 'copied' },
    });
  },

  async saveDraft(hash: string, text: string, style: ReplyStyle) {
    const item = state.items.find((it) => it.tweet.contentHash === hash);
    if (!item) return;
    const res = await sendToBackground({
      type: 'SAVE_DRAFT',
      draft: {
        tweetId: item.tweet.id,
        tweetUrl: item.tweet.url,
        author: item.tweet.author.handle,
        text,
        style,
      },
    });
    panelStore.showToast(res.ok ? 'Draft saved' : res.error);
    if (res.ok) {
      void sendToBackground({
        type: 'RECORD_FEEDBACK',
        feedback: { tweetId: item.tweet.id, topic: item.analysis?.topic, style, action: 'saved' },
      });
    }
  },

  /**
   * User-approved action: scroll to the tweet and open X's own reply box.
   * We never post anything — the user pastes and sends themselves.
   */
  openReplyOnPage(hash: string) {
    const el = elements.get(hash);
    if (!el || !el.isConnected) {
      panelStore.showToast('Tweet is no longer on the page — scroll to it and try again');
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const replyBtn = el.querySelector<HTMLElement>('[data-testid="reply"]');
    replyBtn?.click();
  },

  /**
   * Post the reply the user selected. The user's click on a specific
   * suggestion is the approval; from there we drive X's own composer:
   * open the reply dialog, insert the text, and press X's Post button.
   * Every step degrades gracefully (clipboard fallback / manual post).
   */
  async replyWithText(hash: string, text: string, style: ReplyStyle): Promise<void> {
    const item = state.items.find((it) => it.tweet.contentHash === hash);
    const el = elements.get(hash);
    if (!item || !el || !el.isConnected) {
      panelStore.showToast('Tweet is no longer on the page — scroll to it and try again');
      return;
    }

    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const replyBtn = el.querySelector<HTMLElement>('[data-testid="reply"]');
    if (!replyBtn) {
      await copyFallback(text, 'Could not find the reply button');
      return;
    }
    replyBtn.click();

    const editor = await waitForElement(
      ['div[role="dialog"] [data-testid="tweetTextarea_0"]', '[data-testid="tweetTextarea_0"]'],
      5000,
    );
    if (!editor) {
      await copyFallback(text, 'Reply box did not open');
      return;
    }

    if (!(await insertIntoComposer(editor, text))) {
      await copyFallback(text, 'Could not fill the reply box');
      return;
    }

    // Wait for X's Post button to become enabled, then send.
    let postBtn: HTMLElement | null = null;
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const candidate =
        document.querySelector<HTMLElement>('div[role="dialog"] [data-testid="tweetButton"]') ??
        document.querySelector<HTMLElement>('[data-testid="tweetButton"]');
      const disabled =
        candidate?.getAttribute('aria-disabled') === 'true' ||
        (candidate instanceof HTMLButtonElement && candidate.disabled);
      if (candidate && !disabled) {
        postBtn = candidate;
        break;
      }
      await sleep(100);
    }
    if (!postBtn) {
      panelStore.showToast('Reply is filled in — click Post in the dialog to send it');
      return;
    }
    postBtn.click();
    panelStore.showToast('Reply posted ✅');

    void sendToBackground({
      type: 'RECORD_REPLY_USED',
      record: { tweetId: item.tweet.id, author: item.tweet.author.handle, text, style },
    });
    void sendToBackground({
      type: 'RECORD_FEEDBACK',
      feedback: { tweetId: item.tweet.id, topic: item.analysis?.topic, style, action: 'posted' },
    });
  },
};
