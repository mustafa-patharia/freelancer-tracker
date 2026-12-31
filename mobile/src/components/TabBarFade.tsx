import { createContext, type ComponentRef, type ComponentType, type ReactElement, type ReactNode, type RefObject } from 'react';
import MaskedViewBase from '@react-native-masked-view/masked-view';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { PixelRatio, Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDark } from '../lib/theme';

export type BlurTarget = RefObject<ComponentRef<typeof View> | null>;
export const TabBlurTargetContext = createContext<BlurTarget | undefined>(undefined);

// The library's types predate this React Native version.
const MaskedView = MaskedViewBase as unknown as ComponentType<ViewProps & { maskElement: ReactElement; children: ReactNode }>;

/** It starts 32 above the menu: 24 of this and the 8 of padding (`pt-2`) over the menu. */
const REACH = 24;
const BAR = 64;
/** The blur itself grows, from clear to 67. `from` and `to` are where a step fades in, measured from the top. Each step runs on to the bottom
 * of the screen and the next one covers it before it is flat, so there is no band, and nothing sharp shows through a strong blur. */
const STEPS = [{ blur: 3, from: 0, to: 14 }, { blur: 10, from: 6, to: 26 }, { blur: 28, from: 16, to: 42 }, { blur: 67, from: 30, to: 64 }] as const;
/** The page's colour over the blur, set by the user. It grows from clear with it. */
const TINT = 0.17, TINT_STEP = { from: 0, to: 64 };

/** Eases in and out, because a straight ramp shows a line where it starts. */
const EASE = [0, 0.03, 0.1, 0.22, 0.35, 0.5, 0.65, 0.78, 0.9, 0.97, 1] as const;
const fade = {
  colors: EASE.map(alpha => `rgba(0,0,0,${alpha})`) as unknown as readonly [string, string, ...string[]],
  locations: EASE.map((_, index) => index / (EASE.length - 1)) as unknown as readonly [number, number, ...number[]],
};
const webMask = (length: number) => `linear-gradient(to bottom, ${EASE.map((alpha, index) => `rgba(0,0,0,${alpha}) ${index / (EASE.length - 1) * length}px`).join(', ')})`;

/** Bottom padding for the content of a tab screen, so its last item can scroll clear of the bar. */
export function useTabBarSpace() {
  return BAR + Math.max(useSafeAreaInsets().bottom, 12) + 24;
}

/** Clear at its top and full at its bottom. */
function Fade({ from, to, children }: { from: number; to: number; children: ReactNode }) {
  return <MaskedView pointerEvents="none" style={[StyleSheet.absoluteFill, { top: from - REACH }]}
    maskElement={<View style={{ flex: 1 }}><LinearGradient {...fade} style={{ height: to - from }}/><View style={{ flex: 1, backgroundColor: 'black' }}/></View>}>
    {children}
  </MaskedView>;
}

/** Behind the tab bar: a blur that grows from nothing to full, under a light tint that grows with it. The top of a tab is solid, never blurred. */
export function TabBarFade({ target }: { target: BlurTarget }) {
  const dark = useDark();
  if (Platform.OS === 'web') {
    const layer = ({ from, to }: { from: number; to: number }) => ({ position: 'absolute', inset: `${from - REACH}px 0 0`, pointerEvents: 'none', maskImage: webMask(to - from), WebkitMaskImage: webMask(to - from) }) as const;
    return <>
      {STEPS.map(step => <div key={step.blur} aria-hidden style={{ ...layer(step), backdropFilter: `blur(${step.blur}px)`, WebkitBackdropFilter: `blur(${step.blur}px)` }}/>)}
      <div aria-hidden style={layer(TINT_STEP)}><View className="bg-background" style={[StyleSheet.absoluteFill, { opacity: TINT }]}/></div>
    </>;
  }
  // Android 11 and older cannot blur, so the background colour covers the list there.
  if (Platform.OS === 'android' && Platform.Version < 31) return <Fade {...TINT_STEP}><View className="bg-background" style={StyleSheet.absoluteFill}/></Fade>;
  return <>
    {STEPS.map(step => <Fade key={step.blur} from={step.from} to={step.to}><Blur target={target} radius={step.blur} dark={dark}/></Fade>)}
    <Fade {...TINT_STEP}><View className="bg-background" style={[StyleSheet.absoluteFill, { opacity: TINT }]}/></Fade>
  </>;
}

function Blur({ target, radius, dark }: { target: BlurTarget; radius: number; dark: boolean }) {
  if (Platform.OS !== 'android') return <BlurView tint={dark ? 'dark' : 'light'} intensity={radius} style={StyleSheet.absoluteFill}/>;
  // Expo divides intensity by the reduction factor, and BlurView scales that radius by four. An intensity this low leaves out Expo's own tint, which is grey.
  const intensity = 0.5;
  return <BlurView blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" tint="systemUltraThinMaterialDark" intensity={intensity} blurReductionFactor={intensity / (PixelRatio.getPixelSizeForLayoutSize(radius) / 4)} style={StyleSheet.absoluteFill}/>;
}
