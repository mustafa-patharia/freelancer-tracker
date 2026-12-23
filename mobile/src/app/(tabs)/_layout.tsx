import { router } from 'expo-router';
import { Tabs as RouterTabs } from 'expo-router/js-tabs';
import { Button, Tabs, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { useCSSVariable } from 'uniwind';
import { SvgXml } from 'react-native-svg';
import { icons } from '../../lib/icons';

const destinations = [
  { name: 'index', label: 'Home', icon: 'home' },
  { name: 'work', label: 'Work', icon: 'work' },
  { name: 'money', label: 'Money', icon: 'money' },
  { name: 'more', label: 'More', icon: 'more' },
] as const;

export default function TabLayout() {
  const [background,ink]=useThemeColor(['background','foreground']);
  const onInk=String(useCSSVariable('--color-silver-300'));
  return <RouterTabs
    screenOptions={{ headerShown:false, sceneStyle:{backgroundColor:background} }}
    tabBar={({state,emitter,navigateToTab,insets}) => (
      <View className="bg-background px-5 pt-2 flex-row items-center gap-3" style={{paddingBottom:Math.max(insets.bottom,12)}}>
        <Tabs className="flex-1" value={state.routes[state.index].name} onValueChange={name=>{
          const route=state.routes.find(item=>item.name===name);
          if(!route)return;
          const event=emitter.emit({type:'tabPress',target:route.key,canPreventDefault:true});
          if(!event.defaultPrevented)navigateToTab(route.key);
        }}>
          <Tabs.List className="self-stretch bg-ink-500 rounded-full p-1 gap-0 overflow-hidden">
            <Tabs.Indicator className="bg-lime-500 rounded-full shadow-none" animation={{translateX:{type:'spring',config:{stiffness:500,damping:45,mass:1,overshootClamping:true}}}}/>
            {destinations.map(item=>{
              const active=state.routes[state.index].name===item.name;
              return <Tabs.Trigger key={item.name} value={item.name} accessibilityLabel={item.label} className="flex-1 min-w-0 flex-col gap-1 px-1 py-1 h-12 rounded-full">
                <SvgXml xml={icons[item.icon].replace(/black/g,active?ink:onInk)} width={20} height={20}/>
                <Tabs.Label className={active?'text-ink-500 text-xs font-medium':'text-silver-300 text-xs font-medium'}>{item.label}</Tabs.Label>
              </Tabs.Trigger>;
            })}
          </Tabs.List>
        </Tabs>
        <Button isIconOnly size="lg" className="rounded-full border border-ink-500" accessibilityLabel="Quick add" onPress={()=>router.push('/quick-add')}>
          <SvgXml xml={icons.plus.replace(/black/g,ink)} width={23} height={23}/>
        </Button>
      </View>
    )}
  >
    <RouterTabs.Screen name="index" options={{title:'Home'}}/>
    <RouterTabs.Screen name="work" options={{title:'Work'}}/>
    <RouterTabs.Screen name="money" options={{title:'Money'}}/>
    <RouterTabs.Screen name="more" options={{title:'More'}}/>
  </RouterTabs>;
}
