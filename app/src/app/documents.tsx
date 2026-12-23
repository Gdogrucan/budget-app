import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Modal, Image, KeyboardAvoidingView, Platform } from 'react-native';
import { webNarrow } from '../web';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore, money } from '../store';
import type { DocKind } from '../store';
import { catLabel } from '../categories';
import { DocThumb } from '../DocThumb';
import { isPdfDoc, openPdf, pickPdf, pickReceipt, deleteReceipt } from '../receipts';
import { confirmAction } from '../confirm';

// Belgeler: gelir/gidere eklenen fiş ve faturalar + giderden bağımsız eklenen fiş, fatura ve ev/araç sigorta poliçeleri.
// Bilerek sınırlı: belge kütüphanesine dönmesin diye başka tür kabul edilmez.
const KINDS: { key: DocKind; tr: string; en: string }[] = [
  { key: 'receipt', tr: 'Fiş', en: 'Receipt' },
  { key: 'invoice', tr: 'Fatura', en: 'Invoice' },
  { key: 'policy', tr: 'Sigorta poliçesi', en: 'Insurance policy' },
];

type Row = {
  id: string;
  uri: string;
  date: string;
  title: string; // kalın yazılan kısım
  sub?: string; // yanındaki etiket
  by?: string;
  amount?: number;
  income?: boolean;
  loose?: boolean; // giderden bağımsız belge
};

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// GG.AA.YYYY → YYYY-AA-GG (geçersizse boş)
function parseDate(s: string) {
  const m = s.trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!m) return '';
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
const show = (iso: string) => iso.split('-').reverse().join('.');

