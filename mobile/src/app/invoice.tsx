import { useMemo, useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, PressableFeedback, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { billingStages, isBillable, PROJECT_FEE, projectParts, splitAcrossParts, stagesFor, partPct, invoiceItems, invoiceItemsTotal, invoiceStages, calculateInvoice, calculateProject, calculateService, uninvoicedFee, invoiceGst, GST_STATES, gstinState, gstRates, type Currency, type InvoiceItem, type ProjectPart, formatMoney } from '../../../src/domain';
import { billableAmount } from '../../../src/domain/projectCosts';
import { defaultAccountKey, getHomeCurrency } from '../../../src/data/repositories/settings';
import type { ProjectRow } from '../../../src/data';
import DateField from '../components/DateField';
import { CatalogPicker, catalogDraft } from '../components/CatalogPicker';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { InvoiceSourcePicker } from '../components/InvoiceSourcePicker';
import { Section } from '../components/Section';
import { partDrafts, ProjectLines, type InvoiceDraft } from '../components/ProjectLines';
import { LimeButton } from '../components/LimeButton';
import { ItemCard, draftAmount, draftDiscount, newItem } from '../components/QuotationFields';
import { ValuePop } from '../components/ValuePop';
import { FormMotion } from '../components/FormMotion';
import { Text } from '../components/Text';
import { CheckRow, InputRow, Outcome, Rows, ValueRow } from '../components/Rows';
import { Alert } from '../components/surfaces';
import { accountName, accountsFor, currencyOptions, startCurrency } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor, today, useForm } from '../lib/form';
import { useModules } from '../lib/modules';
import { icons } from '../lib/icons';
import { AdditionalDetails } from '../components/AdditionalDetails';
import { useDataVersion } from '../lib/live';

const isPlain = (item: InvoiceDraft) => item.quantity === '1' && item.pricing !== 'hourly' && !item.unit && !item.discount;
const fromAmount = (description: string, amount: number | null): InvoiceDraft => ({
  ...newItem(description, amount == null ? '' : String(amount / 100)), pricing: 'fixed',
});
const fromSaved = (item: InvoiceItem): InvoiceDraft => ({
  ...newItem(item.description, String(item.rate / 100)), ...item,
  quantity: String(item.quantity), rate: String(item.rate / 100), unit: item.pricing === 'fixed' ? item.unit : '',
  discount: item.discount_pct ? String(item.discount_pct) : undefined,
});

export default function InvoiceScreen() {
  const { id, projectId, serviceId, orderId } = useLocalSearchParams<{ id?: string; projectId?: string; serviceId?: string; orderId?: string }>();
  return <InvoiceEditor key={id ?? projectId ?? serviceId ?? orderId ?? 'new'} {...{ id, projectId, serviceId, orderId }}/>;
}

