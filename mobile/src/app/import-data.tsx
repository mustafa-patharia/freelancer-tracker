import { useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Alert, Button, Card, ListGroup, Separator } from 'heroui-native';
import { Alert as NativeAlert, ScrollView, Text, View } from 'react-native';
import { buildTemplate, importTables, readWorkbook, type ImportReport, type RawTables } from '../../../src/data/import';
import { useAppData } from '../lib/app-data';
import { useForm } from '../lib/form';
import { shareFile } from '../lib/share-file';
const MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export default function ImportDataScreen(){
 const {db}=useAppData(),form=useForm({});
 const [preview,setPreview]=useState<{tables:RawTables;report:ImportReport;name:string;ignored:string[];incomplete:{name:string;missing:string[]}[]}|null>(null);
 const [complete,setComplete]=useState(false);
 return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
 <Card><Card.Body className="gap-3"><Card.Title>Import spreadsheet data</Card.Title><Card.Description>Download the existing import template, fill in the sheets you need, then select the workbook or a CSV.</Card.Description><Button variant="outline" isDisabled={form.busy} onPress={()=>void form.submit(async()=>{
   await shareFile('Freelancer_Tracker_Import_Template.xlsx',MIME,file=>{file.create();file.write(buildTemplate(),{encoding:'base64'});});
 })}>Share import template</Button>
 <Button isDisabled={form.busy} onPress={()=>void form.submit(async()=>{
   // Android apps label spreadsheets differently and grey out the rest, so any file can be chosen and is checked here.
   const result=await DocumentPicker.getDocumentAsync({type:'*/*',copyToCacheDirectory:true});
   if(result.canceled)return;
   if(!/\.(xlsx|xls|csv)$/i.test(result.assets[0].name))throw new Error('Choose an .xlsx, .xls or .csv file.');
   setPreview(null);
   const file=new File(result.assets[0].uri);
   const {tables,ignored,incomplete}=readWorkbook(await file.base64());
   if(!Object.values(tables).some(rows=>rows.length))throw new Error(Object.keys(tables).length&&!incomplete.length
     ?'This file has the right headings but no rows filled in below them.'
     :['No sheet matched the import template.',...incomplete.map(sheet=>`${sheet.name} needs these headings: ${sheet.missing.join(', ')}.`)].join('\n'));
   const report=await importTables(db,tables,false);setPreview({name:result.assets[0].name,tables,report,ignored,incomplete});setComplete(false);
 })}>Choose spreadsheet</Button></Card.Body></Card>
 {preview&&<><Text className="font-display text-xl text-foreground">{complete?'Import complete':'Review import'}</Text><Text className="font-normal text-muted">{preview.name}</Text>
 <ListGroup>{preview.report.counts.map((sheet,index)=><View key={sheet.key}>{index>0&&<Separator/>}<ListGroup.Item><ListGroup.ItemContent><ListGroup.ItemTitle>{sheet.name}</ListGroup.ItemTitle><ListGroup.ItemDescription>{sheet.added} {complete?'added':'new'}, {sheet.existing} existing, {sheet.skipped} problems</ListGroup.ItemDescription></ListGroup.ItemContent></ListGroup.Item></View>)}</ListGroup>
 {!!preview.ignored.length&&<Alert status="warning"><Alert.Content><Alert.Title>Unmatched sheets</Alert.Title><Alert.Description>{preview.ignored.map(name=>{const missing=preview.incomplete.find(sheet=>sheet.name===name)?.missing;return missing?`${name} needs: ${missing.join(', ')}`:name;}).join('\n')}</Alert.Description></Alert.Content></Alert>}
 {!!preview.report.issues.length&&<Card><Card.Body className="gap-3"><Card.Title>Rows to review ({preview.report.issues.length})</Card.Title>{preview.report.issues.slice(0,30).map((issue,i)=><View key={i} className="gap-1"><Text className="font-medium text-muted">{issue.sheet}, row {issue.row}</Text><Text className="font-normal text-foreground">{issue.message}</Text></View>)}{preview.report.issues.length>30&&<Text className="font-normal text-muted">And {preview.report.issues.length-30} more.</Text>}</Card.Body></Card>}
 {!complete&&<Button isDisabled={form.busy} onPress={()=>NativeAlert.alert('Import valid rows?','Existing records and invalid rows are skipped. Keep a backup first.',[{text:'Cancel'},{text:'Import',onPress:()=>void form.submit(async()=>{const report=await importTables(db,preview.tables,true);setPreview({...preview,report});setComplete(true);})}])}>Import valid records</Button>}</>}
 {!!form.error&&<Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
 </ScrollView>;
}
