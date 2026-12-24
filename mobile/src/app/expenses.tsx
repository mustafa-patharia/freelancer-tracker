import { EmptyState } from '../components/EmptyState';
import { ListScreen } from '../components/ListScreen';
import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { Card, ListGroup } from '../components/surfaces';
import { Text, View } from 'react-native';

import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { useMoney } from '../lib/privacy';

export default function ExpensesScreen() {
  const formatMoney = useMoney();
  const { repos } = useAppData();
  useRefreshOnFocus();
  const expenses = repos.expenseItems.list();
  const historical = repos.expenses.list();
  const names = new Map(repos.bankAccounts.list().map(bank => [bank.id, bank.nickname || bank.bank_name]));
  const projects = new Map(repos.projects.list().map(project => [project.id, project.name]));
  const categories = new Map(repos.expenseCategories.list().map(category => [category.id, category.name]));
  return <ListScreen add={(expenses.length>0||historical.length>0)&&{label:'Add Expense',onPress:() => router.push('/expense')}}>
    {expenses.length === 0 && historical.length === 0 && <EmptyState illustration="expense" title="No Expenses Yet" description="Record personal, freelance and project costs in one place." actionLabel="Add Expense" onAction={()=>router.push('/expense')} />}
    {expenses.length > 0 && <ListGroup>{expenses.map((expense,index) => <View key={expense.id}>{index > 0 && <Separator />}
      <ListGroup.Item onPress={() => router.push({ pathname: '/expense', params: { id: expense.id } })}>
        <ListGroup.ItemContent><ListGroup.ItemTitle>{expense.description}</ListGroup.ItemTitle>
          <ListGroup.ItemDescription>{[expense.expense_date, categories.get(expense.category_id ?? ''), expense.project_id ? (projects.get(expense.project_id) ?? expense.kind) + ', ' + expense.cost_treatment : expense.kind, names.get(expense.bank_account_id)].filter(Boolean).join(', ')}</ListGroup.ItemDescription>
        </ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="text-spend font-medium">{formatMoney(expense.amount, expense.currency)}</Text></ListGroup.ItemSuffix>
      </ListGroup.Item>
    </View>)}</ListGroup>}
    {historical.length > 0 && <Card><Card.Body className="gap-3"><Card.Title>Historical Monthly Expenses</Card.Title>
      {historical.map(row => <ListGroup key={row.id}>
        <ListGroup.Item onPress={() => router.push({ pathname: '/legacy-expense', params: { id: row.id } })}><ListGroup.ItemContent><ListGroup.ItemTitle>{row.month}, {row.currency}</ListGroup.ItemTitle>
          <ListGroup.ItemDescription>{row.bank_account_id ? names.get(row.bank_account_id) : 'Unassigned account'}</ListGroup.ItemDescription>
        </ListGroup.ItemContent><ListGroup.ItemSuffix><Text className="font-normal text-spend">{formatMoney(row.personal + row.business, row.currency)}</Text></ListGroup.ItemSuffix></ListGroup.Item>
      </ListGroup>)}
    </Card.Body></Card>}
  </ListScreen>;
}
