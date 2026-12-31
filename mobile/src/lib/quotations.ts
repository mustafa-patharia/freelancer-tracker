import type { Repositories } from '../../../src/data';
import { calculateQuotation, formatMoney, quotationStanding, type Quotation } from '../../../src/domain';
import { today } from './form';
import { showPopUp } from './pop-up';

export const QUOTATION_COLORS = { Draft: 'default', Sent: 'warning', Expired: 'danger', Approved: 'success', Declined: 'default', Added: 'success' } as const;

/** Work put straight into the project was never offered to anyone, so it reads as Added and not as Approved. */
export const wasAdded = (quotation: Quotation) => quotation.status === 'Approved' && !quotation.sent_on && quotation.kind === 'additional';
export const quotationLabel = (quotation: Quotation) => wasAdded(quotation) ? 'Added' : quotationStanding(quotation, today());
export const quotationItems = (quotation: Quotation) => quotation.items.map(item => item.description).join(', ');

/** Records the customer's yes. The project page and the quotation both ask it the same way. */
export function confirmApproval(repos: Repositories, quotation: Quotation, project: string, run: (save: () => Promise<void>) => void) {
  const additional = quotation.kind === 'additional';
  showPopUp(additional ? 'Additional Work' : 'Approval', additional ? `This is added to the price of ${project}.` : `${project} moves to In Progress at this price. The quotation is locked.`,
    [{ text: 'Cancel', style: 'cancel' }, { text: additional && !quotation.sent_on ? 'Add to Project' : 'Approve', onPress: () => run(async () => { await repos.quotations.approve(quotation.id, today()); }) }],
    formatMoney(calculateQuotation(quotation).total, quotation.currency));
}
