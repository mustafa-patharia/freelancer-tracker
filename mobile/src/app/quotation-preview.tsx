import { router, useLocalSearchParams } from 'expo-router';
import { Chip, Separator } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { quotationDocument } from '../../../src/pdf/quotation';
import { AmountRow, BusinessNameMissing, DocumentSheet, Party, showAmount } from '../components/DocumentParts';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import { Alert } from '../components/surfaces';
import { useAppData, useLiveData } from '../lib/app-data';
import { today, useForm } from '../lib/form';
import { readQuotation, shareQuotation } from '../lib/invoice-share';
import { QUOTATION_COLORS } from '../lib/quotations';

function Plain({ label, value }: { label: string; value: string }) {
  return <View className="flex-row justify-between gap-4"><Text className="flex-1 font-normal text-foreground">{label}</Text><Text className="font-medium text-foreground">{value}</Text></View>;
}

/** The quotation as the customer gets it, drawn in the app's own style. It prints the same content as the PDF. */
export default function QuotationPreviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), { repos } = useAppData();
  useLiveData();
  const form = useForm({}), content = readQuotation(repos, id);
  if (!content) return <Text className="font-normal text-foreground p-4">Quotation not found.</Text>;
  const doc = quotationDocument(content, today()), draft = content.quotation.status === 'Draft';
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions title="Quotation Preview" actions={draft ? [{ icon: 'edit', label: 'Edit Quotation', onPress: () => router.replace({ pathname: '/quotation', params: { id } }) }] : []}/>
    {!content.profile.name && <BusinessNameMissing document="quotation"/>}
    <DocumentSheet title={doc.title} logo={doc.logo} meta={`${doc.code}, ${doc.date}`} badge={doc.status !== 'Approved' && <Chip variant="soft" color={QUOTATION_COLORS[doc.status]}>{doc.status}</Chip>}>
      <View className="flex-row gap-4"><Party label="From" lines={doc.from}/><Party label="Prepared For" lines={doc.to} logo={doc.customerLogo}/></View>
      <Separator/>
      <View className="gap-2"><Plain label="Project" value={doc.project}/>{!!doc.standing && <Text className="font-normal text-muted text-sm">{doc.standing}</Text>}</View>
      <Separator/>
      <View className="gap-3">{doc.items.map((item, index) => <AmountRow key={index} label={item.description} detail={[`${item.quantity} × ${showAmount(item.rate)}`, item.discount].filter(Boolean).join(', ')} amount={item.amount}/>)}</View>
      <Separator/>
      {doc.totals.length > 0 && <View className="gap-2">{doc.totals.map(row => <AmountRow key={row.label} {...row}/>)}</View>}
      <View className="flex-row items-end justify-between gap-4"><Text className="font-semibold text-foreground">Total</Text><Text className="font-display text-foreground text-2xl flex-shrink" numberOfLines={1} adjustsFontSizeToFit>{showAmount(doc.total)}</Text></View>
      {!!doc.delivery && <><Separator/><View className="gap-2"><Text className="font-medium text-muted text-xs">Delivery Timeline</Text>
        {doc.timeline.map((step, index) => <Plain key={index} label={step.label} value={step.by ? `${step.days}, by ${step.by}` : step.days}/>)}
        <Plain label="Delivery" value={doc.delivery}/></View></>}
      {doc.stages.length > 0 && <><Separator/><View className="gap-2"><Text className="font-medium text-muted text-xs">Payment Schedule</Text>{doc.stages.map((stage, index) => <AmountRow key={index} label={`${stage.label}, ${stage.pct}`} amount={stage.amount}/>)}</View></>}
      {doc.words.map(item => <View key={item.label} className="gap-4"><Separator/><View className="gap-1"><Text className="font-medium text-muted text-xs">{item.label}</Text><Text className="font-normal text-foreground">{item.text}</Text></View></View>)}
      {!!doc.enquiries && <Text className="font-normal text-muted text-xs">Quotation Enquiries: {doc.enquiries}</Text>}
    </DocumentSheet>
    <LimeButton isDisabled={form.busy} onPress={() => void form.submit(async () => { await shareQuotation(repos, content); router.back(); })}>{draft ? 'Send Quotation' : 'Share PDF'}</LimeButton>
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}
