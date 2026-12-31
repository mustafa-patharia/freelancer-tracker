import { Separator, Switch } from 'heroui-native';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import { MODULES, type ModuleKey } from '../lib/modules';
import { ListGroup } from './surfaces';

/** Touching anywhere on a line switches it. */
export function ModuleSwitches({ off, onChange }: { off: readonly ModuleKey[]; onChange: (off: ModuleKey[]) => void }) {
  return <ListGroup>{MODULES.map(({ key, label, detail }, index) => {
    const on = !off.includes(key), change = () => onChange(on ? [...off, key] : off.filter(item => item !== key));
    return <View key={key}>{index > 0 && <Separator className="mx-4"/>}<Pressable accessible={false} onPress={change} className="flex-row items-center gap-4 p-4">
      <View className="flex-1"><Text className="font-medium text-base text-foreground">{label}</Text><Text className="font-normal text-sm text-muted">{detail}</Text></View>
      <Switch hitSlop={10} accessibilityLabel={label} isSelected={on} onSelectedChange={change}/>
    </Pressable></View>;
  })}</ListGroup>;
}
