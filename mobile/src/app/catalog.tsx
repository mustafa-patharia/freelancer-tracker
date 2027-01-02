import { useState } from 'react';
import { router, Stack } from 'expo-router';
import { Button, SearchField } from 'heroui-native';
import { ListScreen } from '../components/ListScreen';
import { SearchInput } from '../components/inputs';
import { Rows } from '../components/Rows';
import { ListGroup } from '../components/surfaces';
import { RowAmount } from '../components/RowEnd';
import { EmptyState } from '../components/EmptyState';
import { formatMoney } from '../../../src/domain';
import { useAppData, useLiveData } from '../lib/app-data';
import { useModules } from '../lib/modules';

export default function CatalogScreen() {
  const { repos } = useAppData();
  const { inventory } = useModules();
  useLiveData();
  const [query, setQuery] = useState('');
  const items = repos.catalog.list(), needle = query.trim().toLowerCase();
  const visible = items.filter(item => (item.name + ' ' + item.code).toLowerCase().includes(needle));
  const add = () => router.push('/catalog-item');

  return <ListScreen top={items.length > 0 && <SearchField value={query} onChange={setQuery}>
    <SearchField.Group><SearchField.SearchIcon/><SearchInput placeholder="Search name or SKU"/><SearchField.ClearButton/></SearchField.Group>
  </SearchField>}>
    <Stack.Screen options={{ title: inventory ? 'Catalog & Inventory' : 'Item Catalog' }}/>
    {visible.length > 0 && <Rows>{visible.map(item => <ListGroup.Item key={item.id} onPress={() => router.push({ pathname: '/catalog-item', params: { id: item.id } })}>
      <ListGroup.ItemContent>
        <ListGroup.ItemTitle>{item.name}</ListGroup.ItemTitle>
        <ListGroup.ItemDescription>{item.stock == null ? 'Service' : inventory ? `${item.stock} ${item.unit} in stock` : 'Goods'}, {item.code}</ListGroup.ItemDescription>
      </ListGroup.ItemContent>
      <RowAmount amount={formatMoney(item.rate, item.currency)} note={item.pricing === 'hourly' ? 'per hour' : undefined}/>
    </ListGroup.Item>)}</Rows>}
    {items.length === 0 ? <EmptyState illustration="project" title="Your Catalog" description="Save reusable items like website design, ERP integration, or the goods you sell." actionLabel="Add Catalog Item" onAction={add}/>
      : <Button variant="outline" onPress={add}>Add Catalog Item</Button>}
  </ListScreen>;
}
