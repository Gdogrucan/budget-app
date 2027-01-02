import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

// Arayüz bayrakları (rehber görüldü mü, uyarı kapatıldı mı...). Kullanıcı verisinden ayrı anahtarda durur;
// yedeğe girmez ve bütçe verisine hiç dokunmaz.
const KEY = 'budget-ui-flags-v1';
export type Flags = {
  onboarded?: boolean; // ilk kullanım rehberi bitti ya da atlandı
  a2hsDismissed?: boolean; // 'Ana Ekrana Ekle' uyarısı kapatıldı
  summarySeen?: string; // ay sonu özeti en son hangi ay için gösterildi (YYYY-MM)
  statsOff?: boolean; // kullanım istatistiği kapalı
  appLock?: boolean; // uygulama kilidi açık (Face ID / telefon şifresi)
  deviceId?: string; // isimsiz cihaz kimliği (istatistik)
  lastBackup?: number; // son yedek (paylaş ya da mail) zamanı
  backupSnooze?: number; // 'Sonra' denince uyarı bu zamana kadar gizli
};

let cache: Flags | null = null;
const subs = new Set<(f: Flags) => void>();

export async function loadFlags(): Promise<Flags> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    cache = raw ? JSON.parse(raw) : {};
  } catch {
    cache = {};
  }
  return cache!;
}

export async function setFlags(p: Partial<Flags>) {
  const cur = await loadFlags();
  cache = { ...cur, ...p };
  subs.forEach((f) => f(cache!));
  await AsyncStorage.setItem(KEY, JSON.stringify(cache)).catch(() => {});
}

// Bayrakları ekranda kullanmak için; yüklenene kadar null
export function useFlags(): Flags | null {
  const [f, setF] = useState<Flags | null>(cache);
  useEffect(() => {
    let live = true;
    loadFlags().then((x) => live && setF(x));
    subs.add(setF);
    return () => {
      live = false;
      subs.delete(setF);
    };
  }, []);
  return f;
}
