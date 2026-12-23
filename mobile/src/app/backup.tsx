import { useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Alert, Button, Card } from 'heroui-native';
import { Alert as NativeAlert, ScrollView, Text } from 'react-native';
import { makeBackup, restoreBackup, validateBackup, type Backup } from '../../../src/data/backup';
import { useAppData } from '../lib/app-data';
import { useForm } from '../lib/form';
import { shareFile } from '../lib/share-file';
import { authenticateDevice,useSecurity } from '../lib/security';

export default function BackupScreen() {
  const { db } = useAppData();
  const security=useSecurity();
  const form = useForm({});
  const [backup,setBackup] = useState<Backup|null>(null);
  const [message,setMessage] = useState('');
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    <Card><Card.Body className="gap-3"><Card.Title>Export backup</Card.Title>
      <Card.Description>Share a JSON file of your financial data, payment receipts included. Your exchange rate API key is left out. Keep the file somewhere private.</Card.Description>
      <Button isDisabled={form.busy} onPress={()=>void form.submit(async()=>{
        const data=await makeBackup(db);
        await shareFile(`freelancer-backup-${Date.now()}.json`,'application/json',file=>{file.create();file.write(JSON.stringify(data));},'Export backup');
      })}>Export backup</Button>
    </Card.Body></Card>
    <Card><Card.Body className="gap-3"><Card.Title>Restore backup</Card.Title>
      <Card.Description>Select a JSON backup. It replaces everything in this app except your exchange rate API key.</Card.Description>
      <Button variant="outline" isDisabled={form.busy} onPress={()=>void form.submit(async()=>{
        setBackup(null);setMessage('');
        const result=await DocumentPicker.getDocumentAsync({type:['application/json','text/plain','application/octet-stream'],copyToCacheDirectory:true});
        if(result.canceled)return;
        const file=new File(result.assets[0].uri);
        const validated=validateBackup(db,JSON.parse(await file.text()));
        setBackup(validated);
      })}>Choose backup</Button>
      {backup && <>
        <Text className="font-normal text-foreground">{Object.values(backup.tables).reduce((total,rows)=>total+rows.length,0)} records · {backup.createdAt.slice(0,10)}</Text>
        <Button variant="danger" isDisabled={form.busy} onPress={()=>NativeAlert.alert('Replace all data?','Current data in this app will be replaced. Keep a backup first.',[{text:'Cancel',style:'cancel'},{text:'Restore',style:'destructive',onPress:()=>void form.submit(async()=>{await authenticateDevice('Restore financial backup');await restoreBackup(db,backup);setBackup(null);setMessage('Backup restored.');security.reload();})}])}>Restore backup</Button>
      </>}
    </Card.Body></Card>
    {!!form.error&&<Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    {!!message&&<Alert status="success"><Alert.Indicator/><Alert.Content><Alert.Description>{message}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}
