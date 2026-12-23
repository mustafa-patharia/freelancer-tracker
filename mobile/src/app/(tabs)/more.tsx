import { router } from 'expo-router';
import { ListGroup, Separator, useThemeColor } from 'heroui-native';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { icons } from '../../lib/icons';

const entries = [
  {path:'/customers',label:'Customers',icon:'customers',tone:'bg-violet-200'},
  {path:'/banks',label:'Bank accounts',icon:'money',tone:'bg-silver-200'},
  {path:'/expenses',label:'Expenses',icon:'expense',tone:'bg-orange-200'},
  {path:'/bills',label:'Vendor bills',icon:'invoice',tone:'bg-orange-200'},
  {path:'/transfers',label:'Bank transfers',icon:'payment',tone:'bg-silver-200'},
  {path:'/reports',label:'Reports',icon:'invoice',tone:'bg-silver-200'},
  {path:'/categories',label:'Categories',icon:'project',tone:'bg-violet-200'},
  {path:'/settings',label:'Settings',icon:'lock',tone:'bg-silver-200'},
] as const;

export default function MoreScreen(){
  const ink=useThemeColor('foreground');
  return <SafeAreaView edges={['top']} style={{flex:1}}>
    <ScrollView contentContainerClassName="p-5 gap-4 pb-6">
      <Text className="text-foreground font-display text-[34px]">More</Text>
      <ListGroup>{entries.map((entry,index)=><View key={entry.path}>{index>0&&<Separator className="ml-16 mr-4"/>}<ListGroup.Item onPress={()=>router.push(entry.path)} className="min-h-16">
        <ListGroup.ItemPrefix><View className={'size-10 rounded-full items-center justify-center '+entry.tone}><SvgXml xml={icons[entry.icon].replace(/black/g,ink)} width={20} height={20}/></View></ListGroup.ItemPrefix>
        <ListGroup.ItemContent><ListGroup.ItemTitle>{entry.label}</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/>
      </ListGroup.Item></View>)}</ListGroup>
    </ScrollView>
  </SafeAreaView>;
}
