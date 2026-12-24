import type { ComponentProps } from 'react';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { withUniwind } from 'uniwind';

const Scroll = withUniwind(KeyboardAwareScrollView);

/** Use this as the page scroller on every screen with a text box. It keeps the box being typed in above the keyboard. */
export function FormScroll(props: ComponentProps<typeof Scroll>) {
  return <Scroll keyboardShouldPersistTaps="handled" bottomOffset={24} {...props}/>;
}
