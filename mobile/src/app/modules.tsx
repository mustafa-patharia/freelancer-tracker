import { ScrollView } from 'react-native';
import { Button } from 'heroui-native';
import { Text } from '../components/Text';
import { ModuleSwitches } from '../components/ModuleSwitches';
import { useAppData, useLiveData } from '../lib/app-data';
import { MODULES_KEY, readModulesOff, recommendModules } from '../lib/modules';

export default function ModulesScreen() {
  const { repos } = useAppData();
  useLiveData();
  const recommendations = recommendModules(repos.settings.get('business_type') ?? '', repos.settings.get('business_offerings') ?? '');
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Button variant="outline" onPress={() => repos.settings.set(MODULES_KEY, recommendations.join(',') || null)}>Use Business Recommendations</Button>
    <ModuleSwitches off={readModulesOff(repos.settings.get(MODULES_KEY))} onChange={off => repos.settings.set(MODULES_KEY, off.join(',') || null)}/>
    <Text className="px-4 font-normal text-sm text-muted">A module that is off is hidden. Its records are kept and still count in your totals.</Text>
  </ScrollView>;
}
