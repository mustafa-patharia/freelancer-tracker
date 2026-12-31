import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';
import { icons } from '../lib/icons';

export const looks = {
  lime: ['bg-tint-lime', '--color-on-lime'], orange: ['bg-tint-orange', '--color-on-orange'],
  violet: ['bg-tint-violet', '--color-on-violet'], neutral: ['bg-tint-neutral', '--color-foreground'],
} as const;
export type Tone = keyof typeof looks;

/** The round icon at the start of a row. Orange is money waiting or spent, violet is work and people, lime is money in. */
export function IconCircle({ icon, tone, size = 'size-10' }: { icon: keyof typeof icons; tone: Tone; size?: string }) {
  const [background, variable] = looks[tone], color = String(useCSSVariable(variable));
  return <View className={`${size} rounded-full items-center justify-center ${background}`}><SvgXml xml={icons[icon].replace(/black/g, color)} width={20} height={20}/></View>;
}
