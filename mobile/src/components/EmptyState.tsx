import { Button } from 'heroui-native';
import { Card } from './surfaces';
import { useWindowDimensions, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { emptyArt } from '../lib/art';
import { useArt } from './Illustration';

type Props = { title: string; description: string; illustration: keyof typeof emptyArt; actionVariant?: 'primary' | 'outline'; actionLabel?: string; onAction?: () => void };
export function EmptyState({ title, description, illustration, actionVariant = 'primary', actionLabel, onAction }: Props) {
  const { height } = useWindowDimensions(), art = useArt(emptyArt[illustration].xml);
  return <Card className="p-6 gap-5">
    <Card.Body className="items-center gap-3 py-4">
      <View className="w-full items-center" style={{ height: Math.min(200, height * 0.26) }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <SvgXml xml={art} width="80%" height="100%"/>
      </View>
      <Card.Title accessibilityRole="header" className="font-display text-xl text-center">{title}</Card.Title>
      <Card.Description className="font-normal text-center max-w-72">{description}</Card.Description>
    </Card.Body>
    {actionLabel && onAction && <Card.Footer><Button variant={actionVariant} onPress={onAction}>{actionLabel}</Button></Card.Footer>}
  </Card>;
}
