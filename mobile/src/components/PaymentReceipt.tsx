import { useMemo } from 'react';
import { View } from 'react-native';
import { Text } from './Text';
import type { PaymentRow } from '../../../src/data/types';
import { useAppData } from '../lib/app-data';
import { useForm } from '../lib/form';
import { openReceipt, pickReceipt } from '../lib/receipt';
import ReceiptField from './ReceiptField';
import { showPopUp } from '../lib/pop-up';

/** The receipt of a saved payment. Changes save at once and never touch the locked amounts. */
export default function PaymentReceipt({ payment, onChanged }: { payment: PaymentRow; onChanged: () => void }) {
  const { repos } = useAppData();
  const form = useForm({});
  const receipt = repos.paymentReceipts.getByPayment(payment.id);
  const id = receipt?.id, isImage = !!receipt?.mime_type.startsWith('image/');
  const data = useMemo(() => id && isImage ? repos.paymentReceipts.data(id) : null, [repos, id, isImage]);
  const save = async (next: Awaited<ReturnType<typeof pickReceipt>>) => { await repos.paymentReceipts.save(payment.id, next); onChanged(); };
  return <View className="gap-2">
    <ReceiptField receipt={receipt} data={data} busy={form.busy} locked={!!payment.voided_at}
      onChoose={() => void form.submit(async () => { const next = await pickReceipt(); if (next) await save(next); })}
      onRemove={() => showPopUp('Delete Receipt', 'The file is deleted from the app. The payment stays.', [{ text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => void form.submit(() => save(null)) }])}
      onOpen={() => void form.submit(async () => {
        const file = receipt && repos.paymentReceipts.data(receipt.id);
        if (!file) throw new Error('Receipt not found.');
        await openReceipt(receipt, file);
      })}/>
    {!!form.error && <Text className="font-normal text-danger" accessibilityLiveRegion="polite">{form.error}</Text>}
  </View>;
}
