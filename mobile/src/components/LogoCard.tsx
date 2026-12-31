import { Button } from 'heroui-native';
import { View } from 'react-native';
import { pickFile } from '../lib/pick-file';
import { CustomerAvatar } from './CustomerAvatar';
import { Card } from './surfaces';

const MAX_BYTES = 512 * 1024;

async function pickLogo() {
  const picked = await pickFile(['image/png', 'image/jpeg']);
  if (!picked) return null;
  if (picked.size > MAX_BYTES) throw new Error('Choose a logo no larger than 512 KB.');
  const data = await picked.file.base64();
  if (data.length > Math.ceil(MAX_BYTES / 3) * 4) throw new Error('Choose a logo no larger than 512 KB.');
  const mimeType = data.startsWith('iVBORw0KGgo') ? 'image/png' : data.startsWith('/9j/') ? 'image/jpeg' : null;
  if (!mimeType) throw new Error('Choose a PNG or JPEG image.');
  return `data:${mimeType};base64,${data}`;
}

/** The logo of a customer or of the business. `form` shows what went wrong with a picked file. */
export function LogoCard({ title, name, logo, onChange, form }: { title: string; name: string; logo: string; onChange: (logo: string) => void; form: { busy: boolean; submit: (action: () => Promise<void>) => Promise<void> } }) {
  return <Card><Card.Body className="gap-3">
    <Card.Title>{title}</Card.Title>
    <View className="flex-row items-center gap-3">
      <CustomerAvatar name={name} logo={logo} size="lg"/>
      <Button size="sm" variant="outline" isDisabled={form.busy} onPress={() => void form.submit(async () => { const picked = await pickLogo(); if (picked) onChange(picked); })}>{logo ? 'Change Logo' : 'Choose Logo'}</Button>
      {!!logo && <Button size="sm" variant="ghost" isDisabled={form.busy} onPress={() => onChange('')}>Remove</Button>}
    </View>
    <Card.Description>PNG or JPEG, up to 512 KB.</Card.Description>
  </Card.Body></Card>;
}
