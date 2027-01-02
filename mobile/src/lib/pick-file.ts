import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

function readBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(blob);
  });
}

/** Lets the person choose a file. Resolves to null when they cancel.
 * Android gives the app read access to the chosen file itself. The picker's copy is not used there,
 * because Expo Go puts it in a folder the app may not read ("Missing 'READ' permission").
 * On Android this is the person's own file: never move, change or delete it. */
export async function pickFile(type: string | string[] = '*/*') {
  const result = await DocumentPicker.getDocumentAsync({ type, copyToCacheDirectory: Platform.OS !== 'android', base64: false });
  if (result.canceled) return null;
  const { uri, name, mimeType, size, file: browserFile } = result.assets[0];
  if (Platform.OS === 'web' && browserFile) {
    URL.revokeObjectURL(uri);
    return { name, mimeType, size: browserFile.size, file: { base64: () => readBase64(browserFile), text: () => browserFile.text() } };
  }
  const file = new File(uri);
  return { name, mimeType, size: size ?? file.size, file };
}
