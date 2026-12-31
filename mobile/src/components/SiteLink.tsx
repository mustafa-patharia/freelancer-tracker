import { PressableFeedback } from 'heroui-native';
import { Linking } from 'react-native';
import { Text } from './Text';
import { showPopUp } from '../lib/pop-up';

/** Opens a web address in the browser. */
export function SiteLink({ url, label }: { url: string; label?: string }) {
  const address = url.replace(/^https:\/\//, '');
  return <PressableFeedback accessibilityRole="link" accessibilityLabel={`Open ${label ?? address}`} className="min-h-11 justify-center self-start"
    onPress={() => void Linking.openURL(url).catch(() => showPopUp('Could Not Open the Site', `Open ${address} in your browser.`))}>
    <Text className="font-semibold text-base text-link underline">{label ?? address}</Text>
  </PressableFeedback>;
}
