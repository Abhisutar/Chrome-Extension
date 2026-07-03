import type { ScoreCard } from '@/shared/types';

const ROWS: { key: keyof ScoreCard; label: string }[] = [
  { key: 'technical', label: 'Technical' },
  { key: 'educational', label: 'Educational' },
  { key: 'business', label: 'Business' },
  { key: 'originality', label: 'Originality' },
  { key: 'discussion', label: 'Discussion' },
  { key: 'virality', label: 'Virality' },
];

function barColor(v: number): string {
  if (v >= 70) return 'bg-emerald-500';
  if (v >= 40) return 'bg-amber-500';
  return 'bg-slate-400';
}

export function ScoreBars({ scores }: { scores: ScoreCard }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
      {ROWS.map(({ key, label }) => (
        <div key={key} className="flex items-center gap-2">
          <span className="w-20 shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
            {label}
          </span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
            <div
              className={`h-full rounded-full ${barColor(scores[key])}`}
              style={{ width: `${scores[key]}%` }}
            />
          </div>
          <span className="w-7 text-right text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
            {scores[key]}
          </span>
        </div>
      ))}
    </div>
  );
}
