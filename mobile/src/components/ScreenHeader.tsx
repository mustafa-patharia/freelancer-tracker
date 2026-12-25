import type { NativeStackHeaderProps } from 'expo-router/native-stack';
import { PressableFeedback, useThemeColor } from 'heroui-native';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';
import { useAmountsHidden } from '../lib/privacy';
import { AmountsToggle } from './AmountsToggle';

/** Height of a tab's own title line, so the content below starts at the same height on every screen. */
const TITLE = 51;
/** Drops the smaller title onto the tab title's baseline. */
const BASELINE = 9;

/** Screens that show amounts. Their title line always carries the eye, so amounts can be hidden again after showing them. */
const WITH_AMOUNTS = new Set(['reports', 'banks', 'bank-detail', 'transfers', 'legacy-expense', 'ledger', 'bills', 'bill-detail', 'services', 'service-detail', 'invoices', 'invoice-detail', 'invoice-picker', 'project-detail']);

/** The top of every screen outside the tabs. The title sits on the same line as the tab titles. */
export function ScreenHeader({ options, route, navigation, back }: NativeStackHeaderProps) {
  const foreground = String(useThemeColor('foreground')), { top } = useSafeAreaInsets();
  // Ask AI often has no amounts on screen, so its eye is there only while they are hidden.
  const hidden = useAmountsHidden(), eye = WITH_AMOUNTS.has(route.name) || (hidden && route.name === 'ask');
  return <View className="flex-row items-center gap-1 bg-background px-5" style={{ paddingTop: top + 20 + BASELINE, height: top + 20 + TITLE }}>
    {back && <PressableFeedback accessibilityRole="button" accessibilityLabel="Back" onPress={() => navigation.goBack()} className="-ml-3 size-11 items-center justify-center rounded-full">
      <SvgXml xml={icons['chevron-left'].replace(/black/g, foreground)} width={26} height={26}/>
    </PressableFeedback>}
    <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} className="flex-1 font-display text-2xl text-foreground">{options.title ?? route.name}</Text>
    <View className="-mr-2 flex-row">{eye && <AmountsToggle/>}{options.headerRight?.({ tintColor: foreground, canGoBack: !!back })}</View>
  </View>;
}
