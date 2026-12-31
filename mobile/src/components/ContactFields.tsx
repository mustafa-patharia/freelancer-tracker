import { useState } from 'react';
import { InputGroup, Label, SearchField, Select, TextField } from 'heroui-native';
import { FlatList, View } from 'react-native';
import { Text } from './Text';
import { GroupInput, Input, SearchInput, TextArea } from './inputs';
import { DropdownList, useDropdownOpen } from './Dropdown';
import { countries, joinPhone, joinWebsite, splitPhone, websiteParts } from '../lib/contact';

/** Height of the search box above the country list. */
const SEARCH_BOX = 56;

type FieldProps = { label: string; value: string; onChange: (value: string) => void };
export function PhoneField({label, value, onChange}: FieldProps) {
  const [parts, setParts] = useState(() => splitPhone(value));
  const [query, setQuery] = useState('');
  const {country, number} = parts;
  const open = useDropdownOpen(() => setQuery(''));
  const options = countries.filter(c => (c.name + ' ' + c.iso + ' +' + c.dial).toLowerCase().includes(query.trim().toLowerCase()));
  function changeNumber(next: string) {
    const result = next.trim().startsWith('+') ? splitPhone(next, country) : {country, number: next};
    setParts(result);
    onChange(joinPhone(result.country, result.number));
  }
  return <TextField><Label>{label}</Label><View className="flex-row items-center gap-2">
    <Select {...open} presentation="popover" value={{value:country.iso,label:country.flag+' +'+country.dial}} onValueChange={option=>{
      if(!option||Array.isArray(option))return;
      const selected=countries.find(c=>c.iso===option.value);
      if(selected){setParts({country:selected,number});onChange(joinPhone(selected,number));}
      setQuery('');
    }}>
      <Select.Trigger className="min-h-12" accessibilityLabel={'Country Code, '+country.name+' +'+country.dial}>
        <Text className="text-foreground text-base">{country.flag} +{country.dial}</Text><Select.TriggerIndicator/>
      </Select.Trigger>
      <Select.Portal><Select.Overlay/><DropdownList search height={320}>{height=><>
        <SearchField value={query} onChange={setQuery}><SearchField.Group><SearchField.SearchIcon/><SearchInput placeholder="Search Country or Code"/><SearchField.ClearButton/></SearchField.Group></SearchField>
        <FlatList data={options} keyExtractor={c=>c.iso} keyboardShouldPersistTaps="handled" style={{height:height-SEARCH_BOX}} initialNumToRender={12}
          renderItem={({item:c})=><Select.Item value={c.iso} label={c.flag+'  '+c.name+'  +'+c.dial}/>}
          ListEmptyComponent={<Text className="text-muted font-normal p-3">No matching countries.</Text>}/>
      </>}</DropdownList></Select.Portal>
    </Select>
    <Input className="flex-1 min-w-0 min-h-12" value={number} onChangeText={changeNumber} keyboardType="phone-pad" autoComplete="tel" placeholder="Phone Number"/>
  </View></TextField>;
}
export function WebsiteField({label,value,onChange}: FieldProps) {
  const {scheme,address}=websiteParts(value);
  return <TextField><Label>{label}</Label><InputGroup>
    <InputGroup.Prefix isDecorative><Text className="font-medium text-muted">{scheme}</Text></InputGroup.Prefix>
    <GroupInput value={address} onChangeText={next=>onChange(joinWebsite(scheme,next))} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="example.com"/>
  </InputGroup></TextField>;
}
export function AddressField({label,value,onChange}: FieldProps) {
  return <TextField><Label>{label}</Label><TextArea className="min-h-28" value={value} onChangeText={onChange} placeholder="Street, city, postal code, country" textAlignVertical="top"/></TextField>;
}
