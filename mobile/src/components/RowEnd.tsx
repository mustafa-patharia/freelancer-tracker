import { Chip, useThemeColor, type ChipColor } from 'heroui-native';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';
import { ListGroup } from './surfaces';
import { Text } from './Text';

/** The right side of a record in a list. Its lines are 24 and 20 high, the same as the name and detail on the left, so the amount
 * stands on the name's line and the status on the detail's line. */
export function RowAmount({ amount, tone = 'text-foreground', status, color = 'default', note, noteTone = 'text-muted' }: {
  amount: string; tone?: string; status?: string; color?: ChipColor; note?: string; noteTone?: string;
}) {
  return <ListGroup.ItemSuffix><View className="items-end">
    <Text className={'font-semibold text-base ' + tone} numberOfLines={1}>{amount}</Text>
    {!!status && <Chip className="self-end" variant="soft" size="sm" color={color}>{status}</Chip>}
    {!!note && <Text className={'font-normal text-sm ' + noteTone}>{note}</Text>}
  </View></ListGroup.ItemSuffix>;
}

/** The empty part at the end of each drawing, out of 24. */
const EMPTY: Partial<Record<keyof typeof icons, number>> = { 'chevron-left': 7.9, calendar: 2.5 };

/** The icon that ends a line. It is moved out by the empty part of its own drawing, so what you see ends exactly on the 16 edge. */
export function RowIcon({ name, muted }: { name: keyof typeof icons; muted?: boolean }) {
  const [foreground, soft] = useThemeColor(['foreground', 'muted']), size = name === 'chevron-left' ? 18 : 20;
  return <View style={{ marginRight: -(EMPTY[name] ?? 2) / 24 * size, transform: [{ rotate: name === 'chevron-left' ? '180deg' : '0deg' }] }}>
    <SvgXml xml={icons[name].replace(/black/g, String(muted ? soft : foreground))} width={size} height={size}/>
  </View>;
}
