import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toAttempt, toReview } from '@prepmitra/shared';
import type { Stimulus } from '@prepmitra/shared';
import { RichText, parseBlocks } from '@/components/exam/RichText';
import { StimulusPanel, setRange } from '@/components/exam/StimulusPanel';

const TABLE = `The table shows deposits and loans of five branches.

| Branch | Deposits (₹ crore) | Loans (₹ crore) |
|---|---:|---:|
| Bengaluru | 450 | 320 |
| Mumbai | 600 | 420 |`;

describe('RichText (passages, lists and DI tables)', () => {
  it('draws a pipe table as a real table, not raw "|" lines', () => {
    render(<RichText text={TABLE} />);
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Branch', 'Deposits (₹ crore)', 'Loans (₹ crore)']);
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.queryByText(/\|/)).toBeNull();
  });

  it('keeps plain text, lists and bold, and never interprets HTML', () => {
    const blocks = parseBlocks('Statements:\nI. Some desks are tables.\n\n- one\n- two\n\n1. first\n2. second');
    expect(blocks.map((b) => b.kind)).toEqual(['para', 'list', 'list']);
    render(<RichText text={'A **bold** word <img src=x onerror=alert(1)>'} />);
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(document.querySelector('img')).toBeNull();
  });
});

const chartSet: Stimulus = {
  id: 's1', type: 'chart', title: 'Deposits of branches X and Y',
  content: TABLE,
  chart: { kind: 'grouped_bar', unit: 'rs_lakh', x: ['2021', '2022'], series: [{ name: 'Branch X', values: [240, 300] }, { name: 'Branch Y', values: [200, 260] }] },
  solution: 'Arrangement: X above Y',
};

describe('StimulusPanel', () => {
  it('shows the set once with its question range, a chart, and the table behind a toggle', async () => {
    render(<StimulusPanel stimulus={chartSet} from={12} to={16} />);
    const panel = screen.getByTestId('stimulus-panel');
    expect(within(panel).getByText(/Questions 12–16 are based on this/)).toBeInTheDocument();
    expect(within(panel).getByRole('figure', { name: /Chart: Deposits/ })).toBeInTheDocument();
    expect(within(panel).getByText('Show the same values as a table')).toBeInTheDocument();
    expect(within(panel).queryByText(/Arrangement/)).toBeNull(); // the shared solution only shows on review
  });

  it('shows the shared solution on review and can be collapsed in the exam', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<StimulusPanel stimulus={{ ...chartSet, chart: null, type: 'puzzle' }} showSolution />);
    expect(screen.getByText(/Arrangement: X above Y/)).toBeInTheDocument();
    rerender(<StimulusPanel stimulus={{ ...chartSet, chart: null, type: 'passage' }} collapsible />);
    await user.click(screen.getByRole('button', { name: /Hide/ }));
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('computes the question range of a set from the paper order', () => {
    expect(setRange([undefined, 's1', 's1', 's1', undefined], 's1')).toEqual({ from: 2, to: 4 });
    expect(setRange(['a'], undefined)).toEqual({});
  });
});

describe('adapters attach the set to each question', () => {
  const stimuli = { s1: { id: 's1', type: 'data_table', title: 'Branches', content: TABLE, chart: null } };
  it('in the exam paper', () => {
    const { questions } = toAttempt({
      id: 'a1', exam: { slug: 'ibps-po-prelims' }, language: 'en', status: 'in_progress', started_at: '2026-01-01T00:00:00Z',
      deadline_at: '2026-01-01T01:00:00Z', server_time: '2026-01-01T00:00:00Z', rules: { duration_min: 60, sections: [{ key: 'quant' }] },
      stimuli,
      questions: [
        { seq: 1, question_id: 'q1', section_key: 'quant', type: 'single', content: { language: 'en', text: 'Which branch?', options: [] }, stimulus_id: 's1', set_position: 1 },
        { seq: 2, question_id: 'q2', section_key: 'quant', type: 'single', content: { language: 'en', text: 'Solo', options: [] }, stimulus_id: null },
      ],
    });
    expect(questions[0]!.stimulus?.title).toBe('Branches');
    expect(questions[0]!.setPosition).toBe(1);
    expect(questions[0]!.text).toBe('Which branch?');
    expect(questions[1]!.stimulus).toBeUndefined();
  });

  it('in the review, with the shared solution', () => {
    const { questions } = toReview({
      stimuli: { s1: { ...stimuli.s1, solution: 'Worked table' } },
      questions: [{ seq: 1, question_id: 'q1', section_key: 'quant', type: 'single', text: 'Q', options: [], correct_answer: 'A', stimulus_id: 's1', set_position: 1 }],
    });
    expect(questions[0]!.stimulus?.solution).toBe('Worked table');
  });
});
