import { useState } from 'react';
import { Label, Switch } from 'heroui-native';
import { View } from 'react-native';
import { Text } from './Text';

const uses = [
  ['use_for_expenses', 'Expense Payments', 'Choose it when you add an expense or pay a bill.'],
  ['receive_payments', 'Client Payments', 'Choose it on invoices and client payments.'],
  ['show_on_dashboard', 'Dashboard Card', 'Its balance gets a card on Home.'],
  ['usual', 'Default Expense Account', 'A new expense in its currency starts on it.'],
] as const;
export type AccountUse = typeof uses[number][0];
type Values = Record<Exclude<AccountUse, 'usual'>, 0 | 1> & { usual?: 0 | 1 };

/** The switches of an account. `usual` shows only where it is given. A switch moves at the tap and doesn't wait for the save. */
export function AccountUses({ values, onChange }: { values: Values; onChange: (use: AccountUse, value: 0 | 1) => void }) {
  const [on, setOn] = useState(values), [seen, setSeen] = useState(values);
  // A change from elsewhere, such as sync, still wins.
  if (uses.some(([key]) => seen[key] !== values[key])) { setSeen(values); setOn(values); }
  return <>{uses.filter(([key]) => values[key] !== undefined).map(([key, label, hint]) => <View key={key} className="flex-row items-center justify-between gap-4">
    <View className="flex-1"><Label>{label}</Label><Text className="font-normal text-muted text-sm">{hint}</Text></View>
    <Switch hitSlop={10} accessibilityLabel={label} isSelected={on[key] === 1} onSelectedChange={selected => {
      const value = selected ? 1 : 0;
      setOn(old => ({ ...old, [key]: value }));
      onChange(key, value);
    }}/>
  </View>)}</>;
}
