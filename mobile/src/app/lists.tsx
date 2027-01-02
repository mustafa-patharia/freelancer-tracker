import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { ListGroup } from '../components/surfaces';
import { useAppData, useLiveData } from '../lib/app-data';
import { useModules } from '../lib/modules';

/** The lists people can change. They only sort records: anything a total or the workflow depends on stays fixed. */
export default function ListsScreen() {
  const { repos } = useAppData();
  useLiveData();
  const modules = useModules();
  const lists = [
    ...(modules.projects ? [{ path: '/categories', label: 'Project Categories', count: repos.categories.list().length }] as const : []),
    ...(modules.expenses ? [{ path: '/expense-categories', label: 'Expense Categories', count: repos.expenseCategories.list().length }] as const : []),
  ] as const;
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 pb-8">
    <ListGroup>{lists.map(({ path, label, count }, index) => <View key={path}>{index > 0 && <Separator className="mx-4"/>}<ListGroup.Item onPress={() => router.push(path)} className="min-h-16">
      <ListGroup.ItemContent><ListGroup.ItemTitle>{label}</ListGroup.ItemTitle><ListGroup.ItemDescription>{count === 1 ? '1 category' : count ? `${count} categories` : 'None'}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/>
    </ListGroup.Item></View>)}</ListGroup>
  </ScrollView>;
}
