import { requireOptionalNativeModule } from 'expo';
import { processColor } from 'react-native';
import { Uniwind, useUniwind } from 'uniwind';

/** 'light' or 'dark'. Anything else, including never set, follows the phone. It stays on this phone, out of Online Sync. */
export const APPEARANCE_KEY = 'appearance';
export type Appearance = 'system' | 'light' | 'dark';

export const readAppearance = (saved: string | null | undefined): Appearance => saved === 'light' || saved === 'dark' ? saved : 'system';
export const applyAppearance = (saved: string | null | undefined) => Uniwind.setTheme(readAppearance(saved));

/** Whether the app is dark now, whichever way that was chosen. */
export const useDark = () => useUniwind().theme === 'dark';

// Expo Go includes this module. A built app has it only once expo-system-ui is installed.
const systemUi = requireOptionalNativeModule<{ setBackgroundColorAsync(color: unknown): Promise<void> }>('ExpoSystemUI');

/** Colours the window behind the app. It is white by default and shows under the status bar, the navigation bar and any blur. */
export const paintWindow = (color: string) => { systemUi?.setBackgroundColorAsync(processColor(color)).catch(() => { /* Only looks are affected. */ }); };
