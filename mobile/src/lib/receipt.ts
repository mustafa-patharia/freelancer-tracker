import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { validateReceipt } from '../../../src/data/repositories/paymentReceipts';
import type { PaymentReceiptInput } from '../../../src/data/types';
import { shareFile } from './share-file';

const TYPES: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' };

/** Lets the person choose a PDF or image. Resolves to null when they cancel. */
export async function pickReceipt(): Promise<PaymentReceiptInput | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0], file = new File(asset.uri);
  try {
    const known = asset.mimeType === 'application/pdf' || asset.mimeType?.startsWith('image/');
    const mime_type = known ? asset.mimeType! : TYPES[asset.name.split('.').pop()?.toLowerCase() ?? ''] ?? '';
    const size = asset.size ?? file.size;
    validateReceipt({ mime_type, size });
    return { file_name: asset.name, mime_type, size, data: await file.base64() };
  } finally {
    if (file.exists) file.delete();
  }
}

export function openReceipt(receipt: { file_name: string; mime_type: string }, data: string) {
  const name = receipt.file_name.replace(/[/\\:*?"<>|]+/g, '_');
  return shareFile(name, receipt.mime_type, file => { file.create(); file.write(data, { encoding: 'base64' }); }, 'Open receipt');
}
