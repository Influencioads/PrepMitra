import { cn } from '@/utils/cn';
import { useT } from '@/i18n';
import { neetMessages } from '@/i18n/messages/neet';
import type { SyllabusVersion } from '@/services/neetService';

/** NEET exam-year filter, e.g. "NEET 2026 · Current" and "NEET 2027 · Upcoming · provisional". */
export function YearFilter({ versions, value, onChange }: { versions: SyllabusVersion[]; value: number | null; onChange: (year: number) => void }) {
  const t = useT(neetMessages);
  const years = versions.filter((v) => v.year);
  if (years.length < 2) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2" role="radiogroup" aria-label={t('yearFilter')}>
      <span className="text-sm font-semibold text-muted">{t('yearFilter')}</span>
      {years.map((v) => {
        const on = v.year === value;
        const tag = v.tag === 'current' ? t('tagCurrent') : v.tag === 'upcoming' ? t('tagUpcoming') : t('tagPrevious');
        const label = v.status === 'provisional' ? tag + ' · ' + t('provisionalShort') : tag;
        return (
          <button key={v.year} type="button" role="radio" aria-checked={on} onClick={() => onChange(v.year as number)}
            className={cn('rounded-full border px-4 py-1.5 text-sm font-medium transition-colors',
              on ? 'border-primary bg-primary text-white' : 'border-line-strong bg-card text-ink hover:border-primary')}>
            NEET {v.year}
            <span className={cn('ml-1.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold',
              on ? 'bg-white/20' : v.tag === 'upcoming' ? 'bg-warning-soft text-warning-ink' : 'bg-success-soft text-success-ink')}>
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
