import { formatMoney } from '../../../src/domain';
import { router } from 'expo-router';
import { Avatar, Separator } from 'heroui-native';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { EmptyState } from '../components/EmptyState';
import { Section } from '../components/Section';
import { ListScreen } from '../components/ListScreen';
import { ListGroup } from '../components/surfaces';
import { useAppData } from '../lib/app-data';
import { useDataVersion } from '../lib/live';
import { initials, usePeople } from '../lib/people';

/** Who owes you and whom you owe, with settled people below. */
export default function PeopleScreen() {
  const { repos } = useAppData(), people = usePeople(repos, useDataVersion());
  const groups = [{ title: 'Outstanding', rows: people.filter(row => row.open.length) }, { title: 'Settled', rows: people.filter(row => !row.open.length) }].filter(group => group.rows.length);
  return <ListScreen add={people.length > 0 && { label: 'Add Person', onPress: () => router.push('/person') }}>
    {!people.length && <EmptyState illustration="customer" title="No People" description="Add someone you pay for, or who pays for you, and see who owes whom." actionLabel="Add Person" onAction={() => router.push('/person')}/>}
    {groups.map(group => <Section key={group.title} title={group.title}>
      <ListGroup>{group.rows.map(({ person, open }, index) => <View key={person.id}>{index > 0 && <Separator className="ml-18 mr-4"/>}
        <ListGroup.Item className="min-h-16" onPress={() => router.push({ pathname: '/person-detail', params: { id: person.id } })}>
          <ListGroup.ItemPrefix><Avatar size="sm" className="bg-tint-violet"><Avatar.Fallback className="text-on-violet">{initials(person.name)}</Avatar.Fallback></Avatar></ListGroup.ItemPrefix>
          <ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{person.name}</ListGroup.ItemTitle></ListGroup.ItemContent>
          <ListGroup.ItemSuffix>{open.length ? <View className="items-end gap-1">{open.map(({ currency, amount }) => <View key={currency} className="items-end">
            <Text className={`font-semibold text-base ${amount > 0 ? 'text-gain' : 'text-spend'}`}>{formatMoney(Math.abs(amount), currency)}</Text>
            <Text className="font-normal text-muted text-sm">{amount > 0 ? 'Receivable' : 'Payable'}</Text>
          </View>)}</View> : undefined}</ListGroup.ItemSuffix>
        </ListGroup.Item>
      </View>)}</ListGroup>
    </Section>)}
  </ListScreen>;
}
