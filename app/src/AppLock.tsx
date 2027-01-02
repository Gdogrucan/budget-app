import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { AppState, Image, Keyboard, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SplashScreen from 'expo-splash-screen';
import { useTranslation } from 'react-i18next';
import { useFlags } from './flags';

// Uygulama kilidi (isteğe bağlı, Ayarlar): açılışta Face ID / Touch ID, olmazsa telefonun şifresi sorulur.
// Uygulamaya özel şifre yok: unutulursa kayıtlara bir daha ulaşılamazdı.
// Yalnız iPhone: perde, açık pencerelerin de üstüne çıkmak için FullWindowOverlay kullanır (Android'de karşılığı yok).
export const LOCK_ON = Platform.OS === 'ios';

// Banka uygulamasına bakıp dönerken her seferinde sorulmasın
export const GRACE_MS = 60_000;

export type AuthResult = 'ok' | 'fail' | 'noPasscode';

export async function authenticate(tr: boolean): Promise<AuthResult> {
  try {
    // Telefonda şifre yoksa sorulacak bir şey de yok
    if ((await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) return 'noPasscode';
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: tr ? 'FamBudget kilidini aç' : 'Unlock FamBudget',
      cancelLabel: tr ? 'Vazgeç' : 'Cancel',
    });
    return r.success ? 'ok' : 'fail';
  } catch {
    return 'fail';
  }
}

// Kilitliyken bağlantıyla (fambudget://...) form açılmasın: sonradan açılan pencere perdenin üstüne çıkar
let locked = false;
const subs = new Set<() => void>();
function publish(v: boolean) {
  locked = v;
  subs.forEach((f) => f());
}
export function useLocked() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => locked, () => false);
}

export function AppLock({ children }: { children: ReactNode }) {
  return LOCK_ON ? <Gate>{children}</Gate> : children;
}

function Gate({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const tr = i18n.language.startsWith('tr');
  const flags = useFlags();
  const on = flags ? !!flags.appLock : null; // null: ayar henüz okunmadı
  const [open, setOpen] = useState(false); // bu oturumda kilit açık mı
  const [started, setStarted] = useState(false); // içerik bir kez açıldı mı; sonraki kilitlerde yarım kalan form kaybolmaz
  const [away, setAway] = useState(false); // uygulama değiştiricide rakamlar görünmesin
  const leftAt = useRef<number | null>(null);
  const asking = useRef(false);
  const asked = useRef(false);

  const unlock = () => {
    setOpen(true);
    setStarted(true);
    publish(false);
  };
  const ask = async () => {
    if (asking.current) return;
    asking.current = true;
    asked.current = true;
    const r = await authenticate(tr);
    asking.current = false;
    // Telefonun şifresi sonradan kaldırıldıysa kayıtlara ulaşılamaz hale gelmesin
    if (r !== 'fail') unlock();
  };

  // Açılış: kilit kapalıysa hemen geç, açıksa sor
  useEffect(() => {
    if (on === null || started) return;
    if (!on) return unlock();
    publish(true);
    SplashScreen.hideAsync().catch(() => {});
    if (AppState.currentState === 'active') void ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, started]);

  // Kilit kapalıyken de dinlenir; yoksa Ayarlar'dan açıldığı anda perde takılı kalabilir
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') {
        if (leftAt.current === null) leftAt.current = Date.now();
        setAway(true);
        return;
      }
      if (st !== 'active') {
        setAway(true);
        return;
      }
      setAway(false);
      const left = leftAt.current;
      leftAt.current = null;
      if (!on) return;
      let need = !open;
      if (open && left !== null) {
        const gone = Date.now() - left;
        // Saat geri alınmışsa da kilitle
        if (gone >= GRACE_MS || gone < 0) {
          need = true;
          Keyboard.dismiss();
          setOpen(false);
          publish(true);
        }
      }
      // Face ID penceresi de uygulamayı bir an pasif yapar; vazgeçince döngüye girmesin diye
      // yalnız dışarıdan dönüşte ya da henüz hiç sorulmadıysa kendiliğinden sor (sonrası düğmeyle)
      if (need && (left !== null || !asked.current)) void ask();
    });
    return () => sub.remove();
  });

  const covered = !!on && (!open || away); // ayar okunurken açılış görseli ekranda kalır
  return (
    <>
      {started ? children : null}
      {covered ? (
        <FullWindowOverlay>
          <View style={s.cover}>
            <Image source={require('../assets/images/splash-icon.png')} style={s.logo} />
            {!open ? (
              <TouchableOpacity style={s.btn} accessibilityRole="button" onPress={() => void ask()}>
                <Text style={s.btnText}>{tr ? 'Kilidi aç' : 'Unlock'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </FullWindowOverlay>
      ) : null}
    </>
  );
}

const s = StyleSheet.create({
  cover: { flex: 1, backgroundColor: '#0B1F4B', alignItems: 'center', justifyContent: 'center' },
  logo: { width: 160, height: 160, resizeMode: 'contain' },
  btn: { position: 'absolute', bottom: 90, backgroundColor: 'white', borderRadius: 24, paddingVertical: 14, paddingHorizontal: 36 },
  btnText: { color: '#0B1F4B', fontSize: 17, fontWeight: '700' },
});
