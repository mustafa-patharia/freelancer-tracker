import { ScrollView } from 'react-native';
import { PillButton } from './SelectionPills';

/** Ready answers under a field. One tap fills it in. */
export function Chips({ chips }: { chips: readonly { label: string; on: boolean; pick: () => void }[] }) {
  if (!chips.length) return null;
  return <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} className="-mx-4" contentContainerClassName="gap-2 px-4">
    {chips.map(chip => <PillButton key={chip.label} label={chip.label} selected={chip.on} onPress={chip.pick}/>)}
  </ScrollView>;
}
