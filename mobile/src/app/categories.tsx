import { CategoryList } from '../components/CategoryList';

export default function ProjectCategoriesScreen() {
  return <CategoryList list="categories" form="/category" hint="Organize your work into categories that make sense to you."/>;
}
