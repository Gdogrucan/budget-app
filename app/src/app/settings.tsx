import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore, monthItems, today } from '../store';
import { PlanForm, computeSuggestion, amtOf } from '../Suggest';
import { exportBackup, pickBackup } from '../backup';
import { exportExcel } from '../excel';
import { statsAvailable } from '../analytics';
import { setFlags, useFlags } from '../flags';
import { confirmAction } from '../confirm';

const LANGS = [
  { code: 'en', name: 'English' },
  { code: 'tr', name: 'Türkçe' },
];
const CURRENCIES = ['TRY', 'USD', 'EUR', 'GBP', 'PHP'];

export default function Settings() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const { data, setLang, setCurrency, setMe, setPlanCfg, setChart, setAutoPlan, setSuggestOn, replaceAll } = useStore();
  const [bmsg, setBmsg] = useState('');
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  // Karşılıkları göstermek için bu ayın dağıtılacak parası
  const base = computeSuggestion(monthItems(data, today().slice(0, 7)), data.plan, amtOf(data)).base;
  const [saved, setSaved] = useState(false);
  const flags = useFlags();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#f4f6fb' }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={s.h1}>{t('settings.title')}</Text>
        <Text style={[s.dataNote, { marginBottom: 10 }]}>
          {lang === 'tr'
            ? '🔒 Kayıtların ve belgelerin sadece bu telefonda tutulur, hiçbir sunucuya gönderilmez. Ara sıra yedek al; telefon değişirse ya da kaybolursa onunla geri yüklersin.'
            : '🔒 Your records and documents are stored only on this phone and never sent to a server. Back up now and then.'}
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
        <Text style={s.hint2}>
          {L('Yedek al, telefonun paylaş menüsünü açar: kendine Mail, WhatsApp ya da iCloud Drive / Google Drive ile gönderebilirsin. Excel çıktısı da aynı yoldan gelir. Fiş ve belge fotoğrafları yedeğe girmez.', 'Back up opens the share menu: send it to yourself by mail, WhatsApp or cloud drive. Excel export works the same way. Receipt photos are not included.')}
        </Text>

        {statsAvailable && flags ? (
          <View style={[s.line, { marginTop: 14 }]}>
            <Text style={[s.lineLabel, { fontSize: 14 }]}>{L('İsimsiz kullanım istatistiği', 'Anonymous usage stats')}</Text>
            {([true, false] as const).map((on) => {
              const sel = !flags.statsOff === on;
              return (
                <TouchableOpacity key={String(on)} style={[s.mini, sel && s.chipOn]} onPress={() => setFlags({ statsOff: !on })}>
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
        />

        <Text style={s.h2}>{t('settings.language')}</Text>
        <View style={s.row}>
          {LANGS.map((l) => (
            <TouchableOpacity
              key={l.code}
              style={[s.chip, data.lang === l.code && s.chipOn]}
              onPress={() => {
                setLang(l.code);
                // Türkçeye geçince para birimi TL değilse sorulur (rehberde atlanmış olabilir)
                if (l.code === 'tr' && data.lang !== 'tr' && data.currency !== 'TRY')
                  confirmAction({ title: 'Para birimi TL olsun mu?', message: `Şu an ${data.currency}. Tutarlar çevrilmez, sadece birim değişir.`, yes: "TL'ye geç", no: `${data.currency} kalsın`, onYes: () => setCurrency('TRY') });
              }}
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
              onPress={() => setCurrency(c)}
            >
              <Text style={[s.chipText, data.currency === c && { color: 'white' }]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={s.h2}>{lang === 'tr' ? 'Gelirin dağılımı grafiği' : 'Income breakdown chart'}</Text>
        <View style={s.row}>
          {(['pie', 'bar'] as const).map((c) => (
            <TouchableOpacity key={c} style={[s.chip, data.chart === c && s.chipOn]} onPress={() => setChart(c)}>
              <Text style={[s.chipText, data.chart === c && { color: 'white' }]}>
                {c === 'pie' ? (lang === 'tr' ? 'Pasta' : 'Pie') : lang === 'tr' ? 'Yatay çubuk' : 'Horizontal bars'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Harcama önerisi: kapatılabilir; açıkken otomatik uygulama ve dağılım aynı kartta */}
        <View style={s.planCard}>
          <View style={s.line}>
            <Text style={s.lineLabel}>{L('Harcama önerisi', 'Spending suggestion')}</Text>
            {([true, false] as const).map((on) => (
              <TouchableOpacity key={String(on)} style={[s.mini, data.suggestOn === on && s.chipOn]} onPress={() => setSuggestOn(on)}>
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
                    <TouchableOpacity key={String(on)} style={[s.mini, sel && s.chipOn]} onPress={() => setAutoPlan(on)}>
                      <Text style={[s.miniText, sel && { color: 'white' }]}>{on ? L('Açık', 'On') : L('Kapalı', 'Off')}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={s.sep} />
              <PlanForm
                key={JSON.stringify([data.plan, data.planMode, data.planAmt])}
                cfg={data}
                base={base}
                currency={data.currency}
                lang={lang}
                onSave={(c) => {
                  setPlanCfg(c);
                  setSaved(true);
                  setTimeout(() => setSaved(false), 2500);
                }}
              />
              {saved ? <Text style={s.saved}>{L('Kaydedildi ✓', 'Saved ✓')}</Text> : null}
            </>
          ) : (
            <Text style={s.hint2}>{L('Kapalıyken ana ekranda öneri ve bütçe kartları görünmez; gelir ve giderini kendin takip edersin.', 'When off, the home screen shows no suggestion or budget cards.')}</Text>
          )}
        </View>
      </ScrollView>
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
  saved: { color: '#2e9e5b', fontWeight: '700', marginTop: 10, textAlign: 'center' },
});
