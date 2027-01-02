import { Label, TextField } from 'heroui-native';
import { Input } from './inputs';
import { AddressField, PhoneField, WebsiteField } from './ContactFields';
import { Dropdown } from './Dropdown';
import { OFFERINGS } from '../lib/module-preferences';

export const BUSINESS_FIELDS = {
  business_type: 'Business Type', business_offerings: 'What Do You Sell?', team_size: 'Team Size', name: 'Business or Trading Name',
  professional_title: 'Business Description', billing_address: 'Billing Address',
  billing_email: 'Email', phone: 'Phone', website: 'Website', tax_id_label: 'Tax ID Label', tax_id: 'Tax ID', upi_id: 'UPI ID',
} as const;
const BUSINESS_TYPES = [
  { value: '', label: 'Not Specified' },
  { value: 'supplier', label: 'Supplier' },
  { value: 'solo_business', label: 'Solo Business Owner' },
  { value: 'professional', label: 'Independent Professional' },
  { value: 'freelancer', label: 'Freelancer' },
  { value: 'contractor', label: 'Contractor' },
  { value: 'small_business', label: 'Small Business' },
  { value: 'other', label: 'Other' },
];
const TEAM_SIZES = [
  { value: '', label: 'Not Specified' },
  { value: 'solo', label: 'Independently' },
  { value: 'small_team', label: 'With a Small Team' },
];
const DESCRIPTIONS: Record<string, string> = {
  supplier: 'Office furniture supplier',
  contractor: 'Electrical installation and repairs',
  freelancer: 'Graphic design and illustration',
  professional: 'Accounting and advisory services',
};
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
    if (key === 'business_type' || key === 'team_size') return <Dropdown key={key} {...field} options={key === 'business_type' ? BUSINESS_TYPES : TEAM_SIZES} placeholder="Optional"/>;
    if (key === 'business_offerings') return <Dropdown key={key} {...field} options={[{ value: '', label: 'Use Business Type' }, ...OFFERINGS]}/>;
    if (key === 'billing_address') return <AddressField key={key} {...field}/>;
    if (key === 'phone') return <PhoneField key={key} {...field}/>;
    if (key === 'website') return <WebsiteField key={key} {...field}/>;
    const plain = key === 'billing_email' || key === 'upi_id' || key === 'tax_id';
    return <TextField key={key}><Label>{field.label}</Label>
      <Input keyboardType={key === 'billing_email' ? 'email-address' : 'default'} autoCapitalize={key === 'tax_id' ? 'characters' : plain ? 'none' : 'sentences'} autoCorrect={!plain}
        placeholder={key === 'tax_id_label' ? 'PAN, GSTIN, TRN' : key === 'professional_title' ? DESCRIPTIONS[values.business_type] ?? 'What your business does' : key === 'name' ? 'Name shown on invoices' : undefined} value={field.value} onChangeText={field.onChange}/>
    </TextField>;
  })}</>;
}
