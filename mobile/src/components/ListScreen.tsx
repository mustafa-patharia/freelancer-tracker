import type { ComponentProps } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddButton } from './AddButton';
import { useTabBarSpace } from './TabBarFade';

type Props = ComponentProps<typeof Animated.ScrollView> & { add?: ComponentProps<typeof AddButton> | false };

/** A list of records. `add` puts the + button exactly where the tabs have it, so it stays within reach of the thumb. */
export function ListScreen({ add, children, ...props }: Props) {
  const { bottom } = useSafeAreaInsets(), space = useTabBarSpace();
  return <View className="flex-1 bg-background">
    <Animated.ScrollView className="flex-1" contentContainerClassName="px-5 pt-4 gap-4" contentContainerStyle={{ paddingBottom: add ? space : Math.max(bottom, 12) + 20 }} {...props}>{children}</Animated.ScrollView>
    {add && <View className="absolute right-5" style={{ bottom: Math.max(bottom, 12) }}><AddButton {...add}/></View>}
  </View>;
}
