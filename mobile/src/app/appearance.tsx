import { useState } from 'react';
import { PressableFeedback } from 'heroui-native';
import { ScopedTheme } from 'uniwind';
import { ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { useAppData } from '../lib/app-data';
import { APPEARANCE_KEY, applyAppearance, readAppearance, type Appearance } from '../lib/theme';

const options: { value: Appearance; label: string }[] = [
  { value: 'system', label: 'Same as Phone' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
];

/** Home in miniature, drawn with the theme's own colours, so it always shows what the choice really looks like. */
function MiniHome({ theme }: { theme: 'light' | 'dark' }) {
  return <ScopedTheme theme={theme}><View className="flex-1 gap-2 bg-background p-2 pt-4">
    <View className="h-1.5 w-1/2 rounded-full bg-foreground"/>
    <View className="h-10 justify-end rounded-lg bg-ink-500 p-2"><View className="h-1.5 w-2/3 rounded-full bg-snow-500"/></View>
    <View className="h-12 flex-row items-end gap-1 rounded-lg bg-surface p-2">
      {['h-3', 'h-5', 'h-4', 'h-7'].map(height => <View key={height} className={`flex-1 rounded-full bg-lime-500 ${height}`}/>)}
    </View>
    <View className="flex-1 flex-row gap-2"><View className="flex-1 rounded-lg bg-tint-orange"/><View className="flex-1 rounded-lg bg-tint-violet"/></View>
  </View></ScopedTheme>;
}

/** Takes effect at once, like the Security switches, so there is no Save button. */
export default function AppearanceScreen() {
  const { repos } = useAppData();
  const [chosen, setChosen] = useState(() => readAppearance(repos.settings.get(APPEARANCE_KEY)));
  const choose = (value: Appearance) => { repos.settings.set(APPEARANCE_KEY, value); setChosen(value); applyAppearance(value); };
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <View className="flex-row gap-3" accessibilityRole="radiogroup">{options.map(({ value, label }) => {
      const on = value === chosen;
      return <PressableFeedback key={value} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={() => choose(value)} className="flex-1 gap-2">
        {/* The gap between the ring and the picture keeps the corners concentric: 24 = 16 + 6 + 2. */}
        <View className={'rounded-[24px] border-2 p-[6px] ' + (on ? 'border-accent' : 'border-transparent')}>
          <View className="h-48 flex-row overflow-hidden rounded-2xl border border-separator">
            {value === 'system' ? <>
              <View className="w-1/2 overflow-hidden"><View className="h-full w-[200%]"><MiniHome theme="light"/></View></View>
              <View className="w-1/2 overflow-hidden"><View className="-ml-[100%] h-full w-[200%]"><MiniHome theme="dark"/></View></View>
            </> : <MiniHome theme={value}/>}
          </View>
        </View>
        <Text className={'text-center text-sm ' + (on ? 'font-semibold text-foreground' : 'font-medium text-muted')}>{label}</Text>
      </PressableFeedback>;
    })}</View>
    <Text className="font-normal text-muted">Invoice PDFs always stay light, so they print well.</Text>
  </ScrollView>;
}
