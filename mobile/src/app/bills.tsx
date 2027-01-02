import { Redirect } from 'expo-router';
import { useState } from 'react';
import { useModules } from '../lib/modules';

export default function BillsScreen() {
  const { bills } = useModules();
  const [at] = useState(() => String(Date.now()));
  return <Redirect href={bills ? { pathname: '/money', params: { section: 'Vendor Bills', at } } : '/money'}/>;
}
