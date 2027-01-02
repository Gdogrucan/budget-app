import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Linking, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore, monthItems, today, showDate } from '../store';
import { PlanForm, computeSuggestion, amtOf } from '../Suggest';
import type { PlanCfg } from '../Suggest';
import { catLabel, PLAN_CATS } from '../categories';
import { exportBackup, pickBackup, shareFile } from '../backup';
import { exportExcel } from '../excel';
import { statsAvailable } from '../analytics';
import { setFlags, useFlags } from '../flags';
import { LOCK_ON, authenticate } from '../AppLock';
import { confirmAction, notify } from '../confirm';
import { privacyUrl, supportUrl } from '../links';

// iOS: kayıtlar iCloud yedeğine girer (app.json RCTAsyncStorageExcludeFromBackup: false)
const IOS = Platform.OS === 'ios';

const LANGS = [
  { code: 'en', name: 'English' },
  { code: 'tr', name: 'Türkçe' },
];
const CURRENCIES = ['TRY', 'USD', 'EUR', 'GBP', 'PHP'];

export default function Settings() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const { data, unread, bak, restoreBak, clearUnread, setLang, setCurrency, setMe, setPlanCfg, setAutoPlan, setSuggestOn, replaceAll } = useStore();
  const [bmsg, setBmsg] = useState('');
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  // Karşılıkları göstermek için bu ayın dağıtılacak parası
  const base = computeSuggestion(monthItems(data, today().slice(0, 7)), data.plan, amtOf(data)).base;
  const [saved, setSaved] = useState(false);
  const [planOpen, setPlanOpen] = useState(true); // dağılım formu açık gelir (Kaydet/Vazgeç görünsün); Kaydet'e basınca kapanır, ekran Ayarlar'da kalır
  const pending = useRef<PlanCfg | null>(null);
  // Dağılımda kaydedilmemiş değişiklik varken başka sekmeye geçilirse sorulur
  useFocusEffect(
    useCallback(() => {
      setPlanOpen(true);
      return () => {
        const c = pending.current;
        if (!c) return;
        pending.current = null;
        setPlanOpen(false);
        confirmAction({
          title: lang === 'tr' ? 'Dağılımdaki değişiklik kaydedilsin mi?' : 'Save your changes to the split?',
          message: lang === 'tr' ? 'Ayarlar\'da harcama dağılımını değiştirdin ama kaydetmedin.' : 'You changed the spending split but did not save.',
          yes: lang === 'tr' ? 'Kaydet' : 'Save',
          no: lang === 'tr' ? 'Vazgeç' : 'Discard',
          onYes: () => setPlanCfg(c),
        });
      };
    }, [lang, setPlanCfg])
  );
  const flags = useFlags();
  const [okShown, setOkShown] = useState(false);
  const okTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ok = () => {
    setOkShown(true);
    if (okTimer.current) clearTimeout(okTimer.current);
    okTimer.current = setTimeout(() => setOkShown(false), 1500);
  };
  // Açarken de kapatırken de kimlik sorulur: çalışmayan bir kilit açılmasın, başkası da kapatamasın
  const setLock = async (on: boolean) => {
    if (!!flags?.appLock === on) return;
    const r = await authenticate(lang === 'tr');
    if (r === 'fail') return;
    if (r === 'noPasscode' && on) {
      notify(L('Telefonunda şifre yok', 'No passcode on this phone'), L('Önce iPhone Ayarlar\'dan bir şifre ya da Face ID kur, sonra kilidi aç.', 'Set a passcode or Face ID in iPhone Settings first.'));
      return;
    }
    await setFlags({ appLock: on });
    ok();
  };
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f4f6fb' }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={s.h1}>{t('settings.title')}</Text>
        <Text style={[s.dataNote, { marginBottom: 10 }]}>
          {lang === 'tr'
            ? `🔒 Kayıtların ve belgelerin bu telefonda tutulur, bize ya da başka bir sunucuya gönderilmez.${IOS ? ' iCloud Yedekleme açıksa telefonunun yedeğine de girer.' : ''} Ara sıra yedek al; telefon değişirse ya da kaybolursa onunla geri yüklersin.`
            : `🔒 Your records and documents are stored on this phone and never sent to us or any other server.${IOS ? ' If iCloud Backup is on, they are included in your phone\'s backup.' : ''} Back up now and then.`}
        </Text>

        {/* Yedek: veriler sadece telefonda; telefon değişince ya da kaybolunca bu dosyayla geri gelir */}
        <View style={s.row}>
          <TouchableOpacity
            style={[s.chip, { flex: 1, alignItems: 'center' }]}
            onPress={() => exportBackup(data).then(() => setBmsg(L('Yedek dosyası hazırlandı ✓', 'Backup file ready ✓'))).catch(() => setBmsg(L('Yedek alınamadı', 'Backup failed')))}
          >
            <Text style={s.chipText}>⬆ {L('Yedek al', 'Back up')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.chip, { flex: 1, alignItems: 'center' }]}
            onPress={() =>
              exportBackup(data)
                .then(() => setBmsg(L('Yedek dosyası hazırlandı ✓', 'Backup file ready ✓')))
                .catch(() => setBmsg(L('Yedek alınamadı', 'Backup failed')))
            }
          >
            <Text style={s.chipText}>📤 {L('Yedeği paylaş', 'Share backup')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.chip, { flex: 1, alignItems: 'center' }]}
            onPress={async () => {
              setBmsg('');
              try {
                const raw = await pickBackup();
                if (raw === null) return;
                confirmAction({
                  title: L('Yedek yüklensin mi?', 'Load this backup?'),
                  message: L('Bu telefondaki bütün kayıtların yerine yedekteki kayıtlar gelir. Önce mevcut verinin yedeğini almak istersen Vazgeç de.', 'All records on this device are replaced by the backup.'),
                  yes: L('Yükle', 'Load'),
                  no: L('Vazgeç', 'Cancel'),
                  onYes: () => {
                    try {
                      replaceAll(raw);
                      setBmsg(L('Yedek yüklendi ✓', 'Backup loaded ✓'));
                    } catch {
                      setBmsg(L('Bu dosya bir yedek değil', 'Not a backup file'));
                    }
                  },
                });
              } catch {
                setBmsg(L('Dosya okunamadı', 'Could not read the file'));
              }
            }}
          >
            <Text style={s.chipText}>⬇ {L('Yedeği yükle', 'Load backup')}</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          style={[s.chip, { alignItems: 'center', marginTop: 8 }]}
          onPress={() => exportExcel(data, lang).then(() => setBmsg(L('Excel dosyası hazırlandı ✓', 'Excel file ready ✓'))).catch(() => setBmsg(L('Excel çıktısı alınamadı', 'Export failed')))}
        >
          <Text style={s.chipText}>📊 {L('Excel çıktısı al', 'Export to Excel')}</Text>
        </TouchableOpacity>
        {bmsg ? <Text style={s.saved}>{bmsg}</Text> : null}

        {/* Veri güvencesi: okunamayan veri ve önceki açılıştaki veri */}
        {unread ? (
          <View style={s.warnBox}>
            <Text style={s.warnTitle}>{L('Kayıtlı verin açılışta okunamadı', 'Your saved data could not be read')}</Text>
            <Text style={s.hint2}>{L('Silinmedi, ayrı saklandı. Dosyaya alıp sakla ve düzeltilmesi için geliştiriciye gönder.', 'Nothing was deleted. Export it and send it to the developer to repair it.')}</Text>
            <View style={[s.row, { marginTop: 8 }]}>
              <TouchableOpacity style={[s.chip, { flex: 1, alignItems: 'center' }]} onPress={() => shareFile(`okunamayan-veri-${today()}.json`, unread, 'application/json', 'Veri').catch(() => {})}>
                <Text style={s.chipText}>⬆ {L('Dosyaya al', 'Export')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.chip, { flex: 1, alignItems: 'center' }]}
                onPress={() =>
                  confirmAction({
                    title: L('Okunamayan veri silinsin mi?', 'Delete the unreadable data?'),
                    message: L('Önce dosyaya aldığından emin ol.', 'Make sure you exported it first.'),
                    yes: L('Sil', 'Delete'),
                    no: L('Vazgeç', 'Cancel'),
                    onYes: clearUnread,
                  })
                }
              >
                <Text style={s.chipText}>{L('Sil', 'Delete')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
        {bak && bak.count > data.txs.length ? (
          <View style={s.warnBox}>
            <Text style={s.warnTitle}>
              {L(`Önceki veri: ${bak.count} kayıt (${showDate(new Date(bak.at).toISOString().slice(0, 10))})`, `Earlier data: ${bak.count} entries`)}
            </Text>
            <Text style={s.hint2}>{L(`Şu an ${data.txs.length} kayıt var. Yanlışlıkla sildiysen ya da yanlış yedek yüklediysen önceki veriyi geri getirebilirsin.`, `You have ${data.txs.length} now. Restore if something was deleted by mistake.`)}</Text>
            <TouchableOpacity
              style={[s.chip, { alignItems: 'center', marginTop: 8 }]}
              onPress={() =>
                confirmAction({
                  title: L('Önceki veri geri gelsin mi?', 'Restore the earlier data?'),
                  message: L('Şu anki kayıtların yerine önceki veri gelir.', 'It replaces your current entries.'),
                  yes: L('Geri getir', 'Restore'),
                  no: L('Vazgeç', 'Cancel'),
                  onYes: () => void restoreBak().then((ok) => setBmsg(ok ? L('Önceki veri geri geldi ✓', 'Restored ✓') : L('Geri getirilemedi', 'Restore failed'))),
                })
              }
            >
              <Text style={s.chipText}>↺ {L('Önceki veriyi geri getir', 'Restore earlier data')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        <Text style={s.hint2}>
          {L('Yedek al, telefonun paylaş menüsünü açar: kendine Mail, WhatsApp ya da iCloud Drive / Google Drive ile gönderebilirsin. Excel çıktısı da aynı yoldan gelir. Fiş ve belge fotoğrafları yedeğe girmez.', 'Back up opens the share menu: send it to yourself by mail, WhatsApp or cloud drive. Excel export works the same way. Receipt photos are not included.')}
        </Text>

        {LOCK_ON && flags ? (
          <>
            <View style={[s.line, { marginTop: 14 }]}>
              <Text style={[s.lineLabel, { fontSize: 14 }]}>{L('Uygulama kilidi', 'App lock')}</Text>
              {([true, false] as const).map((on) => {
                const sel = !!flags.appLock === on;
                return (
                  <TouchableOpacity key={String(on)} accessibilityState={{ selected: sel }} style={[s.mini, sel && s.chipOn]} onPress={() => void setLock(on)}>
                    <Text style={[s.miniText, sel && { color: 'white' }]}>{on ? L('Açık', 'On') : L('Kapalı', 'Off')}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={s.hint2}>{L('Açıkken uygulama Face ID ya da telefonunun şifresiyle açılır. Bir dakikadan kısa süreliğine çıkıp dönersen tekrar sormaz.', 'When on, the app opens with Face ID or your phone passcode. It won\'t ask again if you leave for less than a minute.')}</Text>
          </>
        ) : null}

        {statsAvailable && flags ? (
          <View style={[s.line, { marginTop: 14 }]}>
            <Text style={[s.lineLabel, { fontSize: 14 }]}>{L('İsimsiz kullanım istatistiği', 'Anonymous usage stats')}</Text>
            {([true, false] as const).map((on) => {
              const sel = !flags.statsOff === on;
              return (
                <TouchableOpacity key={String(on)} style={[s.mini, sel && s.chipOn]} onPress={() => { setFlags({ statsOff: !on }); ok(); }}>
                  <Text style={[s.miniText, sel && { color: 'white' }]}>{on ? L('Açık', 'On') : L('Kapalı', 'Off')}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}
        {statsAvailable ? (
          <Text style={s.hint2}>{L('Sadece uygulamanın açıldığı, kayıt eklendiği ve hangi ekranın kullanıldığı sayılır. Tutar, kalem, banka ya da isim gönderilmez.', 'Only app opens, entries added and screens used are counted. No amounts, categories, banks or names are sent.')}</Text>
        ) : null}

        <Text style={s.h2}>{t('settings.name')}</Text>
        <TextInput placeholderTextColor="#aab3c5"
          style={s.input}
          placeholder={t('settings.namePlaceholder')}
          value={data.me}
          onChangeText={setMe}
          onBlur={ok}
        />

        <Text style={s.h2}>{t('settings.language')}</Text>
        <View style={s.row}>
          {LANGS.map((l) => (
            <TouchableOpacity
              key={l.code}
              style={[s.chip, data.lang === l.code && s.chipOn]}
              // Dil ve para birimi bağımsız: dil değişince para birimine dokunulmaz (11 Ara kararı)
              onPress={() => { setLang(l.code); ok(); }}
            >
              <Text style={[s.chipText, data.lang === l.code && { color: 'white' }]}>{l.name}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={s.h2}>{t('settings.currency')}</Text>
        <View style={s.row}>
          {CURRENCIES.map((c) => (
            <TouchableOpacity
              key={c}
              style={[s.chip, data.currency === c && s.chipOn]}
              onPress={() => { setCurrency(c); ok(); }}
            >
              <Text style={[s.chipText, data.currency === c && { color: 'white' }]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Gelirin dağılımı grafiği ana sayfadan kalktı (sade bant); ayar da kaldırıldı, kayıtlı seçim veride durur */}
        {/* Harcama önerisi: kapatılabilir; açıkken otomatik uygulama ve dağılım aynı kartta */}
        <View style={s.planCard}>
          <View style={s.line}>
            <Text style={s.lineLabel}>{L('Harcama önerisi', 'Spending suggestion')}</Text>
            {([true, false] as const).map((on) => (
              <TouchableOpacity key={String(on)} style={[s.mini, data.suggestOn === on && s.chipOn]} onPress={() => { setSuggestOn(on); ok(); }}>
                <Text style={[s.miniText, data.suggestOn === on && { color: 'white' }]}>{on ? L('Açık', 'On') : L('Kapalı', 'Off')}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {data.suggestOn ? (
            <>
              <View style={s.line}>
                <Text style={s.lineLabel}>{L('Her ay otomatik uygula', 'Apply every month')}</Text>
                {([true, false] as const).map((on) => {
                  const sel = (data.autoPlan === true) === on;
                  return (
                    <TouchableOpacity key={String(on)} style={[s.mini, sel && s.chipOn]} onPress={() => { setAutoPlan(on); ok(); }}>
                      <Text style={[s.miniText, sel && { color: 'white' }]}>{on ? L('Açık', 'On') : L('Kapalı', 'Off')}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={s.sep} />
              {planOpen ? (
                <PlanForm
                  key={JSON.stringify([data.plan, data.planMode, data.planAmt])}
                  cfg={data}
                  base={base}
                  currency={data.currency}
                  lang={lang}
                  onDirty={(c) => (pending.current = c)}
                  onCancel={() => {
                    pending.current = null;
                    setPlanOpen(false);
                  }}
                  onSave={(c) => {
                    pending.current = null;
                    setPlanCfg(c);
                    setPlanOpen(false);
                    setSaved(true);
                    setTimeout(() => setSaved(false), 2500);
                  }}
                />
              ) : (
                <TouchableOpacity style={s.line} onPress={() => { setSaved(false); setPlanOpen(true); }} activeOpacity={0.7}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.lineLabel}>{L('Harcama dağılımı', 'Spending split')}</Text>
                    <Text style={s.hint2} numberOfLines={2}>
                      {PLAN_CATS.map((k) => `${catLabel(k, lang)} ${data.planMode === 'amt' ? Math.round(data.planAmt[k] ?? 0) : (lang === 'tr' ? '%' + (data.plan[k] ?? 0) : (data.plan[k] ?? 0) + '%')}`).join(' · ')}
                    </Text>
                  </View>
                  <Text style={[s.miniText, { color: '#6c4fd8' }]}>{L('Düzenle ›', 'Edit ›')}</Text>
                </TouchableOpacity>
              )}
              {saved ? <Text style={s.saved}>{L('Kaydedildi ✓', 'Saved ✓')}</Text> : null}
            </>
          ) : (
            <Text style={s.hint2}>{L('Kapalıyken ana ekranda öneri ve bütçe kartları görünmez; gelir ve giderini kendin takip edersin.', 'When off, the home screen shows no suggestion or budget cards.')}</Text>
          )}
        </View>

        {/* Apple ve Google, gizlilik politikasına uygulama içinden kolay ulaşılmasını şart koşuyor */}
        <View style={[s.row, { marginTop: 20, justifyContent: 'center' }]}>
          <TouchableOpacity style={s.chip} accessibilityRole="link" onPress={() => Linking.openURL(privacyUrl(lang)).catch(() => {})}>
            <Text style={s.chipText}>{L('Gizlilik politikası', 'Privacy policy')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.chip} accessibilityRole="link" onPress={() => Linking.openURL(supportUrl(lang)).catch(() => {})}>
            <Text style={s.chipText}>{L('Destek', 'Support')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
      {/* Seçimler anında kaydedilir; Kaydet düğmesi sadece çok alanlı dağılım formunda var. Kaydedildiği kısa bir bildirimle gösterilir */}
      {okShown ? (
        <View pointerEvents="none" style={s.toast}>
          <Text style={s.toastText}>{L('✓ Kaydedildi', '✓ Saved')}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  h1: { fontSize: 28, fontWeight: '700', color: '#0B1F4B', marginBottom: 12 },
  h2: { fontSize: 16, fontWeight: '600', color: '#0B1F4B', marginTop: 20, marginBottom: 8 },
  dataNote: { fontSize: 12, color: '#5b6785', backgroundColor: '#eef2fb', borderRadius: 10, padding: 10, marginTop: 4 },
  hint: { fontSize: 12, color: '#7a859f', marginTop: -4, marginBottom: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { backgroundColor: 'white', borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, padding: 12, fontSize: 16 },
  chip: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipText: { color: '#0B1F4B', fontWeight: '600' },
  planCard: { marginTop: 24, backgroundColor: 'white', borderRadius: 14, padding: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  lineLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: '#0B1F4B' },
  mini: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#e8ecf6' },
  miniText: { color: '#0B1F4B', fontWeight: '600', fontSize: 13 },
  sep: { height: 1, backgroundColor: '#eef0f6', marginVertical: 10 },
  hint2: { fontSize: 12, color: '#7a859f', marginTop: 6 },
  warnBox: { backgroundColor: '#fff4e5', borderColor: '#f0c27b', borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 12 },
  warnTitle: { fontWeight: '700', color: '#8a4b00', marginBottom: 4 },
  toast: { position: 'absolute', bottom: 24, alignSelf: 'center', backgroundColor: '#0B1F4B', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 16 },
  toastText: { color: 'white', fontWeight: '700' },
  saved: { color: '#2e9e5b', fontWeight: '700', marginTop: 10, textAlign: 'center' },
});
