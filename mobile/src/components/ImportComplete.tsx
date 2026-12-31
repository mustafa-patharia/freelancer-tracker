import { router } from 'expo-router';
import { Button } from 'heroui-native';
import { Alert, ListGroup } from './surfaces';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from './Text';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ImportReport, SheetCount } from '../../../src/data/import';
import { emptyArt, importedArt } from '../lib/art';
import { showImportRecords } from '../lib/import-records';
import { Heading, Illustration } from './Illustration';

type Props = { report: ImportReport; fileName: string; error: string; busy: boolean; onChooseAnother: () => void };

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function ImportComplete({ report, fileName, error, busy, onChooseAnother }: Props) {
  const sheets = report.counts.filter(sheet => sheet.added > 0);
  const added = sheets.reduce((sum, sheet) => sum + sheet.added, 0);
  const existing = report.counts.reduce((sum, sheet) => sum + sheet.existing, 0);
  const issues = report.issues;
  const open = (name: string, records: SheetCount['records']) => { showImportRecords(name, records); router.push('/import-records'); };
  const text = [
    added ? `${plural(added, 'record', 'records')} added from ${fileName}.` : `No records were added from ${fileName}.`,
    existing ? `${existing} ${existing === 1 ? 'was' : 'were'} already in the app.` : '',
  ].filter(Boolean).join(' ');

  return <SafeAreaView style={{ flex: 1 }} edges={['bottom']}>
    <ScrollView className="flex-1" contentContainerClassName="px-4 pt-4 gap-4" showsVerticalScrollIndicator={false}>
      <Animated.View entering={ZoomIn.duration(350)}><Illustration short xml={added ? importedArt.xml : emptyArt.search.xml}/></Animated.View>
      <Heading title={added ? 'Import Complete' : 'Nothing New to Add'} text={text}/>
      {report.notes.length > 0 && <Alert status="warning"><Alert.Content><Alert.Title>Account Balances</Alert.Title><Alert.Description>{report.notes.join('\n')}</Alert.Description></Alert.Content></Alert>}
      {issues.length > 0 && <ListGroup><ListGroup.Item onPress={() => open('Rows to Check', issues.map(issue => ({ row: issue.row, title: issue.sheet, detail: '', status: 'skipped', message: issue.message })))}>
        <ListGroup.ItemContent><ListGroup.ItemTitle>{plural(issues.length, 'Row to Check', 'Rows to Check')}</ListGroup.ItemTitle><ListGroup.ItemDescription>See why, fix the spreadsheet and import it again</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/>
      </ListGroup.Item></ListGroup>}
      {sheets.length > 0 && <View className="flex-row flex-wrap gap-3">
        {sheets.map((sheet, index) => <Animated.View key={sheet.key} entering={FadeInDown.delay(120 + index * 40).duration(250)} style={{ flexGrow: 1, flexBasis: '29%' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${sheet.name}, ${sheet.added} added`} className="gap-1 rounded-3xl bg-surface p-4 active:opacity-70"
            onPress={() => open(sheet.name, sheet.records.filter(record => record.status === 'added'))}>
            <Text className="font-display text-3xl text-foreground">{sheet.added}</Text>
            <Text className="font-normal text-sm text-muted" numberOfLines={1}>{sheet.name}</Text>
          </Pressable>
        </Animated.View>)}
      </View>}
      {!!error && <Alert status="danger"><Alert.Content><Alert.Description>{error}</Alert.Description></Alert.Content></Alert>}
    </ScrollView>
    <View className="gap-3 p-4">
      <Button size="lg" onPress={() => router.dismissTo('/(tabs)')}>Go to Home</Button>
      <Button variant="ghost" isDisabled={busy} onPress={onChooseAnother}>Import Another File</Button>
    </View>
  </SafeAreaView>;
}
