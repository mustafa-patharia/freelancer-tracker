import { useState } from 'react';
import { Button } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { ScrollView } from 'react-native';
import { Text } from '../components/Text';
import { makeBackup, restoreBackup, validateBackup, type Backup } from '../../../src/data/backup';
import { useAppData } from '../lib/app-data';
import { today, useForm } from '../lib/form';
import { pickFile } from '../lib/pick-file';
import { shareFile } from '../lib/share-file';
import { authenticateDevice,useSecurity } from '../lib/security';
import { showPopUp } from '../lib/pop-up';
import { readReminders, REMINDERS_KEY } from '../../../src/reminders';

function readJson(text: string) {
  try { return JSON.parse(text); } catch { throw new Error('This file is not a SYMBI backup.'); }
}

export default function BackupScreen() {
  const { db, repos } = useAppData();
  const security=useSecurity();
  const form = useForm({});
  const [backup,setBackup] = useState<Backup|null>(null);
  const [message,setMessage] = useState('');
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Card><Card.Body className="gap-3"><Card.Title>Export Backup</Card.Title>
      <Card.Description>Share a JSON file of your financial data, payment receipts included. Your exchange rate and AI keys are left out. Keep the file somewhere private.</Card.Description>
      <Button isDisabled={form.busy} onPress={()=>void form.submit(async()=>{
        const data=await makeBackup(db);
        await shareFile(`symbi-backup-${Date.now()}.json`,'application/json',file=>{file.create();file.write(JSON.stringify(data));},'Export Backup');
        repos.settings.set(REMINDERS_KEY, JSON.stringify({ ...readReminders(repos.settings.get(REMINDERS_KEY)), lastBackup: today() }));
      })}>Export Backup</Button>
    </Card.Body></Card>
    <Card><Card.Body className="gap-3"><Card.Title>Restore Backup</Card.Title>
      <Card.Description>Select a JSON backup. It replaces everything in this app except your exchange rate and AI keys, and turns Online Sync off until you connect again.</Card.Description>
      <Button variant="outline" isDisabled={form.busy} onPress={()=>void form.submit(async()=>{
        setBackup(null);setMessage('');
        const picked=await pickFile();
        if(!picked)return;
        const validated=validateBackup(db,readJson(await picked.file.text()));
        setBackup(validated);
      })}>Choose Backup</Button>
      {backup && <>
        <Text className="font-normal text-foreground">{Object.values(backup.tables).reduce((total,rows)=>total+rows.length,0)} records, saved {backup.createdAt.slice(0,10)}</Text>
        <Button variant="danger" isDisabled={form.busy} onPress={()=>showPopUp('Replace All Data','Current data in this app will be replaced. Keep a backup first.',[{text:'Cancel',style:'cancel'},{text:'Restore',style: 'final',onPress:()=>void form.submit(async()=>{await authenticateDevice('Restore financial backup');await restoreBackup(db,backup);setBackup(null);setMessage('Backup restored.');security.reload();})}])}>Restore Backup</Button>
      </>}
    </Card.Body></Card>
    {!!form.error&&<Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    {!!message&&<Alert status="success"><Alert.Indicator/><Alert.Content><Alert.Description>{message}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}
