import { useContext, useLayoutEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { BlurTargetView } from 'expo-blur';
import { ScrollView, View } from 'react-native';
import { Text } from './Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabBlurTargetContext, useTabBarSpace } from './TabBarFade';

type Props = {
  title: string;
  /** The small line above the title. */
  greeting?: string;
  /** Icon buttons at the end of the title line. */
  actions?: ReactNode;
  /** Tabs, quick filters or search. */
  top?: ReactNode;
  /** Changes with the list on screen, its filters and the words typed, so what comes up starts at its top. */
  list?: string;
  children: ReactNode;
};

/** A tab's page. The title, tabs, quick filters and search stay where they are. The list scrolls, with its totals at the top of it. */
export function TabPage({ title, greeting, actions, top, list, children }: Props) {
  const space = useTabBarSpace();
  const { top: statusBar } = useSafeAreaInsets(), target = useContext(TabBlurTargetContext);
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  useLayoutEffect(() => { page.current?.scrollTo({ y: 0, animated: false }); }, [list]);
  return <View className="flex-1 bg-background">
    {/* Solid, with no blur. The list passes under it 8 below the last control, and starts another 8 lower. */}
    <View className="px-4 pb-2 gap-4" style={{ paddingTop: statusBar + 16 }}>
      <View className="flex-row justify-between items-end">
        <View className="flex-1 gap-1">{!!greeting && <Text className="font-normal text-muted">{greeting}</Text>}<Text accessibilityRole="header" className="font-display text-title text-foreground">{title}</Text></View>
        <View className="flex-row gap-2">{actions}</View>
      </View>
      {top}
    </View>
    <BlurTargetView ref={target} style={{ flex: 1 }}>
      <ScrollView ref={page} className="flex-1 bg-background" contentContainerClassName="px-4 pt-2 gap-4" contentContainerStyle={{ paddingBottom: space }}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </BlurTargetView>
  </View>;
}
