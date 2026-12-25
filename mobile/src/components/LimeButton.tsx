import type { ComponentProps } from 'react';
import { Button } from 'heroui-native';
import { useCSSVariable } from 'uniwind';

type Props = Omit<ComponentProps<typeof Button>, 'variant' | 'animation' | 'feedbackVariant'>;
/** Lime is kept for the + button, the key action on a money screen, and the main button on a gunmetal card. */
export function LimeButton(props: Props) {
  const pressed = useCSSVariable('--color-lime-600') as string;
  return <Button {...props} variant="secondary" feedbackVariant="scale-highlight" animation={{ highlight: { backgroundColor: { value: pressed } } }}/>;
}
