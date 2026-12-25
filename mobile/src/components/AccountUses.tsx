import { useState } from 'react';
import { Label, Switch } from 'heroui-native';
import { Text, View } from 'react-native';

const uses = [
  ['use_for_expenses', 'Use for Expenses', 'Choose it when you add an expense or pay a bill.'],
  ['receive_payments', 'Receive Invoice Payments', 'Choose it on invoices and client payments.'],
  ['show_on_dashboard', 'Show on Dashboard', 'Its balance gets a card on Home.'],
] as const;
export type AccountUse = typeof uses[number][0];
type Values = Record<AccountUse, 0 | 1>;

/** The three switches of an account. A switch moves at the tap and doesn't wait for the save. */
export function AccountUses({ values, onChange }: { values: Values; onChange: (use: AccountUse, value: 0 | 1) => void }) {
  const [on, setOn] = useState(values), [seen, setSeen] = useState(values);
  // A change from elsewhere, such as sync, still wins.
  if (uses.some(([key]) => seen[key] !== values[key])) { setSeen(values); setOn(values); }
  return <>{uses.map(([key, label, hint]) => <View key={key} className="flex-row items-center justify-between gap-4">
    <View className="flex-1"><Label>{label}</Label><Text className="font-normal text-muted text-sm">{hint}</Text></View>
    <Switch accessibilityLabel={label} isSelected={on[key] === 1} onSelectedChange={selected => {
      const value = selected ? 1 : 0;
      setOn(old => ({ ...old, [key]: value }));
      onChange(key, value);
    }}/>
  </View>)}</>;
}
