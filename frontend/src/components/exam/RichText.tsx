import { Fragment, type ReactNode } from 'react';
import { cn } from '@/utils/cn';

/**
 * The small Markdown subset the question bank uses: paragraphs, "-" and "1." lists, **bold**, and pipe tables.
 * Question text, passages, DI tables and explanations all go through this, so a table is drawn as a table
 * instead of raw "| a | b |" lines. Plain text renders exactly as before (line breaks kept).
 */

type Align = 'left' | 'right' | 'center';
type Block =
  | { kind: 'table'; header: string[]; align: Align[]; rows: string[][] }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'para'; lines: string[] };

const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_SEP = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const BULLET = /^\s*[-•*]\s+(.*)$/;
const NUMBERED = /^\s*(\d+)[.)]\s+(.*)$/;

const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

export function parseBlocks(text: string): Block[] {
  const lines = (text ?? '').replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (TABLE_ROW.test(line) && TABLE_SEP.test(lines[i + 1] ?? '')) {
      const header = cells(line);
      const align = cells(lines[i + 1]!).map((c): Align => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left'));
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && TABLE_ROW.test(lines[i]!)) rows.push(cells(lines[i++]!));
      blocks.push({ kind: 'table', header, align, rows });
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);
    if (bullet || numbered) {
      const ordered = !bullet;
      const items: string[] = [];
      while (i < lines.length) {
        const m = ordered ? NUMBERED.exec(lines[i]!) : BULLET.exec(lines[i]!);
        if (!m) break;
        items.push(ordered ? m[2]! : m[1]!);
        i++;
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !(TABLE_ROW.test(lines[i]!) && TABLE_SEP.test(lines[i + 1] ?? '')) && !BULLET.test(lines[i]!) && !NUMBERED.test(lines[i]!)) {
      para.push(lines[i++]!);
    }
    blocks.push({ kind: 'para', lines: para });
  }
  return blocks;
}

/** **bold** spans; everything else stays plain text (no HTML is ever interpreted). */
function inline(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>));
}

const isNumeric = (s: string) => /^[−\-+]?[₹$]?\s?[\d,]+(\.\d+)?\s?%?$/.test(s.trim()) || s.trim() === '—';

export function RichText({ text, className, lang, size = 'base', tablesCollapsed }: {
  text: string;
  className?: string;
  lang?: string;
  size?: 'base' | 'sm';
  /** Put tables behind a toggle (used when a chart already shows the same values). */
  tablesCollapsed?: string;
}) {
  const blocks = parseBlocks(text);
  return (
    <div className={cn('space-y-3 text-ink', size === 'sm' ? 'text-sm' : 'text-base leading-relaxed sm:text-lg', className)} lang={lang}>
      {blocks.map((b, bi) => {
        if (b.kind === 'table') {
          const table = (
            <div className="max-w-full overflow-x-auto rounded-lg border border-line" role="region" aria-label="Data table" tabIndex={0}>
              <table className="min-w-full border-collapse text-sm sm:text-[15px]">
                <thead className="bg-secondary-soft">
                  <tr>
                    {b.header.map((h, i) => (
                      <th key={i} scope="col" className={cn('whitespace-nowrap border-b border-line px-3 py-2 font-semibold text-ink', b.align[i] === 'right' ? 'text-right' : b.align[i] === 'center' ? 'text-center' : 'text-left')}>{inline(h)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((r, ri) => (
                    <tr key={ri} className="odd:bg-card even:bg-background">
                      {b.header.map((_, ci) => {
                        const c = r[ci] ?? '';
                        const right = b.align[ci] === 'right' || (b.align[ci] === 'left' && ci > 0 && isNumeric(c));
                        return (
                          <td key={ci} className={cn('border-b border-line px-3 py-1.5 tabular-nums', ci === 0 && 'font-medium', right ? 'text-right' : b.align[ci] === 'center' ? 'text-center' : 'text-left')}>{inline(c)}</td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
          return tablesCollapsed ? (
            <details key={bi} className="text-sm">
              <summary className="cursor-pointer select-none font-medium text-secondary">{tablesCollapsed}</summary>
              <div className="mt-2">{table}</div>
            </details>
          ) : <Fragment key={bi}>{table}</Fragment>;
        }
        if (b.kind === 'list') {
          const List = b.ordered ? 'ol' : 'ul';
          return (
            <List key={bi} className={cn('space-y-1.5 pl-5', b.ordered ? 'list-decimal' : 'list-disc')}>
              {b.items.map((it, i) => <li key={i}>{inline(it)}</li>)}
            </List>
          );
        }
        return <p key={bi} className="whitespace-pre-line">{inline(b.lines.join('\n'))}</p>;
      })}
    </div>
  );
}
