import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from './Text';
import { Card } from './surfaces';

const TONES = {
  plain: ['bg-surface', 'text-foreground', 'text-muted'],
  ink: ['bg-ink-500', 'text-snow-500', 'text-silver-300'],
  violet: ['bg-tint-violet-strong', 'text-on-violet', 'text-on-violet'],
} as const;

/** The first card of a record. What it is stands on the left, its status and amounts on the right, so both sides are used.
 * The status is said once, in `badge`: the card's colour never repeats it. */
export function SummaryCard({ title, detail, badge, label, amount, rows = [], tone = 'plain' }: {
  title: string; detail?: string; badge?: ReactNode; label: string; amount: string; rows?: readonly (readonly [string, string])[]; tone?: keyof typeof TONES;
}) {
  const [background, strong, soft] = TONES[tone];
  return <Card className={background}><Card.Body className="gap-4">
    <View className="flex-row items-start justify-between gap-4">
      <View className="flex-1 gap-1">
        <Text className={'font-display text-xl ' + strong}>{title}</Text>
        {!!detail && <Text className={'font-normal text-sm ' + soft}>{detail}</Text>}
      </View>
      {badge}
    </View>
    <View className="gap-2">
      <View className="flex-row items-baseline justify-between gap-4">
        <Text className={'font-normal ' + soft}>{label}</Text>
        <Text className={'shrink font-display text-3xl text-right ' + strong} numberOfLines={1} adjustsFontSizeToFit>{amount}</Text>
      </View>
      {rows.map(([name, value]) => <View key={name} className="flex-row justify-between gap-4">
        <Text className={'font-normal ' + soft}>{name}</Text><Text className={'font-semibold ' + strong}>{value}</Text>
      </View>)}
    </View>
  </Card.Body></Card>;
}

/** The status on a coloured `SummaryCard`, where a chip's own colours would not fit. */
export function SummaryBadge({ children, tone }: { children: string; tone: 'ink' | 'violet' }) {
  return <View className={'rounded-full px-3 py-1 ' + (tone === 'ink' ? 'bg-ink-400' : 'bg-tint-violet-soft dark:bg-violet-800')}>
    <Text className={'font-medium text-sm ' + (tone === 'ink' ? 'text-snow-500' : 'text-on-violet')}>{children}</Text>
  </View>;
}
