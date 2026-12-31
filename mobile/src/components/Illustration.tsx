import { View } from 'react-native';
import { Text } from './Text';
import { SvgXml } from 'react-native-svg';
import { onDarkArt } from '../lib/art';
import { useDark } from '../lib/theme';

/** The drawing in shades that stand out from the card behind it. */
export function useArt(xml: string) { return useDark() ? onDarkArt(xml) : xml; }

/** The large animal panel and heading shared by onboarding and finished steps. */
export function Illustration({ xml, short = false }: { xml: string; short?: boolean }) {
  return <View className={'w-full items-center justify-center rounded-3xl bg-surface ' + (short ? 'h-56' : 'h-80')} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    <SvgXml xml={useArt(xml)} width="84%" height="84%"/>
  </View>;
}

export function Heading({ title, text }: { title: string; text: string }) {
  return <View className="gap-2">
    <Text className="font-display text-foreground text-title" accessibilityRole="header">{title}</Text>
    <Text className="font-normal text-muted text-base">{text}</Text>
  </View>;
}
