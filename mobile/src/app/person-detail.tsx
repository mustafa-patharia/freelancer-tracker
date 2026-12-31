import { formatMoney } from '../../../src/domain';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Separator } from 'heroui-native';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import { ListScreen } from '../components/ListScreen';
import { Section } from '../components/Section';
import { Card, ListGroup } from '../components/surfaces';
import { RowAmount } from '../components/RowEnd';
import { useAppData, useLiveData } from '../lib/app-data';
import { settlePerson } from '../lib/expenses';
import { openAmounts } from '../lib/people';
import { showPopUp } from '../lib/pop-up';
import { cashPattern } from '../lib/patterns';
import { showDate } from '../lib/dates';

/** One person: what is open between you, and everything that led to it. */
export default function PersonDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), { repos } = useAppData();
  useLiveData();
  const person = repos.people.getById(id);
  if (!person) return <View className="p-4"><Text className="font-normal text-foreground">Person not found.</Text></View>;
  const open = openAmounts(repos.people.balances().get(id)), activity = repos.people.activity(id), next = open[0];
  const settle = () => settlePerson(repos, id, next!);
  return <ListScreen>
    <HeaderActions title={person.name} actions={[{ icon: 'edit', label: 'Edit Person', onPress: () => router.push({ pathname: '/person', params: { id } }) }]}
      more={repos.people.canDelete(id) ? [{ label: 'Delete Person', danger: true, onPress: () => showPopUp('Delete Person', 'They have no records, so no total changes.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { repos.people.softDelete(id); router.back(); } }]) }] : []}/>
    <Card className="bg-violet-900" art={cashPattern}><Card.Body className="gap-3">
      {open.length ? open.map(({ currency, amount }) => <View key={currency} className="gap-1">
        <Text className="font-medium text-silver-300">{amount > 0 ? 'Receivable' : 'Payable'}</Text>
        <Text className="font-display text-snow-500 text-3xl" adjustsFontSizeToFit numberOfLines={1}>{formatMoney(Math.abs(amount), currency)}</Text>
      </View>) : <View className="gap-1"><Text className="font-display text-snow-500 text-3xl">{activity.length ? 'Settled' : 'No Transactions'}</Text>
        <Text className="font-normal text-silver-300">{activity.length ? 'No open balance.' : 'Expenses, advances and repayments show here.'}</Text></View>}
    </Card.Body>
    {next ? <Card.Footer className="pt-4"><LimeButton onPress={settle}>{next.amount > 0 ? 'Record Repayment' : 'Record Settlement'}</LimeButton></Card.Footer>
      : !activity.length && <Card.Footer className="pt-4"><LimeButton onPress={() => router.push({ pathname: '/expense', params: { person: id } })}>Record Expense</LimeButton></Card.Footer>}</Card>
    <View className="flex-row gap-3">
      {activity.length > 0 && <Button variant="outline" className="flex-1" accessibilityLabel={`Add an expense for ${person.name}`} onPress={() => router.push({ pathname: '/expense', params: { person: id } })}>Record Expense</Button>}
      <Button variant="outline" className="flex-1" accessibilityLabel={`Add money from ${person.name}`} onPress={() => router.push({ pathname: '/money-in', params: { person: id, kind: 'held' } })}>Record Advance</Button>
    </View>
    {activity.length > 0 && <Section title="Transactions">
      <ListGroup>{activity.map((row, index) => <View key={row.key}>{index > 0 && <Separator className="mx-4"/>}<ListGroup.Item onPress={() => router.push({ pathname: row.source === 'expense' ? '/expense-detail' : '/money-in', params: { id: row.sourceId } })}>
        <ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{row.description}</ListGroup.ItemTitle><ListGroup.ItemDescription>{showDate(row.date)}, {row.what}</ListGroup.ItemDescription></ListGroup.ItemContent>
        <RowAmount amount={(row.change > 0 ? '+' : '') + formatMoney(row.change, row.currency)}/>
      </ListGroup.Item></View>)}</ListGroup></Section>}
  </ListScreen>;
}
