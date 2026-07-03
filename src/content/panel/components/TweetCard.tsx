import { useState } from 'react';
import type { ReplyStyle, ReplySuggestion } from '@/shared/types';
import { ALL_REPLY_STYLES } from '@/shared/types';
import type { TweetItem } from '../store';
import { panelStore } from '../store';
import { ScoreBars } from './ScoreBars';

const ACTION_BADGE: Record<string, { label: string; cls: string }> = {
  reply: { label: '💬 Reply-worthy', cls: 'bg-brand-100 text-brand-700 dark:bg-brand-700/30 dark:text-brand-400' },
  repost: { label: '🔁 Repost-worthy', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-700/30 dark:text-emerald-400' },
  like: { label: '❤️ Worth a like', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-700/30 dark:text-rose-400' },
  skip: { label: 'Skip', cls: 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300' },
};

const SENTIMENT_ICON: Record<string, string> = {
  positive: '😊',
  negative: '😠',
  neutral: '😐',
  mixed: '🤔',
};

function Badge({ children, cls }: { children: React.ReactNode; cls?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
        cls ?? 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
      }`}
    >
      {children}
    </span>
  );
}

function ReplyRow({
  hash,
  suggestion,
}: {
  hash: string;
  suggestion: ReplySuggestion;
}) {
  const [posting, setPosting] = useState(false);
  return (
    <div className="rounded-lg border border-slate-200 p-2 dark:border-slate-700">
      <div className="mb-1 flex items-center justify-between">
        <Badge>{suggestion.style}</Badge>
        <div className="flex gap-1">
          <button
            className="rounded bg-brand-500 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
            disabled={posting}
            onClick={() => {
              setPosting(true);
              void panelStore
                .replyWithText(hash, suggestion.text, suggestion.style)
                .finally(() => setPosting(false));
            }}
            title="Opens X's reply box with this text and posts it"
          >
            {posting ? 'Posting…' : '↩ Reply'}
          </button>
          <button
            className="rounded px-1.5 py-0.5 text-[11px] text-brand-600 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-slate-700"
            onClick={() => void panelStore.copyReply(hash, suggestion.text, suggestion.style)}
            title="Copy to clipboard"
          >
            Copy
          </button>
          <button
            className="rounded px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-700"
            onClick={() => void panelStore.saveDraft(hash, suggestion.text, suggestion.style)}
            title="Save as draft"
          >
            Save
          </button>
        </div>
      </div>
      <p className="whitespace-pre-wrap text-xs leading-snug text-slate-700 dark:text-slate-200">
        {suggestion.text}
      </p>
    </div>
  );
}

export function TweetCard({ item }: { item: TweetItem }) {
  const [showScores, setShowScores] = useState(false);
  const [styleToAdd, setStyleToAdd] = useState<ReplyStyle>('technical');
  const [loadingReplies, setLoadingReplies] = useState(false);
  const { tweet, analysis, status } = item;
  const hash = tweet.contentHash;

  const sensitiveGate =
    analysis?.isSensitive === true && !item.sensitiveApproved;

  const allReplies: ReplySuggestion[] = [
    ...item.extraReplies,
    ...(analysis?.replySuggestions ?? []),
  ];

  const requestMoreReplies = async () => {
    setLoadingReplies(true);
    await panelStore.generateReplies(hash, [styleToAdd]);
    setLoadingReplies(false);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-800">
      {/* Author line */}
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            {tweet.author.name}
          </span>
          <span className="ml-1 text-[11px] text-slate-400">
            @{tweet.author.handle}
            {tweet.author.verified ? ' ✓' : ''}
          </span>
        </div>
        <button
          className="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          onClick={() => panelStore.dismiss(hash)}
          title="Dismiss"
        >
          ✕
        </button>
      </div>

      <p className="mb-2 line-clamp-3 text-xs leading-snug text-slate-600 dark:text-slate-300">
        {tweet.text}
      </p>

      {/* Status / analysis */}
      {status === 'pending' && (
        <button
          className="w-full rounded-lg bg-brand-500 py-1.5 text-xs font-semibold text-white hover:bg-brand-600"
          onClick={() => void panelStore.analyze(hash)}
        >
          Analyze with AI
        </button>
      )}

      {status === 'analyzing' && (
        <div className="flex items-center gap-2 py-1 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
          Analyzing…
        </div>
      )}

      {status === 'error' && (
        <div className="rounded-lg bg-rose-50 p-2 text-[11px] text-rose-600 dark:bg-rose-900/30 dark:text-rose-300">
          {item.error}
          <button
            className="ml-2 font-semibold underline"
            onClick={() => void panelStore.analyze(hash, true)}
          >
            Retry
          </button>
        </div>
      )}

      {status === 'done' && analysis && (
        <div className="space-y-2">
          {/* Badges */}
          <div className="flex flex-wrap items-center gap-1">
            <Badge cls={ACTION_BADGE[analysis.recommendedAction]?.cls}>
              {ACTION_BADGE[analysis.recommendedAction]?.label ?? analysis.recommendedAction}
            </Badge>
            <Badge>{analysis.topic}</Badge>
            <Badge>{analysis.category}</Badge>
            <Badge>
              {SENTIMENT_ICON[analysis.sentiment] ?? ''} {analysis.sentiment}
            </Badge>
            <Badge cls="bg-indigo-100 text-indigo-700 dark:bg-indigo-700/30 dark:text-indigo-300">
              ★ {analysis.scores.overall}
            </Badge>
            <Badge>conf. {analysis.confidence}%</Badge>
            {analysis.isPromotional && <Badge cls="bg-amber-100 text-amber-700">promo</Badge>}
          </div>

          {/* Summary */}
          <p className="text-[11px] italic leading-snug text-slate-500 dark:text-slate-400">
            {analysis.summary}
          </p>

          {analysis.recommendedAction === 'repost' && analysis.repostReason && (
            <div className="rounded-lg bg-emerald-50 p-2 text-[11px] text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
              <span className="font-semibold">Why repost: </span>
              {analysis.repostReason}
            </div>
          )}

          {/* Scores accordion */}
          <button
            className="text-[11px] font-medium text-brand-600 hover:underline dark:text-brand-400"
            onClick={() => setShowScores((v) => !v)}
          >
            {showScores ? 'Hide scores ▲' : 'Show scores ▼'}
          </button>
          {showScores && (
            <div className="space-y-2">
              <ScoreBars scores={analysis.scores} />
              <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                {analysis.reasoning}
              </p>
            </div>
          )}

          {/* No suggestions came back (small models sometimes omit them) */}
          {!sensitiveGate && allReplies.length === 0 && (
            <button
              className="w-full rounded-lg border border-brand-500 py-1.5 text-[11px] font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:text-brand-400 dark:hover:bg-slate-700"
              disabled={loadingReplies}
              onClick={() => {
                setLoadingReplies(true);
                void panelStore
                  .generateReplies(hash, [
                    panelStore.getSnapshot().settings.preferredStyle,
                    'thought-provoking',
                    'minimal',
                  ])
                  .finally(() => setLoadingReplies(false));
              }}
            >
              {loadingReplies
                ? 'Generating replies…'
                : '💬 Generate reply suggestions (model returned none)'}
            </button>
          )}

          {/* Sensitive gate */}
          {sensitiveGate ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 dark:border-amber-700 dark:bg-amber-900/30">
              <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                ⚠️ Sensitive Topic Detected
              </p>
              <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
                {analysis.sensitiveCategories.join(', ')} — confidence{' '}
                {analysis.sensitiveConfidence}%. Interacting here may be contentious.
              </p>
              <button
                className="mt-1.5 rounded bg-amber-500 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-600"
                onClick={() => panelStore.approveSensitive(hash)}
              >
                I understand — show suggestions
              </button>
            </div>
          ) : (
            allReplies.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Reply suggestions
                </p>
                {allReplies.map((s, i) => (
                  <ReplyRow key={`${s.style}-${i}`} hash={hash} suggestion={s} />
                ))}
                <div className="flex items-center gap-1.5">
                  <select
                    className="flex-1 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-700 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
                    value={styleToAdd}
                    onChange={(e) => setStyleToAdd(e.target.value as ReplyStyle)}
                  >
                    {ALL_REPLY_STYLES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <button
                    className="rounded bg-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-300 disabled:opacity-50 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                    disabled={loadingReplies}
                    onClick={() => void requestMoreReplies()}
                  >
                    {loadingReplies ? '…' : '+ style'}
                  </button>
                </div>
              </div>
            )
          )}

          {/* Actions */}
          <div className="flex gap-1.5 pt-0.5">
            {!sensitiveGate && (
              <button
                className="flex-1 rounded-lg bg-brand-500 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-600"
                onClick={() => panelStore.openReplyOnPage(hash)}
                title="Scrolls to the tweet and opens X's reply box — you paste and post"
              >
                Reply on X
              </button>
            )}
            <button
              className="flex-1 rounded-lg bg-slate-200 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
              onClick={() => void panelStore.analyze(hash, true)}
              title="Re-run the AI analysis"
            >
              ↻ Refresh
            </button>
            {tweet.url && (
              <a
                className="flex-1 rounded-lg bg-slate-200 py-1.5 text-center text-[11px] font-medium text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                href={tweet.url}
                target="_blank"
                rel="noreferrer"
              >
                Open ↗
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
