import { router } from 'expo-router';
import { Button } from 'heroui-native';
import { ScrollView } from 'react-native';
import { resetData } from '../../../src/data/backup';
import { Alert, Card } from '../components/surfaces';
import { useAppData } from '../lib/app-data';
import { newChat } from '../lib/assistant';
import { useForm } from '../lib/form';
import { authenticateDevice, useSecurity } from '../lib/security';
import { readConnection, stopSync } from '../lib/sync';
import { showPopUp } from '../lib/pop-up';

export default function ResetScreen() {
  const { db } = useAppData(), security = useSecurity(), form = useForm({});
  const online = !!readConnection(db).email;
  const reset = () => form.submit(async () => {
    await authenticateDevice('Reset all data');
    await stopSync(db);
    await resetData(db);
    newChat();
    security.reload();
    // Back to the first screen, then swap it for setup, so nothing still showing old records is left behind.
    if (router.canDismiss()) router.dismissAll();
    router.replace('/onboarding');
  });
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Card><Card.Body className="gap-3"><Card.Title>Start Again From Empty</Card.Title>
      <Card.Description>This deletes every record, receipt, setting and saved key in this app on this phone, then opens first-time setup. It cannot be undone.</Card.Description>
      {online && <Card.Description>Online Sync is turned off first. Records already online stay there, and come back if you connect again.</Card.Description>}
      <Button variant="outline" isDisabled={form.busy} onPress={() => router.push('/backup')}>Make a Backup First</Button>
      <Button variant="danger" isDisabled={form.busy} onPress={() => showPopUp('Delete Everything?', 'All data in this app on this phone will be deleted. This cannot be undone.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Delete Everything', style: 'final', onPress: () => void reset() },
      ])}>{form.busy ? 'Resetting…' : 'Reset All Data'}</Button>
    </Card.Body></Card>
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}
