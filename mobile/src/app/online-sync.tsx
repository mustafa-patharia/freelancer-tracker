import { useEffect, useState } from 'react';
import { Button, Label, TextField } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { Share, View } from 'react-native';
import { Text } from '../components/Text';
import { SETUP_SQL } from '../../../src/data/sync';
import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import { SiteLink } from '../components/SiteLink';
import { useAppData, useLiveData } from '../lib/app-data';
import { counted, useForm } from '../lib/form';
import { clearNotes, createAccount, disconnect, readConnection, runSync, saveProject, signIn, useSyncStatus } from '../lib/sync';
import { showPopUp } from '../lib/pop-up';

const when = (iso: string | null) => iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : 'None';

/** One step at a time: the project, then signing in, then the sync itself. */
export default function OnlineSyncScreen() {
  const { db } = useAppData();
  const refresh = useLiveData();
  const status = useSyncStatus();
  const form = useForm({ project: '', key: '', email: '', password: '' });
  const [confirm, setConfirm] = useState(false);
  const connection = readConnection(db);
  const step = !connection.url ? 'project' : !connection.email ? 'account' : 'sync';
  useEffect(() => clearNotes, []);

  const start = (answer?: 'merge' | 'receive') => runSync(db, answer).then(refresh);
  const signedIn = () => { form.change('password', ''); setConfirm(false); refresh(); void start(); };
  const leave = () => void form.submit(async () => { await disconnect(db); setConfirm(false); refresh(); });
  const error = form.error || status.error;

  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    {step === 'project' && <>
      <Card><Card.Body className="gap-3">
        <Card.Title>1. Set Up Supabase</Card.Title>
        <Card.Description>Your records always stay on this phone. Connecting your own free Supabase project adds an online copy and keeps your phones the same.</Card.Description>
        <Card.Description>Sign in on the site below and create a project, open its SQL Editor, paste the setup script and press Run. A computer is easiest.</Card.Description>
        <SiteLink url="https://supabase.com/dashboard"/>
        <Button variant="outline" onPress={() => void form.submit(async () => { await Share.share({ message: SETUP_SQL, title: 'Setup Script' }); })}>Share Setup Script</Button>
      </Card.Body></Card>
      <Card><Card.Body className="gap-3">
        <Card.Title>2. Connect the Project</Card.Title>
        <TextField><Label>Project ID or URL</Label><Input autoCapitalize="none" autoCorrect={false} value={form.values.project} onChangeText={value => form.change('project', value)}/></TextField>
        <TextField><Label>Publishable Key</Label><Input autoCapitalize="none" autoCorrect={false} value={form.values.key} onChangeText={value => form.change('key', value)}/></TextField>
        <Card.Description>Both are in the project settings, under API Keys. Never use the secret key here.</Card.Description>
      </Card.Body></Card>
    </>}
    {step === 'account' && <Card><Card.Body className="gap-3">
      <Card.Title>3. Sign In</Card.Title>
      <Card.Description>Use the same email and password on every phone. The first time, create the account with the email you use for Supabase.</Card.Description>
      <TextField><Label>Email</Label><Input autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" value={form.values.email} onChangeText={value => form.change('email', value)}/></TextField>
      <TextField><Label>Password</Label><Input secureTextEntry autoCapitalize="none" autoCorrect={false} value={form.values.password} onChangeText={value => form.change('password', value)}/></TextField>
    </Card.Body></Card>}
    {step === 'sync' && <Card><Card.Body className="gap-3">
      <Card.Title>{status.choose ? 'Both Have Records' : status.busy ? 'Syncing…' : status.error ? 'Sync Is Waiting' : connection.joined ? 'Sync Is On' : 'Almost Done'}</Card.Title>
      {status.choose ? <Card.Description>This phone and the online copy hold different records. Keep both only if they really are different, because the same record saved on each side would appear twice.</Card.Description> : <>
        <Row label="Account" value={connection.email!}/>
        <Row label="Last Synced" value={when(connection.syncedAt)}/>
        <Row label="Waiting to Send" value={connection.waiting ? counted(connection.waiting, 'change') : 'Nothing'}/>
        <Card.Description>Changes sync when you open the app, when you leave it, and about every 30 seconds while you work. App lock, hidden amounts, and your exchange rate and AI keys stay on each phone.</Card.Description>
      </>}
    </Card.Body></Card>}

    {!!error && <Alert status="danger"><Alert.Content><Alert.Description>{error}</Alert.Description></Alert.Content></Alert>}
    {confirm && step === 'account' && <Alert status="success"><Alert.Content><Alert.Title>Email Confirmation</Alert.Title><Alert.Description>Open the link from Supabase, then come back and sign in. The page it opens may not load, and that is fine.</Alert.Description></Alert.Content></Alert>}
    {step === 'sync' && !!status.notes.length && <Alert status="warning"><Alert.Content><Alert.Title>Changed While Syncing</Alert.Title><Alert.Description>{status.notes.join('\n')}</Alert.Description></Alert.Content></Alert>}

    {step === 'project' && <Button isDisabled={form.busy} onPress={() => void form.submit(async () => { await saveProject(db, form.values.project, form.values.key); refresh(); })}>{form.busy ? 'Checking…' : 'Connect Project'}</Button>}
    {step === 'account' && <>
      <Button isDisabled={form.busy} onPress={() => void form.submit(async () => { await signIn(db, form.values.email, form.values.password); signedIn(); })}>{form.busy ? 'Please Wait…' : 'Sign In'}</Button>
      <Button variant="outline" isDisabled={form.busy} onPress={() => void form.submit(async () => { if (await createAccount(db, form.values.email, form.values.password)) signedIn(); else setConfirm(true); })}>Create Account</Button>
      <Button variant="ghost" isDisabled={form.busy} onPress={leave}>Use Another Project</Button>
    </>}
    {step === 'sync' && (status.choose ? <>
      <Button isDisabled={status.busy} onPress={() => void start('merge')}>Keep Both</Button>
      <Button variant="outline" isDisabled={status.busy} onPress={() => showPopUp('Replace Records', 'Everything on this phone is replaced by the online copy. Export a backup first if you may need it.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Replace', style: 'final', onPress: () => void start('receive') }])}>Use Online Copy</Button>
    </> : <Button isDisabled={status.busy} onPress={() => void start()}>{status.busy ? 'Syncing…' : 'Sync Now'}</Button>)}
    {step === 'sync' && <Button variant="ghost" isDisabled={form.busy || status.busy} onPress={() => showPopUp('Disconnect Phone', 'Your records stay on this phone and online. They stop updating each other.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Disconnect', style: 'destructive', onPress: leave }])}>Disconnect</Button>}
  </FormScroll>;
}

function Row({ label, value }: { label: string; value: string }) {
  return <View className="flex-row justify-between gap-4"><Text className="font-normal text-muted">{label}</Text><Text className="font-medium text-foreground shrink text-right" numberOfLines={1}>{value}</Text></View>;
}
