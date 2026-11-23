import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { StimulusChart as Chart } from '@prepmitra/shared';
import { chartColors, colors } from '@prepmitra/shared';

/**
 * Draws a DI chart from the server's normalised chart data: bar, grouped bar, stacked bar, line, and one or two
 * pies. Values are printed on the chart (as on exam papers) so students can read exact numbers, and every series
 * or slice is named in a legend or label, never by colour alone.
 */

const PALETTE = [...chartColors, '#A16207', '#57534E'];
const axis = { stroke: colors.textSecondary, fontSize: 12, tickLine: false } as const;
const tooltipStyle = { borderRadius: 10, border: `1px solid ${colors.border}`, fontSize: 13 };

const fmt = (v: number) => (Number.isInteger(v) ? v.toLocaleString('en-IN') : v.toLocaleString('en-IN', { maximumFractionDigits: 2 }));

function unitSuffix(unit?: string | null): string {
  if (!unit) return '';
  const u = unit.toLowerCase();
  if (u === 'degrees' || u === 'degree') return '°';
  if (u === 'percent' || u === '%') return '%';
  return '';
}

function unitLabel(unit?: string | null): string | null {
  if (!unit) return null;
  const u = unit.toLowerCase();
  if (u === 'degrees' || u === 'percent' || u === '%') return null;
  return unit.replace(/_/g, ' ').replace(/\brs\b/i, '₹');
}

function AxisChart({ chart }: { chart: Extract<Chart, { x: string[] }> }) {
  const data = chart.x.map((x, i) => Object.fromEntries([['x', x], ...chart.series.map((s) => [s.name, s.values[i]])]));
  const suffix = unitSuffix(chart.unit);
  const many = chart.series.length > 1;
  const height = Math.max(260, Math.min(380, 220 + chart.x.length * 14));
  const label = { position: 'top' as const, fontSize: 11, fill: colors.text, formatter: (v: unknown) => (typeof v === 'number' ? `${fmt(v)}${suffix}` : '') };
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {chart.kind === 'line' ? (
          <LineChart data={data} margin={{ top: 20, right: 16, left: 0, bottom: 4 }}>
            <CartesianGrid stroke={colors.border} strokeDasharray="3 3" />
            <XAxis dataKey="x" {...axis} />
            <YAxis {...axis} width={48} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === 'number' ? `${fmt(v)}${suffix}` : String(v))} />
            {many && <Legend wrapperStyle={{ fontSize: 13 }} />}
            {chart.series.map((s, i) => (
              <Line key={s.name} type="linear" dataKey={s.name} stroke={PALETTE[i % PALETTE.length]} strokeWidth={2.5} dot={{ r: 4 }} isAnimationActive={false}>
                <LabelList dataKey={s.name} {...label} />
              </Line>
            ))}
          </LineChart>
        ) : (
          <BarChart data={data} margin={{ top: 20, right: 16, left: 0, bottom: 4 }}>
            <CartesianGrid stroke={colors.border} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="x" {...axis} interval={0} />
            <YAxis {...axis} width={48} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === 'number' ? `${fmt(v)}${suffix}` : String(v))} />
            {many && <Legend wrapperStyle={{ fontSize: 13 }} />}
            {chart.series.map((s, i) => (
              <Bar key={s.name} dataKey={s.name} fill={PALETTE[i % PALETTE.length]} stackId={chart.kind === 'stacked_bar' ? 'stack' : undefined} radius={chart.kind === 'stacked_bar' ? 0 : [3, 3, 0, 0]} isAnimationActive={false}>
                <LabelList dataKey={s.name} {...label} position={chart.kind === 'stacked_bar' ? 'center' : 'top'} fill={chart.kind === 'stacked_bar' ? colors.white : colors.text} />
              </Bar>
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

function PieCharts({ chart }: { chart: Extract<Chart, { kind: 'pie' }> }) {
  const suffix = unitSuffix(chart.unit);
  return (
    <div className={chart.pies.length > 1 ? 'grid gap-4 md:grid-cols-2' : ''}>
      {chart.pies.map((p, pi) => {
        const data = p.labels.map((name, i) => ({ name, value: p.values[i] ?? 0 }));
        const total = p.total != null ? `Total: ${fmt(p.total)}${p.total_unit ? ` ${p.total_unit.replace(/\brs\b/i, '₹')}` : ''}` : null;
        return (
          <figure key={pi} className="min-w-0">
            {(p.title || total) && (
              <figcaption className="mb-1 text-center text-sm">
                {p.title && <span className="font-semibold text-ink">{p.title}</span>}
                {p.title && total && <span className="text-muted"> · </span>}
                {total && <span className="text-muted">{total}</span>}
              </figcaption>
            )}
            <div style={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                  <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius="68%" isAnimationActive={false}
                    label={({ name, value }) => `${name}: ${fmt(Number(value))}${suffix}`} labelLine fontSize={12}>
                    {data.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} stroke={colors.white} />)}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${fmt(Number(v))}${suffix}`} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </figure>
        );
      })}
    </div>
  );
}

export function StimulusChart({ chart, title }: { chart: Chart; title?: string }) {
  const unit = unitLabel(chart.unit);
  return (
    <div role="figure" aria-label={title ? `Chart: ${title}` : 'Chart'} className="rounded-lg border border-line bg-card p-3">
      {chart.kind === 'pie' ? <PieCharts chart={chart} /> : <AxisChart chart={chart} />}
      {(unit || chart.kind === 'pie') && (
        <p className="mt-1 text-center text-xs text-muted">
          {chart.kind === 'pie' && unitSuffix(chart.unit) === '°' ? 'Values are central angles in degrees.' : chart.kind === 'pie' && unitSuffix(chart.unit) === '%' ? 'Values are percentages of the total.' : unit ? `Values in ${unit}.` : ''}
        </p>
      )}
    </div>
  );
}
