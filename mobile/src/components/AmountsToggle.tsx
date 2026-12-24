import { PressableFeedback, useThemeColor } from 'heroui-native';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';
import { setAmountsHidden, useAmountsHidden } from '../lib/privacy';

/** Shows or hides every amount in the app. The crossed eye means they are hidden now. */
export function AmountsToggle({ className = '' }: { className?: string }) {
  const hidden = useAmountsHidden(), foreground = String(useThemeColor('foreground'));
  return <PressableFeedback accessibilityRole="button" accessibilityLabel={hidden ? 'Show Amounts' : 'Hide Amounts'} onPress={() => setAmountsHidden(!hidden)} className={'size-11 items-center justify-center rounded-full ' + className}>
    <SvgXml xml={icons[hidden ? 'preview-off' : 'preview'].replace(/black/g, foreground)} width={22} height={22}/>
  </PressableFeedback>;
}
