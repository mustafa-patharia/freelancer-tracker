import { Redirect } from 'expo-router';
import { useState } from 'react';

export default function WidgetInvoices() {
  const [openedAt] = useState(() => String(Date.now()));
  return <Redirect href={{ pathname: '/money', params: { section: 'Invoices', at: openedAt } }} />;
}
