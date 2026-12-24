import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { ListGroup } from '../../components/surfaces';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTabBarSpace } from '../../components/TabBarFade';
import { IconCircle } from '../../components/IconCircle';

const entries = [
  {path:'/ask',label:'Ask AI',icon:'chat',tone:'lime'},
  {path:'/customers',label:'Customers',icon:'customers',tone:'violet'},
  {path:'/banks',label:'Payment Methods',icon:'money',tone:'neutral'},
  {path:'/expenses',label:'Expenses',icon:'expense',tone:'orange'},
  {path:'/bills',label:'Vendor Bills',icon:'invoice',tone:'orange'},
  {path:'/reports',label:'Reports',icon:'invoice',tone:'neutral'},
  {path:'/settings',label:'Settings',icon:'lock',tone:'neutral'},
] as const;

export default function MoreScreen(){
  const tabBarSpace=useTabBarSpace();
  return <SafeAreaView edges={['top']} style={{flex:1}}>
    <ScrollView contentContainerClassName="px-5 pt-5 gap-4" contentContainerStyle={{paddingBottom:tabBarSpace}}>
      <Text accessibilityRole="header" className="text-foreground font-display text-[34px]">More</Text>
      <ListGroup>{entries.map((entry,index)=><View key={entry.path}>{index>0&&<Separator className="ml-16 mr-4"/>}<ListGroup.Item onPress={()=>router.push(entry.path)} className="min-h-16">
        <ListGroup.ItemPrefix><IconCircle icon={entry.icon} tone={entry.tone}/></ListGroup.ItemPrefix>
        <ListGroup.ItemContent><ListGroup.ItemTitle>{entry.label}</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/>
      </ListGroup.Item></View>)}</ListGroup>
    </ScrollView>
  </SafeAreaView>;
}