export default function Documents() {
  const insets = useSafeAreaInsets();
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { data, addLooseDoc, removeLooseDoc } = useStore();
  const [q, setQ] = useState('');
  const [view, setView] = useState('');

  // Ekleme penceresi
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<DocKind | null>(null);
  const [subject, setSubject] = useState<'home' | 'car' | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(show(today()));
  const [uri, setUri] = useState('');
  const [err, setErr] = useState('');

  const kindLabel = (k: DocKind, subj?: 'home' | 'car') => {
    const base = L(KINDS.find((x) => x.key === k)!.tr, KINDS.find((x) => x.key === k)!.en);
    if (k !== 'policy' || !subj) return base;
    return `${base} · ${subj === 'home' ? L('Ev', 'Home') : L('Araç', 'Car')}`;
  };

  const rows: Row[] = [
    ...data.txs
      .filter((x) => x.photo && !x.fromPlan)
      .map((x) => ({
        id: x.id,
        uri: x.photo!,
        date: x.date,
        title: x.cat ? catLabel(x.cat, lang) : x.title,
        sub: x.tag,
        by: x.by,
        amount: x.amount,
        income: x.type === 'income',
      })),
    ...data.looseDocs.map((x) => ({ id: x.id, uri: x.uri, date: x.date, title: x.title, sub: kindLabel(x.kind, x.subject), by: x.by, loose: true })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const query = q.trim().toLocaleLowerCase(lang);
  const shown = query
    ? rows.filter((x) =>
        [x.title, x.sub, show(x.date), x.amount !== undefined ? String(Math.round(x.amount)) : '']
          .join(' ')
          .toLocaleLowerCase(lang)
          .includes(query)
      )
    : rows;

  const groups: { ym: string; items: Row[] }[] = [];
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

  function open(u: string) {
    if (isPdfDoc(u)) openPdf(u).catch(() => {});
    else setView(u);
  }

  function startAdd() {
    setKind(null);
    setSubject(null);
    setTitle('');
    setDate(show(today()));
    setUri('');
    setErr('');
    setAdding(true);
  }
  function cancelAdd() {
    if (uri) deleteReceipt(uri);
    setAdding(false);
  }
  async function pick(k: 'image' | 'pdf') {
    setErr('');
    try {
      const u = k === 'pdf' ? (await pickPdf())?.uri : await pickReceipt();
      if (!u) return;
      if (uri) deleteReceipt(uri);
      setUri(u);
    } catch (e) {
      setErr(L('Belge eklenemedi', 'Could not add the document') + ': ' + String(e instanceof Error ? e.message : e));
    }
  }
  function save() {
    const iso = parseDate(date);
    if (!kind) return setErr(L('Belge türünü seç', 'Choose the document type'));
    if (kind === 'policy' && !subject) return setErr(L('Poliçe ev mi araç mı?', 'Is the policy for home or car?'));
    if (!title.trim()) return setErr(L('Kısa bir başlık yaz (ör. Mapfre kasko)', 'Add a short title (e.g. Car insurance)'));
    if (!iso) return setErr(L('Tarihi GG.AA.YYYY şeklinde yaz', 'Write the date as DD.MM.YYYY'));
    if (!uri) return setErr(L('Fotoğraf ya da PDF ekle', 'Attach a photo or PDF'));
    addLooseDoc({ kind, subject: kind === 'policy' ? subject! : undefined, title: title.trim(), date: iso, uri });
    setAdding(false);
  }
  function removeLoose(r: Row) {
    confirmAction({
      title: L('Belge silinsin mi?', 'Delete this document?'),
      message: `${r.title} · ${show(r.date)}`,
      yes: L('Sil', 'Delete'),
      no: L('Vazgeç', 'Cancel'),
      onYes: () => {
        deleteReceipt(r.uri);
        removeLooseDoc(r.id);
      },
    });
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f4f6fb' }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={s.headRow}>
          <Text style={s.h1}>{L('Belgeler', 'Documents')}</Text>
          <TouchableOpacity style={s.addBtn} onPress={startAdd}>
            <Text style={s.addText}>{L('+ Belge ekle', '+ Add document')}</Text>
          </TouchableOpacity>
        </View>
        <Text style={s.note}>
          {L(
            'Fiş, fatura ve ev/araç sigorta poliçeleri. Gidere eklediğin belgeler de burada görünür. Belgeler bu telefonda tutulur.',
            'Receipts, invoices and home/car insurance policies. Documents attached to expenses show up here too. Stored on this phone.'
          )}
        </Text>
        <TextInput placeholderTextColor="#aab3c5"
          style={s.search}
          placeholder={L('Ara: mağaza, kategori, tarih, tutar', 'Search: store, category, date, amount')}
          value={q}
          onChangeText={setQ}
          autoCorrect={false}
        />

        {rows.length === 0 ? (
          <Text style={s.empty}>
            {L(
              'Henüz belge yok. Gelir ya da gider eklerken "Belge" bölümünden ya da buradaki "+ Belge ekle" ile ekleyebilirsin.',
              'No documents yet. Attach one when adding income or an expense, or use "+ Add document" here.'
            )}
          </Text>
        ) : shown.length === 0 ? (
          <Text style={s.empty}>{L('Aramaya uyan belge yok.', 'No documents match your search.')}</Text>
        ) : null}

        {groups.map((g) => (
          <View key={g.ym}>
            <Text style={s.month}>{monthTitle(g.ym)}</Text>
            {g.items.map((x) => (
              <TouchableOpacity key={x.id} style={s.row} onPress={() => open(x.uri)} activeOpacity={0.7}>
                <DocThumb uri={x.uri} w={44} h={56} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.cat} numberOfLines={1}>
                    {x.title}
                    {x.sub && !x.loose ? <Text style={s.tag}> · {x.sub}</Text> : null}
                  </Text>
                  <Text style={s.date} numberOfLines={1}>
                    {x.loose && x.sub ? x.sub + ' · ' : ''}
                    {show(x.date)}
                    {x.by ? ' · ' + x.by : ''}
                  </Text>
                </View>
                {x.loose ? (
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={s.looseTag}>{L('Belge', 'Doc')}</Text>
                    <TouchableOpacity onPress={() => removeLoose(x)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <Text style={s.x}>×</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <Text style={[s.amt, { color: x.income ? '#2e9e5b' : '#c0392b' }]}>{money(x.amount ?? 0, data.currency)}</Text>
                )}
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </ScrollView>

      <Modal visible={adding} transparent animationType="slide" onRequestClose={cancelAdd}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[s.sheet, { paddingBottom: Math.max(36, insets.bottom + 12) }]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={s.sheetTitle}>{L('Belge ekle', 'Add document')}</Text>
              <Text style={s.hint}>
                {L(
                  'Harcaması olan belgeyi gider eklerken eklemen daha iyi. Burası giderden bağımsız fiş, fatura ve poliçeler için.',
                  'Better to attach a document when you add its expense. This is for receipts, invoices and policies without an expense.'
                )}
              </Text>

              <Text style={s.label}>{L('Tür', 'Type')}</Text>
              <View style={s.chips}>
                {KINDS.map((k) => (
                  <TouchableOpacity key={k.key} style={[s.chip, kind === k.key && s.chipOn]} onPress={() => setKind(k.key)}>
                    <Text style={[s.chipText, kind === k.key && { color: 'white' }]}>{L(k.tr, k.en)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {kind === 'policy' ? (
                <>
                  <Text style={s.label}>{L('Poliçe neyle ilgili?', 'What is the policy for?')}</Text>
                  <View style={s.chips}>
                    {(['home', 'car'] as const).map((k) => (
                      <TouchableOpacity key={k} style={[s.chip, subject === k && s.chipOn]} onPress={() => setSubject(k)}>
                        <Text style={[s.chipText, subject === k && { color: 'white' }]}>{k === 'home' ? L('Ev', 'Home') : L('Araç', 'Car')}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              ) : null}

              <Text style={s.label}>{L('Başlık', 'Title')}</Text>
              <TextInput placeholderTextColor="#aab3c5"
                style={s.input}
                value={title}
                onChangeText={setTitle}
                placeholder={L('ör. Mapfre kasko, İGDAŞ Kasım', 'e.g. Car insurance, Gas bill November')}
                maxLength={60}
              />

              <Text style={s.label}>{L('Tarih (GG.AA.YYYY)', 'Date (DD.MM.YYYY)')}</Text>
              <TextInput style={s.input} value={date} onChangeText={setDate} keyboardType="numbers-and-punctuation" maxLength={10} />

              <Text style={s.label}>{L('Belge', 'Document')}</Text>
              {uri ? (
                <View style={s.picked}>
                  <TouchableOpacity onPress={() => open(uri)}>
                    <DocThumb uri={uri} w={60} h={80} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.pickBtn, { borderColor: '#c0392b' }]}
                    onPress={() => {
                      deleteReceipt(uri);
                      setUri('');
                    }}
                  >
                    <Text style={[s.pickText, { color: '#c0392b' }]}>{L('Kaldır', 'Remove')}</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={s.chips}>
                  <TouchableOpacity style={[s.pickBtn, { flex: 1 }]} onPress={() => pick('image')}>
                    <Text style={s.pickText}>{L('🖼 Fotoğraf', '🖼 Photo')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.pickBtn, { flex: 1 }]} onPress={() => pick('pdf')}>
                    <Text style={s.pickText}>📄 PDF</Text>
                  </TouchableOpacity>
                </View>
              )}

              {err ? <Text style={s.err}>{err}</Text> : null}
              <View style={[s.chips, { marginTop: 18 }]}>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={cancelAdd}>
                  <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Vazgeç', 'Cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#FFD60A' }]} onPress={save}>
                  <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Kaydet', 'Save')}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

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
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  h1: { fontSize: 26, fontWeight: '700', color: '#0B1F4B' },
  addBtn: { backgroundColor: '#0B1F4B', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 },
  addText: { color: 'white', fontWeight: '700', fontSize: 14 },
  note: { fontSize: 13, color: '#7a859f', marginBottom: 12 },
  search: { backgroundColor: 'white', borderWidth: 1, borderColor: '#d5dbea', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  empty: { fontSize: 14, color: '#7a859f', marginTop: 24, textAlign: 'center' },
  month: { fontSize: 14, fontWeight: '700', color: '#5b6785', marginTop: 18, marginBottom: 6, textTransform: 'capitalize' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'white', borderRadius: 12, padding: 10, marginBottom: 8 },
  cat: { fontSize: 15, fontWeight: '700', color: '#0B1F4B' },
  tag: { fontWeight: '500', color: '#5b6785' },
  date: { fontSize: 12, color: '#7a859f', marginTop: 2 },
  amt: { fontSize: 15, fontWeight: '700' },
  looseTag: { fontSize: 11, fontWeight: '700', color: '#5b6785', backgroundColor: '#eef2fb', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  x: { fontSize: 18, color: '#999' },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  viewerImg: { width: '100%', height: '85%' },
  viewerClose: { color: 'white', marginTop: 12, fontSize: 14 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: 'white', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36, maxHeight: '90%', ...webNarrow },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#0B1F4B', marginBottom: 4 },
  hint: { fontSize: 12, color: '#7a859f', marginBottom: 6 },
  label: { fontSize: 13, color: '#7a859f', marginTop: 14, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 18, paddingVertical: 7, paddingHorizontal: 14, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipText: { color: '#0B1F4B', fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 12, padding: 12, fontSize: 16 },
  picked: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pickBtn: { padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: '#0B1F4B', alignItems: 'center' },
  pickText: { color: '#0B1F4B', fontWeight: '700', fontSize: 15 },
  err: { color: '#c0392b', marginTop: 10, fontWeight: '600' },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { fontWeight: '700', fontSize: 16 },
});
