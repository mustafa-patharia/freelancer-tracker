import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Button, PressableFeedback, useThemeColor } from 'heroui-native';
import { BackHandler, ScrollView } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { FilterChoices, FilterValues } from '../lib/filters';
import { icons } from '../lib/icons';
import { SearchFilter } from './SearchFilter';

/** The filter group that shows as quick filters. */
export const QUICK = 'status';

/** The search and filters of a tab with several lists. The words typed carry over from one list to the next; filters belong to
 * the list they were set on. */
export function useListSearch(section: string) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<Record<string, FilterValues>>({});
  const clear = useCallback(() => { setQuery(''); setChosen({}); }, []);
  // The quick filters are back on screen after closing, so they keep their choice. Everything out of sight is cleared.
  const close = useCallback(() => {
    setQuery(''); setOpen(false);
    setChosen(all => Object.fromEntries(Object.entries(all).map(([key, values]) => [key, { [QUICK]: values[QUICK] ?? [] }])));
  }, []);
  const values = chosen[section] ?? {};
  return {
    open, query, values, clear, close, setQuery,
    /** A list opened from another screen starts with everything on it. */
    reset: () => { clear(); setOpen(false); },
    show: () => setOpen(true),
    setValues: (next: FilterValues) => setChosen(all => ({ ...all, [section]: next })),
    text: query.trim().toLowerCase(),
    /** Differs for every list, filter and search, so a page knows when to go back to its top. */
    key: JSON.stringify([section, open, query.trim(), values]),
    /** Whether a filter, not counting the words typed, leaves something out. */
    filtered: Object.values(values).some(group => group.length > 0),
  };
}
type Search = ReturnType<typeof useListSearch>;

/** The search icon beside the eye, on every tab with lists. While the search is open it is a cross, on the same circle. */
export function SearchToggle({ search, label }: { search: Search; label: string }) {
  const foreground = String(useThemeColor('foreground'));
  return <PressableFeedback accessibilityRole="button" accessibilityLabel={search.open ? 'Close Search' : `Search ${label}`} onPress={search.open ? search.close : search.show} className="size-11 items-center justify-center rounded-full border border-card-edge bg-surface">
    <SvgXml xml={icons[search.open ? 'close' : 'search'].replace(/black/g, foreground)} width={22} height={22}/>
  </PressableFeedback>;
}

type Props = {
  search: Search; label: string; groups: readonly FilterChoices[]; result: string;
  /** How many records a quick filter leaves. No value means all of them. */
  count: (value?: string) => number;
};

/** Sits above a list and never scrolls with it: the quick filters, or the search box while the search is open.
 * The search box has no quick filters under it, because its filter panel holds them with the rest. */
export function ListSearch(props: Props) {
  return props.search.open ? <OpenSearch {...props}/> : <QuickFilters {...props}/>;
}

function OpenSearch({ search, label, groups, result }: Props) {
  const { close } = search;
  // The back gesture leaves the search first, but only while this screen is the one in front.
  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    return () => back.remove();
  }, [close]));
  return <SearchFilter autoFocus query={search.query} onQuery={search.setQuery} placeholder={`Search ${label}`} groups={groups} values={search.values} onValues={search.setValues} result={result}/>;
}

function QuickFilters({ search: { values, setValues }, label, groups, count }: Props) {
  const chosen = values[QUICK] ?? [], options = groups.find(group => group.key === QUICK)?.options ?? [];
  return <ScrollView key={label} horizontal showsHorizontalScrollIndicator={false} className="-mx-4 grow-0" contentContainerClassName="gap-2 px-4">
    {[{ value: undefined, label: 'All' }, ...options].map(({ value, label: name }) => {
      const on = value ? chosen.includes(value) : !chosen.length;
      return <Button key={name} size="sm" variant="outline" accessibilityState={{ selected: on }} className={on ? 'bg-accent border-accent' : 'bg-surface'} onPress={() => setValues({ ...values, [QUICK]: value ? [value] : [] })}>
        <Button.Label className={on ? 'text-accent-foreground' : 'text-foreground'}>{name} {count(value)}</Button.Label>
      </Button>;
    })}
  </ScrollView>;
}
