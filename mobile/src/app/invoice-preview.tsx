import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Chip, Separator } from 'heroui-native';
import { Alert, Card, Squircle } from '../components/surfaces';
import { ScrollView, Text, View } from 'react-native';
import { LimeButton } from '../components/LimeButton';
import { formatMoney } from '../../../src/domain';
import { invoiceDocument } from '../../../src/pdf/invoice';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { useForm } from '../lib/form';
import { readInvoice, shareInvoice } from '../lib/invoice-share';

type Money = { value: number; currency: Parameters<typeof formatMoney>[1] };
const money = (amount: Money) => formatMoney(amount.value, amount.currency);

function Party({ label, lines }: { label: string; lines: string[] }) {
  return <View className="flex-1 gap-1">
    <Text className="font-medium text-muted text-xs">{label}</Text>
    {lines.map((line, index) => <Text key={index} className={index ? 'font-normal text-muted text-sm' : 'font-semibold text-foreground'}>{line}</Text>)}
  </View>;
}

function Row({ label, detail, amount }: { label: string; detail?: string | null; amount: Money }) {
  return <View className="flex-row justify-between gap-4">
    <View className="flex-1"><Text className="font-normal text-foreground">{label}</Text>{!!detail && <Text className="font-normal text-muted text-sm">{detail}</Text>}</View>
    <Text className="font-semibold text-foreground tabular-nums">{money(amount)}</Text>
  </View>;
}

/** The invoice as the client gets it, drawn in the app's own style. It prints the same content as the PDF. */
export default function InvoicePreviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repos } = useAppData();
  useRefreshOnFocus();
  const form = useForm({});
  const content = readInvoice(repos, id);
  if (!content) return <Text className="font-normal text-foreground p-5">Invoice not found.</Text>;
  const doc = invoiceDocument(content);
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: `${doc.title} Preview` }}/>
    {!content.profile.name && <Alert status="warning"><Alert.Indicator/><Alert.Content>
      <Alert.Title>Add Your Business Name</Alert.Title><Alert.Description>It is printed at the top of every invoice.</Alert.Description>
      <Button size="sm" variant="ghost" className="mt-3" onPress={() => router.push('/business')}>Open Business Details</Button>
    </Alert.Content></Alert>}
    <Card className="p-0">
      <View className="p-5 gap-3"><Squircle top className="bg-ink-500"/>
        <View className="flex-row items-center justify-between gap-3">
          <Text accessibilityRole="header" className="font-display text-snow-500 text-2xl flex-1">{doc.title}</Text>
          <Chip variant="soft" color={doc.paid ? 'success' : 'warning'}>{doc.status}</Chip>
        </View>
        <Text className="font-normal text-silver-300">{doc.code}, {doc.date}</Text>
      </View>
      <View className="p-5 gap-5">
        <View className="flex-row gap-4"><Party label="From" lines={doc.from}/><Party label="Bill To" lines={doc.billTo}/></View>
        <Separator/>
        <View className="gap-3">{doc.items.map((item, index) => <Row key={index} label={item.description} detail={item.milestone && `Milestone ${item.milestone}`} amount={item.amount}/>)}</View>
        <Separator/>
        <View className="gap-2">{doc.totals.map((row, index) => <Row key={index} {...row}/>)}</View>
        <View className="flex-row items-end justify-between gap-4">
          <Text className="font-semibold text-foreground">Balance Due</Text>
          <Text className="font-display text-foreground text-2xl flex-shrink" numberOfLines={1} adjustsFontSizeToFit>{money(doc.balance)}</Text>
        </View>
        {doc.payments.length > 0 && <><Separator/><View className="gap-2">
          <Text className="font-medium text-muted text-xs">Payments Received</Text>
          {doc.payments.map((payment, index) => <Row key={index} label={payment.method} detail={payment.date} amount={payment.amount}/>)}
        </View></>}
        {doc.payTo && <><Separator/><View className="gap-2">
          <Party label={doc.payTo.title} lines={doc.payTo.lines}/>
          {doc.payTo.details.map(([label, value]) => <View key={label} className="flex-row justify-between gap-4"><Text className="font-normal text-muted text-sm">{label}</Text><Text selectable className="font-medium text-foreground text-sm flex-shrink">{value}</Text></View>)}
        </View></>}
        {!!doc.enquiries && <Text className="font-normal text-muted text-xs">Invoice Enquiries: {doc.enquiries}</Text>}
      </View>
    </Card>
    <LimeButton isDisabled={form.busy} onPress={() => void form.submit(() => shareInvoice(content))}>Share {doc.title} PDF</LimeButton>
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}
