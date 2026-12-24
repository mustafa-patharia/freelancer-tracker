import { useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Button, Separator, Spinner, useThemeColor } from 'heroui-native';
import { ListGroup } from '../components/surfaces';
import { Text, TextInput, View } from 'react-native';
import { KeyboardChatScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { useCSSVariable, withUniwind } from 'uniwind';
import { starterQuestions } from '../../../src/data/assistant';
import { Answer } from '../components/Answer';
import { AiSwitcher } from '../components/AiSwitcher';
import { AnswerChart } from '../components/AnswerChart';
import { EmptyState } from '../components/EmptyState';
import { HeaderActions } from '../components/HeaderActions';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { ask, newChat, readAis, stopAnswer, useChat } from '../lib/assistant';
import { today } from '../lib/form';
import { icons } from '../lib/icons';

const Scroll = withUniwind(KeyboardChatScrollView);

export default function AskScreen() {
  const { db, repos } = useAppData(), { turns, doing } = useChat(), { bottom } = useSafeAreaInsets();
  const refresh = useRefreshOnFocus();
  const [text, setText] = useState(''), scroll = useRef<{ scrollTo(to: { y: number; animated: boolean }): void }>(null);
  const [onAccent, muted, ink] = useThemeColor(['accent-foreground', 'muted', 'foreground']).map(String), highlight = String(useCSSVariable('--color-selection'));
  const connected = readAis(repos.settings), connection = connected[0], space = Math.max(bottom, 12), fresh = !turns.length;
  const starters = useMemo(() => fresh ? starterQuestions(db, today()) : [], [db, fresh]);
  // Once more than one AI has answered, each answer says whose it is.
  const mixed = new Set(turns.map(turn => turn.by)).size > 1;
  if (!connection) return <View className="flex-1 bg-background px-5 pt-4">
    <EmptyState illustration="assistant" title="Ask About Your Money" description="Get answers, charts and explanations from your own records, in plain words." actionLabel="Choose Your AI" onAction={() => router.push('/ai-assistant')}/>
  </View>;

  const send = (question: string, again?: number) => { if (doing || !question.trim()) return; setText(''); void ask(db, connection, question, again); };
  return <View className="flex-1 bg-background">
    <HeaderActions actions={fresh ? [] : [{ icon: 'plus', label: 'New Chat', onPress: newChat }]}/>
    <Scroll ref={scroll as never} className="flex-1" keyboardShouldPersistTaps="handled" offset={space} contentContainerClassName="px-5 pt-4 pb-6 gap-8">
      {fresh && <View className="gap-6">
        <Text className="font-display text-[34px] text-foreground">What would you like to know?</Text>
        {starters.length ? <ListGroup>{starters.map((question, index) => <View key={question}>{index > 0 && <Separator className="mx-4"/>}<ListGroup.Item className="min-h-14" onPress={() => send(question)}><ListGroup.ItemContent><ListGroup.ItemTitle>{question}</ListGroup.ItemTitle></ListGroup.ItemContent></ListGroup.Item></View>)}</ListGroup>
          : <Text className="font-normal text-base text-muted">Add an invoice, a payment or an expense first. Then there is something to ask about.</Text>}
        <Text className="font-normal text-sm text-muted">{connection.name} sees only the records a question needs. It cannot change them, and it can make mistakes.</Text>
      </View>}
      {turns.map((turn, index) => {
        const last = index === turns.length - 1;
        // The newest question stays at the top while its answer grows below it.
        return <View key={turn.id} className="gap-5" onLayout={last ? event => scroll.current?.scrollTo({ y: event.nativeEvent.layout.y - 16, animated: true }) : undefined}>
          <View className="max-w-[85%] self-end rounded-3xl bg-ink-500 px-4 py-3"><Text className="font-medium text-base text-snow-500">{turn.question}</Text></View>
          <Answer text={turn.answer}>{turn.charts.map((chart, at) => <AnswerChart key={at} chart={chart}/>)}</Answer>
          {mixed && !!turn.answer && <Text className="font-normal text-sm text-muted">{turn.by}</Text>}
          {last && !!doing && <View className="flex-row items-center gap-2" accessibilityLiveRegion="polite"><Spinner size="sm" color={ink}/><Text className="font-normal text-base text-muted">{doing}</Text></View>}
          {!!turn.error && <View className="items-start gap-4" accessibilityLiveRegion="polite"><Text className="font-normal text-base text-foreground">{turn.error}</Text>{last && !doing && <Button variant="outline" onPress={() => send(turn.question, turn.id)}>Try Again</Button>}</View>}
        </View>;
      })}
    </Scroll>
    <KeyboardStickyView offset={{ closed: 0, opened: space - 12 }}>
      <View className="bg-background px-5" style={{ paddingBottom: space }}>
        <AiSwitcher connected={connected} disabled={!!doing} onChange={refresh}/>
        {/* The button sits inside the pill, so its circle follows the pill's own curve: 28 = 22 + 6. */}
        <View className="min-h-14 flex-row items-end rounded-[28px] border border-field-border bg-surface p-1.5">
          <TextInput accessibilityLabel="Your Question" placeholder="Ask about your records" placeholderTextColor={muted} cursorColor={ink} selectionHandleColor={ink} selectionColor={highlight} multiline value={text} onChangeText={setText} className="max-h-32 min-h-11 flex-1 px-4 py-2.5 font-normal text-base text-foreground" style={{ textAlignVertical: 'center' }}/>
          <Button isIconOnly className="size-11 rounded-full" accessibilityLabel={doing ? 'Stop' : 'Ask'} isDisabled={!doing && !text.trim()} onPress={() => doing ? stopAnswer() : send(text)}>
            <SvgXml xml={icons[doing ? 'stop' : 'send'].replace(/black/g, onAccent!)} width={22} height={22}/>
          </Button>
        </View>
      </View>
    </KeyboardStickyView>
  </View>;
}
