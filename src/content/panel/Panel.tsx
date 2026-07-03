import { useMemo, useSyncExternalStore } from 'react';
import { sendToBackground } from '@/shared/messages';
import { panelStore } from './store';
import { TweetCard } from './components/TweetCard';

/**
 * The floating copilot panel injected into x.com (inside a shadow root).
 * Collapsed: a single floating button. Expanded: the tweet feed analysis list.
 */
export function Panel() {
  const state = useSyncExternalStore(panelStore.subscribe, panelStore.getSnapshot);

  const isDark = useMemo(() => {
    if (state.settings.theme === 'dark') return true;
    if (state.settings.theme === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }, [state.settings.theme]);

  const analyzedCount = state.items.filter((it) => it.status === 'done').length;
  const pendingCount = state.items.filter(
    (it) => it.status === 'pending' || it.status === 'error',
  ).length;

  return (
    <div className={isDark ? 'dark' : ''}>
      <div className="fixed bottom-5 right-5 z-[99999] font-sans" style={{ pointerEvents: 'auto' }}>
        {!state.open && (
          <button
            className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-500 text-xl shadow-panel transition-transform hover:scale-105"
            onClick={() => panelStore.toggleOpen(true)}
            title="Open X AI Copilot"
          >
            {state.pendingCalls > 0 ? (
              <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              '🤖'
            )}
            {state.items.some((it) => it.status === 'pending') && (
              <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-emerald-400" />
            )}
          </button>
        )}

        {state.open && (
          <div className="flex max-h-[75vh] w-[360px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-panel dark:border-slate-700 dark:bg-slate-900">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
              <div className="flex items-center gap-2">
                <span className="text-base">🤖</span>
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    X AI Copilot
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {state.items.length} visible · {analyzedCount} analyzed
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <label
                  className="flex cursor-pointer items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400"
                  title="Automatically analyze tweets as they become visible"
                >
                  <input
                    type="checkbox"
                    className="h-3 w-3 accent-brand-500"
                    checked={state.settings.autoAnalyze}
                    onChange={(e) => {
                      const settings = { ...state.settings, autoAnalyze: e.target.checked };
                      panelStore.setSettings(settings);
                      void chrome.storage.local.set({ settings });
                    }}
                  />
                  auto
                </label>
                <button
                  className="rounded px-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  onClick={() => panelStore.clearItems()}
                  title="Clear list"
                >
                  🗑
                </button>
                <button
                  className="rounded px-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  onClick={() => panelStore.toggleOpen(false)}
                  title="Minimize"
                >
                  —
                </button>
              </div>
            </div>

            {/* Live API activity bar */}
            {state.pendingCalls > 0 && (
              <div className="flex items-center gap-2 border-b border-brand-100 bg-brand-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800">
                <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
                <span className="text-[11px] font-medium text-brand-700 dark:text-brand-400">
                  Calling {state.settings.provider} · {state.settings.model} (
                  {state.pendingCalls} request{state.pendingCalls > 1 ? 's' : ''} in flight)…
                </span>
              </div>
            )}

            {/* Missing API key warning */}
            {state.apiKeyMissing && (
              <div className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                No API key saved for <b>{state.settings.provider}</b> — analysis will fail.{' '}
                <button
                  className="font-semibold underline"
                  onClick={() => void sendToBackground({ type: 'OPEN_OPTIONS' })}
                >
                  Open settings
                </button>
              </div>
            )}

            {/* Analyze-all action */}
            {pendingCount > 0 && (
              <div className="border-b border-slate-200 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800">
                <button
                  className="w-full rounded-lg bg-brand-500 py-1.5 text-xs font-semibold text-white hover:bg-brand-600"
                  onClick={() => panelStore.analyzeAllPending()}
                >
                  ⚡ Analyze {pendingCount} visible tweet{pendingCount > 1 ? 's' : ''}
                </button>
              </div>
            )}

            {/* Body */}
            <div className="xac-scroll flex-1 space-y-2 overflow-y-auto p-2.5">
              {state.items.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  <p className="mb-1 text-2xl">👀</p>
                  Scroll your timeline — visible tweets will appear here for analysis.
                  {!state.settings.autoAnalyze && (
                    <p className="mt-2">
                      Auto-analyze is <b>off</b> — tweets wait for you to click{' '}
                      <b>Analyze</b> (or enable “auto” above).
                    </p>
                  )}
                </div>
              ) : (
                state.items.map((item) => <TweetCard key={item.tweet.contentHash} item={item} />)
              )}
            </div>

            {/* Toast */}
            {state.toast && (
              <div className="border-t border-slate-200 bg-slate-800 px-3 py-2 text-center text-[11px] text-white dark:border-slate-700">
                {state.toast}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
