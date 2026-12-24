import { useState } from 'react';
import { Stack } from 'expo-router';
import { Chip, Separator } from 'heroui-native';
import { FlatList, Text, View } from 'react-native';
import { shownImportRecords } from '../lib/import-records';

export default function ImportRecordsScreen() {
  const [shown] = useState(shownImportRecords);
  const records = shown?.records ?? [];
  return <>
    <Stack.Screen options={{ title: shown?.name ?? 'Records' }}/>
    <FlatList className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 pb-8" data={records} keyExtractor={(_, index) => String(index)}
      ListHeaderComponent={records.length ? <Text className="pb-4 font-normal text-muted">{records.length} {records.length === 1 ? 'row' : 'rows'}</Text> : undefined}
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
  </>;
}
