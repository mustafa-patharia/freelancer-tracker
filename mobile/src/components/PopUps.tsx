import { useEffect, useState } from 'react';
import { Button, Dialog } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { Text } from './Text';
import { onPopUp, type PopUp } from '../lib/pop-up';
import { Panel } from './Panel';

const LOOKS = { cancel: 'outline', destructive: 'danger-soft', final: 'danger' } as const;

/** Draws what `showPopUp` asks for. The action comes first and the way out sits under it, closest to the thumb. */
export function PopUps() {
  const [popUp, setPopUp] = useState<PopUp>(), [open, setOpen] = useState(false);
  useEffect(() => onPopUp(next => { setPopUp(next); setOpen(true); }), []);
  const buttons = popUp ? [...popUp.buttons].sort((a, b) => Number(a.style === 'cancel') - Number(b.style === 'cancel')) : [];
  return <Panel open={open} onOpenChange={setOpen}>
    {popUp && <>
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerClassName="gap-2 pt-1 pb-2" showsVerticalScrollIndicator={false}>
        <Dialog.Title className="font-display text-2xl">{popUp.title}</Dialog.Title>
        {!!popUp.figure && <Text className="font-display text-4xl text-foreground py-1" numberOfLines={1} adjustsFontSizeToFit>{popUp.figure}</Text>}
        <Dialog.Description className="font-normal text-base text-muted">{popUp.message}</Dialog.Description>
      </ScrollView>
      <View className="gap-3">
        {buttons.map(button => <Button key={button.text} variant={button.style ? LOOKS[button.style] : 'primary'} onPress={() => { setOpen(false); button.onPress?.(); }}>{button.text}</Button>)}
      </View>
    </>}
  </Panel>;
}
