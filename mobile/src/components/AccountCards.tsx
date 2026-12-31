import { memo, startTransition, useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Chip, Separator } from 'heroui-native';
import { Card } from './surfaces';
import { View, useWindowDimensions } from 'react-native';
import { Text } from './Text';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { BankAccountRow } from '../../../src/data/types';
import type { accountLook } from '../lib/accounts';
import { accountName } from '../lib/accounts';
import { CardButton } from './CardButton';
import { useMoney } from '../lib/privacy';

export type AccountCardData = { account: BankAccountRow; look: ReturnType<typeof accountLook>; balance: number; received: number; collect: number };
const GAP = 16, GUTTER = 16, PEEK = 32, SPRING = { damping: 26, stiffness: 260, mass: 0.9 };

const AccountCard = memo(function AccountCard({ data: { account, look, balance, received, collect }, width, month }: { data: AccountCardData; width: number; month: string }) {
  const formatMoney = useMoney();
  const money = (value: number) => formatMoney(value, account.currency);
  return <CardButton className={look.card + ' p-4 gap-4'} art={look.pattern} style={{ width }} hint="Opens Account Details" onPress={() => router.push({ pathname: '/bank-detail', params: { id: account.id } })}>
    <Card.Header className="flex-row items-center gap-2">
      <Text className="text-snow-500 font-medium flex-shrink" numberOfLines={1}>{accountName(account)}</Text>
      <Chip variant="soft" size="sm" className={look.inner}><Chip.Label className="text-snow-500">{account.kind === 'cash' ? 'Cash, ' : ''}{account.currency}</Chip.Label></Chip>
    </Card.Header>
    <Card.Body className="gap-2">
      <Text className="font-normal text-silver-300">Balance</Text>
      <Text className="text-snow-500 font-display text-4xl tabular-nums" adjustsFontSizeToFit numberOfLines={1}>{money(balance)}</Text>
      <Separator className={look.divider + ' my-2'}/>
      <View className="flex-row gap-4">
        <View className="flex-1 gap-1"><Text className="font-normal text-silver-300 text-xs">Received in {month}</Text><Text className="font-semibold text-snow-500 text-lg" numberOfLines={1} adjustsFontSizeToFit>{money(received)}</Text></View>
        <View className="flex-1 gap-1"><Text className="font-normal text-silver-300 text-xs">To Collect</Text><Text className="font-semibold text-orange-300 text-lg" numberOfLines={1} adjustsFontSizeToFit>{money(collect)}</Text></View>
      </View>
    </Card.Body>
  </CardButton>;
});

/** Swipe between accounts. The finger and the spring run on the UI thread, so a busy screen never drops a flick.
 * One swipe moves one card, and the gap and the edge of the next card stay in view. */
export const AccountCards = memo(function AccountCards({ cards, month, onSelect }: { cards: AccountCardData[]; month: string; onSelect: (id: string) => void }) {
  const { width: screen } = useWindowDimensions();
  const width = Math.max(260, screen - GUTTER * 2 - (cards.length > 1 ? PEEK : 0)), step = width + GAP, last = cards.length - 1;
  const end = Math.max(0, last * step + width - (screen - GUTTER * 2));
  const x = useSharedValue(0), from = useSharedValue(0);
  const [index, setIndex] = useState(0);
  const current = useRef(cards[0]?.account.id);
  const ids = cards.map(card => card.account.id).join(',');
  const rest = (at: number) => { 'worklet'; return -Math.min(at * step, end); };
  const settle = (at: number) => {
    const id = cards[at]?.account.id;
    setIndex(at);
    if (id && id !== current.current) { current.current = id; startTransition(() => onSelect(id)); }
  };
  const move = (at: number) => { x.set(withSpring(rest(at), SPRING)); settle(at); };
  // Only a change to the accounts moves the cards; a swipe is never corrected afterwards.
  useEffect(() => {
    const at = Math.max(0, ids.split(',').indexOf(current.current ?? ''));
    setIndex(at);
    x.set(-Math.min(at * step, end));
  }, [ids, step, end, x]);
  const pan = Gesture.Pan().enabled(last > 0).activeOffsetX([-8, 8]).failOffsetY([-12, 12])
    .onStart(() => { from.set(x.get()); })
    .onUpdate(event => {
      const next = from.get() + event.translationX;
      // Past either end the card follows the finger less and less.
      x.set(next > 0 ? next * 0.3 : next < -end ? -end + (next + end) * 0.3 : next);
    })
    .onEnd(event => {
      // Where the finger was heading decides, so a short quick flick counts as much as a long slow drag.
      const heading = event.translationX + event.velocityX * 0.2;
      const at = Math.min(last, Math.max(0, index + (heading < -step / 3 ? 1 : heading > step / 3 ? -1 : 0)));
      x.set(withSpring(rest(at), { ...SPRING, velocity: event.velocityX }));
      if (at !== index) scheduleOnRN(settle, at);
    });
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return <View className="gap-4">
    <GestureDetector gesture={pan}>
      <View style={{ marginHorizontal: -GUTTER, paddingHorizontal: GUTTER, overflow: 'hidden' }}>
        <Animated.View style={[{ flexDirection: 'row', gap: GAP }, row]}>
          {cards.map((card, at) => <View key={card.account.id} renderToHardwareTextureAndroid importantForAccessibility={at === index ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={at !== index}>
            <AccountCard data={card} width={width} month={month}/>
          </View>)}
        </Animated.View>
      </View>
    </GestureDetector>
    {last > 0 && <View accessible accessibilityRole="adjustable" accessibilityLabel="Account" accessibilityValue={{ text: `${accountName(cards[index]?.account ?? cards[0]!.account)}, ${index + 1} of ${cards.length}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={event => move(Math.min(last, Math.max(0, index + (event.nativeEvent.actionName === 'increment' ? 1 : -1))))}
      className="flex-row justify-center gap-2">{cards.map((card, at) => <View key={card.account.id} className={at === index ? 'w-4 h-1.5 rounded-full bg-accent' : 'size-1.5 rounded-full bg-dot'}/>)}</View>}
  </View>;
});
