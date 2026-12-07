import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File, Directory, Paths } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';

// Fiş / fatura belgesi (fotoğraf ya da PDF). Telefonda uygulamanın kalıcı klasörüne kopyalanır (galeriden silinse de kalır).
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

export type Doc = { uri: string; kind: 'image' | 'pdf'; name?: string };

const WEB_PDF_MAX = 1.5 * 1024 * 1024; // web test sitesinde tarayıcı hafızası sınırlı

function copyToReceipts(src: string, ext: string) {
  const dir = new Directory(Paths.document, 'receipts');
  if (!dir.exists) dir.create();
  const dest = new File(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`);
  return new File(src).copy(dest).then(() => dest.uri);
}

// Dosyalardan PDF seç (e-fatura, e-arşiv). Vazgeçilirse null.
export async function pickPdf(): Promise<Doc | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  if (Platform.OS === 'web') {
    if ((a.size ?? 0) > WEB_PDF_MAX) throw new Error('PDF çok büyük (test sitesinde en fazla 1,5 MB) / PDF too large for the test site (max 1.5 MB)');
    const b64 = a.base64 ?? '';
    const uri = b64.startsWith('data:') ? b64 : `data:application/pdf;base64,${b64}`;
    return { uri, kind: 'pdf', name: a.name };
  }
  return { uri: await copyToReceipts(a.uri, 'pdf'), kind: 'pdf', name: a.name };
}

// PDF'i aç: telefonda paylaş/önizleme menüsü, web'de yeni sekme
export async function openPdf(uri: string) {
  if (Platform.OS === 'web') {
    const w = globalThis as any;
    const bin = w.atob(uri.split(',')[1] ?? '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = w.URL.createObjectURL(new w.Blob([bytes], { type: 'application/pdf' }));
    w.open(url, '_blank');
    return;
  }
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
}

// Belge PDF mi? (telefonda dosya uzantısından, web'de veri başlığından anlaşılır)
export function isPdfDoc(uri?: string) {
  return !!uri && (uri.startsWith('data:application/pdf') || uri.toLowerCase().endsWith('.pdf'));
}
