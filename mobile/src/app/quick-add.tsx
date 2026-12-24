import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { ListGroup } from '../components/surfaces';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { IconCircle } from '../components/IconCircle';
const entries=[
  {title:'Record Payment',icon:'payment',path:'/invoice-picker',tone:'lime'},
  {title:'New Invoice',icon:'invoice',path:'/invoice',tone:'neutral'},
  {title:'Log Hours',icon:'clock',path:'/service-picker',tone:'violet'},
  {title:'Add Expense',icon:'expense',path:'/expense',tone:'orange'},
  {title:'Transfer Funds',icon:'money',path:'/transfer',tone:'neutral'},
  {title:'New Project',icon:'project',path:'/project',tone:'neutral'},
  {title:'New Service',icon:'work',path:'/service',tone:'violet'},
  {title:'New Vendor Bill',icon:'invoice',path:'/bill',tone:'orange'},
] as const;

export default function QuickAdd(){
  const {height}=useWindowDimensions();
  return <ScrollView className="bg-background" style={{flexGrow:0,maxHeight:Math.floor(height*0.85)}} contentContainerClassName="p-5 pb-6 gap-4" showsVerticalScrollIndicator={false}>
    <Text className="font-display text-2xl text-foreground">Quick Add</Text>
    <ListGroup>{entries.map((entry,index)=><View key={entry.path}>{index>0&&<Separator className="ml-16 mr-4"/>}<ListGroup.Item className="min-h-14" onPress={()=>router.replace(entry.path)}><ListGroup.ItemPrefix><IconCircle icon={entry.icon} tone={entry.tone} size="size-9"/></ListGroup.ItemPrefix><ListGroup.ItemContent><ListGroup.ItemTitle>{entry.title}</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item></View>)}</ListGroup>
  </ScrollView>;
}
