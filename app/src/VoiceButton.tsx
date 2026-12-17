import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Text, TextInput, TouchableOpacity, View, StyleSheet } from 'react-native';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { parseVoice } from './voice';
import type { VoiceResult } from './voice';
import type { Card } from './store';

// Sesli giriş düğmesi. Mağaza uygulamasında telefonun cihaz içi konuşma tanıması kullanılır; ses telefondan çıkmaz
// (requiresOnDeviceRecognition). Web'de (test için) tarayıcının konuşma tanıması kullanılır: ses tarayıcının
// sağlayıcısına (Safari'de Apple, Chrome'da Google) gider; ekranda bu yazar.
// Sonuç doğrudan kaydedilmez: dolu form açılır, kullanıcı Kaydet'e basar.
const WEB = Platform.OS === 'web';
export const VOICE_ON = !WEB || (typeof globalThis !== 'undefined' && !!((globalThis as any).webkitSpeechRecognition || (globalThis as any).SpeechRecognition));

export function VoiceButton({ lang, cards, onResult, startKey = 0 }: { lang: 'tr' | 'en'; cards: Card[]; onResult: (r: VoiceResult, text: string) => void; startKey?: number }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [listening, setListening] = useState(false);
  const [typed, setTyped] = useState(''); // web: klavyenin dikte düğmesiyle yazılan cümle
  const [heard, setHeard] = useState(''); // web: ses gelip gelmediğini göstermek için ara durum
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);

  const last = useRef(''); // son duyulan cümle; tarayıcı 'final' göndermeden biterse onunla
  const done = useRef(false);
  function finish(t: string) {
    if (done.current || !t.trim()) return;
    done.current = true;
    // Web: tanıyıcı açık kalırsa Safari bir sonraki dinlemeyi başlatmıyor
    if (WEB) {
      const r = webRec.current;
      webRec.current = null;
      try {
        r?.abort?.();
      } catch {}
    }
    {
      const r = parseVoice(t, cards);
      if (r.amount) {
        setOpen(false);
        onResult(r, t);
      } else setErr(L('Tutarı duyamadım. Örnek: "Markette 450 lira harcadım"', 'I didn\'t catch an amount. Try: "Spent 450 at the grocery"'));
    }
  }
  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results[0]?.transcript ?? '';
    setText(t);
    last.current = t;
    if (e.isFinal) finish(t);
  });
  useSpeechRecognitionEvent('end', () => {
    setListening(false);
    finish(last.current);
  });
  useSpeechRecognitionEvent('error', (e) => {
    setListening(false);
    if (e.error === 'aborted') return;
    setErr(
      e.error === 'no-speech' || e.error === 'speech-timeout'
        ? L('Ses gelmedi, tekrar dene.', 'No speech heard, try again.')
        : e.error === 'language-not-supported'
          ? L('Telefonda Türkçe cihaz içi konuşma paketi yüklü değil. Ayarlar > Google > Ses > Çevrimdışı konuşma tanıma bölümünden indirebilirsin.', 'The offline speech pack for this language is not installed on the phone.')
          : L('Ses tanınamadı, tekrar dene.', 'Could not recognise speech, try again.'),
    );
  });

  // Widget'taki 'Sesle' kısayolu: açılınca dinlemeye başla
  useEffect(() => {
    if (startKey > 0 && VOICE_ON) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startKey]);

  // Web: tarayıcının SpeechRecognition'ı doğrudan, dokunuşun içinde (Safari await sonrası başlatmaya izin vermiyor)
  const webRec = useRef<any>(null);
  function webStart() {
    const W = globalThis as any;
    const Cls = W.webkitSpeechRecognition ?? W.SpeechRecognition;
    if (!Cls) {
      setErr(L('Bu tarayıcı konuşma tanımayı desteklemiyor.', 'This browser does not support speech recognition.'));
      return;
    }
    // Önceki dinleme hâlâ açıksa kapat (yoksa ikinci basışta başlamıyor)
    try {
      webRec.current?.abort?.();
    } catch {}
    const rec = new Cls();
    webRec.current = rec;
    rec.lang = lang === 'tr' ? 'tr-TR' : 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e: any) => {
      if (webRec.current !== rec && !(webRec.current === null && done.current)) return;
      let t = '';
      let fin = false;
      for (let i = 0; i < e.results.length; i++) {
        t += e.results[i][0]?.transcript ?? '';
        if (e.results[i].isFinal) fin = true;
      }
      setText(t);
      last.current = t;
      if (fin) finish(t);
    };
    rec.onerror = (e: any) => {
      if (webRec.current !== rec && !(webRec.current === null && done.current)) return;
      setListening(false);
      if (e.error === 'aborted') return;
      setErr(
        e.error === 'not-allowed' || e.error === 'service-not-allowed'
          ? L('Mikrofon ya da konuşma tanıma izni verilmedi. iPhone: Ayarlar > Safari > Mikrofon ve Ayarlar > Gizlilik > Konuşma Tanıma.', 'Microphone or speech permission denied.')
          : e.error === 'no-speech'
            ? L('Ses gelmedi, tekrar dene.', 'No speech heard, try again.')
            : L(`Ses tanınamadı (${e.error}), tekrar dene.`, `Speech error (${e.error}), try again.`),
      );
    };
    rec.onaudiostart = () => setHeard(L('Mikrofon açık', 'Mic on'));
    rec.onspeechstart = () => setHeard(L('Ses alınıyor…', 'Hearing you…'));
    rec.onspeechend = () => {
      setHeard(L('İşleniyor…', 'Processing…'));
      // iOS Safari bazen sonucu durdurulmadan vermiyor
      try {
        rec.stop();
      } catch {}
    };
    rec.onend = () => {
      if (webRec.current !== rec && !(webRec.current === null && done.current)) return;
      setListening(false);
      if (!last.current.trim() && !done.current)
        setErr((p) => p || L('Hiçbir şey duyulmadı. iPhone\'da Ayarlar > Genel > Klavye > "Dikte" açık olmalı; açıksa tekrar dene.', 'Nothing was heard. On iPhone, Settings > General > Keyboard > Dictation must be on.'));
      finish(last.current);
    };
    try {
      rec.start();
      setListening(true);
    } catch (e) {
      setErr(L('Dinleme başlatılamadı, tekrar dene.', 'Could not start listening.'));
    }
  }

  async function start() {
    setErr('');
    setText('');
    last.current = '';
    done.current = false;
    setOpen(true);
    setHeard('');
    setTyped('');
    if (WEB) {
      webStart();
      return;
    }
    if (!WEB && !ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) {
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
      requiresOnDeviceRecognition: !WEB,
      addsPunctuation: false,
      contextualStrings: ['market', 'benzin', 'maaş', 'lira', 'bin', ...cards.map((c) => c.bank).filter(Boolean)],
    });
  }

  // Web: 'Bitti' dinlemeyi durdurur; tarayıcı o ana kadar duyduğunu verir, form açılır
  function webDone() {
    if (last.current.trim()) {
      finish(last.current);
      webRec.current?.abort?.();
      return;
    }
    setHeard(L('İşleniyor…', 'Processing…'));
    try {
      webRec.current?.stop?.();
    } catch {}
  }

  function stop() {
    done.current = true; // kapatınca duyulan yarım cümleyle form açılmasın
    if (WEB) webRec.current?.abort?.();
    else ExpoSpeechRecognitionModule.abort();
    setListening(false);
    setOpen(false);
  }

  if (!VOICE_ON) return null;
  return (
    <>
      <TouchableOpacity style={s.mic} onPress={start} accessibilityLabel={L('Sesle ekle', 'Add by voice')}>
        <Text style={s.micText}>🎤</Text>
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={stop}>
        <View style={s.back}>
          <View style={s.box}>
            <Text style={s.title}>{listening ? L('Dinliyorum…', 'Listening…') : L('Sesle ekle', 'Add by voice')}</Text>
            <Text style={s.hint}>{L('Örnek: "Markette 450 lira harcadım", "Dün benzine 1.200 verdim", "Maaş 85 bin geldi"', 'e.g. "Spent 450 on groceries", "Salary 85,000 arrived"')}</Text>
            {WEB ? <Text style={s.hint}>{L('Web sürümü: ses tanımayı tarayıcın yapar, ses tarayıcının sağlayıcısına (iPhone\'da Apple) gider. Mağaza uygulamasında telefonun içinde yapılır.', 'Web version: your browser does the recognition and sends audio to its provider. In the app it stays on the phone.')}</Text> : null}
            {WEB && listening && heard && !text ? <Text style={s.hint}>{heard}</Text> : null}
            {WEB ? (
              <>
                <Text style={s.hint}>{L('Olmazsa: aşağıdaki kutuya dokun, klavyedeki 🎤 ile söyle, sonra Tamam.', 'If it fails: tap the box, use the keyboard 🎤, then OK.')}</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                  <TextInput style={s.input} value={typed} onChangeText={setTyped} placeholder={L('Markette 450 lira harcadım', 'Spent 450 on groceries')} onSubmitEditing={() => { done.current = false; finish(typed); }} returnKeyType="done" />
                  <TouchableOpacity style={s.btn} onPress={() => { done.current = false; webRec.current?.abort?.(); finish(typed); }}>
                    <Text style={s.btnText}>{L('Tamam', 'OK')}</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
            {text ? <Text style={s.text}>“{text}”</Text> : null}
            {err ? <Text style={s.err}>{err}</Text> : null}
            <View style={s.row}>
              {!listening && err ? (
                <TouchableOpacity style={s.btn} onPress={start}>
                  <Text style={s.btnText}>{L('Tekrar dene', 'Try again')}</Text>
                </TouchableOpacity>
              ) : null}
              {WEB && listening ? (
                <TouchableOpacity style={s.btn} onPress={webDone}>
                  <Text style={s.btnText}>{L('Bitti', 'Done')}</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={[s.btn, s.btnGrey]} onPress={stop}>
                <Text style={[s.btnText, { color: '#333' }]}>{L('Kapat', 'Close')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  mic: { width: 48, borderRadius: 10, backgroundColor: '#2c3e70', alignItems: 'center', justifyContent: 'center' },
  micText: { fontSize: 20 },
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 },
  box: { backgroundColor: '#fff', borderRadius: 14, padding: 18 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  hint: { fontSize: 13, color: '#666', marginBottom: 10 },
  text: { fontSize: 16, marginBottom: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 16 },
  err: { fontSize: 14, color: '#c0392b', marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
  btn: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#2c3e70' },
  btnGrey: { backgroundColor: '#eee' },
  btnText: { color: '#fff', fontWeight: '600' },
});
