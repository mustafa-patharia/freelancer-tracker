import { SvgXml } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';
import { icons } from '../lib/icons';
import { LimeButton } from './LimeButton';

/** The round + button. It is always in the bottom right corner: beside the tab bar, and on every list screen. */
export function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const ink = String(useCSSVariable('--color-ink-500'));
  return <LimeButton isIconOnly size="lg" className="rounded-full border border-ink-500" accessibilityLabel={label} onPress={onPress}>
    <SvgXml xml={icons.plus.replace(/black/g, ink)} width={23} height={23}/>
  </LimeButton>;
}
