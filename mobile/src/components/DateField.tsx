import { useState } from 'react';
import { Platform, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Button, Dialog, Label, LinkButton, useThemeColor } from 'heroui-native';
import { SvgXml } from 'react-native-svg';
import { icons } from '../lib/icons';
import { useDark } from '../lib/theme';

// Form adapter only: all calendar behaviour belongs to the native date picker.
type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
  disabled?: boolean;
  monthOnly?: boolean;
  maximumDate?: Date;
};

function localDate(value: string) {
  if (!value) return new Date();
  const [year, month, day = '01'] = value.split('-');
  const date = new Date(Number(year), Number(month) - 1, Number(day), 12);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}
function isoDate(date: Date, monthOnly: boolean) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return monthOnly ? `${date.getFullYear()}-${month}` : `${date.getFullYear()}-${month}-${day}`;
}

export default function DateField({label,value,onChange,optional,disabled,monthOnly=false,maximumDate}: Props) {
  const ink=useThemeColor('foreground'),dark=useDark();
  const [open,setOpen] = useState(false);
  const [draft,setDraft] = useState(() => localDate(value));
  const display = value ? localDate(value).toLocaleDateString('en-GB',monthOnly?{month:'long',year:'numeric'}:{day:'numeric',month:'short',year:'numeric'}) : monthOnly?'Select Month':'Select Date';
  const show=()=>{
    const current=localDate(value);
    if(Platform.OS==='android'){
      DateTimePickerAndroid.open({value:current,mode:'date',display:'calendar',maximumDate,
        onValueChange:(_event,date)=>onChange(isoDate(date,monthOnly))});
    }else{setDraft(current);setOpen(true);}
  };
  return <View className="gap-2 self-stretch">
    <View className="flex-row items-center justify-between">
      <Label>{label}</Label>
      {optional&&!!value&&!disabled&&<LinkButton size="sm" hitSlop={8} onPress={()=>onChange('')}><LinkButton.Label className="text-muted">Clear</LinkButton.Label></LinkButton>}
    </View>
    <Button isDisabled={disabled} variant="outline" onPress={show} className="w-full h-12 justify-between rounded-field bg-field border-field-border px-3">
      <Button.Label className={value?'text-foreground font-normal':'text-muted font-normal'}>{display}</Button.Label>
      <SvgXml xml={icons.calendar.replace(/black/g,ink)} width={20} height={20}/>
    </Button>
    {Platform.OS!=='android'&&<Dialog isOpen={open} onOpenChange={setOpen}>
      <Dialog.Portal><Dialog.Overlay/><Dialog.Content className="gap-4">
        <Dialog.Title>{label}</Dialog.Title><Dialog.Close/>
        <DateTimePicker value={draft} mode="date" display="inline" maximumDate={maximumDate} onValueChange={(_event,date)=>setDraft(date)} themeVariant={dark?'dark':'light'}/>
        <Button onPress={()=>{onChange(isoDate(draft,monthOnly));setOpen(false);}}>Confirm</Button>
      </Dialog.Content></Dialog.Portal>
    </Dialog>}
  </View>;
}
