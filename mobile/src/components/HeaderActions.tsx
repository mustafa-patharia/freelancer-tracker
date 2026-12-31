import { Stack } from 'expo-router';
import { PressableFeedback, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';
import { MoreMenu, type MenuAction } from './MoreMenu';

type Action = { icon: keyof typeof icons; label: string; onPress: () => void; disabled?: boolean; danger?: boolean };

/** Empty space at the end of a drawing, beyond the usual 2. The last icon moves out by it, to end on the screen's 16 edge. */
const EMPTY: Partial<Record<keyof typeof icons, number>> = { edit: 1, share: 2 };

/** Secondary actions for a whole record, such as Edit or Share: small icons in the top right corner of its screen. Rare ones go under `more`. */
export function HeaderActions({ actions, more = [], title }: { actions: Action[]; more?: MenuAction[]; title?: string }) {
  const [foreground, red] = useThemeColor(['foreground', 'danger']);
  return <Stack.Screen options={{ ...(title ? { title } : {}), headerRight: () => <View className="flex-row">
    {actions.map(({ icon, label, onPress, disabled, danger }, index) => <PressableFeedback key={label} accessibilityRole="button" accessibilityLabel={label} isDisabled={disabled} onPress={onPress} style={index === actions.length - 1 && !more.length ? { marginRight: -(EMPTY[icon] ?? 0) } : undefined} className="size-11 items-center justify-center rounded-full">
      <SvgXml xml={icons[icon].replace(/black/g, String(danger ? red : foreground))} width={24} height={24}/>
    </PressableFeedback>)}
    {!!more.length && <View className="-mr-1"><MoreMenu label="More Actions" items={more}/></View>}
  </View> }}/>;
}
