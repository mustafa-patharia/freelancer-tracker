import { useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Label, SearchField, Separator, TextField } from 'heroui-native';
import { Alert, Card, ListGroup } from '../components/surfaces';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { AI_IDS, AIS, listModels, type AiId, type Model } from '../../../src/data/assistant';
import { FormScroll } from '../components/FormScroll';
import { Input, SearchInput } from '../components/inputs';
import { SiteLink } from '../components/SiteLink';
import { useAppData } from '../lib/app-data';
import { forgetAi, readAis, request, saveAi } from '../lib/assistant';
import { useForm } from '../lib/form';
import { showPopUp } from '../lib/pop-up';

/** The suggested model and the newest ones are what most people want. The rest wait behind Show All. */
const FEW = 5;

/** One AI, one step at a time: its key, then its model. After that it only shows what is connected. */
export default function AiConnectScreen() {
  const { repos } = useAppData(), params = useLocalSearchParams<{ ai?: string }>();
  const ai: AiId = AI_IDS.find(id => id === params.ai) ?? 'claude', { name, keysPage, note } = AIS[ai];
  const [connection] = useState(() => readAis(repos.settings).find(item => item.ai === ai));
  const [models, setModels] = useState<Model[]>(), [search, setSearch] = useState(''), [all, setAll] = useState(false);
  const form = useForm({ key: '' }), key = connection?.key ?? form.values.key.trim();

  const load = () => void form.submit(async () => { setModels(await listModels(request, ai, key)); setSearch(''); setAll(false); });
  const choose = (model: Model) => { saveAi(repos.settings, ai, key, model); router.dismissTo('/ask'); };
  const disconnect = () => showPopUp(`Disconnect ${name}`, 'Its key is removed from this phone.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Disconnect', style: 'destructive', onPress: () => { forgetAi(repos.settings, ai); router.back(); } }]);
  const found = models?.filter(model => model.name.toLowerCase().includes(search.trim().toLowerCase())) ?? [], shown = all ? found : found.slice(0, FEW);
  const problem = !!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>;

  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: models ? 'Choose a Model' : connection ? name : `Connect ${name}` }}/>
    {models ? <>
      {all && <SearchField value={search} onChange={setSearch}><SearchField.Group><SearchField.SearchIcon/><SearchInput placeholder="Search models"/><SearchField.ClearButton/></SearchField.Group></SearchField>}
      {shown.length ? <ListGroup>{shown.map((model, index) => {
        const about = model.id === connection?.model ? 'In use now' : model.suggested ? 'Good for everyday questions' : '';
        return <View key={model.id}>{index > 0 && <Separator className="mx-4"/>}<ListGroup.Item className="min-h-14" onPress={() => choose(model)}><ListGroup.ItemContent><ListGroup.ItemTitle>{model.name}</ListGroup.ItemTitle>{!!about && <ListGroup.ItemDescription>{about}</ListGroup.ItemDescription>}</ListGroup.ItemContent></ListGroup.Item></View>;
      })}</ListGroup> : <Text className="py-6 text-center font-normal text-muted">No models match this search.</Text>}
      {!all && found.length > FEW && <Button variant="outline" onPress={() => setAll(true)}>{`Show All ${found.length}`}</Button>}
      <Button variant="ghost" onPress={() => setModels(undefined)}>Cancel</Button>
    </> : connection ? <>
      <Card><Card.Body className="gap-3">
        <Card.Title>{connection.name}</Card.Title>
        <Card.Description>{note}</Card.Description>
        <SiteLink url={keysPage}/>
        <Card.Description>The key stays on this phone. It is not in backups or Online Sync.</Card.Description>
      </Card.Body></Card>
      {problem}
      <Button isDisabled={form.busy} onPress={load}>{form.busy ? 'Loading Models…' : 'Change Model'}</Button>
      <Button variant="ghost" isDisabled={form.busy} onPress={disconnect}>Disconnect</Button>
    </> : <>
      <Card><Card.Body className="gap-4">
        <Card.Description>{note}</Card.Description>
        <Card.Description>Sign in on the site below, create a key, then copy it and paste it here.</Card.Description>
        <SiteLink url={keysPage}/>
        <TextField><Label>{`${name} Key`}</Label><Input secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" value={form.values.key} onChangeText={value => form.change('key', value)}/></TextField>
        <Card.Description>The key stays on this phone. It is not in backups or Online Sync.</Card.Description>
      </Card.Body></Card>
      {problem}
      <Button isDisabled={form.busy} onPress={load}>{form.busy ? 'Checking…' : 'Connect'}</Button>
    </>}
  </FormScroll>;
}
