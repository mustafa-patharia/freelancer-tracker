import { Alert, Card, Label, Switch } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { useSecurity } from '../lib/security';
import { useForm } from '../lib/form';
export default function SecurityScreen(){
 const security=useSecurity(),form=useForm({});
 return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
 <Card><Card.Body className="gap-3"><View className="flex-row justify-between items-center"><Label>App lock</Label><Switch accessibilityLabel="App lock" isSelected={security.enabled} isDisabled={form.busy} onSelectedChange={value=>void form.submit(()=>security.changeEnabled(value))}/></View><Card.Description>Require device authentication when opening the app or returning after 30 seconds in the background.</Card.Description><Card.Description>Face ID on iOS requires a development or production build; it is not fully available in Expo Go.</Card.Description></Card.Body></Card>
 {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
 </ScrollView>;
}
