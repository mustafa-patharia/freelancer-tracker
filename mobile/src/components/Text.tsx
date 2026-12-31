import type { ComponentProps } from 'react';
import { Text as NativeText } from 'react-native';

const SIZE = /(^|\s)text-(xs|sm|base|lg|xl|\dxl|title)(\s|$)/;

/** Every text in the app. Import it from here, not from react-native: a text without a size would take its line height from the
 * font (17), which is off the 4-point grid. The sizes are xs 12/16, sm 14/20, base 16/24, lg 18/28, xl 20/28, 2xl 24/32, 3xl 30/36
 * and title 34/44. */
export function Text({ className = '', ...props }: ComponentProps<typeof NativeText>) {
  return <NativeText {...props} className={SIZE.test(className) ? className : `text-sm ${className}`}/>;
}
