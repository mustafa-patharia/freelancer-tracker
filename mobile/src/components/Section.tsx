import type { ReactNode } from 'react';
import { PressableFeedback, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { Text } from './Text';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';

/** A titled part of a screen. It stands 24 from what is above it (the screen's 16 and 8 of its own) and its title 12 from its content,
 * so the title clearly belongs to what is below. `add` is the small + at the end of the title line, always lighter than the title. */
export function Section({ title, add, action, children }: { title?: string; add?: { label: string; onPress: () => void } | false; action?: ReactNode; children: ReactNode }) {
  const ink = String(useThemeColor('foreground'));
  return <View className={title ? 'pt-2 gap-3' : undefined}>
    {!!title && <View className="flex-row items-center justify-between gap-3">
      <Text accessibilityRole="header" className="flex-1 font-display text-foreground text-xl">{title}</Text>{action}
      {!!add && <PressableFeedback accessibilityRole="button" accessibilityLabel={add.label} hitSlop={6} onPress={add.onPress} className="size-8 items-center justify-center rounded-full bg-tint-neutral">
        <SvgXml xml={icons.plus.replace(/black/g, ink)} width={18} height={18}/>
      </PressableFeedback>}
    </View>}
    {children}
  </View>;
}
