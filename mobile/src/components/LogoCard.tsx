import type { ReactNode } from 'react';
import { Button, PressableFeedback, useThemeColor } from 'heroui-native';
import { Image, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';
import { icons } from '../lib/icons';
import { pickFile } from '../lib/pick-file';
import { Card } from './surfaces';
import { Text } from './Text';
import { ValuePop } from './ValuePop';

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

type LogoForm = { busy: boolean; submit: (action: () => Promise<void>) => Promise<void> };

type LogoCardProps = {
  owner: 'Business' | 'Customer';
  logo: string;
  onChange: (logo: string) => void;
  form: LogoForm;
  children?: ReactNode;
};

/** Shared logo picker and preview. The form handles file errors. An identity field can sit above the picker. */
export function LogoCard({ owner, logo, onChange, form, children }: LogoCardProps) {
  const ink = String(useThemeColor('foreground'));
  const uploadInk = String(useCSSVariable('--color-on-lime'));
  const label = `${owner.toLowerCase()} logo`;
  const chooseLogo = () => void form.submit(async () => {
    const picked = await pickLogo();
    if (picked) onChange(picked);
  });
  return <Card><Card.Body className="gap-4">
    {children}
    {logo ? <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-background px-3 py-2">
      <ValuePop value={logo}><View className="size-12 rounded-xl bg-white items-center justify-center">
        <Image source={{ uri: logo }} accessibilityLabel={`${owner} logo preview`} resizeMode="contain" className="size-10"/>
      </View></ValuePop>
      <View className="flex-1"><Text className="font-semibold text-foreground">{owner} logo</Text>
        <Button variant="ghost" size="sm" className="-ml-2 self-start" accessibilityLabel={`Replace ${label}`} isDisabled={form.busy} onPress={chooseLogo}>Replace Logo</Button></View>
      <PressableFeedback accessibilityRole="button" accessibilityLabel={`Remove ${label}`} className="size-11 rounded-full items-center justify-center" isDisabled={form.busy} onPress={() => onChange('')}>
        <SvgXml xml={icons.trash.replace(/black/g, ink)} width={20} height={20}/>
      </PressableFeedback>
    </View> : <PressableFeedback accessibilityRole="button" accessibilityLabel={`Choose ${label}`} accessibilityHint="PNG or JPEG, up to 512 KB" isDisabled={form.busy} onPress={chooseLogo}
      className="items-center rounded-2xl border border-dashed border-border bg-background px-4 py-4 gap-2">
      <View className="size-12 rounded-2xl bg-tint-lime items-center justify-center">
        <SvgXml xml={icons.share.replace(/black/g, uploadInk)} width={24} height={24}/>
      </View>
      <Text className="font-semibold text-foreground">Choose a {owner} Logo</Text>
      <Text className="font-normal text-muted text-sm">PNG or JPEG, up to 512 KB</Text>
    </PressableFeedback>}
  </Card.Body></Card>;
}
