import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Modal, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore, money } from '../store';
import { catLabel } from '../categories';
import { DocThumb } from '../DocThumb';
import { isPdfDoc, openPdf } from '../receipts';

// Belgeler: gelir/gidere eklenen bütün fiş ve faturalar, en yenisi üstte, aranabilir ve aylara göre gruplu.
// "8 ay sonra o faturayı nereye koymuştum" diye aramamak için.
export default function Documents() {
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [view, setView] = useState('');

  const docs = data.txs
    .filter((x) => x.photo && !x.fromPlan)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const query = q.trim().toLocaleLowerCase(lang);
  const shown = query
    ? docs.filter((x) =>
        [x.tag, x.title, catLabel(x.cat, lang), x.date.split('-').reverse().join('.'), String(Math.round(x.amount))]
          .join(' ')
          .toLocaleLowerCase(lang)
          .includes(query)
      )
    : docs;

  const groups: { ym: string; items: typeof shown }[] = [];
  for (const x of shown) {
    const ym = x.date.slice(0, 7);
    const g = groups[groups.length - 1];
    if (g && g.ym === ym) g.items.push(x);
    else groups.push({ ym, items: [x] });
  }
  const monthTitle = (ym: string) => {
    try {
      return new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(new Date(`${ym}-15T12:00:00`));
    } catch {
      return ym;
    }
  };

  function open(uri: string) {
    if (isPdfDoc(uri)) openPdf(uri).catch(() => {});
    else setView(uri);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#f4f6fb' }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={s.h1}>{L('Belgeler', 'Documents')}</Text>
        <Text style={s.note}>
          {L(
            'Gelir ve gidere eklediğin fiş ve faturalar burada. Belgeler bu telefonda tutulur.',
            'Receipts and bills you attached to income and expenses. Documents are stored on this phone.'
          )}
        </Text>
        <TextInput
          style={s.search}
          placeholder={L('Ara: mağaza, kategori, tarih, tutar', 'Search: store, category, date, amount')}
          value={q}
          onChangeText={setQ}
          autoCorrect={false}
        />

        {docs.length === 0 ? (
          <Text style={s.empty}>
            {L(
              'Henüz belge yok. Gelir ya da gider eklerken "Belge" bölümünden fotoğraf ya da PDF ekleyebilirsin.',
              'No documents yet. Add a photo or PDF in the "Document" section when you add income or an expense.'
            )}
          </Text>
        ) : shown.length === 0 ? (
          <Text style={s.empty}>{L('Aramaya uyan belge yok.', 'No documents match your search.')}</Text>
        ) : null}

        {groups.map((g) => (
          <View key={g.ym}>
            <Text style={s.month}>{monthTitle(g.ym)}</Text>
            {g.items.map((x) => (
              <TouchableOpacity key={x.id} style={s.row} onPress={() => open(x.photo!)} activeOpacity={0.7}>
                <DocThumb uri={x.photo!} w={44} h={56} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.cat} numberOfLines={1}>
                    {x.cat ? catLabel(x.cat, lang) : x.title}
                    {x.tag ? <Text style={s.tag}> · {x.tag}</Text> : null}
                  </Text>
                  <Text style={s.date}>
                    {x.date.split('-').reverse().join('.')}
                    {x.by ? ' · ' + x.by : ''}
                  </Text>
                </View>
                <Text style={[s.amt, { color: x.type === 'income' ? '#2e9e5b' : '#c0392b' }]}>{money(x.amount, data.currency)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </ScrollView>

      <Modal visible={view !== ''} transparent animationType="fade" onRequestClose={() => setView('')}>
        <TouchableOpacity style={s.viewer} activeOpacity={1} onPress={() => setView('')}>
          {view ? <Image source={{ uri: view }} style={s.viewerImg} resizeMode="contain" /> : null}
          <Text style={s.viewerClose}>{L('Kapatmak için dokun', 'Tap to close')}</Text>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  h1: { fontSize: 26, fontWeight: '700', color: '#0B1F4B', marginBottom: 4 },
  note: { fontSize: 13, color: '#7a859f', marginBottom: 12 },
  search: { backgroundColor: 'white', borderWidth: 1, borderColor: '#d5dbea', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  empty: { fontSize: 14, color: '#7a859f', marginTop: 24, textAlign: 'center' },
  month: { fontSize: 14, fontWeight: '700', color: '#5b6785', marginTop: 18, marginBottom: 6, textTransform: 'capitalize' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'white', borderRadius: 12, padding: 10, marginBottom: 8 },
  cat: { fontSize: 15, fontWeight: '700', color: '#0B1F4B' },
  tag: { fontWeight: '500', color: '#5b6785' },
  date: { fontSize: 12, color: '#7a859f', marginTop: 2 },
  amt: { fontSize: 15, fontWeight: '700' },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  viewerImg: { width: '100%', height: '85%' },
  viewerClose: { color: 'white', marginTop: 12, fontSize: 14 },
});
