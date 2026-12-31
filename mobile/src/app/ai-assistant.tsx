import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { ListGroup } from '../components/surfaces';
import { Section } from '../components/Section';
import { ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { AI_IDS, AIS, type AiId } from '../../../src/data/assistant';
import { useAppData, useLiveData } from '../lib/app-data';
import { readAis, shortName } from '../lib/assistant';

/** Every AI the app can use. Each opens its own screen, where it is connected or changed. */
export default function AiAssistantScreen() {
  const { repos } = useAppData();
  useLiveData();
  const connected = readAis(repos.settings), model = (ai: AiId) => connected.filter(item => item.ai === ai).map(shortName)[0];
  const rows = (list: AiId[]) => <ListGroup>{list.map((ai, index) => <View key={ai}>{index > 0 && <Separator className="mx-4"/>}<ListGroup.Item className="min-h-16" onPress={() => router.push({ pathname: '/ai-connect', params: { ai } })}>
    <ListGroup.ItemContent><ListGroup.ItemTitle>{AIS[ai].name}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{model(ai) ?? AIS[ai].maker}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/>
  </ListGroup.Item></View>)}</ListGroup>;
  const ready = AI_IDS.filter(model), others = AI_IDS.filter(ai => !model(ai));

  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    {ready.length > 0 && <Section title="Connected">{rows(ready)}</Section>}
    {others.length > 0 && <Section title={ready.length > 0 ? 'Add Another' : undefined}>{rows(others)}</Section>}
    <Text className="font-normal text-sm text-muted">Connect as many as you like, each with your own key. Questions, and the names and amounts they need, go straight to the AI you ask. If you change AI during a chat, the new one reads that chat too. Account numbers, tax IDs, contact details and receipts never do.</Text>
  </ScrollView>;
}
