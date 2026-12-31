import { useEffect, useState } from 'react';
import * as LocalAuthentication from 'expo-local-authentication';
import { Label, Switch } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { ScrollView, View } from 'react-native';
import { useSecurity } from '../lib/security';
import { useForm } from '../lib/form';
import { useAppData } from '../lib/app-data';
import { HIDE_AMOUNTS_KEY, setHideOnOpen } from '../lib/privacy';
export default function SecurityScreen(){
 const security=useSecurity(),form=useForm({}),{repos}=useAppData();
 const [hideAmounts,setHideAmounts]=useState(()=>repos.settings.get(HIDE_AMOUNTS_KEY)!=='0');
 const [available,setAvailable]=useState(true);
 useEffect(()=>{LocalAuthentication.getEnrolledLevelAsync().then(level=>setAvailable(level!==LocalAuthentication.SecurityLevel.NONE),()=>setAvailable(false));},[]);
 return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
 <Card><Card.Body className="gap-3"><View className="flex-row justify-between items-center"><Label>App Lock</Label><Switch hitSlop={10} accessibilityLabel="App Lock" isSelected={security.enabled} isDisabled={form.busy||(!available&&!security.enabled)} onSelectedChange={value=>void form.submit(()=>security.changeEnabled(value))}/></View><Card.Description>Require device authentication when opening the app or returning after 30 seconds in the background.</Card.Description>{!available&&<Card.Description>Set up a screen lock or fingerprint in your phone settings first.</Card.Description>}</Card.Body></Card>
 <Card><Card.Body className="gap-3"><View className="flex-row justify-between items-center"><Label>Hidden Amounts</Label><Switch hitSlop={10} accessibilityLabel="Hide Amounts on Open" isSelected={hideAmounts} isDisabled={form.busy} onSelectedChange={value=>void form.submit(()=>{repos.settings.set(HIDE_AMOUNTS_KEY,value?'1':'0');setHideOnOpen(value);setHideAmounts(value);})}/></View><Card.Description>Dashboard and Payment Method amounts stay covered when you open or return to the app. Tap the eye to show them.</Card.Description></Card.Body></Card>
 {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
 </ScrollView>;
}
