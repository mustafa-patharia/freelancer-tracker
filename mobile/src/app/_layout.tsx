import '../../global.css';
import { useEffect, useRef, useState } from 'react';
import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import { Uniwind } from 'uniwind';
import { StatusBar } from 'expo-status-bar';
import { Alert, Button, HeroUINativeProvider, Spinner, useThemeColor } from 'heroui-native';
import { AppState, Modal, Text, View } from 'react-native';
import { APP_LOCK_KEY, authenticateDevice, SecurityContext } from '../lib/security';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { DataContext, type AppData } from '../lib/app-data';
import { initializeDatabase } from '../lib/database';
import { clearOldShares } from '../lib/share-file';

export default function RootLayout() {
  const [background,foreground] = useThemeColor(['background','foreground']);
  const [fonts, fontError] = useFonts({
    AlbertRegular: require('../../assets/fonts/AlbertSans-Regular.ttf'),
    AlbertMedium: require('../../assets/fonts/AlbertSans-Medium.ttf'),
    AlbertSemiBold: require('../../assets/fonts/AlbertSans-SemiBold.ttf'),
    JakartaSemiBold: require('../../assets/fonts/PlusJakartaSans-SemiBold.ttf'),
    JakartaBold: require('../../assets/fonts/PlusJakartaSans-Bold.ttf'),
  });
  useEffect(() => { Uniwind.setTheme('light'); try { clearOldShares(); } catch { /* Retried at the next share. */ } }, []);
  const [data, setData] = useState<AppData>();
  const [lockEnabled,setLockEnabled]=useState(false);
  const [locked,setLocked]=useState(false);
  const [lockError,setLockError]=useState('');
  const [unlocking,setUnlocking]=useState(false);
  const backgroundedAt=useRef<number|null>(null);
  useEffect(()=>{
    const subscription=AppState.addEventListener('change',state=>{
      if(state==='background')backgroundedAt.current=Date.now();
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
  };
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let mounted = true;
    initializeDatabase().then(value => { if (mounted) {const enabled=value.repos.settings.get(APP_LOCK_KEY)==='1';setLockEnabled(enabled);setLocked(enabled);setData(value);} }, failure => {
      if (mounted) setError(failure instanceof Error ? failure.message : 'Could not open database.');
    });
    return () => { mounted = false; };
  }, [attempt]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <HeroUINativeProvider>
        <StatusBar style="dark"/>
        {data && fonts ? (
          <DataContext.Provider value={data}>
          <SecurityContext.Provider value={{enabled:lockEnabled,changeEnabled,reload}}>
            <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal', headerStyle: { backgroundColor: background }, headerTintColor: foreground,headerTitleStyle:{fontFamily:'AlbertSemiBold'},headerShadowVisible:false,contentStyle:{backgroundColor:background} }}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="quick-add" options={{ presentation: 'formSheet', headerShown: false, sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true, sheetCornerRadius: 28 }} />
              <Stack.Screen name="invoice-picker" options={{ title: 'Select invoice' }} />
              <Stack.Screen name="service-picker" options={{ title: 'Select service' }} />
              <Stack.Screen name="reports" options={{ title: 'Reports' }} />
              <Stack.Screen name="categories" options={{ title: 'Categories' }} />
              <Stack.Screen name="category" options={{ title: 'Category' }} />
              <Stack.Screen name="banks" options={{ title: 'Bank accounts' }} />
              <Stack.Screen name="bank" options={{ title: 'Bank account' }} />
              <Stack.Screen name="bank-detail" options={{ title: 'Bank details' }} />
              <Stack.Screen name="transfer" options={{ title: 'Transfer funds' }} />
              <Stack.Screen name="transfers" options={{ title: 'Transfers' }} />
              <Stack.Screen name="expenses" options={{ title: 'Expenses' }} />
              <Stack.Screen name="expense" options={{ title: 'Expense' }} />
              <Stack.Screen name="settings" options={{ title: 'Settings' }} />
              <Stack.Screen name="security" options={{title:"Security"}}/>
              <Stack.Screen name="import-data" options={{title:"Import spreadsheet"}}/>
              <Stack.Screen name="backup" options={{ title: 'Backup and restore' }} />
              <Stack.Screen name="legacy-expense" options={{ title: 'Historical expense' }} />
              <Stack.Screen name="customers" options={{ title: 'Customers' }} />
              <Stack.Screen name="customer" options={{ title: 'Customer' }} />
              <Stack.Screen name="project" options={{ title: 'Project' }} />
              <Stack.Screen name="project-detail" options={{title:'Project details'}}/>
              <Stack.Screen name="service-detail" options={{title:'Service details'}}/>
              <Stack.Screen name="ledger" options={{ title: 'Money flow ledger' }} />
              <Stack.Screen name="bills" options={{ title: 'Vendor bills' }} />
              <Stack.Screen name="bill" options={{ title: 'New vendor bill' }} />
              <Stack.Screen name="bill-detail" options={{ title: 'Vendor bill details' }} />
              <Stack.Screen name="services" options={{ title: 'Services' }} />
              <Stack.Screen name="service" options={{ title: 'Service' }} />
              <Stack.Screen name="time-log" options={{ title: 'Time log' }} />
              <Stack.Screen name="invoices" options={{ title: 'Invoices' }} />
              <Stack.Screen name="invoice" options={{ title: 'Invoice' }} />
              <Stack.Screen name="invoice-detail" options={{ title: 'Invoice details' }} />
              <Stack.Screen name="payment" options={{ title: 'Payment' }} />
              <Stack.Screen name="business" options={{ title: 'Business details' }} />
            </Stack>
            <Modal visible={locked} animationType="none" onRequestClose={()=>{}} statusBarTranslucent={false}>
              <View className="flex-1 bg-background items-center justify-center gap-5 p-8" accessibilityViewIsModal>
                <Text className="font-display text-foreground text-3xl text-center">Freelancer Tracker</Text>
                <Text className="font-normal text-muted text-center">Unlock with your device credentials.</Text>
                {!!lockError&&<Alert status="danger"><Alert.Content><Alert.Description>{lockError}</Alert.Description></Alert.Content></Alert>}
                <Button variant="secondary" className="bg-ink-500" isDisabled={unlocking} onPress={()=>{setUnlocking(true);setLockError('');authenticateDevice('Unlock Freelancer Tracker').then(()=>setLocked(false),e=>setLockError(e instanceof Error?e.message:'Authentication failed.')).finally(()=>setUnlocking(false));}}><Button.Label className="text-snow-500">{unlocking?'Authenticating…':'Unlock'}</Button.Label></Button>
              </View>
            </Modal>
          </SecurityContext.Provider>
          </DataContext.Provider>
        ) : (
          <View className="flex-1 justify-center gap-4 p-5 bg-background">
            {error || fontError ? <>
              <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Title>Could not open your database</Alert.Title><Alert.Description>{error || fontError?.message}</Alert.Description></Alert.Content></Alert>
              <Button onPress={() => { setError(''); setAttempt(n => n + 1); }}>Retry</Button>
            </> : <Spinner size="lg" />}
          </View>
        )}
      </HeroUINativeProvider>
    </GestureHandlerRootView>
  );
}
