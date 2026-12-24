import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { ListGroup } from '../components/surfaces';
import { ScrollView, Text, View } from 'react-native';
import { AI_IDS, AIS, type AiId } from '../../../src/data/assistant';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { readAis, shortName } from '../lib/assistant';

/** Every AI the app can use. Each opens its own screen, where it is connected or changed. */
export default function AiAssistantScreen() {
  const { repos } = useAppData();
  useRefreshOnFocus();
  const connected = readAis(repos.settings), model = (ai: AiId) => connected.filter(item => item.ai === ai).map(shortName)[0];
  const rows = (list: AiId[]) => <ListGroup>{list.map((ai, index) => <View key={ai}>{index > 0 && <Separator className="mx-4"/>}<ListGroup.Item className="min-h-16" onPress={() => router.push({ pathname: '/ai-connect', params: { ai } })}>
    <ListGroup.ItemContent><ListGroup.ItemTitle>{AIS[ai].name}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{model(ai) ?? AIS[ai].maker}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/>
  </ListGroup.Item></View>)}</ListGroup>;
  const ready = AI_IDS.filter(model), others = AI_IDS.filter(ai => !model(ai));

  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-6 pb-8">
    {ready.length > 0 && <View className="gap-3"><Text accessibilityRole="header" className="font-display text-xl text-foreground">Connected</Text>{rows(ready)}</View>}
    {others.length > 0 && <View className="gap-3">{ready.length > 0 && <Text accessibilityRole="header" className="font-display text-xl text-foreground">Add Another</Text>}{rows(others)}</View>}
    <Text className="font-normal text-sm text-muted">Connect as many as you like, each with your own key. Questions, and the names and amounts they need, go straight to the AI you ask. If you change AI during a chat, the new one reads that chat too. Account numbers, tax IDs, contact details and receipts never do.</Text>
  </ScrollView>;
}
