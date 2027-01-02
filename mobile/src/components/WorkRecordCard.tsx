import type { ReactNode } from 'react';
import { PressableFeedback, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';
import { CustomerAvatar } from './CustomerAvatar';
import { Card } from './surfaces';
import { Text } from './Text';

const tones = {
  neutral: { surface: 'bg-background', avatar: 'bg-tint-neutral', text: 'text-foreground', label: 'text-muted' },
  lime: { surface: 'bg-tint-lime', avatar: 'bg-tint-lime', text: 'text-on-lime', label: 'text-on-lime' },
  orange: { surface: 'bg-tint-orange', avatar: 'bg-tint-orange', text: 'text-on-orange', label: 'text-on-orange' },
} as const;

type Tone = keyof typeof tones;
type Metric = readonly [label: string, value: string];

export function WorkRecordCard({ name, subtitle, party, tone = 'neutral', timing, overdue, onPress, accessibilityLabel, children }: {
  name: string; subtitle: string; party: string; tone?: Tone;
  timing?: string | null; overdue?: boolean; onPress: () => void; accessibilityLabel: string; children: ReactNode;
}) {
  const muted = String(useThemeColor('muted')), color = tones[tone];
  return <PressableFeedback accessibilityRole="button" accessibilityLabel={accessibilityLabel} className="rounded-3xl" onPress={onPress}>
    <Card><Card.Body className="gap-4">
      <View className="flex-row items-center gap-4">
        <CustomerAvatar name={party} size="lg" className={color.avatar} textClassName={color.text}/>
        <View className="flex-1 gap-1">
          <Text className="font-display text-xl text-foreground" numberOfLines={2}>{name}</Text>
          <Text className="font-normal text-muted" numberOfLines={1}>{subtitle}</Text>
        </View>
        <View className="rotate-180"><SvgXml xml={icons['chevron-left'].replace(/black/g, muted)} width={16} height={16}/></View>
      </View>
      {children}
      {!!timing && <View className="flex-row items-center gap-2">
        <SvgXml xml={icons.calendar.replace(/black/g, muted)} width={16} height={16}/>
        <Text className={`font-medium ${overdue ? 'text-danger' : 'text-muted'}`}>{timing}</Text>
      </View>}
    </Card.Body></Card>
  </PressableFeedback>;
}

export function WorkRecordSummary({ label, value, tone = 'neutral', metrics = [], progress }: {
  label: string; value?: string | null; tone?: Tone; metrics?: readonly Metric[]; progress?: { label: string; percent: number };
}) {
  const color = tones[tone];
  return <View className={`gap-2 rounded-xl p-4 ${color.surface}`}>
    <View className="flex-row items-center justify-between gap-4">
      <Text className={`font-medium ${color.label}`}>{label}</Text>
      {!!value && <Text className={`flex-1 text-right font-semibold tabular-nums ${color.text}`} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>}
    </View>
    {progress && <View accessibilityRole="progressbar" accessibilityLabel={progress.label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} className="h-2 overflow-hidden rounded-full bg-surface">
      <View className="h-full rounded-full bg-lime-700" style={{ width: `${progress.percent}%` }}/>
    </View>}
    {metrics.length > 0 && <View className="flex-row justify-between gap-4">{metrics.map(([label, amount], index) =>
      <View key={label} className={`flex-1 ${index > 0 ? 'items-end' : ''}`}>
        <Text className={`font-normal text-xs ${color.label}`}>{label}</Text>
        <Text className={`font-semibold tabular-nums ${color.text}`} numberOfLines={1} adjustsFontSizeToFit>{amount}</Text>
      </View>)}</View>}
  </View>;
}
