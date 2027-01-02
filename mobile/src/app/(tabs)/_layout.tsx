import { createRef, useState } from 'react';
import { PillTrack } from '../../components/SelectionPills';
import { Redirect, router } from 'expo-router';
import { Tabs as RouterTabs } from 'expo-router/js-tabs';
import { Tabs, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { useCSSVariable } from 'uniwind';
import { SvgXml } from 'react-native-svg';
import { AddButton } from '../../components/AddButton';
import { TabBlurTargetContext, TabBarFade, type BlurTarget } from '../../components/TabBarFade';
import { icons } from '../../lib/icons';
import { useAppData } from '../../lib/app-data';
import { needsOnboarding } from '../../lib/onboarding';
import { WORK_SECTIONS, useModules } from '../../lib/modules';

const destinations = [
  { name: 'index', label: 'Home', icon: 'home' },
  { name: 'work', label: 'Work', icon: 'work' },
  { name: 'money', label: 'Money', icon: 'money' },
  { name: 'more', label: 'More', icon: 'more' },
] as const;

export default function TabLayout() {
  const background=String(useThemeColor('background'));
  const [ink,onInk]=useCSSVariable(['--color-ink-500','--color-silver-300']).map(String);
  const data=useAppData();
  const modules=useModules();
  const visible=destinations.filter(item=>item.name!=='work'||WORK_SECTIONS.some(({module})=>modules[module]));
  // Keep a separate scroll-content target for each tab. The title and floating controls are outside it.
  const [targets]=useState(()=>Object.fromEntries(destinations.map(item=>[item.name,createRef()])) as Record<string,BlurTarget>);
  if(needsOnboarding(data))return <Redirect href="/onboarding"/>;
  return <RouterTabs
    screenOptions={{ headerShown:false, sceneStyle:{backgroundColor:background} }}
    screenLayout={({route,children})=><TabBlurTargetContext.Provider value={targets[route.name]}>{children}</TabBlurTargetContext.Provider>}
    tabBar={({state,emitter,navigateToTab,insets}) => (
      <View pointerEvents="box-none" className="absolute inset-x-0 bottom-0 px-4 pt-2 flex-row items-center gap-3" style={{paddingBottom:Math.max(insets.bottom,12)}}>
        <TabBarFade target={targets[state.routes[state.index].name]}/>
        <Tabs className="flex-1" value={state.routes[state.index].name} onValueChange={name=>{
          const route=state.routes.find(item=>item.name===name);
          if(!route)return;
          const event=emitter.emit({type:'tabPress',target:route.key,canPreventDefault:true});
          if(!event.defaultPrevented)navigateToTab(route.key);
        }}>
          {/* 3 and the outline of 1 make 4, so the bar is 56 high like the + beside it. */}
          <PillTrack className="bg-ink-500 p-[3px] gap-0 dark:border-ink-400" lime>
            {visible.map(item=>{
              const active=state.routes[state.index].name===item.name;
              return <Tabs.Trigger key={item.name} value={item.name} accessibilityLabel={item.label} className="flex-1 min-w-0 flex-col gap-1 px-1 py-1 h-12 rounded-full">
                <SvgXml xml={icons[item.icon].replace(/black/g,active?ink:onInk)} width={20} height={20}/>
                <Tabs.Label className={active?'text-ink-500 text-xs font-medium':'text-silver-300 text-xs font-medium'}>{item.label}</Tabs.Label>
              </Tabs.Trigger>;
            })}
          </PillTrack>
        </Tabs>
        <AddButton label="Quick Add" onPress={()=>router.push('/quick-add')}/>
      </View>
    )}
  >
    <RouterTabs.Screen name="index" options={{title:'Home'}}/>
    <RouterTabs.Screen name="work" options={{title:'Work'}}/>
    <RouterTabs.Screen name="money" options={{title:'Money'}}/>
    <RouterTabs.Screen name="more" options={{title:'More'}}/>
  </RouterTabs>;
}
