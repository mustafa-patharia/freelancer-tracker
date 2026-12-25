import { KeyboardController } from 'react-native-keyboard-controller';

/** Closes an open keyboard before `open` runs. A list or panel would otherwise open under it, or miss its field as the form moves. */
export function withoutKeyboard(open: () => void) {
  if (KeyboardController.isVisible()) void KeyboardController.dismiss().then(open);
  else open();
}
