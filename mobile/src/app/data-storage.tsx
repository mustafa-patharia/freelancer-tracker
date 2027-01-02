import { ScrollView } from 'react-native';
import { SettingsLinks } from '../components/SettingsLinks';
import { useAppData, useLiveData } from '../lib/app-data';
import { readConnection, useSyncStatus } from '../lib/sync';

export default function DataStorageScreen() {
  const { db } = useAppData();
  useLiveData();
  const sync = useSyncStatus(), connection = readConnection(db);
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-4 gap-4">
    <SettingsLinks entries={[
      { path: '/online-sync', label: 'Online Sync', detail: !connection.url ? 'Off, records are on this phone only' : !connection.email ? 'Sign in to finish' : sync.error || !connection.joined ? 'Needs attention' : 'On' },
      { path: '/backup', label: 'Backup and Restore', detail: 'Export, or restore on a new phone' },
      { path: '/import-data', label: 'Import Spreadsheet', detail: 'Excel and CSV records' },
    ]}/>
    <SettingsLinks entries={[{ path: '/reset', label: 'Reset All Data', detail: 'Delete everything and start again' }]}/>
  </ScrollView>;
}
