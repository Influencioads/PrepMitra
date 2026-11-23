import { useState } from 'react';
import { BookOpenText, ChevronDown, ChevronUp } from 'lucide-react';
import type { Stimulus } from '@prepmitra/shared';
import { cn } from '@/utils/cn';
import { useT } from '@/i18n';
import { examMessages } from '@/i18n/messages/exam';
import { RichText } from './RichText';
import { StimulusChart } from './StimulusChart';

const KIND: Record<string, string> = {
  passage: 'stimPassage', data_table: 'stimTable', chart: 'stimChart', caselet: 'stimCaselet', puzzle: 'stimPuzzle', input_output: 'stimInputOutput',
};

/**
 * The shared passage, DI table or chart, caselet, puzzle or input-output machine of a question set, shown once
 * above its questions with the range it covers ("Questions 12–16 are based on this"). `solution` (the final
 * puzzle arrangement) is only passed on review screens, after submission.
 */
export function StimulusPanel({ stimulus, from, to, collapsible = false, showSolution = false, className }: {
  stimulus: Stimulus;
  from?: number;
  to?: number;
  collapsible?: boolean;
  showSolution?: boolean;
  className?: string;
}) {
  const t = useT(examMessages);
  const [open, setOpen] = useState(true);
  const kind = KIND[stimulus.type] ?? 'stimPassage';
  const range = from && to ? (from === to ? t('stimOne', { n: from }) : t('stimRange', { from, to })) : null;
  return (
    <section aria-label={stimulus.title || t(kind as never)} className={cn('rounded-xl border border-secondary/25 bg-secondary-soft/40 p-4 sm:p-5', className)} data-testid="stimulus-panel">
      <div className="flex items-start gap-3">
        <BookOpenText className="mt-0.5 h-5 w-5 shrink-0 text-secondary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-secondary">{t(kind as never)}{range && <span className="normal-case tracking-normal text-muted"> · {range}</span>}</p>
          {stimulus.title && <h3 className="mt-0.5 font-semibold text-ink">{stimulus.title}</h3>}
        </div>
        {collapsible && (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-secondary hover:bg-secondary-soft">
            {open ? <><ChevronUp className="h-4 w-4" aria-hidden />{t('stimHide')}</> : <><ChevronDown className="h-4 w-4" aria-hidden />{t('stimShow')}</>}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-3 space-y-4">
          {stimulus.chart && <StimulusChart chart={stimulus.chart} title={stimulus.title} />}
          <RichText text={stimulus.content} size="sm" className="sm:text-[15px]" tablesCollapsed={stimulus.chart ? t('stimDataTable') : undefined} />
          {showSolution && stimulus.solution && (
            <div className="rounded-lg border border-line bg-card p-3">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-success">{t('stimSolution')}</p>
              <RichText text={stimulus.solution} size="sm" />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** First and last question numbers (1-based, in paper order) that share `stimulusId`. */
export function setRange(ids: (string | undefined)[], stimulusId: string | undefined, offset = 1): { from?: number; to?: number } {
  if (!stimulusId) return {};
  const first = ids.indexOf(stimulusId);
  const last = ids.lastIndexOf(stimulusId);
  return first === -1 ? {} : { from: first + offset, to: last + offset };
}
