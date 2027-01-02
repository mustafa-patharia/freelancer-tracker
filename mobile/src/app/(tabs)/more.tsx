import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { ListGroup } from '../../components/surfaces';
import { View } from 'react-native';
import { TabPage } from '../../components/TabPage';
import { IconCircle } from '../../components/IconCircle';
import { useBackgroundVersion } from '../../lib/live';
import { useModules } from '../../lib/modules';

const entries = [
  {path:'/ask',label:'Ask AI',icon:'chat',tone:'lime'},
  {path:'/customers',label:'Customers',icon:'customers',tone:'violet'},
  {path:'/catalog',label:'Item Catalog',icon:'project',tone:'violet'},
  {path:'/people',label:'People',icon:'person',tone:'violet'},
  {path:'/banks',label:'Payment Methods',icon:'money',tone:'neutral'},
  {path:'/reports',label:'Reports',icon:'invoice',tone:'neutral'},
  {path:'/settings',label:'Settings',icon:'lock',tone:'neutral'},
] as const;

export default function MoreScreen(){
  useBackgroundVersion();
  const modules=useModules();
  const visible = { '/catalog': modules.catalog, '/people': modules.people } as Record<string, boolean>;
  const shown = entries.filter(({path}) => visible[path] !== false);
  return <TabPage title="More">
      <ListGroup>{shown.map((entry,index)=><View key={entry.path}>{index>0&&<Separator className="ml-18 mr-4"/>}<ListGroup.Item onPress={()=>router.push(entry.path)} className="min-h-16">
        <ListGroup.ItemPrefix><IconCircle icon={entry.icon} tone={entry.tone}/></ListGroup.ItemPrefix>
        <ListGroup.ItemContent><ListGroup.ItemTitle>{entry.path === '/catalog' && modules.inventory ? 'Catalog & Inventory' : entry.label}</ListGroup.ItemTitle></ListGroup.ItemContent><ListGroup.ItemSuffix/>
      </ListGroup.Item></View>)}</ListGroup>
  </TabPage>;
}
