import { useState } from 'react';
import { Menu, PressableFeedback, useThemeColor } from 'heroui-native';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';
import { PillFeedback } from './SelectionPills';

export type MenuAction = { label: string; onPress: () => void; danger?: boolean };

/** The less common actions on a record, behind one small button. Shows nothing when there are none.
 * The dots end 16 inside the button's right side, so a button that touches the edge of the screen or card puts them on the 16 line. */
export function MoreMenu({ label, items }: { label: string; items: MenuAction[] }) {
  const foreground = String(useThemeColor('foreground'));
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  return <Menu onOpenChange={setOpen}>
    <PillFeedback value={open}><Menu.Trigger asChild><PressableFeedback accessibilityRole="button" accessibilityLabel={label} style={{ paddingRight: 6 }} className="size-11 items-end justify-center rounded-full">
      <SvgXml xml={icons.dots.replace(/black/g, foreground)} width={24} height={24}/>
    </PressableFeedback></Menu.Trigger></PillFeedback>
    <Menu.Portal><Menu.Overlay/><Menu.Content presentation="popover" placement="bottom" align="end" width={220}>
      {items.map(item => <Menu.Item key={item.label} variant={item.danger ? 'danger' : 'default'} className="min-h-11" onPress={item.onPress}><Menu.ItemTitle>{item.label}</Menu.ItemTitle></Menu.Item>)}
    </Menu.Content></Menu.Portal>
  </Menu>;
}