function InvoiceEditor({ id, projectId, serviceId, orderId }: { id?: string; projectId?: string; serviceId?: string; orderId?: string }) {
  const { repos, db } = useAppData();
  const version = useDataVersion();
  const modules = useModules(), foreground = String(useThemeColor('foreground'));
  const row = id ? repos.invoices.getById(id) : null;
  const salesOrderId = row?.sales_order_id ?? orderId;
  const order = salesOrderId ? repos.orders.getById(salesOrderId) : null;
  const startProject = projectId ? repos.projects.getById(projectId) : null;
  const startService = serviceId ? repos.services.getById(serviceId) : null;
  const oldProject = row?.project_id ? repos.projects.getById(row.project_id) : null;
  const { accounts, customers, expenses, prior, services, priorCalcs } = useMemo(() => {
    void version;
    const logs = new Map<string, ReturnType<typeof repos.serviceTimeLogs.list>>();
    for (const log of repos.serviceTimeLogs.list()) {
      const lines = logs.get(log.service_id);
      if (lines) lines.push(log);
      else logs.set(log.service_id, [log]);
    }
    const services = repos.services.list().map(service => ({ ...service, amount: calculateService(service, logs.get(service.id) ?? []).amount }));
    const prior = repos.invoices.list().filter(invoice => invoice.id !== id);
    return { accounts: repos.bankAccounts.list(), customers: repos.customers.list(), expenses: repos.expenseItems.list(), prior, services,
      priorCalcs: prior.map(invoice => ({ invoice, calculation: calculateInvoice(invoice, [], services) })) };
  }, [repos, version, id]);
  const latest = (customer: string) => row ? undefined : prior.find(invoice => invoice.customer_id === customer);
  const usualCurrency = (customer: string) => latest(customer)?.currency ?? startCurrency(accounts, getHomeCurrency(db));
  const firstCustomer = row?.customer_id ?? order?.customer_id ?? startProject?.customer_id ?? startService?.customer_id ?? (customers.length === 1 ? customers[0]!.id : '');
  const form = useForm({
    date: row?.invoice_date ?? today(), customer: firstCustomer,
    currency: row?.currency ?? order?.currency ?? startProject?.contract_currency ?? startService?.currency ?? usualCurrency(firstCustomer),
    bank: row?.pay_to_bank_id ?? '', alt: row?.alt_currency ?? '', altAmount: row?.alt_amount == null ? '' : String(row.alt_amount / 100),
    due: row?.due_date ?? '',
  });
  // Undefined until typed or saved, so a suggestion can stand in.
  const [tax, setTax] = useState<{ gst?: string; hsn?: string; supply?: string }>(row ? { gst: row.gst_rate == null ? '' : String(row.gst_rate), hsn: row.hsn_sac ?? '', supply: row.place_of_supply ?? '' } : {});
  const { values, change, busy, submit } = form, currency = values.currency as Currency;
  function leftToBill(project: ProjectRow) {
    const agreed = calculateProject(project, [], []).expected;
    return uninvoicedFee(project, agreed, priorCalcs);
  }
  const partsOf = (project: ProjectRow) => projectParts(project, calculateProject(project, [], []).expected, repos.quotations.listByProject(project.id), priorCalcs);
  const stagesOf = (project: ProjectRow, part: string) => billingStages(repos.quotations.listByProject(project.id), prior)
    .filter(stage => part === PROJECT_FEE ? stage.quotation.kind === 'original' : stage.quotation.id === part);
  const openStages = (project: ProjectRow, part: ProjectPart) => stagesOf(project, part.id).filter(stage => !stage.invoice_id && stage.quotation.stages.length > 1 && (part.left == null || stage.amount <= part.left));

  const [items, setItems] = useState<InvoiceDraft[]>(() => {
    if (!row) {
      if (order) return order.items.map(fromSaved);
      if (startProject) return partDrafts(startProject.id, partsOf(startProject));
      if (startService && !prior.some(invoice => invoice.service_ids.includes(startService.id))) {
        return [{ ...fromAmount(startService.description, services.find(service => service.id === startService.id)?.amount ?? null), service_id: startService.id }];
      }
      return [];
    }
    const saved = invoiceItems(row);
    const lines = saved.map(item => fromSaved(oldProject && !order && !item.service_id ? { ...item, project_id: oldProject.id } : item));
    let unitemized = Math.max(0, row.billed_amount - (row.reimbursement_amount ?? 0) - invoiceItemsTotal(saved));
    const legacyServices = services.filter(service => row.service_ids.includes(service.id) && !saved.some(item => item.service_id === service.id));
    const savedServiceTotal = invoiceItemsTotal(saved.filter(item => item.service_id));
    const serviceTotal = legacyServices.reduce((sum, service) => sum + (service.amount ?? 0), 0);
    const legacyServiceTotal = Math.min(unitemized, Math.max(0, (row.billed_service_amount ?? serviceTotal) - savedServiceTotal));
    let weight = 0, allocated = 0;
    for (const service of legacyServices) {
      weight += serviceTotal ? service.amount ?? 0 : 1;
      const next = Math.round(weight * legacyServiceTotal / (serviceTotal || legacyServices.length));
      lines.push({ ...fromAmount(service.description, next - allocated), service_id: service.id });
      allocated = next;
    }
    unitemized -= allocated;
    if (oldProject && !order) {
      const inLines = new Set(saved.flatMap(item => item.stage_keys ?? []));
      const stage_keys = invoiceStages(row).filter(key => !inLines.has(key));
      if (unitemized || stage_keys.length || !lines.some(item => item.project_id === oldProject.id)) {
        lines.push({ ...fromAmount(oldProject.name, unitemized), project_id: oldProject.id, stage_keys });
      }
    } else if (unitemized) lines.push(fromAmount('Other Charges', unitemized));
    if (order) return lines;
    // Each project shows all of its parts again, ticked where this invoice bills them. Older invoices hold them in one figure.
    const result: InvoiceDraft[] = [], done = new Set<string>();
    for (const line of lines) {
      const project = line.project_id ? repos.projects.getById(line.project_id) : null;
      const same = lines.filter(item => item.project_id === line.project_id);
      const wholeProject = (item: InvoiceDraft) => !!item.part_id || (isPlain(item) && (same.length === 1 || item.description === project?.name));
      if (!project || !wholeProject(line)) { result.push(line); continue; }
      if (done.has(project.id)) continue;
      done.add(project.id);
      const parts = partsOf(project), billed = new Map<string, { amount: number; stage_keys: string[] }>();
      const add = (part: string, amount: number, keys: readonly string[] = []) => {
        const id = parts.some(item => item.id === part) ? part : parts[0]!.id, now = billed.get(id);
        billed.set(id, { amount: (now?.amount ?? 0) + amount, stage_keys: [...now?.stage_keys ?? [], ...keys] });
      };
      for (const item of same.filter(wholeProject)) {
        if (item.part_id) add(item.part_id, draftAmount(item), item.stage_keys);
        else for (const share of splitAcrossParts(draftAmount(item), item.stage_keys ?? [], parts, repos.quotations.listByProject(project.id))) add(share.part_id, share.amount, share.stage_keys);
      }
      result.push(...partDrafts(project.id, parts, billed));
    }
    return result;
  });
  const [source, setSource] = useState<'Project' | 'Service'>();
  const [expenseIds, setExpenseIds] = useState<string[]>(expenses.filter(item => item.invoice_id === row?.id).map(item => item.id));
  const linkedProjects = new Set(items.flatMap(item => item.project_id ? [item.project_id] : []));
  const legacyOrderProject = order?.project_id ?? null;
  if (legacyOrderProject) linkedProjects.add(legacyOrderProject);
  const linkedServices = new Set(items.flatMap(item => item.service_id ? [item.service_id] : []));
  const alreadyBilled = new Set(prior.flatMap(invoice => [...invoice.service_ids]));
  const fixedCurrency = !!order || linkedProjects.size > 0 || linkedServices.size > 0;
  const fixedCustomer = !!order || linkedProjects.size > 0 || linkedServices.size > 0;
  const projects = repos.projects.list().filter(project => project.customer_id === values.customer);
  const selectableServices = services.filter(service => service.customer_id === values.customer && !linkedServices.has(service.id) &&
    !alreadyBilled.has(service.id) && !!service.amount && (!items.length || service.currency === currency) &&
    (!linkedProjects.size || !service.linked_project_id || linkedProjects.has(service.linked_project_id)));

  const refunds = new Map<string, number>();
  for (const item of repos.moneyIn.list()) if (item.expense_id) refunds.set(item.expense_id, (refunds.get(item.expense_id) ?? 0) + item.amount);
  const billable = (item: (typeof expenses)[number]) => row && item.invoice_id === row.id ? item.billed_amount ?? item.project_amount ?? 0 : billableAmount(item, refunds.get(item.id) ?? 0);
  const extra = expenses.filter(item => !!item.project_id && linkedProjects.has(item.project_id) && item.cost_treatment === 'excluded' && item.project_currency === currency &&
    (!item.invoice_id || item.invoice_id === row?.id) && billable(item) > 0);
  const selectedExpenses = extra.filter(item => expenseIds.includes(item.id));
  const expensesOf = (project: string) => extra.filter(item => item.project_id === project).map(item => ({ id: item.id, name: item.description, amount: billable(item) }));
  const pickExpense = (id: string, on: boolean) => setExpenseIds(current => on ? [...current, id] : current.filter(item => item !== id));
  // Expenses are ticked inside their project. One whose project is not listed as such keeps its own list.
  const otherExpenses = extra.filter(item => !items.some(line => line.part_id && line.project_id === item.project_id));
  const openExpenses = (project: ProjectRow) => expenses.reduce((sum, item) => item.project_id === project.id && !item.invoice_id && item.cost_treatment === 'excluded' &&
    item.project_currency === project.contract_currency ? sum + Math.max(0, billable(item)) : sum, 0);
  const selectableProjects = projects.filter(project => !linkedProjects.has(project.id) && isBillable(project, leftToBill(project), openExpenses(project)) &&
    (!items.length || !project.contract_currency || project.contract_currency === currency));
  const reimbursement = selectedExpenses.reduce((sum, item) => sum + billable(item), 0);

  const banks = accountsFor(accounts, 'receive_payments', row?.pay_to_bank_id).filter(item => item.currency === currency || item.currency === values.alt);
  const usable = (bank?: string | null) => banks.find(item => item.id === bank)?.id;
  const bank = usable(values.bank) ?? usable(latest(values.customer)?.pay_to_bank_id) ?? usable(repos.settings.get(defaultAccountKey(currency))) ?? (banks.length === 1 ? banks[0]!.id : '');
  const currencies = currencyOptions(accounts, row?.currency, row?.alt_currency, currency, values.alt);
  const alternatives = currencies.filter(item => item.value !== currency);
  const setCurrency = (value: Currency) => { change('currency', value); change('alt', ''); change('altAmount', ''); change('bank', ''); setExpenseIds([]); };
  const editItem = (id: string, patch: Partial<InvoiceDraft>) => {
    setItems(current => current.map(item => item.id === id ? { ...item, ...patch } : item));
    form.setError('');
  };
  const remove = (id: string) => { setItems(current => current.filter(item => item.id !== id)); form.setError(''); };
  const cards = items.filter(item => !item.part_id && !(item.service_id && isPlain(item)));
  const total = items.reduce((sum, item) => item.off ? sum : sum + draftAmount(item), reimbursement);

  // A new invoice starts from what the quotation, the customer and their last invoice already say. Anything typed wins.
  const customerState = gstinState(customers.find(item => item.id === values.customer)?.tax_id), previous = latest(values.customer), businessState = gstinState(repos.settings.get('tax_id'));
  const quoted = new Set([...linkedProjects].flatMap(project => repos.quotations.listByProject(project).filter(item => item.status === 'Approved' && item.tax_pct && /gst/i.test(item.tax_label ?? '')).map(item => item.tax_pct!)));
  const takesGst = currency === 'INR' || row?.gst_rate != null || repos.settings.get('tax_id_label') === 'GSTIN' || !!businessState;
  const gstRate = tax.gst ?? (quoted.size === 1 ? String([...quoted][0]) : previous?.gst_rate == null ? '' : String(previous.gst_rate));
  const hsn = tax.hsn ?? previous?.hsn_sac ?? '', supply = tax.supply ?? customerState ?? previous?.place_of_supply ?? '';
  const gst = takesGst && gstRate ? invoiceGst({ billed_amount: total, gst_rate: Number(gstRate), place_of_supply: supply || null }, businessState) : null;
  const gstLines: [string, string][] = !gst ? [] : [['Taxable Value', formatMoney(gst.taxable, currency)],
    ...(gst.igst ? [['IGST', formatMoney(gst.igst, currency)]] : gst.cgst ? [['CGST', formatMoney(gst.cgst, currency)], ['SGST', formatMoney(gst.sgst!, currency)]] : [['GST Included', formatMoney(gst.gst, currency)]]) as [string, string][]];

  function pickProject(id: string) {
    const project = selectableProjects.find(item => item.id === id);
    if (!project) return;
    if (!items.length && project.contract_currency && project.contract_currency !== currency) setCurrency(project.contract_currency);
    setItems(current => [...current, ...partDrafts(project.id, partsOf(project))]);
  }
  function pickService(id: string) {
    const service = selectableServices.find(item => item.id === id);
    if (!service) return;
    if (!items.length && service.currency !== currency) setCurrency(service.currency);
    setItems(current => [...current, { ...fromAmount(service.description, service.amount), service_id: id }]);
  }

  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: row ? 'Edit Invoice' : 'New Invoice' }}/>
    <Rows>
      {order && <ValueRow label="Sales Order" value={order.code}/>}
      {fixedCustomer ? <ValueRow label="Customer" value={customers.find(item => item.id === values.customer)?.client_name ?? 'Customer'}/>
        : <Dropdown look="row" label="Customer" placeholder="Select" options={customers.map(item => ({ value: item.id, label: item.client_name }))}
          value={values.customer} onChange={value => { change('customer', value); if (!items.length) setCurrency(usualCurrency(value)); }}/>}
      {fixedCurrency || currencies.length === 1 ? <ValueRow label="Currency" value={currency}/>
        : <Dropdown look="row" label="Currency" options={currencies} value={currency} onChange={value => setCurrency(value as Currency)}/>}
      <Dropdown look="row" label="Account" placeholder="Select" options={banks.map(item => ({ value: item.id, label: `${accountName(item)}, ${item.currency}` }))} value={bank} onChange={value => change('bank', value)}/>
      <DateField look="row" label="Date" value={values.date} onChange={value => change('date', value)}/>
    </Rows>
    <Section title="Invoice Items">
      {items.map(item => {
        if (item.part_id) {
          const project = projects.find(project => project.id === item.project_id), lines = items.filter(line => line.part_id && line.project_id === item.project_id);
          return project && lines[0] === item ? <FormMotion key={item.id}><ProjectLines name={project.name} currency={currency} lines={lines} parts={partsOf(project)}
            stages={part => modules.quotations ? openStages(project, part) : []} expenses={expensesOf(project.id)} picked={expenseIds} onEdit={editItem} onPickExpense={pickExpense}
            onRemove={() => { setItems(current => current.filter(line => line.project_id !== project.id)); setExpenseIds(current => current.filter(id => !expensesOf(project.id).some(item => item.id === id))); form.setError(''); }}/></FormMotion> : null;
        }
        if (!item.service_id || !isPlain(item)) return <FormMotion key={item.id}><ItemCard item={item} number={cards.indexOf(item) + 1} currency={currency}
          pricing={{ value: item.pricing, onChange: pricing => editItem(item.id, { pricing }) }}
          onChange={draft => editItem(item.id, draft)} onRemove={() => remove(item.id)}/></FormMotion>;
        return <FormMotion key={item.id}><Rows>
          <View className="flex-row items-center justify-between gap-2 px-4 min-h-14">
            <View className="flex-1 py-2"><Text className="text-sm text-muted">Service</Text>
              <Text className="font-semibold text-foreground">{item.description}</Text></View>
            <PressableFeedback accessibilityRole="button" accessibilityLabel={`Remove ${item.description}`} className="size-11 items-center justify-center" onPress={() => remove(item.id)}>
              <SvgXml xml={icons.close.replace(/black/g, foreground)} width={18} height={18}/>
            </PressableFeedback>
          </View>
          <InputRow label={`Amount (${currency})`} value={item.rate} keyboardType="decimal-pad" onChangeText={rate => editItem(item.id, { rate })}/>
        </Rows></FormMotion>;
      })}
      {!order && (modules.projects || modules.services) && <View className="flex-row gap-2">
        {modules.projects && <Button variant="outline" className="flex-1" isDisabled={!values.customer} onPress={() => setSource('Project')}>Add Project</Button>}
        {modules.services && <Button variant="outline" className="flex-1" isDisabled={!values.customer} onPress={() => setSource('Service')}>Add Service</Button>}
      </View>}
      <CatalogPicker items={repos.catalog.list()} currency={currency} onPick={item => setItems(current => [...current, catalogDraft(item, currency)])}/>
      <Button variant="outline" onPress={() => setItems(current => [...current, fromAmount('', null)])}>Add One-Off Item</Button>
    </Section>
    {otherExpenses.length > 0 && <Section title="Billable Expenses">
      <Rows>{otherExpenses.map(item => <CheckRow key={item.id} label={item.description} value={formatMoney(billable(item), currency)} on={expenseIds.includes(item.id)} onChange={on => pickExpense(item.id, on)}/>)}</Rows>
    </Section>}
    <AdditionalDetails summary={[gst && `GST ${gstRate}%`, values.due && 'Due Date', values.alt].filter(Boolean).join(', ')} initiallyOpen={!!row && !!(row.alt_currency || row.due_date || row.gst_rate != null)}><Rows>
      <DateField look="row" label="Due Date" value={values.due} onChange={value => change('due', value)}/>
      {!!values.due && <ValueRow label="No Due Date" value="Clear" onPress={() => change('due', '')}/>}
      {takesGst && <Dropdown look="row" label="GST Rate" options={[{ value: '', label: 'Not Entered' }, ...gstRates(gstRate ? Number(gstRate) : null)]} value={gstRate} onChange={gst => setTax({ ...tax, gst })}/>}
      {takesGst && !!gstRate && <InputRow label="HSN/SAC" value={hsn} onChangeText={hsn => setTax({ ...tax, hsn })} placeholder="Optional" keyboardType="number-pad"/>}
      {takesGst && !!gstRate && <Dropdown look="row" label="Place of Supply" placeholder="Select" options={GST_STATES.map(([value, label]) => ({ value, label }))} value={supply} onChange={supply => setTax({ ...tax, supply })}/>}
      {alternatives.length > 0 && <Dropdown look="row" label="Second Currency" options={[{ value: '', label: 'None' }, ...alternatives]} value={values.alt}
        onChange={value => { change('alt', value); change('altAmount', ''); change('bank', ''); }}/>}
      {!!values.alt && <InputRow label={`Total (${values.alt})`} value={values.altAmount} onChangeText={value => change('altAmount', value)} placeholder="Required" keyboardType="decimal-pad"/>}
    </Rows></AdditionalDetails>
    {(reimbursement > 0 || gstLines.length > 0) && <Outcome lines={[...(reimbursement > 0 ? [['Expenses Included', formatMoney(reimbursement, currency)] as const] : []), ...gstLines]}/>}
    <View className="flex-row items-center justify-between gap-4 rounded-2xl bg-ink-500 p-4" accessibilityLiveRegion="polite">
      <Text className="font-medium text-snow-500">Invoice Total</Text>
      <ValuePop value={total}><Text className="font-display text-xl tabular-nums text-lime-500">{formatMoney(total, currency)}</Text></ValuePop>
    </View>
    {!customers.length && <Button variant="outline" onPress={() => router.push('/customer')}>New Customer</Button>}
    {!banks.length && <Button variant="outline" onPress={() => router.push(accounts.length ? '/banks' : '/bank')}>{accounts.length ? 'Payment Methods' : 'New Account'}</Button>}
    {!!form.error && <FormMotion key={form.error} shake><Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert></FormMotion>}
    <LimeButton isDisabled={busy || !bank || !values.customer || !total} onPress={() => void submit(async () => {
      if (id && !row) throw new Error('Invoice not found.');
      if (salesOrderId && !order) throw new Error('Sales order not found.');
      const empty = items.find(item => item.part_id && !item.off && !draftAmount(item));
      if (empty) throw new Error(`Enter an amount for ${empty.description}, or untick it.`);
      const lines: InvoiceItem[] = items.filter(item => !item.off).map(({ description, pricing, quantity, unit, rate, discount, project_id, service_id, stage_keys, part_id }) => {
        const line = { description, pricing, quantity: Number(quantity), unit, rate: amountMinor(rate, true), discount_pct: draftDiscount(discount), project_id, service_id, stage_keys };
        const project = part_id && projects.find(item => item.id === project_id), part = project && partsOf(project).find(item => item.id === part_id);
        if (!project || !part) return line;
        // Billing all of a part bills every payment stage in it.
        const stages = stagesOf(project, part.id), whole = line.rate === part.price && stages.every(stage => !stage.invoice_id) && stages.reduce((sum, stage) => sum + stage.amount, 0) <= line.rate;
        return { ...line, part_id, stage_keys: whole ? stages.map(stage => stage.key) : stage_keys?.length ? stage_keys : stagesFor(line.rate, openStages(project, part)).map(stage => stage.key),
          pct: part.price != null && line.rate < part.price ? partPct(line.rate, part.price) || undefined : undefined };
      });
      // An invoice for only a project's expenses still has to name the project.
      for (const project of projects) if (linkedProjects.has(project.id) && project.id !== legacyOrderProject && !lines.some(line => line.project_id === project.id) && selectedExpenses.some(item => item.project_id === project.id)) {
        lines.push({ description: project.name, pricing: 'fixed', quantity: 1, unit: '', rate: 0, project_id: project.id });
      }
      const input = { items: lines, sales_order_id: salesOrderId, project_id: legacyOrderProject,
        quote_stages: legacyOrderProject && row ? invoiceStages(row) : [], invoice_date: values.date, customer_id: values.customer,
        currency, pay_to_bank_id: bank, billed_amount: invoiceItemsTotal(lines) + reimbursement, invoice_pct: null, service_ids: [],
        alt_currency: values.alt ? values.alt as Currency : null, alt_amount: values.alt ? amountMinor(values.altAmount) : null,
        expense_ids: selectedExpenses.map(item => item.id), due_date: values.due || null,
        gst_rate: takesGst && gstRate ? Number(gstRate) : null, hsn_sac: takesGst && gstRate ? hsn : null, place_of_supply: takesGst && gstRate ? supply || null : null,
      };
      const saved = row ? await repos.invoices.update(row.id, input) : await repos.invoices.create(input);
      router.replace({ pathname: '/invoice-detail', params: { id: saved.id } });
    })}>Save Invoice</LimeButton>
    {source && <InvoiceSourcePicker key={source} source={source} onClose={() => setSource(undefined)}
      options={source === 'Project'
        ? selectableProjects.map(project => {
          const left = leftToBill(project) ?? 0, costs = openExpenses(project), money = (value: number) => formatMoney(value, project.contract_currency ?? currency);
          return { id: project.id, name: project.name, detail: [left > 0 && `${money(left)} left to invoice`, costs > 0 && `${money(costs)} in expenses`].filter(Boolean).join(', ') };
        })
        : selectableServices.map(service => ({ id: service.id, name: service.description,
          detail: [formatMoney(service.amount ?? 0, service.currency), projects.find(project => project.id === service.linked_project_id)?.name, service.service_month].filter(Boolean).join(', ') }))}
      onPick={source === 'Project' ? pickProject : pickService}/>}
  </FormScroll>;
}
