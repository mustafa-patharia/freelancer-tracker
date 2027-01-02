import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useModules } from '../lib/modules';

export default function OrdersScreen() {
  const { kind, queue } = useLocalSearchParams<{ kind?: string; queue?: string }>();
  const [at] = useState(() => String(Date.now()));
  const { sales_orders, purchase_orders } = useModules();
  if (!sales_orders && !purchase_orders) return <Redirect href="/more"/>;
  const purchase = purchase_orders && (kind === 'purchase' || !sales_orders);
  return <Redirect href={{ pathname: '/work', params: { section: purchase ? 'Purchase Orders' : 'Sales Orders', at, queue } }}/>;
}
