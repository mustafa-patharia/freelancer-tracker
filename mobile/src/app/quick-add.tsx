import { router } from 'expo-router';
import { ListGroup, Separator, useThemeColor } from 'heroui-native';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';
const entries=[
  {title:'Record payment',icon:'payment',path:'/invoice-picker',tone:'bg-lime-200'},
  {title:'New invoice',icon:'invoice',path:'/invoice',tone:'bg-silver-200'},
  {title:'Log hours',icon:'clock',path:'/service-picker',tone:'bg-violet-200'},
  {title:'Add expense',icon:'expense',path:'/expense',tone:'bg-orange-200'},
  {title:'Transfer funds',icon:'money',path:'/transfer',tone:'bg-silver-200'},
  {title:'New project',icon:'project',path:'/project',tone:'bg-silver-200'},
  {title:'New service',icon:'work',path:'/service',tone:'bg-violet-200'},
  {title:'New vendor bill',icon:'invoice',path:'/bill',tone:'bg-orange-200'},
] as const;

export default function QuickAdd(){
  const ink=useThemeColor('foreground');
  const {height}=useWindowDimensions();
  return <ScrollView className="bg-background" style={{flexGrow:0,maxHeight:Math.floor(height*0.85)}} contentContainerClassName="p-5 pb-6 gap-4" showsVerticalScrollIndicator={false}>
    <Text className="font-display text-2xl text-foreground">Quick add</Text>
    <ListGroup>{entries.map((entry,index)=><View key={entry.path}>{index>0&&<Separator className="ml-16 mr-4"/>}<ListGroup.Item className="min-h-14" onPress={()=>router.replace(entry.path)}><ListGroup.ItemPrefix><View className={'size-9 rounded-full items-center justify-center '+entry.tone}><SvgXml xml={icons[entry.icon].replace(/black/g,ink)} width={20} height={20}/></View></ListGroup.ItemPrefix><ListGroup.ItemContent><ListGroup.ItemTitle>{entry.title}</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item></View>)}</ListGroup>
  </ScrollView>;
}
