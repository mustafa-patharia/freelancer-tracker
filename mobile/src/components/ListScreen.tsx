import type { ComponentProps, ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddButton } from './AddButton';
import { useTabBarSpace } from './TabBarFade';

type Props = ComponentProps<typeof Animated.ScrollView> & { add?: ComponentProps<typeof AddButton> | false; top?: ReactNode };

/** A list of records. `add` puts the + button exactly where the tabs have it, so it stays within reach of the thumb.
 * `top` stays in place while the list scrolls. */
export function ListScreen({ add, top, children, ...props }: Props) {
  const { bottom } = useSafeAreaInsets(), space = useTabBarSpace();
  return <View className="flex-1 bg-background">
    {!!top && <View className="px-4 pt-4 pb-4">{top}</View>}
    <Animated.ScrollView className="flex-1" contentContainerClassName={top ? 'px-4 gap-4' : 'px-4 pt-4 gap-4'} contentContainerStyle={{ paddingBottom: add ? space : Math.max(bottom, 12) + 16 }} {...props}>{children}</Animated.ScrollView>
    {add && <View className="absolute right-4" style={{ bottom: Math.max(bottom, 12) }}><AddButton {...add}/></View>}
  </View>;
}
