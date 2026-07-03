import { useState } from 'react';
import { useDashboard } from '@/hooks/useDashboard';
import { useSettings } from '@/hooks/useSettings';
import { useTheme } from '@/hooks/useTheme';
import { sendToBackground } from '@/shared/messages';
import type { AnalysisDigest, CreatorProfile, Draft, ReplyRecord } from '@/shared/types';

type Tab = 'today' | 'creators' | 'drafts' | 'history';

const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'creators', label: 'Creators' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'history', label: 'History' },
];

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl bg-white p-3 text-center shadow-sm dark:bg-slate-800">
      <p className="text-lg font-bold text-brand-500">{value}</p>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
    </div>
  );
}

function RecommendedRow({ item }: { item: AnalysisDigest }) {
  return (
    <div className="rounded-lg bg-white p-2.5 shadow-sm dark:bg-slate-800">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold">
          {item.author} <span className="font-normal text-slate-400">@{item.handle}</span>
        </span>
        <span className="rounded-full bg-indigo-100 px-1.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-700/30 dark:text-indigo-300">
          ★ {item.overall}
        </span>
      </div>
      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{item.summary}</p>
      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
        <span>
          {item.topic} · {item.action}
        </span>
        {item.url && (
          <a className="text-brand-500 hover:underline" href={item.url} target="_blank" rel="noreferrer">
            open ↗
          </a>
        )}
      </div>
    </div>
  );
}

function CreatorRow({ creator }: { creator: CreatorProfile }) {
  const topTopics = Object.entries(creator.topics)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([t]) => t);
  return (
    <div className="flex items-center justify-between rounded-lg bg-white p-2.5 shadow-sm dark:bg-slate-800">
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold">
          {creator.name}{' '}
          <span className="font-normal text-slate-400">
            @{creator.handle}
            {creator.verified ? ' ✓' : ''}
          </span>
        </p>
        <p className="truncate text-[10px] text-slate-400">
          {topTopics.join(', ') || '—'} · {creator.tweetsSeen} tweets seen
        </p>
      </div>
      <div className="ml-2 shrink-0 text-right">
        <p className="text-sm font-bold text-emerald-500">{Math.round(creator.expertiseScore)}</p>
        <p className="text-[9px] text-slate-400">expertise</p>
      </div>
    </div>
  );
}

function DraftRow({ draft, onDelete }: { draft: Draft; onDelete: () => void }) {
  return (
    <div className="rounded-lg bg-white p-2.5 shadow-sm dark:bg-slate-800">
      <div className="flex items-center justify-between text-[10px] text-slate-400">
        <span>
          to @{draft.author} · {draft.style} · {new Date(draft.createdAt).toLocaleString()}
        </span>
        <div className="flex gap-2">
          <button
            className="text-brand-500 hover:underline"
            onClick={() => void navigator.clipboard.writeText(draft.text)}
          >
            copy
          </button>
          <button className="text-rose-500 hover:underline" onClick={onDelete}>
            delete
          </button>
        </div>
      </div>
      <p className="mt-1 text-[11px] leading-snug">{draft.text}</p>
    </div>
  );
}

function HistoryRow({ record }: { record: ReplyRecord }) {
  return (
    <div className="rounded-lg bg-white p-2.5 shadow-sm dark:bg-slate-800">
      <p className="text-[10px] text-slate-400">
        to @{record.author} · {record.style} · {new Date(record.usedAt).toLocaleString()}
      </p>
      <p className="mt-1 text-[11px] leading-snug">{record.text}</p>
    </div>
  );
}

export function App() {
  const { data, error, reload } = useDashboard();
  const { settings } = useSettings();
  const [tab, setTab] = useState<Tab>('today');
  useTheme(settings.theme);

  const keyMissing = data && !data.apiKeyStatus[settings.provider];

  return (
    <div className="flex h-screen flex-col">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-800">
        <div className="flex items-center gap-2">
          <span className="text-lg">🤖</span>
          <h1 className="text-sm font-bold">X AI Copilot</h1>
        </div>
        <button
          className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600"
          onClick={() => chrome.runtime.openOptionsPage()}
        >
          ⚙ Settings
        </button>
      </header>

      {keyMissing && (
        <div className="bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
          No API key configured for <b>{settings.provider}</b>.{' '}
          <button className="font-semibold underline" onClick={() => chrome.runtime.openOptionsPage()}>
            Add one in settings
          </button>{' '}
          to enable analysis.
        </div>
      )}

      {/* Tabs */}
      <nav className="flex border-b border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`flex-1 py-2 text-[11px] font-medium ${
              tab === t.id
                ? 'border-b-2 border-brand-500 text-brand-600 dark:text-brand-400'
                : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
            }`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* Body */}
      <main className="flex-1 space-y-2 overflow-y-auto p-3">
        {error && <p className="text-xs text-rose-500">{error}</p>}
        {!data && !error && <p className="text-xs text-slate-400">Loading…</p>}

        {data && tab === 'today' && (
          <>
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Tweets analyzed" value={data.stats.analyzed} />
              <Stat label="Replies generated" value={data.stats.repliesGenerated} />
              <Stat label="Est. tokens" value={data.stats.estTokens.toLocaleString()} />
            </div>
            <p className="pt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Recommended posts
            </p>
            {data.recent.filter((r) => r.action === 'reply' || r.action === 'repost').length === 0 && (
              <p className="text-[11px] text-slate-400">
                Nothing yet — browse x.com with the copilot panel open.
              </p>
            )}
            {data.recent
              .filter((r) => r.action === 'reply' || r.action === 'repost')
              .slice(0, 10)
              .map((r) => (
                <RecommendedRow key={r.tweetId} item={r} />
              ))}
          </>
        )}

        {data && tab === 'creators' && (
          <>
            <p className="text-[11px] text-slate-400">
              Creators discovered while you browse, ranked by expertise.
            </p>
            {data.creators.length === 0 && (
              <p className="text-[11px] text-slate-400">No creators discovered yet.</p>
            )}
            {data.creators.map((c) => (
              <CreatorRow key={c.handle} creator={c} />
            ))}
          </>
        )}

        {data && tab === 'drafts' && (
          <>
            {data.drafts.length === 0 && (
              <p className="text-[11px] text-slate-400">
                No drafts saved. Use “Save” on a reply suggestion in the panel.
              </p>
            )}
            {data.drafts.map((d) => (
              <DraftRow
                key={d.id}
                draft={d}
                onDelete={() => {
                  void sendToBackground({ type: 'DELETE_DRAFT', id: d.id }).then(reload);
                }}
              />
            ))}
          </>
        )}

        {data && tab === 'history' && (
          <>
            {data.replyHistory.length === 0 && (
              <p className="text-[11px] text-slate-400">No replies copied yet.</p>
            )}
            {data.replyHistory.map((r) => (
              <HistoryRow key={r.id} record={r} />
            ))}
          </>
        )}
      </main>
    </div>
  );
}
