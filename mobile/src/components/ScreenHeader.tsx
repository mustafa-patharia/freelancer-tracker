import type { NativeStackHeaderProps } from 'expo-router/native-stack';
import { PressableFeedback, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { Text } from './Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';
import { AmountsToggle } from './AmountsToggle';

/** Height of a tab's own title line, so the content below starts at the same height on every screen. */
const TITLE = 44;
/** Drops the smaller title onto the tab title's baseline. */
const BASELINE = 8;
/** What is seen lines up with the screen's 16 edges: the arrow starts on the left one, the title at 48, and the last icon ends on
 * the right one. The touch areas around them are 44 and reach to the edge of the screen. */

/** The top of every screen outside the tabs. The title sits on the same line as the tab titles. */
export function ScreenHeader({ options, route, navigation, back }: NativeStackHeaderProps) {
  const foreground = String(useThemeColor('foreground')), { top } = useSafeAreaInsets();
  const eye = route.name === 'banks' || route.name === 'bank-detail';
  return <View className="flex-row items-center gap-1 bg-background px-4" style={{ paddingTop: top + 16 + BASELINE, height: top + 16 + TITLE }}>
    {back && <PressableFeedback accessibilityRole="button" accessibilityLabel="Back" onPress={() => navigation.goBack()} className="-ml-4 pl-2 size-11 items-start justify-center rounded-full">
      <SvgXml xml={icons['chevron-left'].replace(/black/g, foreground)} width={24} height={24}/>
    </PressableFeedback>}
    <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} className="flex-1 font-display text-2xl text-foreground">{options.title ?? route.name}</Text>
    <View className="-mr-3 flex-row">{eye && <AmountsToggle/>}{options.headerRight?.({ tintColor: foreground, canGoBack: !!back })}</View>
  </View>;
}
