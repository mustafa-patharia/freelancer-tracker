import { useState } from 'react';
import { Button, Dialog, PressableFeedback, SearchField, useThemeColor } from 'heroui-native';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Easing, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { countFilters, toggleFilter, type FilterGroup, type FilterValues } from '../lib/filters';
import { icons } from '../lib/icons';
import { SearchInput } from './inputs';

// Eases out and stops at the edge. A spring runs past it and shows a gap under the panel.
const SLIDE = { entering: SlideInDown.duration(280).easing(Easing.out(Easing.cubic)), exiting: SlideOutDown.duration(200).easing(Easing.in(Easing.cubic)) };

type Props<T> = {
  query: string; onQuery: (query: string) => void; placeholder: string;
  groups: readonly FilterGroup<T>[]; values: FilterValues; onValues: (values: FilterValues) => void;
  /** What the list shows now, such as "3 Projects", for the button that closes the panel. */
  result: string;
};

/** The search box with every filter behind one icon. The icon turns gunmetal and shows how many are on.
 * Quick filters by status stay outside, under the search. */
export function SearchFilter<T>({ query, onQuery, placeholder, groups, values, onValues, result }: Props<T>) {
  const [open, setOpen] = useState(false);
  const [plain, onAccent] = useThemeColor(['foreground', 'accent-foreground']);
  const insets = useSafeAreaInsets(), { height } = useWindowDimensions();
  // One option in a group cannot narrow anything, unless it is already on.
  const shown = groups.filter(group => group.options.length > 1 || values[group.key]?.length);
  const active = countFilters(values);
  return <View><View className="flex-row items-center gap-2">
    <View className="flex-1"><SearchField value={query} onChange={onQuery}><SearchField.Group><SearchField.SearchIcon/><SearchInput placeholder={placeholder}/><SearchField.ClearButton/></SearchField.Group></SearchField></View>
    {shown.length > 0 && <View><PressableFeedback accessibilityRole="button" accessibilityLabel={active ? `Filters, ${active} on` : 'Filters'} onPress={() => setOpen(true)}
      className={'size-12 items-center justify-center rounded-full border ' + (active ? 'bg-accent border-accent' : 'bg-field border-field-border')}>
      <SvgXml xml={icons.filter.replace(/black/g, String(active ? onAccent : plain))} width={20} height={20}/>
    </PressableFeedback>
      {active > 0 && <View pointerEvents="none" className="absolute -top-1 -right-1 min-w-5 h-5 px-1 items-center justify-center rounded-full bg-orange-500"><Text className="font-semibold text-xs text-ink-900">{active}</Text></View>}
    </View>}
  </View>
    {/* A dialog inside the app, not a Modal: Android first lays its window out short of the bottom bar, which shows as a gap. */}
    <Dialog isOpen={open} onOpenChange={setOpen}><Dialog.Portal className="justify-end p-0"><Dialog.Overlay/>
      <Dialog.Content isSwipeable={false} animation={SLIDE} className="rounded-b-none p-5 gap-4" style={{ maxHeight: height * 0.8, paddingBottom: insets.bottom + 20 }}>
        <View className="flex-row items-center justify-between min-h-11">
          <Dialog.Title className="font-display text-xl">Filters</Dialog.Title>
          {active > 0 && <Button size="sm" variant="ghost" onPress={() => onValues({})}>Clear All</Button>}
        </View>
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerClassName="gap-5 pb-1" showsVerticalScrollIndicator={false}>
          {shown.map(group => <View key={group.key} className="gap-2">
            <Text className="font-medium text-muted">{group.label}</Text>
            <View className="flex-row flex-wrap gap-2">{group.options.map(option => {
              const on = values[group.key]?.includes(option.value) ?? false;
              return <Button key={option.value} size="sm" variant="outline" accessibilityState={{ selected: on }} className={on ? 'bg-accent border-accent' : undefined} onPress={() => onValues(toggleFilter(values, group.key, option.value))}>
                <Button.Label numberOfLines={1} className={on ? 'text-accent-foreground' : 'text-foreground'}>{option.label}</Button.Label>
              </Button>;
            })}</View>
          </View>)}
        </ScrollView>
        <Button onPress={() => setOpen(false)}>{`Show ${result}`}</Button>
      </Dialog.Content>
    </Dialog.Portal></Dialog>
  </View>;
}
