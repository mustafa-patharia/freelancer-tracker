import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { Alert, Button, ListGroup, Separator } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { useAppData,useRefreshOnFocus } from '../lib/app-data';
import { useForm } from '../lib/form';
export default function CategoriesScreen(){
 const {repos}=useAppData(),refresh=useRefreshOnFocus(),form=useForm({});const rows=repos.categories.list();
 return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
 {(rows.length>0)&&<Button onPress={()=>router.push('/category')}>Add category</Button>}
 {rows.length?<ListGroup>{rows.map((row,index)=><View key={row.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>router.push({pathname:'/category',params:{id:row.id}})}><ListGroup.ItemContent><ListGroup.ItemTitle>{row.name}</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix><View className="flex-row gap-1"><Button accessibilityLabel="Move category up" isIconOnly size="sm" variant="ghost" isDisabled={index===0||form.busy} onPress={()=>void form.submit(async()=>{await repos.categories.move(row.id,-1);refresh();})}>↑</Button><Button accessibilityLabel="Move category down" isIconOnly size="sm" variant="ghost" isDisabled={index===rows.length-1||form.busy} onPress={()=>void form.submit(async()=>{await repos.categories.move(row.id,1);refresh();})}>↓</Button></View></ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup>:<EmptyState title="No categories yet" description="Organize your work into categories that make sense to you." icon="more" tone="violet" actionLabel="Add category" onAction={()=>router.push('/category')} />}
 {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
 </ScrollView>;
}
