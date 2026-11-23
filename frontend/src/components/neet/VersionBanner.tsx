import { ExternalLink } from 'lucide-react';
import { formatDate } from '@prepmitra/shared';
import { Notice } from '@/components/ui';
import { useT } from '@/i18n';
import { neetMessages } from '@/i18n/messages/neet';
import type { SyllabusVersion } from '@/services/neetService';

/** Which official NEET syllabus is in use, whether it is confirmed for the target year, and its source. */
export function VersionBanner({ v }: { v: SyllabusVersion | null }) {
  const t = useT(neetMessages);
  if (!v) return null;
  return (
    <Notice tone={v.is_official_for_target_year ? 'success' : 'warning'} className="mb-5"
      title={v.is_official_for_target_year ? t('versionOfficial', { year: v.applies_to }) : t('versionProvisional', { year: v.applies_to })}>
      <p>{t('versionLine', { label: v.label, date: v.notification_date ? formatDate(v.notification_date) : '—', checked: v.verified_on ? formatDate(v.verified_on) : '—' })}</p>
      {v.note && <p className="mt-1 text-xs opacity-90">{v.note}</p>}
      <a href={v.source_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold underline">
        {t('versionSource')} <ExternalLink className="h-3 w-3" aria-hidden />
      </a>
    </Notice>
  );
}
