import { Button, Label } from 'heroui-native';
import { Image, View } from 'react-native';
import { Text } from './Text';

type Props = {
  receipt: { file_name: string; mime_type: string; size: number } | null;
  data: string | null;
  busy: boolean;
  /** Voided payments keep their receipt but it can no longer be changed. */
  locked?: boolean;
  onChoose: () => void;
  onRemove: () => void;
  onOpen?: () => void;
};

const sizeLabel = (bytes: number) => bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';

export default function ReceiptField({ receipt, data, busy, locked, onChoose, onRemove, onOpen }: Props) {
  if (!receipt && locked) return null;
  return <View className="gap-2">
    <Label>Receipt (optional)</Label>
    {receipt ? <>
      {receipt.mime_type.startsWith('image/') && !!data &&
        <Image source={{ uri: `data:${receipt.mime_type};base64,${data}` }} resizeMode="contain" accessibilityLabel={'Receipt ' + receipt.file_name} style={{ width: '100%', height: 200 }}/>}
      <Text className="font-medium text-foreground" numberOfLines={2}>{receipt.file_name}</Text>
      <Text className="font-normal text-muted text-sm">{receipt.mime_type === 'application/pdf' ? 'PDF' : 'Image'}, {sizeLabel(receipt.size)}</Text>
      {onOpen && <Button variant="outline" isDisabled={busy} onPress={onOpen}>Open or Share Receipt</Button>}
      {!locked && <View className="flex-row gap-2">
        <Button className="flex-1" variant="outline" isDisabled={busy} onPress={onChoose}>Replace</Button>
        <Button className="flex-1" variant="danger-soft" isDisabled={busy} onPress={onRemove}>Remove</Button>
      </View>}
    </> : <Button variant="outline" isDisabled={busy} onPress={onChoose}>Attach PDF or Image</Button>}
  </View>;
}
