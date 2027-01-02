import { router } from 'expo-router';
import { Menu, PressableFeedback, Separator, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { Text } from './Text';
import { SvgXml } from 'react-native-svg';
import { AI_IDS, AIS } from '../../../src/data/assistant';
import { useAppData } from '../lib/app-data';
import { shortName, switchAi, type AiConnection } from '../lib/assistant';
import { icons } from '../lib/icons';
import { PillFeedback } from './SelectionPills';

/** Shows which AI answers next, and changes it without leaving the conversation. */
export function AiSwitcher({ connected, disabled, onChange }: { connected: AiConnection[]; disabled: boolean; onChange: () => void }) {
  const { repos } = useAppData(), muted = String(useThemeColor('muted')), current = connected[0]!;
  // Kept in the app's own order, so an AI is always in the same place.
  const list = AI_IDS.flatMap(ai => connected.filter(item => item.ai === ai));
  return <Menu>
    <PillFeedback value={current.ai} fit><Menu.Trigger asChild isDisabled={disabled}><PressableFeedback accessibilityRole="button" accessibilityLabel={`${current.name} answers. Change AI`} className="min-h-11 max-w-full flex-row items-center gap-1 rounded-full px-4">
      <Text numberOfLines={1} className="shrink font-medium text-sm text-muted">{current.name}</Text>
      <SvgXml xml={icons['chevron-down'].replace(/black/g, muted)} width={16} height={16}/>
    </PressableFeedback></Menu.Trigger></PillFeedback>
    <Menu.Portal><Menu.Overlay/><Menu.Content presentation="popover" placement="top" align="start" width={280}>
      {list.map(item => <Menu.Item key={item.ai} isSelected={item === current} className="min-h-14" onPress={() => { switchAi(repos.settings, item.ai); onChange(); }}>
        <View className="flex-1"><Menu.ItemTitle>{AIS[item.ai].name}</Menu.ItemTitle><Menu.ItemDescription numberOfLines={1}>{shortName(item)}</Menu.ItemDescription></View><Menu.ItemIndicator/>
      </Menu.Item>)}
      <Separator className="my-1"/>
      <Menu.Item className="min-h-11" onPress={() => router.push('/ai-assistant')}><Menu.ItemTitle>{connected.length < AI_IDS.length ? 'Connect Another AI' : 'Manage AIs'}</Menu.ItemTitle></Menu.Item>
    </Menu.Content></Menu.Portal>
  </Menu>;
}
