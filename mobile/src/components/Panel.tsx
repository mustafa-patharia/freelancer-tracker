import type { ReactNode } from 'react';
import { Dialog } from 'heroui-native';
import { useWindowDimensions } from 'react-native';
import { Easing, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Eases out and stops at the edge. A spring runs past it and shows a gap under the panel.
const SLIDE = { entering: SlideInDown.duration(280).easing(Easing.out(Easing.cubic)), exiting: SlideOutDown.duration(200).easing(Easing.in(Easing.cubic)) };

/** Every panel that slides up from the bottom: filters, pop-ups and the calendar.
 * A dialog inside the app, not a Modal: Android first lays its window out short of the bottom bar, which shows as a gap. */
export function Panel({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  const insets = useSafeAreaInsets(), { height } = useWindowDimensions();
  return <Dialog isOpen={open} onOpenChange={onOpenChange}><Dialog.Portal className="justify-end p-0"><Dialog.Overlay/>
    <Dialog.Content isSwipeable={false} animation={SLIDE} className="rounded-b-none p-5 gap-4" style={{ maxHeight: height * 0.8, paddingBottom: insets.bottom + 20 }}>
      {children}
    </Dialog.Content>
  </Dialog.Portal></Dialog>;
}
