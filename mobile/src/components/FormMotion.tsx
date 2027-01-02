import { useEffect, type ReactNode } from 'react';
import Animated, { ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { springs } from '../lib/springs';

export function FormMotion({ children, shake = false }: { children: ReactNode; shake?: boolean }) {
  const reduced = useReducedMotion();
  const offset = useSharedValue(shake || reduced ? 0 : 12);
  const opacity = useSharedValue(shake || reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    if (shake) {
      offset.set(withSequence(ReduceMotion.System,
        withTiming(-5, { duration: 45 }), withTiming(5, { duration: 70 }),
        withTiming(-2, { duration: 65 }), withTiming(0, { duration: 75 }),
      ));
    } else {
      opacity.set(withSpring(1, springs.defaultEffects));
      offset.set(withSpring(0, springs.defaultSpatial));
    }
  }, [offset, opacity, shake, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateX: shake ? offset.get() : 0 }, { translateY: shake ? 0 : offset.get() }] }));
  return <Animated.View style={[{ flexShrink: 0 }, style]}>{children}</Animated.View>;
}
