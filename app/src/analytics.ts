import { Platform } from 'react-native';
import { loadFlags, setFlags } from './flags';

// Kullanım istatistiği (PostHog). İsimsiz cihaz kimliği ve yalnızca olay adları gider:
// 'app_opened', 'entry_added' (gelir mi gider mi), 'screen_viewed' (ekran adı).
// Tutar, kategori, etiket, banka adı, kişi adı GÖNDERİLMEZ. Anahtar boşsa hiçbir şey gönderilmez.
// Proje anahtarı herkese açık türdendir (yalnız olay göndermeye yarar). Derlemede EXPO_PUBLIC_POSTHOG_KEY ile değiştirilebilir.
// Bölge: PostHog adresi eu.posthog.com ise EU, us.posthog.com ise US.
const KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY || 'phc_qvBudS3H2MMxQq29vfzEHeGD5s4Tse7L767vgEbP9Ldy';
const HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://eu.i.posthog.com';

export const statsAvailable = KEY !== '';

// Kimlik tek söze bağlı: ilk açılışta aynı anda gelen olaylar (app_opened + screen_viewed) aynı kimliği bekler,
// yoksa ikisi de kayıtlı kimlik bulamayıp ayrı d-... üretiyordu (bir cihaz iki kişi sayılıyordu)
let idPromise: Promise<string> | null = null;
function deviceId() {
  if (!idPromise)
    idPromise = (async () => {
      const f = await loadFlags();
      if (f.deviceId) return f.deviceId;
      const id = 'd-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      await setFlags({ deviceId: id });
      return id;
    })();
  return idPromise;
}

export async function track(event: 'app_opened' | 'entry_added' | 'screen_viewed', props: Record<string, string> = {}) {
  if (!KEY) return;
  try {
    const f = await loadFlags();
    if (f.statsOff) return;
    await fetch(`${HOST}/i/v0/e/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: KEY,
        event,
        distinct_id: await deviceId(),
        properties: { ...props, platform: Platform.OS, $process_person_profile: false, $geoip_disable: true },
      }),
    });
  } catch {}
}
