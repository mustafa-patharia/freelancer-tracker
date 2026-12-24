import { CategoryList } from '../components/CategoryList';

export default function ExpenseCategoriesScreen() {
  return <CategoryList list="expenseCategories" form="/expense-category" hint="Sort your expenses to see what you spend on each."/>;
}
