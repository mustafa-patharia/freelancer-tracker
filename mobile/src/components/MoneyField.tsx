import { InputGroup, Label, TextField } from 'heroui-native';
import { Text } from 'react-native';
import { GroupInput } from './inputs';
import { CURRENCY_INFO, type Currency } from '../../../src/domain';
type Props = {
  label:string; value:string; currency?:Currency|null; onChange:(value:string)=>void;
  disabled?:boolean; required?:boolean; signed?:boolean;
};
// Only composition of the library's form parts, with the selected currency symbol.
export default function MoneyField({label,value,currency,onChange,disabled,required,signed}:Props){
  return <TextField isRequired={required} isDisabled={disabled}>
    <Label>{label}{currency?' ('+currency+')':''}</Label>
    <InputGroup>
      {currency&&<InputGroup.Prefix isDecorative><Text className="font-semibold text-foreground">{CURRENCY_INFO[currency].symbol}</Text></InputGroup.Prefix>}
      <GroupInput value={value} onChangeText={onChange} keyboardType={signed?'numbers-and-punctuation':'decimal-pad'} editable={!disabled}/>
    </InputGroup>
  </TextField>;
}
