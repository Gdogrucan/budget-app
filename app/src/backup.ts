import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { File as FsFile, Paths } from 'expo-file-system';
import { setFlags } from './flags';
import type { Data } from './store';

// Yedek: bütün kayıtlar tek JSON dosyasında. Fotoğraf ve PDF belgeleri telefonda kalır, yedeğe girmez.
export function backupName() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `aile-butcem-yedek-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

function backupJson(data: Data) {
  return JSON.stringify({ app: 'aile-butcem', v: 1, at: new Date().toISOString(), ...data }, null, 1);
}

export async function exportBackup(data: Data) {
  await shareFile(backupName(), backupJson(data), 'application/json', 'Yedek');
  await setFlags({ lastBackup: Date.now() });
}

// Son yedekten bu yana 30 gün geçtiyse (ya da hiç alınmadıysa ve en az 7 gündür kullanılıyorsa) uyarı gösterilir
export function backupDue(lastBackup: number | undefined, firstUse: number | undefined, now = Date.now()) {
  const DAY = 86400000;
  if (lastBackup) return now - lastBackup > 30 * DAY;
  return !!firstUse && now - firstUse > 7 * DAY;
}

// Dosyayı telefonun paylaş menüsüyle gönderir (Mail, WhatsApp, iCloud Drive, Drive...).
// Web'de telefondaysa ve tarayıcı dosya paylaşabiliyorsa paylaş menüsü açılır; bilgisayarda dosya doğrudan indirilir.
export async function shareFile(name: string, text: string, mime: string, title: string) {
  if (Platform.OS === 'web') {
    const blob = new Blob([text], { type: mime });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (mobile) try {
      const file = new File([blob], name, { type: mime });
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], title });
        return;
      }
    } catch (e) {
      // Kullanıcı paylaşımı kapattıysa indirme de yapılmaz
      if (e instanceof Error && e.name === 'AbortError') return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  const f = new FsFile(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  f.write(text);
  await Sharing.shareAsync(f.uri, { mimeType: mime, dialogTitle: title });
}

// Seçilen dosyanın içeriği; vazgeçilirse null
export async function pickBackup(): Promise<unknown | null> {
  // Web'de sadece .json kabul edilir; böylece iPhone Safari fotoğraf/kamera seçeneklerini göstermez
  const type = Platform.OS === 'web' ? ['.json', 'application/json'] : ['application/json', 'text/plain', '*/*'];
  const r = await DocumentPicker.getDocumentAsync({ type, copyToCacheDirectory: true });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  const text = Platform.OS === 'web' && a.file ? await a.file.text() : await new FsFile(a.uri).text();
  return JSON.parse(text);
}
