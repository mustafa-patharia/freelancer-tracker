import { Label, TextField } from 'heroui-native';
import { Input } from './inputs';
import { AddressField, PhoneField, WebsiteField } from './ContactFields';

export const BUSINESS_FIELDS = {
  name: 'Your Name / Business Name', professional_title: 'Professional Title', billing_address: 'Billing Address',
  billing_email: 'Email', phone: 'Phone', website: 'Website', tax_id_label: 'Tax ID Label', tax_id: 'Tax ID', upi_id: 'UPI ID',
} as const;
export type BusinessKey = keyof typeof BUSINESS_FIELDS;
export const BUSINESS_KEYS = Object.keys(BUSINESS_FIELDS) as BusinessKey[];

/** The saved business details, ready for a form. */
export function businessValues(saved: Record<string, string | null>) {
  return Object.fromEntries(BUSINESS_KEYS.map(key => [key, saved[key] ?? ''])) as Record<BusinessKey, string>;
}

type Props = { keys?: readonly BusinessKey[]; values: Record<BusinessKey, string>; onChange: (key: BusinessKey, value: string) => void };
export default function BusinessFields({ keys = BUSINESS_KEYS, values, onChange }: Props) {
  return <>{keys.map(key => {
    const field = { label: BUSINESS_FIELDS[key], value: values[key], onChange: (value: string) => onChange(key, value) };
    if (key === 'billing_address') return <AddressField key={key} {...field}/>;
    if (key === 'phone') return <PhoneField key={key} {...field}/>;
    if (key === 'website') return <WebsiteField key={key} {...field}/>;
    const plain = key === 'billing_email' || key === 'upi_id' || key === 'tax_id';
    return <TextField key={key}><Label>{field.label}</Label>
      <Input keyboardType={key === 'billing_email' ? 'email-address' : 'default'} autoCapitalize={key === 'tax_id' ? 'characters' : plain ? 'none' : 'sentences'} autoCorrect={!plain}
        placeholder={key === 'tax_id_label' ? 'PAN, GSTIN, TRN' : key === 'professional_title' ? 'Designer, Electrician, Consultant' : undefined} value={field.value} onChangeText={field.onChange}/>
    </TextField>;
  })}</>;
}
