import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Separator } from 'heroui-native';
import { ListGroup } from '../components/surfaces';
import { showMonth } from '../lib/dates';
import { Platform, ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { SiteLink } from '../components/SiteLink';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import { useAppData, useLiveData } from '../lib/app-data';
import { useSecurity } from '../lib/security';
import { APPEARANCE_KEY, readAppearance } from '../lib/theme';
import { AIS } from '../../../src/data/assistant';
import { readAis } from '../lib/assistant';
import { MODULES, MODULES_KEY, readModulesOff } from '../lib/modules';
import { readConnection, useSyncStatus } from '../lib/sync';

const config = Constants.expoConfig;
const buildNumber = Platform.select<string | number | undefined>({
  android: config?.android?.versionCode,
  ios: Constants.platform?.ios?.buildNumber ?? config?.ios?.buildNumber,
});
const repositoryUrl = 'https://github.com/mustafa-patharia/freelancer-tracker';

export default function SettingsScreen() {
  const { db, repos } = useAppData();
  const security = useSecurity();
  useLiveData();
  const sync = useSyncStatus(), connection = readConnection(db);
  const saved = repos.settings.getAll();
  const off = readModulesOff(saved[MODULES_KEY]).length;
  const entries = [
    { path: '/business', label: 'Business Details', detail: saved.name || 'Shown on invoices and receipts' },
    { path: '/preferences', label: 'Tracking Preferences', detail: `${getHomeCurrency(db)}${saved.first_month_tracked ? `, from ${showMonth(saved.first_month_tracked)}` : ''}` },
    { path: '/modules', label: 'Modules', detail: off ? `${MODULES.length - off} of ${MODULES.length} on` : 'All on' },
    { path: '/lists', label: 'Lists', detail: 'Categories' },
    { path: '/exchange-rates', label: 'Exchange Rates', detail: saved.exchange_api_key ? 'API key added' : 'Rates typed by hand' },
    { path: '/appearance', label: 'Appearance', detail: { system: 'Same as phone', light: 'Light', dark: 'Dark' }[readAppearance(saved[APPEARANCE_KEY])] },
    { path: '/security', label: 'Security', detail: security.enabled ? 'App lock on' : 'App lock off' },
    { path: '/online-sync', label: 'Online Sync', detail: !connection.url ? 'Off, records are on this phone only' : !connection.email ? 'Sign in to finish' : sync.error || !connection.joined ? 'Needs attention' : 'On' },
    { path: '/ai-assistant', label: 'AI Assistant', detail: readAis(repos.settings).map(item => AIS[item.ai].name).join(', ') || 'Not connected' },
    { path: '/import-data', label: 'Import Spreadsheet', detail: 'Excel and CSV records' },
    { path: '/backup', label: 'Backup and Restore', detail: 'Export, or restore on a new phone' },
    { path: '/reset', label: 'Reset All Data', detail: 'Delete everything and start again' },
  ] as const;
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 pb-8">
    <ListGroup>{entries.map((entry, index) => <View key={entry.path}>{index > 0 && <Separator className="mx-4"/>}<ListGroup.Item onPress={() => router.push(entry.path)} className="min-h-16">
      <ListGroup.ItemContent><ListGroup.ItemTitle>{entry.label}</ListGroup.ItemTitle><ListGroup.ItemDescription numberOfLines={1}>{entry.detail}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/>
    </ListGroup.Item></View>)}</ListGroup>
    <View className="mt-6 px-4">
      <Text accessibilityRole="header" className="text-base font-semibold text-foreground">About</Text>
      <Text className="mt-1 text-sm text-muted">
        {config?.name ?? 'Toucan'}
        {config?.version ? ` · Version ${config.version}` : ''}
        {buildNumber != null ? ` (build ${buildNumber})` : ''}
      </Text>
      <SiteLink url={repositoryUrl} label="GitHub" />
    </View>
  </ScrollView>;
}
