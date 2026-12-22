import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const root = new Directory(Paths.cache, 'shared');
const KEEP_MS = 60 * 60 * 1000;

/** Android closes the share sheet before the receiving app has read the file, so files are
 * removed an hour later (at the next share or app start), never straight after sharing. */
export function clearOldShares() {
  if (!root.exists) return;
  for (const entry of root.list()) {
    if (!(Number(entry.name) > Date.now() - KEEP_MS)) entry.delete();
  }
}

/** Each share gets its own folder, so sharing again never overwrites a file still being read. */
export async function shareFile(name: string, mimeType: string, write: (file: File) => void | Promise<void>, dialogTitle?: string) {
  if (!await Sharing.isAvailableAsync()) throw new Error('Sharing is unavailable on this device.');
  try { clearOldShares(); } catch { /* Cleanup must never block sharing. */ }
  const folder = new Directory(root, String(Date.now()));
  folder.create({ intermediates: true });
  const file = new File(folder, name);
  await write(file);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle });
}
