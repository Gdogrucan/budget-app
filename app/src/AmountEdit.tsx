import { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useStore, money, numText, parseNum, showDate } from './store';
import type { Item } from './store';
import { nextDue, stmtPatch } from './cashflow';
import { catLabel, LOAN_CATS } from './categories';
import { loanName } from './names';
import { MONTHS } from './DateField';
import { remindOnce } from './reminders';
import { showToast } from './toast';

// Ödenecek / beklenen satırındaki kalem: sadece tutar düzeltilir, ödeme kaydedilmez.
// Kartta ekstrenin tamamı ('Ekstreleri gir' ile aynı kayıt), taksitte o taksit, her ay tekrarlananda bu ay ya da her ay.
export default function AmountEdit({ item, lang, onClose }: { item: Item | null; lang: 'tr' | 'en'; onClose: () => void }) {
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { data, updateTx, updateCard, setRecAmount } = useStore();
  const [text, setText] = useState('');
  const [every, setEvery] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    setText(item && item.amount > 0 ? numText(item.amount, lang) : '');
    setEvery(false);
    setErr('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);
  if (!item) return null;

  const card = item.cardDue ? data.cards.find((c) => c.id === item.cardDue) : undefined;
  // Önceki ekstre dururken sonraki ekstre girilemez: kartta tek ekstre tutarı tutulur
  const first = card ? nextDue(data, card, lang) : undefined;
  const later = !!first && first.amount > 0 && first.id !== item.id;
  const rec = item.rid && !item.inst ? data.recs.find((r) => r.id === item.rid) : undefined;
  const month = MONTHS[lang][Number(item.date.slice(5, 7)) - 1];
  const name = card ? item.tag : item.cat === 'advance' ? `${loanName(item.tag, lang)} · ${L('Avans', 'Advance')}` : item.cat === 'debt' ? loanName(item.tag, lang) : LOAN_CATS.includes(item.cat ?? '') && item.tag ? item.tag : [item.cat ? catLabel(item.cat, lang) : item.title, item.tag].filter(Boolean).join(' · ');

  async function save() {
    if (!item) return;
    const v = Math.round(parseNum(text, lang) * 100) / 100;
    if (!(v > 0)) return setErr(L('Geçerli bir tutar yaz', 'Enter a valid amount'));
    if (card) updateCard(card.id, stmtPatch(data, card, item, v, lang));
    else if (item.virtual && item.rid) setRecAmount(item.rid, v, every ? undefined : item.date.slice(0, 7));
    else {
      updateTx(item.id, { amount: v });
      if (every && rec) setRecAmount(rec.id, v);
      // Kurulmuş hatırlatmada eski tutar yazmasın
      if (item.nid) {
        await Notifications.cancelScheduledNotificationAsync(item.nid).catch(() => {});
        updateTx(item.id, { nid: await remindOnce({ type: item.type, cat: item.cat ?? 'other', tag: item.tag ?? '', amount: v }, item.date, lang, data.currency) });
      }
    }
    showToast(L(`✓ Tutar ${money(v, data.currency)} oldu`, `✓ Amount set to ${money(v, data.currency)}`));
    onClose();
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.pop}>
          <Text style={s.title} numberOfLines={2}>{name}</Text>
          {later ? (
            <Text style={s.note}>
              {L(`Bu kartın önce ${showDate(first!.date)} son ödemeli ekstresi var. Onu ödeyince bu ekstrenin tutarını da düzeltebilirsin; şimdilik girdiğin harcamalardan hesaplanıyor.`, `This card has an earlier statement due ${showDate(first!.date)}. You can edit this one after paying it; for now it is calculated from your entries.`)}
            </Text>
          ) : (
            <>
              <Text style={s.label}>{card ? L('Ekstre tutarı (bankadaki)', 'Statement amount (from your bank)') : L('Tutar', 'Amount')}</Text>
              <TextInput style={s.input} value={text} onChangeText={setText} keyboardType="decimal-pad" selectTextOnFocus autoFocus onSubmitEditing={save} />
              {rec ? (
                <View style={[s.row, { marginTop: 10 }]}>
                  {[false, true].map((k) => (
                    <TouchableOpacity key={String(k)} style={[s.chip, every === k && s.chipOn]} onPress={() => setEvery(k)}>
                      <Text style={[s.chipT, every === k && { color: 'white' }]}>{k ? L('Bundan sonra her ay', 'Every month from now') : L(`Sadece ${month}`, `${month} only`)}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
              <Text style={s.note}>
                {card
                  ? L(`Son ödeme ${showDate(item.cardDueOn ?? item.date)}. Ödeme kaydedilmez, sadece tutar düzelir.`, `Due ${showDate(item.cardDueOn ?? item.date)}. This only corrects the amount; no payment is recorded.`)
                  : item.inst
                    ? L(`Sadece bu taksit (${item.inst.i}/${item.inst.n}) değişir. Ödeme kaydedilmez.`, `Only this installment (${item.inst.i}/${item.inst.n}) changes. No payment is recorded.`)
                    : item.type === 'income'
                      ? L('Sadece tutar düzelir, para geldi sayılmaz.', 'This only corrects the amount; it is not marked as received.')
                      : L('Sadece tutar düzelir, ödeme kaydedilmez.', 'This only corrects the amount; no payment is recorded.')}
              </Text>
              {err ? <Text style={s.err}>{err}</Text> : null}
            </>
          )}
          <View style={[s.row, { marginTop: 16 }]}>
            <TouchableOpacity style={[s.btn, { backgroundColor: '#eef0f6' }]} onPress={onClose}>
              <Text style={[s.btnT, { color: '#5b6785' }]}>{later ? L('Kapat', 'Close') : L('Vazgeç', 'Cancel')}</Text>
            </TouchableOpacity>
            {later ? null : (
              <TouchableOpacity style={[s.btn, { backgroundColor: '#0B1F4B' }]} onPress={save}>
                <Text style={[s.btnT, { color: 'white' }]}>{L('Kaydet', 'Save')}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.45)' },
  pop: { backgroundColor: 'white', borderRadius: 18, padding: 18, width: '100%', maxWidth: 420 },
  title: { fontSize: 20, fontWeight: '700', color: '#0B1F4B' },
  label: { fontSize: 13, color: '#5b6785', marginTop: 12 },
  input: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, padding: 12, marginTop: 6, fontSize: 20, fontWeight: '700', color: '#0B1F4B', backgroundColor: 'white' },
  note: { fontSize: 13, color: '#5b6785', marginTop: 10 },
  err: { fontSize: 14, color: '#c0392b', marginTop: 10 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipT: { color: '#0B1F4B', fontSize: 13, fontWeight: '600' },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnT: { fontWeight: '700', fontSize: 15 },
});
