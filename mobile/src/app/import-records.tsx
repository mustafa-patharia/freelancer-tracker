import { useState } from 'react';
import { Stack } from 'expo-router';
import { Chip, Separator } from 'heroui-native';
import { FlatList, View } from 'react-native';
import { Text } from '../components/Text';
import { shownImportRecords } from '../lib/import-records';

export default function ImportRecordsScreen() {
  const [shown] = useState(shownImportRecords);
  const records = shown?.records ?? [];
  return <>
    <Stack.Screen options={{ title: shown?.name ?? 'Records' }}/>
    <View className="flex-1 bg-background">
    {records.length > 0 && <Text className="p-4 font-normal text-muted">{records.length} {records.length === 1 ? 'row' : 'rows'}</Text>}
    <FlatList className="flex-1" contentContainerClassName={records.length ? 'px-4 pb-8' : 'px-4 pt-4 pb-8'} data={records} keyExtractor={(_, index) => String(index)}
      ListEmptyComponent={<Text className="font-normal text-muted">Go back and choose your spreadsheet again.</Text>}
      renderItem={({ item, index }) => <View className={'bg-surface px-4 ' + (index === 0 ? 'rounded-t-3xl ' : '') + (index === records.length - 1 ? 'rounded-b-3xl' : '')}>
        {index > 0 && <Separator/>}
        <View className="flex-row items-center gap-3 py-3">
          <View className="flex-1 gap-1">
            <Text className="font-medium text-base text-foreground">{item.title}</Text>
            {!!item.detail && <Text className="font-normal text-sm text-muted">{item.detail}</Text>}
            {!!item.message && <Text className="font-normal text-sm text-danger">Row {item.row}: {item.message}</Text>}
          </View>
          {item.status !== 'added' && <Chip variant="soft" color={item.status === 'skipped' ? 'danger' : 'default'}>{item.status === 'skipped' ? 'Problem' : 'Existing'}</Chip>}
        </View>
      </View>}/>
    </View>
  </>;
}
