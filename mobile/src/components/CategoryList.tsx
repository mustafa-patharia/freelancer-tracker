import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { View } from 'react-native';
import { Text } from './Text';
import type Animated from 'react-native-reanimated';
import { useAnimatedRef } from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';
import Sortable from 'react-native-sortables';
import { useAppData, useLiveData } from '../lib/app-data';
import { useForm } from '../lib/form';
import { icons } from '../lib/icons';
import { EmptyState } from './EmptyState';
import { ListScreen } from './ListScreen';
import { Alert, Card } from './surfaces';

/** One list of categories. Tap a category to edit it, or hold it and drag it to a new place. Screen readers get Move Up and Move Down. */
export function CategoryList({ list, form: path, hint }: { list: 'categories' | 'expenseCategories'; form: '/category' | '/expense-category'; hint: string }) {
  const { repos } = useAppData(), refresh = useLiveData(), form = useForm({}), scroll = useAnimatedRef<Animated.ScrollView>();
  const repo = repos[list], rows = repo.list();
  const add = () => router.push(path), edit = (id: string) => router.push({ pathname: path, params: { id } });
  const save = (change: () => Promise<void>) => void form.submit(async () => { await change(); refresh(); });
  return <ListScreen ref={scroll} add={rows.length > 0 && { label: 'Add Category', onPress: add }}>
    {rows.length ? <Sortable.Grid columns={1} rowGap={8} data={rows} keyExtractor={row => row.id} scrollableRef={scroll} overDrag="vertical" dragActivationDelay={250} activeItemScale={1.03} inactiveItemOpacity={0.7}
      onDragStart={() => void Haptics.selectionAsync()} onDragEnd={({ key, fromIndex, toIndex }) => { if (fromIndex !== toIndex) save(() => repo.moveTo(key, toIndex)); }}
      renderItem={({ item, index }) => <Sortable.Touchable onTap={() => edit(item.id)}><View accessible accessibilityRole="button" accessibilityLabel={item.name} accessibilityHint="Opens the category. Hold and drag to reorder."
        accessibilityActions={[{ name: 'activate' }, ...(index > 0 ? [{ name: 'up', label: 'Move Up' }] : []), ...(index < rows.length - 1 ? [{ name: 'down', label: 'Move Down' }] : [])]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => { if (actionName === 'activate') edit(item.id); else save(() => repo.move(item.id, actionName === 'up' ? -1 : 1)); }}>
        <Card className="min-h-14 flex-row items-center justify-between gap-3 px-4 py-3"><Text className="flex-1 font-medium text-base text-foreground">{item.name}</Text><SvgXml xml={icons.grip} width={20} height={20} opacity={0.45}/></Card>
      </View></Sortable.Touchable>}/>
      : <EmptyState illustration="category" title="No Categories" description={hint} actionLabel="Add Category" onAction={add}/>}
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ListScreen>;
}
