import { Stack } from 'expo-router';
import { PressableFeedback, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';
import { MoreMenu, type MenuAction } from './MoreMenu';

type Action = { icon: keyof typeof icons; label: string; onPress: () => void; disabled?: boolean };

/** Secondary actions for a whole record, such as Edit or Share: small icons in the top right corner of its screen. Rare ones, such as Delete, go under `more`. */
export function HeaderActions({ actions, more = [], title }: { actions: Action[]; more?: MenuAction[]; title?: string }) {
  const foreground = String(useThemeColor('foreground'));
  return <Stack.Screen options={{ ...(title ? { title } : {}), headerRight: () => <View className="flex-row">
    {actions.map(({ icon, label, onPress, disabled }) => <PressableFeedback key={label} accessibilityRole="button" accessibilityLabel={label} isDisabled={disabled} onPress={onPress} className="size-11 items-center justify-center rounded-full">
      <SvgXml xml={icons[icon].replace(/black/g, foreground)} width={22} height={22}/>
    </PressableFeedback>)}
    <MoreMenu label="More Actions" items={more}/>
  </View> }}/>;
}
