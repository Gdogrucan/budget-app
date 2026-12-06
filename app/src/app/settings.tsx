import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore } from '../store';

const LANGS = [
  { code: 'en', name: 'English' },
  { code: 'tr', name: 'Türkçe' },
];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'TRY', 'PHP'];

export default function Settings() {
  const { t } = useTranslation();
  const { data, setLang, setCurrency, setMe } = useStore();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#f4f6fb' }}>
      <View style={{ padding: 16 }}>
        <Text style={s.h1}>{t('settings.title')}</Text>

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
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  h1: { fontSize: 28, fontWeight: '700', color: '#0B1F4B', marginBottom: 12 },
  h2: { fontSize: 16, fontWeight: '600', color: '#0B1F4B', marginTop: 20, marginBottom: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { backgroundColor: 'white', borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, padding: 12, fontSize: 16 },
  chip: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipText: { color: '#0B1F4B', fontWeight: '600' },
});
