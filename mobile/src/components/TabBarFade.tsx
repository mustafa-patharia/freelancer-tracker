import type { ComponentRef, ComponentType, ReactElement, ReactNode, RefObject } from 'react';
import MaskedViewBase from '@react-native-masked-view/masked-view';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDark } from '../lib/theme';

export type BlurTarget = RefObject<ComponentRef<typeof View> | null>;

// The library's types predate this React Native version.
const MaskedView = MaskedViewBase as unknown as ComponentType<ViewProps & { maskElement: ReactElement; children: ReactNode }>;

/** How far the fade reaches above the bar. */
const REACH = 56;
const BAR = 64;

/** Mask strength from top to bottom. It eases in and out, because a straight ramp shows a line where it starts. */
const STOPS = [0, 0.04, 0.16, 0.35, 0.6, 0.82, 0.95, 1] as const;
const mask = {
  colors: STOPS.map(alpha => `rgba(0,0,0,${alpha})`) as unknown as readonly [string, string, ...string[]],
  locations: STOPS.map((_, index) => index / (STOPS.length - 1) * 0.8) as unknown as readonly [number, number, ...number[]],
};

/** Bottom padding for the content of a tab screen, so its last item can scroll clear of the bar. */
export function useTabBarSpace() {
  return BAR + Math.max(useSafeAreaInsets().bottom, 12) + 24;
}

/** Behind the tab bar: one blur, masked from clear at the top to full at the bottom.
 * Never stack blur strips here, each strip's edge shows as a line. */
export function TabBarFade({ target }: { target: BlurTarget }) {
  const dark = useDark();
  return <MaskedView pointerEvents="none" style={[StyleSheet.absoluteFill, { top: -REACH }]} maskElement={<LinearGradient {...mask} style={StyleSheet.absoluteFill}/>}>
    <BlurView blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" tint={dark ? 'dark' : 'light'} intensity={60} style={StyleSheet.absoluteFill}/>
    {/* On dark, a blurred lime or orange card would glow around the bar, so it also sinks into the background. */}
    {dark && <View className="bg-background opacity-70" style={StyleSheet.absoluteFill}/>}
  </MaskedView>;
}
