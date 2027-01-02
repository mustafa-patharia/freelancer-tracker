import type { ReactNode } from 'react';
import Animated from 'react-native-reanimated';
import { useSpringPulse } from '../lib/springs';

/** A brief emphasis when a displayed value changes. */
export function ValuePop({ value, children }: { value: string | number; children: ReactNode }) {
  return <Animated.View style={useSpringPulse(value, 0.06)}>{children}</Animated.View>;
}
