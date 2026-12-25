import { useState, type ReactNode } from 'react';
import { Label, Select, useSelect } from 'heroui-native';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { withoutKeyboard } from '../lib/keyboard';
import { selectedOption, type Option } from '../lib/form';

/** Space between the field and its list, the list's own padding, the height of one row, and the tallest a list gets. */
const GAP = 8, PADDING = 24, ROW = 48, TALLEST = 320;
/** Room kept free for the keyboard when a list has a search box. */
const KEYBOARD = 300;

/** Closes the keyboard before opening, because the form moves when it goes and the list would miss its field. */
export function useDropdownOpen(onClose?: () => void) {
  const [isOpen, setOpen] = useState(false);
  return { isOpen, onOpenChange: (open: boolean) => {
    if (!open) onClose?.();
    if (open) withoutKeyboard(() => setOpen(true));
    else setOpen(false);
  } };
}

/** The list, attached to its field. It opens below, or above when the field is low on the screen, so it never covers the field. */
export function DropdownList({ height, search, children }: { height: number; search?: boolean; children: (height: number) => ReactNode }) {
  const { triggerPosition: field } = useSelect(), window = useWindowDimensions(), insets = useSafeAreaInsets();
  if (!field) return null;
  const below = window.height - insets.bottom - field.pageY - field.height - (search ? KEYBOARD : 0), above = field.pageY - insets.top;
  // 12 is the gap HeroUI keeps from the edge of the screen.
  const wanted = Math.min(height, TALLEST) + PADDING + GAP + 12, up = below < wanted && above > below;
  return <Select.Content presentation="popover" placement={up ? 'top' : 'bottom'} align="start" offset={GAP}
    width={search ? window.width - 2 * field.pageX : 'trigger'} style={{ transformOrigin: up ? 'bottom' : 'top' }}>
    {children(Math.min(height, TALLEST, (up ? above : below) - PADDING - GAP - 12))}
  </Select.Content>;
}

type Props = {
  label: string; options: readonly Option[]; value: string; onChange: (value: string) => void;
  placeholder?: string; disabled?: boolean; action?: ReactNode;
};
/** Every field that picks one option from a list. `action` sits at the end of the label line. */
export function Dropdown({ label, options, value, onChange, placeholder = label, disabled, action }: Props) {
  const open = useDropdownOpen(), selected = selectedOption(options, value);
  return <View className="gap-2">
    <View className="flex-row items-center justify-between"><Label>{label}</Label>{action}</View>
    <Select {...open} presentation="popover" isDisabled={disabled} value={selected} onValueChange={option => { if (option && !Array.isArray(option)) onChange(option.value); }}>
      <Select.Trigger className="w-full min-h-12" accessibilityLabel={`${label}, ${selected?.label ?? placeholder}`}><Select.Value numberOfLines={1} className="flex-1" placeholder={placeholder}/><Select.TriggerIndicator/></Select.Trigger>
      <Select.Portal><Select.Overlay/><DropdownList height={Math.max(options.length, 1) * ROW}>{height => <ScrollView style={{ maxHeight: height }} keyboardShouldPersistTaps="handled">
        {options.length ? options.map(option => <Select.Item key={option.value} {...option}/>) : <Text className="p-3 font-normal text-muted">Nothing to choose yet.</Text>}
      </ScrollView>}</DropdownList></Select.Portal>
    </Select>
  </View>;
}
