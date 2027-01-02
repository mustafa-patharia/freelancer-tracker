import Constants from 'expo-constants';
import { SettingsLinks } from '../components/SettingsLinks';
import { showMonth } from '../lib/dates';
import { Platform, ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { SiteLink } from '../components/SiteLink';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import { useAppData, useLiveData } from '../lib/app-data';
import { useSecurity } from '../lib/security';
import { AIS } from '../../../src/data/assistant';
import { readAis } from '../lib/assistant';
import { readReminders, REMINDERS_KEY } from '../../../src/reminders';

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
  const saved = repos.settings.getAll();
  const entries = [
    { path: '/business', label: 'Business Details', detail: saved.name || 'Shown on invoices and receipts' },
    { path: '/preferences', label: 'Tracking Preferences', detail: `${getHomeCurrency(db)}${saved.first_month_tracked ? `, from ${showMonth(saved.first_month_tracked)}` : ''}` },
    { path: '/customization', label: 'Customization', detail: 'Appearance, lists and modules' },
    { path: '/notifications', label: 'Notifications', detail: readReminders(saved[REMINDERS_KEY]).on ? 'Reminders on' : 'Reminders off' },
    { path: '/exchange-rates', label: 'Exchange Rates', detail: saved.exchange_api_key ? 'API key added' : 'Rates typed by hand' },
    { path: '/security', label: 'Security', detail: security.enabled ? 'App lock on' : 'App lock off' },
    { path: '/data-storage', label: 'Data & Storage', detail: 'Sync, import, backup and reset' },
    { path: '/ai-assistant', label: 'AI Assistant', detail: readAis(repos.settings).map(item => AIS[item.ai].name).join(', ') || 'Not connected' },
  ] as const;
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 pb-8">
    <SettingsLinks entries={entries}/>
    <View className="mt-6 px-4">
      <Text accessibilityRole="header" className="text-base font-semibold text-foreground">About</Text>
      <Text className="mt-1 text-sm text-muted">
        {config?.name ?? 'SYMBI'}
        {config?.version ? ` · Version ${config.version}` : ''}
        {buildNumber != null ? ` (build ${buildNumber})` : ''}
      </Text>
      <SiteLink url={repositoryUrl} label="GitHub" />
    </View>
  </ScrollView>;
}
