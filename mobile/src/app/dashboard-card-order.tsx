import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Button, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { Text } from '../components/Text';
import type Animated from 'react-native-reanimated';
import { useAnimatedRef } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import Sortable from 'react-native-sortables';
import { dashboardAccounts, DASHBOARD_ACCOUNT_ORDER_KEY } from '../../../src/data/dashboardAccounts';
import type { BankAccountRow } from '../../../src/data/types';
import { ListScreen } from '../components/ListScreen';
import { Alert, Card } from '../components/surfaces';
import { accountName } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { useForm } from '../lib/form';
import { icons } from '../lib/icons';

export default function DashboardCardOrderScreen() {
  const { repos } = useAppData();
  useLiveData();
  const scroll = useAnimatedRef<Animated.ScrollView>();
  const form = useForm({});
  const muted = String(useThemeColor('muted'));
  const ordered = dashboardAccounts(repos.bankAccounts.list(), repos.settings.get(DASHBOARD_ACCOUNT_ORDER_KEY));
  const canReorder = ordered.length > 1;

  const saveOrder = (accounts: readonly BankAccountRow[]) => void form.submit(() => {
    repos.settings.set(DASHBOARD_ACCOUNT_ORDER_KEY, JSON.stringify(accounts.map(account => account.id)));
  });
  const moveAccount = (from: number, to: number) => {
    const account = ordered[from];
    if (!account || from === to || to < 0 || to >= ordered.length) return;
    const next = [...ordered];
    next.splice(from, 1);
    next.splice(to, 0, account);
    saveOrder(next);
  };

  return <View className="flex-1 bg-background">
    <ListScreen ref={scroll} top={canReorder && <Text className="text-sm text-muted">Hold and drag accounts into the order you want on the Dashboard.</Text>}>
      {ordered.length > 0 ? <Sortable.Grid columns={1} rowGap={8} data={ordered} keyExtractor={account => account.id}
        scrollableRef={scroll} sortEnabled={canReorder} overDrag="vertical" dragActivationDelay={250} activeItemScale={1.03} inactiveItemOpacity={0.7}
        onDragStart={() => void Haptics.selectionAsync()}
        onDragEnd={({ data, fromIndex, toIndex }) => { if (fromIndex !== toIndex) saveOrder(data); }}
        renderItem={({ item, index }) => <View accessible accessibilityLabel={`${accountName(item)}, ${item.currency}`}
          accessibilityHint={canReorder ? 'Hold and drag to reorder.' : undefined}
          accessibilityActions={[...(index > 0 ? [{ name: 'up', label: 'Move Up' }] : []), ...(index < ordered.length - 1 ? [{ name: 'down', label: 'Move Down' }] : [])]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) => {
            if (actionName === 'up' || actionName === 'down') moveAccount(index, index + (actionName === 'up' ? -1 : 1));
          }}>
          <Card className="min-h-14 flex-row items-center gap-3 px-4 py-3">
            <Text className="flex-1 font-medium text-base text-foreground">{accountName(item)}</Text>
            <Text className="text-sm text-muted">{item.currency}</Text>
            {canReorder && <SvgXml xml={icons.grip.replace(/black/g, muted)} width={20} height={20}/>}
          </Card>
        </View>}/>
      : <Text className="text-base text-muted">No accounts are shown on the Dashboard.</Text>}
      {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    </ListScreen>
    <SafeAreaView edges={['bottom']} className="bg-background px-4 pt-2 pb-3">
      <Button isDisabled={form.busy} onPress={() => router.dismissTo('/banks')}>Done</Button>
    </SafeAreaView>
  </View>;
}
