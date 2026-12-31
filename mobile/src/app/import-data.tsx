import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Button, Separator } from 'heroui-native';
import { Alert, Card, ListGroup } from '../components/surfaces';
import { Section } from '../components/Section';
import { ScrollView, View } from 'react-native';
import { Text } from '../components/Text';
import { buildTemplate, importTables, readWorkbook, type ImportReport, type RawTables } from '../../../src/data/import';
import { useAppData } from '../lib/app-data';
import { useForm } from '../lib/form';
import { ImportComplete } from '../components/ImportComplete';
import { showImportRecords } from '../lib/import-records';
import { pickFile } from '../lib/pick-file';
import { shareFile } from '../lib/share-file';
import { showPopUp } from '../lib/pop-up';
const MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export default function ImportDataScreen(){
 const {db}=useAppData(),form=useForm({}),router=useRouter();
 const [preview,setPreview]=useState<{tables:RawTables;report:ImportReport;name:string;ignored:string[];incomplete:{name:string;missing:string[]}[]}|null>(null);
 const [complete,setComplete]=useState(false);
 const choose=()=>void form.submit(async()=>{
   // Android apps label spreadsheets differently and grey out the rest, so any file can be chosen and is checked here.
   const picked=await pickFile();
   if(!picked)return;
   if(!/\.(xlsx|xls|csv)$/i.test(picked.name))throw new Error('Choose an .xlsx, .xls or .csv file.');
   setPreview(null);
   const {tables,ignored,incomplete}=readWorkbook(await picked.file.base64());
   if(!Object.values(tables).some(rows=>rows.length))throw new Error(Object.keys(tables).length&&!incomplete.length
     ?'This file has the right headings but no rows filled in below them.'
     :['No sheet matched the import template.',...incomplete.map(sheet=>`${sheet.name} needs these headings: ${sheet.missing.join(', ')}.`)].join('\n'));
   const report=await importTables(db,tables,false);setPreview({name:picked.name,tables,report,ignored,incomplete});setComplete(false);
 });
 // One step at a time: choosing a file, its review, then the result.
 if(preview&&complete)return <ImportComplete report={preview.report} fileName={preview.name} error={form.error} busy={form.busy} onChooseAnother={choose}/>;
 return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
 {!preview&&<Card><Card.Body className="gap-3"><Card.Title>Import Spreadsheet Data</Card.Title><Card.Description>Download the existing import template, fill in the sheets you need, then select the workbook or a CSV.</Card.Description><Button variant="outline" isDisabled={form.busy} onPress={()=>void form.submit(async()=>{
   await shareFile('Freelancer_Tracker_Import_Template.xlsx',MIME,file=>{file.create();file.write(buildTemplate(),{encoding:'base64'});});
 })}>Share Import Template</Button>
 <Button isDisabled={form.busy} onPress={choose}>Choose Spreadsheet</Button></Card.Body></Card>}
 {preview&&<><Section title="Review Import"><Text className="font-normal text-muted">{preview.name}</Text>
 <ListGroup>{preview.report.counts.map((sheet,index)=><View key={sheet.key}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>{showImportRecords(sheet.name,sheet.records);router.push('/import-records');}}><ListGroup.ItemContent><ListGroup.ItemTitle>{sheet.name}</ListGroup.ItemTitle><ListGroup.ItemDescription>{sheet.added} new, {sheet.existing} existing, {sheet.skipped} {sheet.skipped===1?'problem':'problems'}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item></View>)}</ListGroup></Section>
 {!!preview.ignored.length&&<Alert status="warning"><Alert.Content><Alert.Title>Unmatched Sheets</Alert.Title><Alert.Description>{preview.ignored.map(name=>{const missing=preview.incomplete.find(sheet=>sheet.name===name)?.missing;return missing?`${name} needs: ${missing.join(', ')}`:name;}).join('\n')}</Alert.Description></Alert.Content></Alert>}
 {!!preview.report.notes.length&&<Alert status="warning"><Alert.Content><Alert.Title>Account Balances</Alert.Title><Alert.Description>{preview.report.notes.join('\n')}</Alert.Description></Alert.Content></Alert>}
 {!!preview.report.issues.length&&<Card><Card.Body className="gap-3"><Card.Title>Rows to Review ({preview.report.issues.length})</Card.Title>{preview.report.issues.slice(0,30).map((issue,i)=><View key={i} className="gap-1"><Text className="font-medium text-muted">{issue.sheet}, row {issue.row}</Text><Text className="font-normal text-foreground">{issue.message}</Text></View>)}{preview.report.issues.length>30&&<Text className="font-normal text-muted">And {preview.report.issues.length-30} more.</Text>}</Card.Body></Card>}
 <Button isDisabled={form.busy} onPress={()=>showPopUp('Import Valid Rows','Existing records and invalid rows are skipped. Keep a backup first.',[{text:'Cancel',style:'cancel'},{text:'Import',onPress:()=>void form.submit(async()=>{const report=await importTables(db,preview.tables,true);setPreview({...preview,report});setComplete(true);})}])}>Import Valid Records</Button>
 <Button variant="outline" isDisabled={form.busy} onPress={choose}>Choose Another File</Button></>}
 {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
 </ScrollView>;
}
