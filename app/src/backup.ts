import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import type { Data } from './store';

// Yedek: bütün kayıtlar tek JSON dosyasında. Fotoğraf ve PDF belgeleri telefonda kalır, yedeğe girmez.
export function backupName() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `aile-butcem-yedek-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

export async function exportBackup(data: Data) {
  const json = JSON.stringify({ app: 'aile-butcem', v: 1, at: new Date().toISOString(), ...data }, null, 1);
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = backupName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  const f = new File(Paths.cache, backupName());
  if (f.exists) f.delete();
  f.create();
  f.write(json);
  await Sharing.shareAsync(f.uri, { mimeType: 'application/json', dialogTitle: 'Yedek' });
}

// Seçilen dosyanın içeriği; vazgeçilirse null
export async function pickBackup(): Promise<unknown | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  const text = Platform.OS === 'web' && a.file ? await a.file.text() : await new File(a.uri).text();
  return JSON.parse(text);
}
