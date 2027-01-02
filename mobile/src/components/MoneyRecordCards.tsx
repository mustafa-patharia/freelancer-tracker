import { memo } from 'react';
import { router } from 'expo-router';
import { Chip, PressableFeedback, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { formatMoney, type InvoiceCalculation } from '../../../src/domain';
import type { InvoiceRow, PaymentRow } from '../../../src/data';
import { icons } from '../lib/icons';
import { showDate } from '../lib/dates';
import { CustomerAvatar } from './CustomerAvatar';
import { Card } from './surfaces';
import { Text } from './Text';

export const InvoiceRecordCard = memo(function InvoiceRecordCard({ invoice, calc, customer, context }: {
  invoice: InvoiceRow; calc: InvoiceCalculation; customer: string; context?: string;
}) {
  const paid = calc.status === 'PAID';
  const received = Math.max(0, Math.min(calc.applied, invoice.billed_amount));
  const progress = Math.round(received * 100 / Math.max(1, invoice.billed_amount));
  const due = formatMoney(calc.receivable, calc.paid_currency);
  const tone = paid ? 'bg-tint-lime' : 'bg-tint-orange';
  const onTone = paid ? 'text-on-lime' : 'text-on-orange';
  return <PressableFeedback accessibilityRole="button" accessibilityLabel={`${customer}, ${invoice.code}, ${paid ? 'settled' : due + ' due'}`}
    onPress={() => router.push({ pathname: '/invoice-detail', params: { id: invoice.id } })} className="rounded-3xl">
    <Card><Card.Body className="gap-3">
      <View className="flex-row gap-3 items-center">
        <CustomerAvatar name={customer} className={tone} textClassName={onTone}/>
        <View className="flex-1"><Text className="font-semibold text-foreground" numberOfLines={1}>{customer}</Text>
          <Text className="font-normal text-muted text-sm" numberOfLines={1}>{invoice.code}, {showDate(invoice.invoice_date)}</Text></View>
        <Text className="max-w-[45%] font-display text-lg text-foreground tabular-nums" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(invoice.billed_amount, invoice.currency)}</Text>
      </View>
      {!!context && <Text className="font-normal text-muted text-sm" numberOfLines={1}>{context}</Text>}
      <View className={`rounded-xl p-3 gap-2 ${tone}`}>
        <View className="flex-row items-center justify-between gap-3">
          <Text className={`font-medium text-sm ${onTone}`}>{paid ? (calc.approved_shortfall ? 'Shortfall accepted' : 'Collected') : 'Balance due'}</Text>
          <Text className={`font-semibold tabular-nums ${onTone}`}>{paid ? formatMoney(received, invoice.currency) : due}</Text>
        </View>
        {progress > 0 && !paid && <View accessibilityRole="progressbar" accessibilityLabel="Share collected"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="h-2 rounded-full bg-surface overflow-hidden">
          <View className="h-full rounded-full bg-lime-700" style={{ width: `${progress}%` }}/>
        </View>}
      </View>
    </Card.Body></Card>
  </PressableFeedback>;
});

export const PaymentRecordCard = memo(function PaymentRecordCard({ payment, title, account, invoiceCode }: {
  payment: PaymentRow; title: string; account: string; invoiceCode?: string;
}) {
  const reversed = !!payment.voided_at || !!payment.reverses_payment_id;
  const received = payment.status === 'Received' && !reversed;
  const status = payment.voided_at ? 'Voided' : payment.reverses_payment_id ? 'Reversal' : payment.status;
  const ink = String(useThemeColor('foreground'));
  return <PressableFeedback accessibilityRole="button" accessibilityLabel={`${title}, ${payment.code}, ${status}, ${formatMoney(payment.amount, payment.currency)}`}
    onPress={() => router.push({ pathname: '/invoice-detail', params: { id: payment.invoice_id } })} className="rounded-3xl">
    <Card><Card.Body className="gap-4">
      <View className="flex-row items-center gap-4">
        <View className={`size-10 rounded-xl items-center justify-center ${received ? 'bg-tint-lime' : 'bg-tint-violet'}`}>
          <SvgXml xml={icons.payment.replace(/black/g, ink)} width={20} height={20}/>
        </View>
        <View className="flex-1"><Text className="font-semibold text-foreground" numberOfLines={1}>{title}</Text>
          <Text className="font-normal text-muted text-sm" numberOfLines={1}>{payment.code}{payment.date_received ? ', ' + showDate(payment.date_received) : ''}</Text></View>
        <Text className="max-w-[45%] font-display text-lg text-foreground tabular-nums" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(payment.amount, payment.currency)}</Text>
      </View>
      <View className="gap-2 rounded-xl bg-background p-4">
        <View className="flex-row items-center justify-between gap-4">
          <Text className="flex-1 font-medium text-foreground text-base" numberOfLines={1}>{account}</Text>
          <Chip variant="soft" color={received ? 'success' : reversed ? 'default' : 'warning'} size="sm" className="h-6">{status}</Chip>
        </View>
        {!!invoiceCode && <Text className="font-normal text-muted text-xs" numberOfLines={1}>For {invoiceCode}</Text>}
      </View>
    </Card.Body></Card>
  </PressableFeedback>;
});
