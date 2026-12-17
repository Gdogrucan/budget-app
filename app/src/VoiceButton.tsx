import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, Text, TextInput, TouchableOpacity, View, StyleSheet } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { parseVoice } from './voice';
import type { VoiceResult } from './voice';
import type { Card } from './store';

// Sesli giriş: ekranın altında, ortada, yarı saydam büyük yuvarlak mikrofon düğmesi.
// Mağaza uygulamasında telefonun cihaz içi konuşma tanıması kullanılır; ses telefondan çıkmaz (requiresOnDeviceRecognition).
// Web'de (iPhone Safari'nin kendi tanıması çalışmadığı için) yazı kutusu klavyesi açık gelir; klavyedeki mikrofonla söylenir.
// Sonuç doğrudan kaydedilmez: dolu form açılır, kullanıcı Kaydet'e basar.
const WEB = Platform.OS === 'web';
export const VOICE_ON = true;

// Radyocu (stüdyo) mikrofonu simgesi
function MicIcon({ size = 34, color = '#fff' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={8} y={2} width={8} height={13} rx={4} fill={color} />
      <Path d="M9 6h2M9 9h2M13 6h2M13 9h2" stroke="#2c3e70" strokeWidth={0.8} strokeLinecap="round" />
      <Path d="M5 11a7 7 0 0 0 14 0" stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" />
      <Path d="M12 18v3M8.5 21.5h7" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

// Ses dalgası: dinlerken çubuklar yukarı aşağı oynar
function Wave({ active }: { active: boolean }) {
  const bars = useRef([...Array(9)].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    if (!active) {
      bars.forEach((b) => b.setValue(0.3));
      return;
    }
    const loops = bars.map((b, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(b, { toValue: 0.4 + ((i * 37) % 60) / 100, duration: 260 + ((i * 53) % 200), easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
          Animated.timing(b, { toValue: 0.15 + ((i * 17) % 20) / 100, duration: 240 + ((i * 29) % 180), easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [active, bars]);
  return (
    <View style={s.wave}>
      {bars.map((b, i) => (
        <Animated.View key={i} style={[s.bar, { height: b.interpolate({ inputRange: [0, 1], outputRange: [4, 56] }) }]} />
      ))}
    </View>
  );
}

export function VoiceButton({ lang, cards, onResult, startKey = 0 }: { lang: 'tr' | 'en'; cards: Card[]; onResult: (r: VoiceResult, text: string) => void; startKey?: number }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState('');
  const [listening, setListening] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const last = useRef('');
  const done = useRef(false);
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);

  function finish(t: string) {
    if (done.current || !t.trim()) return;
    done.current = true;
    const r = parseVoice(t, cards);
    if (r.amount) {
      setOpen(false);
      setListening(false);
      inputRef.current?.blur();
      onResult(r, t);
    } else {
      done.current = false;
      setErr(L('Tutarı anlayamadım. Örnek: "Markette 450 lira harcadım"', 'I didn\'t catch an amount. Try: "Spent 450 on groceries"'));
    }
  }

  // Mağaza uygulaması: cihaz içi tanıma olayları
  useSpeechRecognitionEvent('result', (e) => {
    if (WEB) return;
    const t = e.results[0]?.transcript ?? '';
    setText(t);
    last.current = t;
    if (e.isFinal) finish(t);
  });
  useSpeechRecognitionEvent('end', () => {
    if (WEB) return;
    setListening(false);
    finish(last.current);
  });
  useSpeechRecognitionEvent('error', (e) => {
    if (WEB) return;
    setListening(false);
    if (e.error === 'aborted') return;
    setErr(
      e.error === 'no-speech' || e.error === 'speech-timeout'
        ? L('Ses gelmedi, tekrar dene.', 'No speech heard, try again.')
        : e.error === 'language-not-supported'
          ? L('Telefonda Türkçe çevrimdışı konuşma paketi yüklü değil. Telefon ayarlarında konuşma tanıma bölümünden indirebilirsin.', 'The offline speech pack for this language is not installed on the phone.')
          : L('Ses tanınamadı, tekrar dene.', 'Could not recognise speech, try again.'),
    );
  });

  // Widget'taki 'Sesle' kısayolu: açılınca dinlemeye başla
  useEffect(() => {
    if (startKey > 0) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startKey]);

  async function start() {
    setErr('');
    setText('');
    setTyped('');
    last.current = '';
    done.current = false;
    setOpen(true);
    if (WEB) {
      // Klavye ancak dokunuşun içinde açılır: yazı kutusu hep yerinde durur, burada hemen odaklanır
      inputRef.current?.focus();
      return;
    }
    if (!ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) {
      setErr(L('Bu telefon cihaz içi konuşma tanımayı desteklemiyor. Gizlilik için sesin dışarı gönderilmiyor; kaydı elle girebilirsin.', 'This phone has no on-device speech recognition. For privacy your voice is never sent out; please type the entry.'));
      return;
    }
    const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!p.granted) {
      setErr(L('Mikrofon izni verilmedi. Telefon ayarlarından FamBudget için mikrofona izin ver.', 'Microphone permission denied. Allow it in phone settings.'));
      return;
    }
    setListening(true);
    ExpoSpeechRecognitionModule.start({
      lang: lang === 'tr' ? 'tr-TR' : 'en-US',
      interimResults: true,
      continuous: false,
      requiresOnDeviceRecognition: true,
      addsPunctuation: false,
      contextualStrings: ['market', 'benzin', 'maaş', 'lira', 'bin', ...cards.map((c) => c.bank).filter(Boolean)],
    });
  }

  function stop() {
    done.current = true; // kapatınca duyulan yarım cümleyle form açılmasın
    if (!WEB) ExpoSpeechRecognitionModule.abort();
    inputRef.current?.blur();
    setListening(false);
    setOpen(false);
  }

  const panel = (
    <View style={s.box}>
      <Text style={s.title}>{WEB ? L('Söyle ya da yaz', 'Say or type it') : listening ? L('Dinliyorum…', 'Listening…') : L('Sesle ekle', 'Add by voice')}</Text>
      <Wave active={WEB ? !!typed : listening} />
      <Text style={s.hint}>
        {WEB
          ? L('Klavyedeki 🎤 ile söyle, sonra Tamam. Örnek: "Markette 450 lira harcadım"', 'Use the keyboard 🎤, then OK. e.g. "Spent 450 on groceries"')
          : L('Örnek: "Markette 450 lira harcadım", "Dün benzine 1.200 verdim", "Maaş 85 bin geldi"', 'e.g. "Spent 450 on groceries", "Salary 85,000 arrived"')}
      </Text>
      {WEB ? (
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
          <TextInput
            ref={inputRef}
            style={s.input}
            value={typed}
            onChangeText={(v) => {
              setTyped(v);
              setErr('');
            }}
            placeholder={L('Markette 450 lira harcadım', 'Spent 450 on groceries')}
            onSubmitEditing={() => finish(typed)}
            returnKeyType="done"
          />
          <TouchableOpacity style={s.btn} onPress={() => finish(typed)}>
            <Text style={s.btnText}>{L('Tamam', 'OK')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {text ? <Text style={s.text}>“{text}”</Text> : null}
      {err ? <Text style={s.err}>{err}</Text> : null}
      <View style={s.row}>
        {!WEB && !listening && err ? (
          <TouchableOpacity style={s.btn} onPress={start}>
            <Text style={s.btnText}>{L('Tekrar dene', 'Try again')}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={[s.btn, s.btnGrey]} onPress={stop}>
          <Text style={[s.btnText, { color: '#333' }]}>{L('Kapat', 'Close')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  if (!VOICE_ON) return null;
  return (
    <>
      <View style={s.fabWrap} pointerEvents="box-none">
        <TouchableOpacity style={s.fab} onPress={start} activeOpacity={0.8} accessibilityLabel={L('Sesle ekle', 'Add by voice')}>
          <MicIcon />
        </TouchableOpacity>
      </View>
      {WEB ? (
        // Web: pencere hep yerinde (gizliyken görünmez), böylece dokunuş anında kutuya odaklanılabilir
        <View style={[s.back, s.webLayer, !open && s.hidden]} pointerEvents={open ? 'auto' : 'none'}>
          {panel}
        </View>
      ) : (
        <Modal visible={open} transparent animationType="fade" onRequestClose={stop}>
          <View style={s.back}>{panel}</View>
        </Modal>
      )}
    </>
  );
}

const s = StyleSheet.create({
  fabWrap: { position: 'absolute', left: 0, right: 0, bottom: 14, alignItems: 'center' },
  fab: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(44,62,112,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 },
  webLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50 },
  hidden: { opacity: 0, top: -10000, bottom: 10000 },
  box: { backgroundColor: '#fff', borderRadius: 16, padding: 18 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 4, textAlign: 'center' },
  wave: { height: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginVertical: 6 },
  bar: { width: 6, borderRadius: 3, backgroundColor: '#2c3e70' },
  hint: { fontSize: 13, color: '#666', marginBottom: 10, textAlign: 'center' },
  text: { fontSize: 16, marginBottom: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 16 },
  err: { fontSize: 14, color: '#c0392b', marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
  btn: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#2c3e70' },
  btnGrey: { backgroundColor: '#eee' },
  btnText: { color: '#fff', fontWeight: '600' },
});
