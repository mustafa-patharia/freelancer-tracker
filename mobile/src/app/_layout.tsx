import '../../global.css';
import { useEffect, useRef, useState } from 'react';
import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Button, HeroUINativeProvider, Spinner, useThemeColor } from 'heroui-native';
import { Alert } from '../components/surfaces';
import { AppState, Modal, View } from 'react-native';
import { Text } from '../components/Text';
import { APP_LOCK_KEY, authenticateDevice, SecurityContext } from '../lib/security';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { DataContext, type AppData } from '../lib/app-data';
import { initializeDatabase } from '../lib/database';
import { SvgXml } from 'react-native-svg';
import { mark } from '../lib/art';
import { PopUps } from '../components/PopUps';
import { ScreenHeader } from '../components/ScreenHeader';
import { clearOldShares } from '../lib/share-file';
import { useAutoSync } from '../lib/sync';
import { HIDE_AMOUNTS_KEY, hideAmountsOnLeave, setHideOnOpen } from '../lib/privacy';
import { APPEARANCE_KEY, applyAppearance, paintWindow } from '../lib/theme';
import { useWidgetSnapshots } from '../lib/widget-snapshots';
import { NotificationTaps, useReminders } from '../lib/notifications';

export default function RootLayout() {
  const background = String(useThemeColor('background'));
  useEffect(() => paintWindow(background), [background]);
  const [fonts, fontError] = useFonts({
    AlbertRegular: require('../../assets/fonts/AlbertSans-Regular.ttf'),
    AlbertMedium: require('../../assets/fonts/AlbertSans-Medium.ttf'),
    AlbertSemiBold: require('../../assets/fonts/AlbertSans-SemiBold.ttf'),
    JakartaSemiBold: require('../../assets/fonts/PlusJakartaSans-SemiBold.ttf'),
    JakartaBold: require('../../assets/fonts/PlusJakartaSans-Bold.ttf'),
  });
  useEffect(() => { try { clearOldShares(); } catch { /* Retried at the next share. */ } }, []);
  const [data, setData] = useState<AppData>();
  useAutoSync(data?.db);
  useWidgetSnapshots(data);
  useReminders(data);
  const [lockEnabled,setLockEnabled]=useState(false);
  const [locked,setLocked]=useState(false);
  // Until the first unlock no screen is mounted; later locks keep unsaved forms alive under the cover.
  const [opened,setOpened]=useState(false);
  const [lockError,setLockError]=useState('');
  const [unlocking,setUnlocking]=useState(false);
  const backgroundedAt=useRef<number|null>(null);
  useEffect(()=>{
    const subscription=AppState.addEventListener('change',state=>{
      if(state==='background'){backgroundedAt.current=Date.now();hideAmountsOnLeave();}
      if(state==='active'&&backgroundedAt.current!==null){
        const duration=Date.now()-backgroundedAt.current;backgroundedAt.current=null;
        if(lockEnabled&&duration>=30000){setLocked(true);setLockError('');}
      }
    });
    return ()=>subscription.remove();
  },[lockEnabled]);
  const changeEnabled=async(enabled:boolean)=>{
    if(!data)return;
    await authenticateDevice(enabled?'Enable app lock':'Disable app lock');
    data.repos.settings.set(APP_LOCK_KEY,enabled?'1':'0');
    setLockEnabled(enabled);
  };
  const reload=()=>{
    if(!data)return;
    const enabled=data.repos.settings.get(APP_LOCK_KEY)==='1';
    setLockEnabled(enabled);setLocked(enabled);
    setHideOnOpen(data.repos.settings.get(HIDE_AMOUNTS_KEY)!=='0');applyAppearance(data.repos.settings.get(APPEARANCE_KEY));
  };
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let mounted = true;
    initializeDatabase().then(value => { if (mounted) {applyAppearance(value.repos.settings.get(APPEARANCE_KEY));const enabled=value.repos.settings.get(APP_LOCK_KEY)==='1';setLockEnabled(enabled);setLocked(enabled);setOpened(!enabled);setHideOnOpen(value.repos.settings.get(HIDE_AMOUNTS_KEY)!=='0');setData(value);} }, failure => {
      if (mounted) setError(failure instanceof Error ? failure.message : 'Could not open database.');
    });
    return () => { mounted = false; };
  }, [attempt]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
      <HeroUINativeProvider>
        <StatusBar style="auto"/>
        {data && fonts ? (
          <DataContext.Provider value={data}>
          <SecurityContext.Provider value={{enabled:lockEnabled,changeEnabled,reload}}>
            {(opened||!locked)&&<Stack screenOptions={{ header: props => <ScreenHeader {...props}/>, contentStyle:{backgroundColor:background} }}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
              <Stack.Screen name="quick-add" options={{ presentation: 'formSheet', headerShown: false, sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, sheetCornerRadius: 28 }} />
              <Stack.Screen name="invoice-picker" options={{ title: 'Select Invoice' }} />
              <Stack.Screen name="service-picker" options={{ title: 'Select Service' }} />
              <Stack.Screen name="reports" options={{ title: 'Reports' }} />
              <Stack.Screen name="report" options={{ title: 'Report' }} />
              <Stack.Screen name="tax-details" options={{ title: 'Tax Details' }} />
              <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
              <Stack.Screen name="notification" options={{ title: 'Reminder' }} />
              <Stack.Screen name="lists" options={{ title: 'Lists' }} />
              <Stack.Screen name="categories" options={{ title: 'Project Categories' }} />
              <Stack.Screen name="expense-categories" options={{ title: 'Expense Categories' }} />
              <Stack.Screen name="expense-category" options={{ title: 'Category' }} />
              <Stack.Screen name="category" options={{ title: 'Category' }} />
              <Stack.Screen name="banks" options={{ title: 'Payment Methods' }} />
              <Stack.Screen name="dashboard-card-order" options={{ title: 'Dashboard Card Order' }} />
              <Stack.Screen name="bank" options={{ title: 'Account' }} />
              <Stack.Screen name="bank-detail" options={{ title: 'Account Details' }} />
              <Stack.Screen name="account-check" options={{ title: 'Reconciliation' }} />
              <Stack.Screen name="money-in" options={{ title: 'Credit' }} />
              <Stack.Screen name="people" options={{ title: 'People' }} />
              <Stack.Screen name="person" options={{ title: 'Person' }} />
              <Stack.Screen name="person-detail" options={{ title: 'Person' }} />
              <Stack.Screen name="transfer" options={{ title: 'Transfer Funds' }} />
              <Stack.Screen name="transfers" options={{ title: 'Transfers' }} />
              <Stack.Screen name="expense" options={{ title: 'Expense' }} />
              <Stack.Screen name="expense-detail" options={{ title: 'Expense' }} />
              <Stack.Screen name="unbilled-expenses" options={{ title: 'Unbilled Expenses' }} />
              <Stack.Screen name="settings" options={{ title: 'Settings' }} />
              <Stack.Screen name="customization" options={{ title: 'Customization' }} />
              <Stack.Screen name="data-storage" options={{ title: 'Data & Storage' }} />
              <Stack.Screen name="preferences" options={{ title: 'Tracking Preferences' }} />
              <Stack.Screen name="exchange-rates" options={{ title: 'Exchange Rates' }} />
              <Stack.Screen name="appearance" options={{ title: 'Appearance' }} />
              <Stack.Screen name="security" options={{title:"Security"}}/>
              <Stack.Screen name="ask" options={{ title: 'Ask AI' }}/>
              <Stack.Screen name="ai-assistant" options={{ title: 'AI Assistant' }}/>
              <Stack.Screen name="ai-connect" options={{ title: 'Connect AI' }}/>
              <Stack.Screen name="online-sync" options={{title:"Online Sync"}}/>
              <Stack.Screen name="import-data" options={{title:"Import Spreadsheet"}}/>
              <Stack.Screen name="import-records" options={{title:"Records"}}/>
              <Stack.Screen name="backup" options={{ title: 'Backup and Restore' }} />
              <Stack.Screen name="reset" options={{ title: 'Reset All Data' }} />
              <Stack.Screen name="legacy-expense" options={{ title: 'Historical Expense' }} />
              <Stack.Screen name="customers" options={{ title: 'Customers' }} />
              <Stack.Screen name="customer" options={{ title: 'Customer' }} />
              <Stack.Screen name="catalog" options={{ title: 'Catalog & Inventory' }} />
              <Stack.Screen name="catalog-item" options={{ title: 'Catalog Item' }} />
              <Stack.Screen name="orders" options={{ title: 'Orders' }} />
              <Stack.Screen name="order" options={{ title: 'Order' }} />
              <Stack.Screen name="project" options={{ title: 'Project' }} />
              <Stack.Screen name="project-detail" options={{title:'Project Details'}}/>
              <Stack.Screen name="quotation" options={{title:'Quotation'}}/>
              <Stack.Screen name="quotation-detail" options={{title:'Quotation Details'}}/>
              <Stack.Screen name="quotation-preview" options={{title:'Quotation Preview'}}/>
              <Stack.Screen name="modules" options={{title:'Modules'}}/>
              <Stack.Screen name="service-detail" options={{title:'Service Details'}}/>
              <Stack.Screen name="ledger" options={{ title: 'Money Flow Ledger' }} />
              <Stack.Screen name="bills" options={{ title: 'Vendor Bills' }} />
              <Stack.Screen name="bill" options={{ title: 'New Vendor Bill' }} />
              <Stack.Screen name="bill-detail" options={{ title: 'Vendor Bill Details' }} />
              <Stack.Screen name="service" options={{ title: 'Service' }} />
              <Stack.Screen name="time-log" options={{ title: 'Time Log' }} />
              <Stack.Screen name="invoice" options={{ title: 'Invoice' }} />
              <Stack.Screen name="invoice-detail" options={{ title: 'Invoice Details' }} />
              <Stack.Screen name="invoice-preview" options={{ title: 'Invoice Preview' }} />
              <Stack.Screen name="payment" options={{ title: 'Payment' }} />
              <Stack.Screen name="business" options={{ title: 'Business Details' }} />
            </Stack>}
            {(opened||!locked)&&<NotificationTaps/>}
            <PopUps/>
            <Modal visible={locked} animationType="none" onRequestClose={()=>{}} statusBarTranslucent={false}>
              <View className="flex-1 bg-background items-center justify-center gap-4 p-8" accessibilityViewIsModal>
                <SvgXml xml={mark.xml} width={112} height={112}/>
                <Text accessibilityRole="header" className="font-display text-foreground text-3xl text-center">SYMBI</Text>
                <Text className="font-normal text-muted text-center">Unlock with your device credentials.</Text>
                {!!lockError&&<Alert status="danger"><Alert.Content><Alert.Description>{lockError}</Alert.Description></Alert.Content></Alert>}
                <Button isDisabled={unlocking} onPress={()=>{setUnlocking(true);setLockError('');authenticateDevice('Unlock SYMBI').then(()=>{setOpened(true);setLocked(false);},e=>setLockError(e instanceof Error?e.message:'Authentication failed.')).finally(()=>setUnlocking(false));}}>{unlocking?'Authenticating…':'Unlock'}</Button>
              </View>
            </Modal>
          </SecurityContext.Provider>
          </DataContext.Provider>
        ) : (
          <View className="flex-1 justify-center gap-4 p-4 bg-background">
            {error || fontError ? <>
              <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Title>Database Error</Alert.Title><Alert.Description>{error || fontError?.message}</Alert.Description></Alert.Content></Alert>
              <Button onPress={() => { setError(''); setAttempt(n => n + 1); }}>Retry</Button>
            </> : <Spinner size="lg" accessibilityLabel="Opening your records" />}
          </View>
        )}
      </HeroUINativeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
