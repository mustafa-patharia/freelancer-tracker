import { router, type Href } from 'expo-router';
import { Separator } from 'heroui-native';
import { View } from 'react-native';
import { ListGroup } from './surfaces';

export function SettingsLinks({ entries }: { entries: readonly { path: Href; label: string; detail: string }[] }) {
  return <ListGroup>{entries.map(({ path, label, detail }, index) =>
    <View key={label}>{index > 0 && <Separator className="mx-4"/>}
      <ListGroup.Item onPress={() => router.push(path)} className="min-h-16">
        <ListGroup.ItemContent>
          <ListGroup.ItemTitle>{label}</ListGroup.ItemTitle>
          <ListGroup.ItemDescription numberOfLines={1}>{detail}</ListGroup.ItemDescription>
        </ListGroup.ItemContent>
        <ListGroup.ItemSuffix/>
      </ListGroup.Item>
    </View>
  )}</ListGroup>;
}
