import { startTransition, useOptimistic, type ComponentProps, type ReactNode } from 'react';
import { Button, Tabs, useTabs, useThemeColor } from 'heroui-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useCSSVariable } from 'uniwind';
import { springs, useSpringPulse } from '../lib/springs';

const slide = { type: 'spring', config: springs.defaultSpatial } as const;

function PillIndicator({ lime }: { lime?: boolean }) {
  const { value } = useTabs();
  const segment = String(useThemeColor('segment'));
  const bright = String(useCSSVariable('--color-lime-500'));
  const reduced = useReducedMotion();
  const style = useSpringPulse(value, -0.08, true);
  return <Tabs.Indicator className="bg-transparent shadow-none"
    animation={reduced ? 'disabled' : { translateX: slide, width: slide, height: slide }}>
    <Animated.View pointerEvents="none" testID="tab-pill-fill"
      style={[{ width: '100%', height: '100%', borderRadius: 999, backgroundColor: lime ? bright : segment }, style]}/>
  </Tabs.Indicator>;
}

export function PillTrack({ children, className, lime, scrollable, ...props }: ComponentProps<typeof Tabs.List> & { lime?: boolean; scrollable?: boolean }) {
  const content = <><PillIndicator lime={lime}/>{children}</>;
  return <Tabs.List key={scrollable ? 'scroll' : 'fixed'} {...props} className={`self-stretch overflow-hidden rounded-full ${className ?? ''}`}>
    {scrollable ? <Tabs.ScrollView contentContainerClassName="gap-1">{content}</Tabs.ScrollView> : content}
  </Tabs.List>;
}

/** Tabs for a screen that is slow to redraw. The pill moves on the tap, and the screen follows when it is ready. */
export function PillTabs<T extends string>({ value, onChange, children }: { value: T; onChange: (value: T) => void; children: ReactNode }) {
  const [shown, setShown] = useOptimistic(value);
  return <Tabs value={shown} onValueChange={next => startTransition(() => { setShown(next as T); onChange(next as T); })}>{children}</Tabs>;
}

/** More lists can join the same strip without squeezing the existing labels. */
export function WorkspaceTabs<T extends string>({ label, sections, value, onChange }: {
  label: string; sections: readonly T[]; value: T; onChange: (section: T) => void;
}) {
  if (!sections.length) return null;
  const scrollable = sections.length > 2 || sections.some(section => section.length > 12);
  return <PillTabs value={value} onChange={onChange}>
    <PillTrack scrollable={scrollable} accessibilityLabel={label}>
      {sections.map(section => <Tabs.Trigger key={section} value={section} className={scrollable ? 'h-12 grow shrink-0 px-4' : 'flex-1 h-12'}>
        <Tabs.Label numberOfLines={1}>{section}</Tabs.Label>
      </Tabs.Trigger>)}
    </PillTrack>
  </PillTabs>;
}

/** Reuse the same spring when a standalone picker changes value. */
export function PillFeedback({ value, fit, children }: { value: string | boolean; fit?: boolean; children: ReactNode }) {
  const style = useSpringPulse(value, -0.05);
  return <Animated.View style={[fit && { alignSelf: 'flex-start', maxWidth: '100%' }, style]}>{children}</Animated.View>;
}

export function PillButton({ label, selected, onPress, surface, accessibilityLabel, size = 'sm' }: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  surface?: boolean;
  accessibilityLabel?: string;
  size?: 'sm' | 'md';
}) {
  // The press holds it down and the release lets the spring go, so it follows the finger.
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return <Animated.View testID="action-pill" style={style}>
    <Button size={size} variant="outline" animation={{ scale: false }} accessibilityLabel={accessibilityLabel} accessibilityState={selected === undefined ? undefined : { selected }}
      className={selected ? 'bg-accent border-accent' : surface ? 'bg-surface' : undefined} onPress={onPress}
      onPressIn={() => scale.set(withSpring(0.93, springs.fastSpatial))} onPressOut={() => scale.set(withSpring(1, springs.fastSpatial))}>
      <Button.Label numberOfLines={1} className={selected ? 'text-accent-foreground' : 'text-foreground'}>{label}</Button.Label>
    </Button>
  </Animated.View>;
}
