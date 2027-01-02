import type { ReactNode } from 'react';
import { router } from 'expo-router';
import { Button } from 'heroui-native';
import { Image, View } from 'react-native';
import { Text } from './Text';
import { formatMoney, type Currency } from '../../../src/domain';
import type { DocumentItem } from '../../../src/pdf/invoice';
import { Alert, Card, Squircle } from './surfaces';

/** The pieces a document preview is drawn from. They show the same content as its PDF. */
type Money = { value: number; currency: Currency };
export const showAmount = (amount: Money) => formatMoney(amount.value, amount.currency);

/** The logo goes last, so the names of both parties stay on one line. */
export function Party({ label, lines, logo }: { label: string; lines: string[]; logo?: string | null }) {
  return <View className="flex-1 gap-1">
    <Text className="font-medium text-muted text-xs">{label}</Text>
    {lines.map((line, index) => <Text key={index} className={index ? 'font-normal text-muted text-sm' : 'font-semibold text-foreground'}>{line}</Text>)}
    {!!logo && <View className="mt-2 self-start rounded-xl bg-white p-2"><Image source={{ uri: logo }} resizeMode="contain" style={{ width: 80, height: 32 }} accessibilityLabel="Customer Logo"/></View>}
  </View>;
}

export function AmountRow({ label, detail, amount }: { label: string; detail?: string | null; amount: Money }) {
  return <View className="flex-row justify-between gap-4">
    <View className="flex-1"><Text className="font-normal text-foreground">{label}</Text>{!!detail && <Text className="font-normal text-muted text-sm">{detail}</Text>}</View>
    <Text className="font-semibold text-foreground tabular-nums">{showAmount(amount)}</Text>
  </View>;
}

/** An invoice's item as a row: how it was worked out goes under its name. */
export const itemRow = (item: DocumentItem) => ({ label: item.description, amount: item.amount,
  detail: item.rate ? [`${item.quantity} × ${showAmount(item.rate)}`, item.discount].filter(Boolean).join(', ') : item.milestone && `Share ${item.milestone}` });

/** The sheet: a gunmetal head with the title and logo, and the content below. */
export function DocumentSheet({ title, logo, meta, badge, children }: { title: string; logo: string | null; meta: string; badge: ReactNode; children: ReactNode }) {
  return <Card className="p-0">
    <View className="p-4 gap-3"><Squircle top className="bg-ink-500"/>
      {!!logo && <View className="self-start rounded-xl bg-white p-2"><Image source={{ uri: logo }} resizeMode="contain" style={{ width: 96, height: 40 }} accessibilityLabel="Business Logo"/></View>}
      <View className="flex-row items-center justify-between gap-3">
        <Text accessibilityRole="header" className="font-display text-snow-500 text-2xl flex-1">{title}</Text>{badge}
      </View>
      <Text className="font-normal text-silver-300">{meta}</Text>
    </View>
    <View className="p-4 gap-4">{children}</View>
  </Card>;
}

export function BusinessNameMissing({ document }: { document: string }) {
  return <Alert status="warning"><Alert.Indicator/><Alert.Content>
    <Alert.Title>Business Name Missing</Alert.Title><Alert.Description>{`It is printed at the top of every ${document}.`}</Alert.Description>
    <Button size="sm" variant="ghost" className="mt-3" onPress={() => router.push('/business')}>Open Business Details</Button>
  </Alert.Content></Alert>;
}
