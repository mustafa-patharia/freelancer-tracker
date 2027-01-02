import { useEffect, useRef } from 'react';
import { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

/** Reanimated takes a damping force, Material gives a ratio. For a mass of 1, force = 2 × ratio × √stiffness. */
const spring = (ratio: number, stiffness: number) => ({ mass: 1, stiffness, damping: 2 * ratio * Math.sqrt(stiffness) });

/** Material 3 Expressive motion springs. Spatial ones move or resize and may overshoot. Effects ones fade and never do. */
export const springs = {
  /** Small parts: a button, a pill, a number. */
  fastSpatial: spring(0.6, 800),
  /** Parts that travel: the sliding pill, a card coming in. */
  defaultSpatial: spring(0.8, 380),
  defaultEffects: spring(1, 1600),
};

/** How hard to push a resting fastSpatial spring so its first swing reaches `by`. */
const PUSH = Math.sqrt(800) * Math.exp(0.6 / Math.sqrt(1 - 0.6 ** 2) * Math.acos(0.6));

/** One push when the value changes, then the spring brings it back. `by` is the change in size: -0.05 dips to 95%. */
export function useSpringPulse(value: string | number | boolean | undefined, by: number, widthOnly = false) {
  const previous = useRef(value);
  const size = useSharedValue(1);
  useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    scheduleOnUI(() => {
      'worklet';
      // Reanimated skips a spring that already sits on its target, so a resting one starts a hair away from it.
      if (size.get() === 1) size.set(1 - by * 0.001);
      size.set(withSpring(1, { ...springs.fastSpatial, velocity: by * PUSH }));
    });
  }, [value, by, size]);
  return useAnimatedStyle(() => ({ transform: [widthOnly ? { scaleX: size.get() } : { scale: size.get() }] }));
}
