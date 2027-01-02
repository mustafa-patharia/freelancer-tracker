import { View } from 'react-native';
import { Text } from './Text';
import { SvgXml } from 'react-native-svg';
import { onDarkArt } from '../lib/art';
import { useDark } from '../lib/theme';
import { bankPatterns } from '../lib/patterns';

/** The drawing in shades that stand out from the card behind it. */
export function useArt(xml: string) { return useDark() ? onDarkArt(xml) : xml; }

/** The large animal panel and heading shared by onboarding and finished steps. */
const ILLUSTRATION_TONES = { plain: 'bg-surface', sage: 'bg-surface', lime: 'bg-tint-lime', orange: 'bg-tint-orange' };
const sagePattern = bankPatterns[0]!.replace(/#1D2D2C/g, '#A2C28A').replace(/#162222/g, '#789B67');
export type IllustrationTone = keyof typeof ILLUSTRATION_TONES;

export function Illustration({ xml, short = false, compact = false, tone = 'plain' }: { xml: string; short?: boolean; compact?: boolean; tone?: IllustrationTone }) {
  const size = compact ? 'size-20' : short ? 'w-full h-56' : 'w-full h-80';
  return <View className={`items-center justify-center overflow-hidden rounded-3xl ${size} ${ILLUSTRATION_TONES[tone]}`} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    {tone === 'sage' && <View pointerEvents="none" className="absolute right-0 bottom-0 z-0 opacity-25">
      <SvgXml xml={sagePattern} width={compact ? 32 : 112} height={compact ? 26 : 90}/>
    </View>}
    <View className="relative z-10 w-full h-full items-center justify-center">
      <SvgXml xml={useArt(xml)} width="84%" height="84%"/>
    </View>
  </View>;
}

export function Heading({ title, text }: { title: string; text: string }) {
  return <View className="gap-2">
    <Text className="font-display text-foreground text-title" accessibilityRole="header">{title}</Text>
    <Text className="font-normal text-muted text-base">{text}</Text>
  </View>;
}
