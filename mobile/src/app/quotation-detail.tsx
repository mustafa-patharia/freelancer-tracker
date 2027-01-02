import { router, useLocalSearchParams } from 'expo-router';
import { Button, Chip, Separator } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { calculateQuotation, formatMoney, invoiceProjectIds, itemAmount, quotationStages, stepEnds } from '../../../src/domain';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import type { MenuAction } from '../components/MoreMenu';
import { Section } from '../components/Section';
import { SummaryCard } from '../components/SummaryCard';
import { Alert, ListGroup } from '../components/surfaces';
import { useAppData, useLiveData } from '../lib/app-data';
import { showDate } from '../lib/dates';
import { useForm } from '../lib/form';
import { readQuotation, shareQuotation } from '../lib/invoice-share';
import { showPopUp } from '../lib/pop-up';
import { confirmApproval, QUOTATION_COLORS, quotationLabel, wasAdded } from '../lib/quotations';

export default function QuotationDetail() {
  const { id } = useLocalSearchParams<{ id: string }>(), { repos } = useAppData();
  useLiveData();
  const form = useForm({}), content = readQuotation(repos, id);
  if (!content) return <Text className="font-normal text-muted p-4">Quotation not found.</Text>;
  const { quotation, project, customer } = content, additional = quotation.kind === 'additional', approved = quotation.status === 'Approved', added = wasAdded(quotation), open = quotation.status === 'Draft' || quotation.status === 'Sent';
  const money = (value: number) => formatMoney(value, quotation.currency), { subtotal, tax, total } = calculateQuotation(quotation);
  const stages = quotationStages(quotation), siblings = repos.quotations.listByProject(project.id).filter(item => item.kind === 'original' && item.id !== id);
  // An offer that was followed by another, or by an invoice, is only history.
  const past = !additional && (siblings.some(item => item.status !== 'Declined') || repos.invoices.list().some(invoice => invoiceProjectIds(invoice).includes(project.id)));
  const revise = () => router.push({ pathname: '/quotation', params: { from: id } });
  const share = () => void form.submit(() => shareQuotation(repos, content));
  const approve = () => confirmApproval(repos, quotation, project.name, save => void form.submit(save));
  const undo = () => showPopUp('Undo Approval', additional ? 'The amount is taken off the project again.' : 'The project goes back to its earlier price and status.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Undo Approval', style: 'destructive', onPress: () => void form.submit(async () => { await repos.quotations.undoApproval(id); }) }]);
  const more: MenuAction[] = [
    ...(quotation.status !== 'Draft' ? [{ label: 'Preview', onPress: () => router.push({ pathname: '/quotation-preview', params: { id } }) }] : []),
    ...(quotation.status === 'Sent' ? [{ label: 'Share Again', onPress: share }] : []),
    ...(!past && (quotation.status === 'Sent' || quotation.status === 'Declined') ? [{ label: 'Back to Draft', onPress: () => void form.submit(async () => { await repos.quotations.reopen(id); }) }] : []),
    ...(quotation.status === 'Sent' ? [{ label: 'Decline', onPress: () => void form.submit(async () => { await repos.quotations.decline(id); }) }] : []),
    ...(approved ? [{ label: 'Undo Approval', danger: true, onPress: undo }] : [{ label: 'Delete Quotation', danger: true, onPress: () => showPopUp('Delete Quotation', 'The project stays as it is.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void form.submit(() => { repos.quotations.softDelete(id); router.back(); }) }]) }]),
  ];
  const rows: [string, string][] = [
    ...(quotation.discount || tax ? [['Subtotal', money(subtotal)]] as [string, string][] : []), ...(quotation.discount ? [['Discount', money(-quotation.discount)]] as [string, string][] : []),
    ...(tax ? [[`${quotation.tax_label} ${quotation.tax_pct}%`, money(tax)]] as [string, string][] : []),
    ...(approved ? [[added ? 'Added' : 'Approved', showDate(quotation.approved_on!)]] as [string, string][] : quotation.valid_until ? [['Valid Until', showDate(quotation.valid_until)]] as [string, string][] : []),
    ...(quotation.delivery_days != null ? [[additional ? 'Added Days' : 'Delivery', additional ? String(quotation.delivery_days) : `${quotation.delivery_days} days`]] as [string, string][] : []),
  ];
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions title={additional ? 'Additional Work' : 'Quotation Details'} actions={quotation.status !== 'Draft' ? [] : [{ icon: 'edit', label: 'Edit Quotation', onPress: () => router.push({ pathname: '/quotation', params: { id } }) }]} more={more}/>
    <SummaryCard title={project.name} detail={[customer.client_name, quotation.code].join(', ')} badge={<Chip variant="soft" color={QUOTATION_COLORS[quotationLabel(quotation)]}>{quotationLabel(quotation)}</Chip>} label="Total" amount={money(total)} rows={rows}/>
    {quotation.status === 'Draft' && <><LimeButton onPress={() => router.push({ pathname: '/quotation-preview', params: { id } })}>Preview Quotation</LimeButton>{additional && <Button variant="outline" isDisabled={form.busy} onPress={approve}>Add to Project</Button>}</>}
    {quotation.status === 'Sent' && !past && <View className="flex-row gap-3"><Button variant="outline" className="flex-1" onPress={revise}>Revise</Button><LimeButton className="flex-1" isDisabled={form.busy} onPress={approve}>Approve</LimeButton></View>}
    {quotation.status === 'Declined' && !past && <LimeButton onPress={revise}>Revise</LimeButton>}
    {approved && <Button variant="outline" isDisabled={form.busy} onPress={share}>{added ? 'Share PDF' : 'Share Confirmation'}</Button>}
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Section title="Items"><ListGroup>{quotation.items.map((item, index) => <View key={item.id}>{index > 0 && <Separator className="mx-4"/>}<View className="flex-row justify-between gap-4 p-4">
      <View className="flex-1"><Text className="font-medium text-base text-foreground">{item.description}</Text>{(item.quantity !== 1 || !!item.unit) && <Text className="font-normal text-sm text-muted">{`${item.quantity} ${item.unit}`.trim()} × {money(item.rate)}</Text>}</View>
      <Text className="font-semibold text-base text-foreground">{money(itemAmount(item))}</Text></View></View>)}</ListGroup></Section>
    {quotation.stages.length > 0 && <Section title="Payment Schedule"><ListGroup>{stages.map((stage, index) => <View key={stage.id}>{index > 0 && <Separator className="mx-4"/>}<View className="flex-row justify-between gap-4 p-4">
      <View className="flex-1"><Text className="font-medium text-base text-foreground">{stage.label}</Text><Text className="font-normal text-sm text-muted">{stage.pct}%</Text></View>
      <Text className="font-semibold text-base text-foreground">{money(stage.amount)}</Text></View></View>)}</ListGroup></Section>}
    {quotation.timeline.length > 0 && <Section title="Delivery Timeline"><ListGroup>{stepEnds(quotation).map((step, index) => <View key={step.id}>{index > 0 && <Separator className="mx-4"/>}<View className="flex-row justify-between gap-4 p-4"><Text className="flex-1 font-normal text-base text-foreground">{step.label}</Text><Text className="font-medium text-base text-foreground">{step.by ? showDate(step.by) : `${step.days} days`}</Text></View></View>)}</ListGroup></Section>}
    {open && ([['Scope', quotation.scope], ['Exclusions', quotation.exclusions], ['Terms', quotation.terms]] as const).some(([, value]) => value) && <Text className="px-4 font-normal text-sm text-muted">Scope, exclusions and terms are in the preview.</Text>}
  </ScrollView>;
}
