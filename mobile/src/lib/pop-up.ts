import { withoutKeyboard } from './keyboard';

export type PopUpButton = {
  text: string;
  /** 'cancel' is the quiet way out. 'destructive' deletes or removes one thing. 'final' replaces or deletes everything. */
  style?: 'cancel' | 'destructive' | 'final';
  onPress?: () => void;
};
export type PopUp = { title: string; message: string; buttons: readonly PopUpButton[]; /** The one amount it is about, shown large. */ figure?: string };

let show: ((popUp: PopUp) => void) | undefined;
/** `PopUps`, in the root layout, is what draws them. */
export function onPopUp(listener: typeof show) { show = listener; return () => { show = undefined; }; }

/** Asks or tells something in the app's own design. Use it instead of React Native's Alert, which shows Android's box. */
export function showPopUp(title: string, message: string, buttons: readonly PopUpButton[] = [{ text: 'OK' }], figure?: string) {
  withoutKeyboard(() => show?.({ title, message, buttons, figure }));
}
