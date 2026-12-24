import { validateReceipt } from '../../../src/data/repositories/paymentReceipts';
import type { PaymentReceiptInput } from '../../../src/data/types';
import { pickFile } from './pick-file';
import { shareFile } from './share-file';

const TYPES: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' };

/** Lets the person choose a PDF or image. Resolves to null when they cancel. */
export async function pickReceipt(): Promise<PaymentReceiptInput | null> {
  const picked = await pickFile(['application/pdf', 'image/*']);
  if (!picked) return null;
  const known = picked.mimeType === 'application/pdf' || picked.mimeType?.startsWith('image/');
  const mime_type = known ? picked.mimeType! : TYPES[picked.name.split('.').pop()?.toLowerCase() ?? ''] ?? '';
  validateReceipt({ mime_type, size: picked.size });
  return { file_name: picked.name, mime_type, size: picked.size, data: await picked.file.base64() };
}

export function openReceipt(receipt: { file_name: string; mime_type: string }, data: string) {
  const name = receipt.file_name.replace(/[/\\:*?"<>|]+/g, '_');
  return shareFile(name, receipt.mime_type, file => { file.create(); file.write(data, { encoding: 'base64' }); }, 'Open Receipt');
}
