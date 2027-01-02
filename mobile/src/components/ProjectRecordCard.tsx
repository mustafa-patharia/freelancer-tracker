import { memo } from 'react';
import { router } from 'expo-router';
import { formatMoney, type ProjectCalculation } from '../../../src/domain';
import type { ProjectRow } from '../../../src/data';
import { showDay } from '../lib/dates';
import { WorkRecordCard, WorkRecordSummary } from './WorkRecordCard';

export const ProjectRecordCard = memo(function ProjectRecordCard({ project, customer, category, calc, leftToInvoice, delivery, quoteExpiry, now }: {
  project: ProjectRow; customer: string; category?: string; calc: ProjectCalculation;
  leftToInvoice: number | null; delivery: string | null; quoteExpiry?: string | null; now: string;
}) {
  const { currency, expected, balance, received } = calc;
  const billing = calc.counts_as === 'Committed';
  const percent = leftToInvoice != null && expected && expected > 0 ? Math.round(100 * (expected - leftToInvoice) / expected) : null;
  const fee = currency && expected != null ? formatMoney(expected, currency) : null;
  const overdue = project.status === 'In Progress' && !!delivery && delivery < now;
  let timing: string | null = null;
  if (project.status === 'In Progress' && delivery) timing = `${overdue ? 'Delivery was due' : 'Delivery'} ${showDay(delivery)}`;
  else if (project.status === 'Quotation Sent' && quoteExpiry) timing = `${quoteExpiry < now ? 'Quote expired' : 'Quote valid until'} ${showDay(quoteExpiry)}`;
  else if (project.start_date && project.status === 'In Progress') timing = `Started ${showDay(project.start_date)}`;
  const subtitle = [customer, category].filter(Boolean).join(', ');

  return <WorkRecordCard name={project.name} subtitle={subtitle} party={customer} timing={timing} overdue={overdue}
    tone={billing ? 'lime' : 'neutral'} onPress={() => router.push({ pathname: '/project-detail', params: { id: project.id } })}
    accessibilityLabel={[project.name, project.status, subtitle, timing, fee,
      billing && balance != null && currency ? `${formatMoney(balance, currency)} contract balance` : null].filter(Boolean).join(', ')}>
    {billing && percent != null && currency && leftToInvoice != null && balance != null
      ? <WorkRecordSummary label={`${percent}% invoiced`} value={fee} tone="lime" progress={{ label: 'Share of project fee invoiced', percent }}
        metrics={[[ 'Left to invoice', formatMoney(leftToInvoice, currency) ], [ 'Contract balance', formatMoney(balance, currency) ]]}/>
      : <WorkRecordSummary label={fee ? billing ? 'Project fee' : 'Proposed fee' : received > 0 && currency ? 'Collected' : 'Fee not set'}
        value={fee ?? (received > 0 && currency ? formatMoney(received, currency) : null)}/>}
  </WorkRecordCard>;
});
