import { router, type Href } from 'expo-router';
import { PressableFeedback } from 'heroui-native';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '../components/Text';
import { SvgXml } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';
import { looks } from '../components/IconCircle';
import { icons } from '../lib/icons';
import { useModules, type ModuleKey } from '../lib/modules';

type Entry = readonly [name: string, icon: keyof typeof icons, path: Href, module?: ModuleKey];
/** Each kind of work, in the order it happens. The colour says the kind, so no heading is needed. */
const lines = [
  { tone: 'lime', entries: [['Invoice', 'invoice', '/invoice'], ['Payment', 'payment', '/invoice-picker'], ['Transfer', 'transfer', '/transfer']] },
  { tone: 'orange', entries: [['Expense', 'expense', '/expense', 'expenses'], ['Bill', 'bill', '/bill', 'bills'], ['Repayment', 'repayment', '/money-in?kind=repayment', 'people']] },
  { tone: 'violet', entries: [['Project', 'project', '/project', 'projects'], ['Service', 'work', '/service', 'services'], ['Hours', 'clock', '/service-picker', 'services']] },
] as const satisfies readonly { tone: keyof typeof looks; entries: readonly Entry[] }[];

export default function QuickAdd() {
  const { height } = useWindowDimensions(), inks = useCSSVariable(lines.map(line => looks[line.tone][1])).map(String), modules = useModules();
  const shown = lines.flatMap(({ tone, entries }, index) => (entries as readonly Entry[]).filter(([, , , module]) => !module || modules[module]).map(entry => ({ tone, ink: inks[index]!, entry })));
  // What is on closes up the space of what is off. Four, seven and eight fill lines of four, and a shorter last line stands in the middle.
  const columns = [4, 7, 8].includes(shown.length) ? 4 : 3;
  const rows = Array.from({ length: Math.ceil(shown.length / columns) }, (_, row) => shown.slice(row * columns, (row + 1) * columns));
  return <ScrollView accessibilityLabel="Quick Add" className="bg-surface" style={{ flexGrow: 0, maxHeight: Math.floor(height * 0.85) }} contentContainerClassName="px-4 pt-6 pb-8 gap-6" showsVerticalScrollIndicator={false}>
    {rows.map((row, index) => <View key={index} className="flex-row justify-center">{row.map(({ tone, ink, entry: [name, icon, path] }) =>
      <PressableFeedback key={name} accessibilityRole="button" accessibilityLabel={name} onPress={() => router.replace(path)} style={{ width: `${100 / columns}%` }} className="items-center gap-2 py-1 rounded-2xl">
        <View className={`size-14 rounded-[18px] items-center justify-center ${looks[tone][0]}`}><SvgXml xml={icons[icon].replace(/black/g, ink)} width={24} height={24}/></View>
        <Text className="font-medium text-foreground text-sm" numberOfLines={1}>{name}</Text>
      </PressableFeedback>)}</View>)}
  </ScrollView>;
}
