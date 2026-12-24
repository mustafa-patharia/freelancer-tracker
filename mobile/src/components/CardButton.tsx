import type { ReactNode } from 'react';
import { PressableFeedback } from 'heroui-native';
import { Card } from './surfaces';
import type { StyleProp, ViewStyle } from 'react-native';

/** A widget that opens its own screen: the whole card is the button, with nothing drawn on it to say so.
 * A screen reader reads the card's own text, then `hint`. */
export function CardButton({ hint, onPress, className, outerClassName, style, art, children }: {
  hint: string; onPress: () => void; className?: string; outerClassName?: string; style?: StyleProp<ViewStyle>; art?: string; children: ReactNode;
}) {
  return <PressableFeedback accessibilityRole="button" accessibilityHint={hint} onPress={onPress} className={outerClassName} style={style}>
    <Card className={className} art={art}>{children}</Card>
  </PressableFeedback>;
}
