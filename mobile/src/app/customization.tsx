import { ScrollView } from 'react-native';
import { SettingsLinks } from '../components/SettingsLinks';
import { useAppData, useLiveData } from '../lib/app-data';
import { MODULES, MODULES_KEY, readModulesOff } from '../lib/modules';
import { APPEARANCE_KEY, readAppearance } from '../lib/theme';

export default function CustomizationScreen() {
  const { repos } = useAppData();
  useLiveData();
  const saved = repos.settings.getAll();
  const off = readModulesOff(saved[MODULES_KEY]).length;
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-4">
    <SettingsLinks entries={[
      { path: '/appearance', label: 'Appearance', detail: { system: 'Same as phone', light: 'Light', dark: 'Dark' }[readAppearance(saved[APPEARANCE_KEY])] },
      { path: '/lists', label: 'Lists', detail: 'Categories' },
      { path: '/modules', label: 'Modules', detail: off ? `${MODULES.length - off} of ${MODULES.length} on` : 'All on' },
    ]}/>
  </ScrollView>;
}
