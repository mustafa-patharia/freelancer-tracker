import { Button, Card, useThemeColor } from 'heroui-native';
import { Image, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';

// Empty-screen layout composed from HeroUI and local, user-provided artwork.
// Retain the original JPEGs; trim their surrounding whitespace in the layout.
const artwork = {
  customer: {source: require('../../assets/empty-states/giraffe.jpeg'), height: 232},
  invoice: {source: require('../../assets/empty-states/toucan.jpeg'), height: 174},
  bank: {source: require('../../assets/empty-states/lion.jpeg'), height: 164},
  project: {source: require('../../assets/empty-states/crocodile.jpeg'), height: 104},
  search: {source: require('../../assets/empty-states/search.jpeg'), height: 154},
} as const;
type Props = { title: string; description: string; icon: keyof typeof icons; illustration?: keyof typeof artwork; tone?: 'violet'|'lime-soft'|'orange'|'silver'|'lime'; actionVariant?: 'primary'|'outline'; actionLabel?: string; onAction?: () => void };
const tones = {violet:'bg-violet-200', 'lime-soft':'bg-lime-100', orange:'bg-orange-200', silver:'bg-silver-200', lime:'bg-lime-200'};
export function EmptyState({title,description,icon,illustration,tone='violet',actionVariant='primary',actionLabel,onAction}: Props) {
  const ink=useThemeColor('foreground');
  return <Card className="p-6 gap-5">
    <Card.Body className="items-center gap-3 py-4">
      {illustration ? <View className="w-full items-center justify-center overflow-hidden" style={{height:artwork[illustration].height}} accessible={false}>
        <Image source={artwork[illustration].source} resizeMode="contain" style={{width:'100%',maxWidth:280,height:280,flexShrink:0}} accessible={false}/>
      </View> : <View className={'size-20 rounded-3xl items-center justify-center '+tones[tone]} accessible={false}>
        <SvgXml xml={icons[icon].replace(/black/g,ink)} width={36} height={36}/>
      </View>}
      <Card.Title className="font-display text-xl text-center">{title}</Card.Title>
      <Card.Description className="font-normal text-center max-w-72">{description}</Card.Description>
    </Card.Body>
    {actionLabel&&onAction&&<Card.Footer><Button variant={actionVariant} onPress={onAction}>{actionLabel}</Button></Card.Footer>}
  </Card>;
}
