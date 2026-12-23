import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { Button, Card, ListGroup, Separator } from 'heroui-native';
import { ScrollView, Text, View } from 'react-native';
import { formatMoney } from '../../../src/domain';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';

export default function ExpensesScreen() {
  const { repos } = useAppData();
  useRefreshOnFocus();
  const expenses = repos.expenseItems.list();
  const historical = repos.expenses.list();
  const names = new Map(repos.bankAccounts.list().map(bank => [bank.id, bank.nickname || bank.bank_name]));
  const projects = new Map(repos.projects.list().map(project => [project.id, project.name]));
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    {(expenses.length>0||historical.length>0)&&<Button onPress={() => router.push('/expense')}>Add expense</Button>}
    {expenses.length === 0 && historical.length === 0 && <EmptyState title="No expenses yet" description="Record personal, freelance and project costs in one place." icon="expense" tone="orange" actionLabel="Add expense" onAction={()=>router.push('/expense')} />}
    {expenses.length > 0 && <ListGroup>{expenses.map((expense,index) => <View key={expense.id}>{index > 0 && <Separator />}
      <ListGroup.Item onPress={() => router.push({ pathname: '/expense', params: { id: expense.id } })}>
        <ListGroup.ItemContent><ListGroup.ItemTitle>{expense.description}</ListGroup.ItemTitle>
          <ListGroup.ItemDescription>{expense.expense_date} · {expense.project_id ? (projects.get(expense.project_id) ?? expense.kind) + ' · ' + expense.cost_treatment : expense.kind} · {names.get(expense.bank_account_id)}</ListGroup.ItemDescription>
        </ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="text-orange-800 font-medium">{formatMoney(expense.amount, expense.currency)}</Text></ListGroup.ItemSuffix>
      </ListGroup.Item>
    </View>)}</ListGroup>}
    {historical.length > 0 && <Card><Card.Body className="gap-3"><Card.Title>Historical monthly expenses</Card.Title>
      {historical.map(row => <ListGroup key={row.id}>
        <ListGroup.Item onPress={() => router.push({ pathname: '/legacy-expense', params: { id: row.id } })}><ListGroup.ItemContent><ListGroup.ItemTitle>{row.month} · {row.currency}</ListGroup.ItemTitle>
          <ListGroup.ItemDescription>{row.bank_account_id ? names.get(row.bank_account_id) : 'Unassigned bank'}</ListGroup.ItemDescription>
        </ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="font-normal text-orange-800">{formatMoney(row.personal + row.business, row.currency)}</Text></ListGroup.ItemSuffix></ListGroup.Item>
      </ListGroup>)}
    </Card.Body></Card>}
  </ScrollView>;
}
