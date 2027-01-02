import { useState, type ReactNode } from 'react';
import { Label, Select, useSelect } from 'heroui-native';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from './Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCSSVariable } from 'uniwind';
import { withoutKeyboard } from '../lib/keyboard';
import { selectedOption, type Option } from '../lib/form';
import { PillFeedback } from './SelectionPills';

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
export function DropdownList({ height, search, compact, children }: { height: number; search?: boolean; compact?: boolean; children: (height: number) => ReactNode }) {
  const { triggerPosition: field } = useSelect(), window = useWindowDimensions(), insets = useSafeAreaInsets();
  if (!field) return null;
  const below = window.height - insets.bottom - field.pageY - field.height - (search ? KEYBOARD : 0), above = field.pageY - insets.top;
  // 12 is the gap HeroUI keeps from the edge of the screen.
  const wanted = Math.min(height, TALLEST) + PADDING + GAP + 12, up = below < wanted && above > below;
  return <Select.Content presentation="popover" placement={up ? 'top' : 'bottom'} align={compact ? 'end' : 'start'} offset={GAP}
    width={search ? window.width - 2 * field.pageX : compact ? 140 : 'trigger'} style={{ transformOrigin: up ? 'bottom' : 'top' }}>
    {children(Math.min(height, TALLEST, (up ? above : below) - PADDING - GAP - 12))}
  </Select.Content>;
}

/** The arrow's drawing has 3 of empty space at its end. Without it, the arrow itself ends on the 16 edge. */
const EDGE = '-mr-[3px]';

/** One line inside `Rows`: 16, a text line of 24, and 16. */
export const ROW_CLASS = 'min-h-14 px-4 flex-row items-center gap-4';

type Props = {
  label: string; options: readonly Option[]; value: string; onChange: (value: string) => void;
  placeholder?: string; disabled?: boolean; action?: ReactNode;
  /** `row`: the name on the left and the choice on the right, inside `Rows`. `compact`: only the choice, beside a heading. */
  look?: 'field' | 'row' | 'compact';
};
/** The compact look, as a pill resting on a gunmetal card. */
export const ON_INK = 'min-h-11 px-4 flex-row items-center gap-2 rounded-full bg-ink-400';

/** Every field that picks one option from a list. `action` sits at the end of the label line. */
export function Dropdown({ label, options, value, onChange, placeholder = label, disabled, action, look = 'field' }: Props) {
  const onInk = String(useCSSVariable('--color-snow-500')), open = useDropdownOpen(), selected = selectedOption(options, value);
  const field = look === 'field', text = <Text numberOfLines={1} className={`font-medium text-base text-right ${look === 'row' ? 'flex-1 ' : ''}${look === 'compact' ? 'text-snow-500' : selected ? 'text-foreground' : 'text-muted'}`}>{selected?.label ?? placeholder}</Text>;
  const trigger = <Select.Trigger variant="unstyled" accessibilityLabel={`${label}, ${selected?.label ?? placeholder}`} className={look === 'row' ? ROW_CLASS : ON_INK}>
    {look === 'row' && <Text className="font-normal text-base text-muted">{label}</Text>}{text}
    <Select.TriggerIndicator className={look === 'row' ? EDGE : undefined} iconProps={look === 'compact' ? { color: onInk } : undefined}/>
  </Select.Trigger>;
  return <View className={field ? 'gap-2' : ''}>
    {field && <View className="flex-row items-center justify-between"><Label>{label}</Label>{action}</View>}
    <Select {...open} presentation="popover" isDisabled={disabled} value={selected} onValueChange={option => { if (option && !Array.isArray(option)) onChange(option.value); }}>
      {field ? <Select.Trigger className="w-full min-h-12" accessibilityLabel={`${label}, ${selected?.label ?? placeholder}`}><Select.Value numberOfLines={1} className="flex-1" placeholder={placeholder}/><Select.TriggerIndicator className={EDGE}/></Select.Trigger>
        : look === 'compact' ? <PillFeedback value={value}>{trigger}</PillFeedback> : trigger}
      <Select.Portal><Select.Overlay/><DropdownList compact={look === 'compact'} height={Math.max(options.length, 1) * ROW}>{height => <ScrollView style={{ maxHeight: height }} keyboardShouldPersistTaps="handled">
        {options.length ? options.map(option => <Select.Item key={option.value} {...option}/>) : <Text className="p-3 font-normal text-muted">No Options</Text>}
      </ScrollView>}</DropdownList></Select.Portal>
    </Select>
  </View>;
}
