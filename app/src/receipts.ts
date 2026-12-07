import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File, Directory, Paths } from 'expo-file-system';

// Fiş / fatura fotoğrafı. Telefonda uygulamanın kalıcı klasörüne kopyalanır (galeriden silinse de kalır).
// Web test sitesinde dosya klasörü olmadığı için küçültülüp kaydın içine yazılır.

const WEB_MAX = 1000; // web'de en uzun kenar (piksel)

function shrinkOnWeb(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new (globalThis as any).Image();
    img.onload = () => {
      const k = Math.min(1, WEB_MAX / Math.max(img.width, img.height));
      const c = (globalThis as any).document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.6));
    };
    img.onerror = reject;
    img.src = src;
  });
}

// Galeriden seç. Vazgeçilirse null.
export async function pickReceipt(): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.6 });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  if (Platform.OS === 'web') return shrinkOnWeb(a.uri);
  const dir = new Directory(Paths.document, 'receipts');
  if (!dir.exists) dir.create();
  const ext = (a.fileName?.split('.').pop() || 'jpg').toLowerCase();
  const dest = new File(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`);
  await new File(a.uri).copy(dest);
  return dest.uri;
}

// Artık kullanılmayan fotoğrafı telefondan sil
export function deleteReceipt(uri?: string) {
  if (!uri || Platform.OS === 'web' || !uri.startsWith('file:')) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {}
}
