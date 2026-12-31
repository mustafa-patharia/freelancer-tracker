import { Button } from 'heroui-native';
import { ScrollView } from 'react-native';

/** Ready answers under a field. One tap fills it in. */
export function Chips({ chips }: { chips: readonly { label: string; on: boolean; pick: () => void }[] }) {
  if (!chips.length) return null;
  return <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} className="-mx-4" contentContainerClassName="gap-2 px-4">
    {chips.map(chip => <Button key={chip.label} size="sm" variant="outline" accessibilityState={{ selected: chip.on }} className={chip.on ? 'bg-accent border-accent' : undefined} onPress={chip.pick}><Button.Label className={chip.on ? 'text-accent-foreground' : 'text-foreground'}>{chip.label}</Button.Label></Button>)}
  </ScrollView>;
}
