import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore } from '../store';
import { PlanForm } from '../Suggest';

const LANGS = [
  { code: 'en', name: 'English' },
  { code: 'tr', name: 'Türkçe' },
];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'TRY', 'PHP'];

export default function Settings() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const { data, setLang, setCurrency, setMe, setPlan, setChart, setAutoPlan } = useStore();
  const [saved, setSaved] = useState(false);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#f4f6fb' }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={s.h1}>{t('settings.title')}</Text>
        <Text style={s.dataNote}>
          {lang === 'tr'
            ? '🔒 Kayıtların ve belgelerin sadece bu telefonda tutulur, hiçbir sunucuya gönderilmez. Kaybolmaması için telefonunun iCloud ya da Google yedeği açık olsun.'
            : '🔒 Your records and documents are stored only on this phone and never sent to a server. Keep your phone\'s iCloud or Google backup on so you don\'t lose them.'}
        </Text>

        <Text style={s.h2}>{t('settings.name')}</Text>
        <TextInput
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
              onPress={() => setLang(l.code)}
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

        <Text style={s.h2}>{lang === 'tr' ? 'Bütçeyi her ay otomatik uygula' : 'Apply budgets every month'}</Text>
        <Text style={s.hint}>
          {lang === 'tr'
            ? 'Açıkken, bütçesi olmayan her yeni aya harcama önerisi kendiliğinden uygulanır. Kapalıyken her ay elle onaylarsın.'
            : 'When on, each new month without budgets gets the spending suggestion automatically. When off, you confirm each month yourself.'}
        </Text>
        <View style={s.row}>
          {([true, false] as const).map((on) => {
            const sel = (data.autoPlan === true) === on;
            return (
              <TouchableOpacity key={String(on)} style={[s.chip, sel && s.chipOn]} onPress={() => setAutoPlan(on)}>
                <Text style={[s.chipText, sel && { color: 'white' }]}>
                  {on ? (lang === 'tr' ? 'Açık' : 'On') : lang === 'tr' ? 'Kapalı' : 'Off'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={s.planCard}>
          <PlanForm
            key={JSON.stringify(data.plan)}
            plan={data.plan}
            lang={lang}
            onSave={(p) => {
              setPlan(p);
              setSaved(true);
              setTimeout(() => setSaved(false), 2500);
            }}
          />
          {saved ? <Text style={s.saved}>{lang === 'tr' ? 'Kaydedildi ✓' : 'Saved ✓'}</Text> : null}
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
  planCard: { marginTop: 28, backgroundColor: 'white', borderRadius: 14, padding: 16, borderWidth: 1.5, borderColor: '#6c4fd8', borderStyle: 'dashed' },
  saved: { color: '#2e9e5b', fontWeight: '700', marginTop: 10, textAlign: 'center' },
});
