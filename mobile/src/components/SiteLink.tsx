import { PressableFeedback } from 'heroui-native';
import { Linking, Text } from 'react-native';
import { showPopUp } from '../lib/pop-up';

/** A web address to tap, which opens in the browser. Put it on any screen that asks for a key, right where the key is explained. */
export function SiteLink({ url }: { url: string }) {
  const address = url.replace(/^https:\/\//, '');
  return <PressableFeedback accessibilityRole="link" accessibilityLabel={`Open ${address}`} className="min-h-11 justify-center self-start"
    onPress={() => void Linking.openURL(url).catch(() => showPopUp('Could Not Open the Site', `Open ${address} in your browser.`))}>
    <Text className="font-semibold text-base text-link underline">{address}</Text>
  </PressableFeedback>;
}
