import { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, StyleSheet, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as Notifications from 'expo-notifications';
import { useStore, money, today, monthAdd, monthItems, showDate, parseDate, maskDate } from '../store';
import type { Item } from '../store';
import { remindOnce, syncReminders } from '../reminders';
import { INCOME_CATS, EXPENSE_CATS, catLabel } from '../categories';

const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const COLORS: Record<string, string> = {
  salary: '#2e9e5b',
  rent_in: '#1f8a8a',
  side: '#6aa84f',
  invest_in: '#3d85c6',
  housing: '#8e44ad',
  grocery: '#e67e22',
  bills: '#2980b9',
  transport: '#16a085',
  card: '#c0392b',
  invest: '#27ae60',
  health: '#e84393',
  education: '#6c5ce7',
  fun: '#f39c12',
  subs: '#00a8c6',
  debt: '#7f8c8d',
  other: '#95a5a6',
};
function catColor(key?: string) {
  return (key && COLORS[key]) || '#95a5a6';
}

export default function Home() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { data, loaded, addTx, updateTx, removeTx, addRec, updateRec, removeRec } = useStore();
  const [modal, setModal] = useState<null | 'income' | 'expense'>(null);
  const [edit, setEdit] = useState<Item | null>(null);
  const [day, setDay] = useState('');
  const [cat, setCat] = useState('');
  const [tag, setTag] = useState('');
  const [amount, setAmount] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [dateText, setDateText] = useState(showDate(today()));
  const date = parseDate(dateText);
  const setDate = (iso: string) => setDateText(showDate(iso));
  const [err, setErr] = useState('');
  const [off, setOff] = useState(0);

  // Tekrarlanan gelir ve giderlerin hatırlatmalarını güncel tut
  useEffect(() => {
    if (loaded) syncReminders(data.recs, lang, data.currency);
  }, [loaded, data.recs, lang, data.currency]);

  const now = new Date();
  const cur = today().slice(0, 7);
  const target = monthAdd(cur, off);
  const items = monthItems(data, target);
  const incItems = items.filter((x) => x.type === 'income');
  const expItems = items.filter((x) => x.type === 'expense');
  const income = incItems.reduce((s, x) => s + x.amount, 0);
  const expense = expItems.reduce((s, x) => s + x.amount, 0);
  const left = income - expense;
  const salary = incItems.filter((x) => x.cat === 'salary').reduce((s, x) => s + x.amount, 0);
  const base = salary > 0 ? salary : income;
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = lastDay - now.getDate() + 1;
  const perDay = left > 0 ? left / daysLeft : 0;

  function monthName(ym: string) {
    const m = Number(ym.slice(5, 7)) - 1;
    return lang === 'tr' ? MONTHS_TR[m] : MONTHS_EN[m];
  }
  const tabs = [
    { off: 0, label: L('Bu ay', 'This month') },
    { off: 1, label: L('Gelecek ay', 'Next month') },
    { off: 2, label: monthName(monthAdd(cur, 2)) },
  ];

  const cats = modal === 'income' ? INCOME_CATS : EXPENSE_CATS;
  const recentTags: string[] = [];
  if (modal && cat) {
    for (const x of data.txs) {
      if (x.type === modal && x.cat === cat && x.tag && !recentTags.includes(x.tag)) {
        recentTags.push(x.tag);
        if (recentTags.length >= 6) break;
      }
    }
  }

  function ago(n: number) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // Düzenlenen kaydın hâlâ çalışan tekrar kuralı (varsa)
  const editRec = edit?.rid ? data.recs.find((r) => r.id === edit.rid) : undefined;

  function openEdit(item: Item) {
    const rec = item.virtual ? data.recs.find((r) => r.id === item.rid) : undefined;
    setEdit(item);
    setCat(item.cat ?? '');
    setTag(item.tag ?? '');
    setAmount(lang === 'tr' ? String(item.amount).replace('.', ',') : String(item.amount));
    setDate(item.date);
    setDay(rec ? String(rec.day) : '');
    setRepeat(false);
    setErr('');
    setModal(item.type);
  }

  function close() {
    setModal(null);
    setEdit(null);
    setDay('');
    setCat('');
    setTag('');
    setAmount('');
    setRepeat(false);
    setDate(today());
    setErr('');
  }

  async function save() {
    setErr('');
    if (!modal) return;
    const n = Number(amount.replace(',', '.'));
    if (!isFinite(n) || n <= 0) {
      setErr(L('Geçerli bir tutar yaz', 'Enter a valid amount'));
      return;
    }
    const tg = tag.trim();
    // Henüz gelmemiş tekrar kalemi: kuralın kendisi değişir
    if (edit?.virtual) {
      const dayNum = Number(day);
      if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) {
        setErr(L('Gün 1 ile 31 arasında olmalı', 'Day must be between 1 and 31'));
        return;
      }
      if (edit.rid) updateRec(edit.rid, { cat: cat || 'other', tag: tg, amount: n, day: dayNum });
      close();
      return;
    }
    if (!date) {
      setErr(L('Geçerli bir tarih yaz: gün.ay.yıl', 'Enter a valid date: day.month.year'));
      return;
    }
    try {
      const c = cat || 'other';
      const dayNum = Number(date.slice(8, 10));
      if (edit?.nid) await Notifications.cancelScheduledNotificationAsync(edit.nid).catch(() => {});
      if (repeat && !editRec) {
        addRec({ type: modal, cat: c, tag: tg, amount: n, day: dayNum, from: date.slice(0, 7) }, edit?.id);
      } else {
        const nid = date > today() ? await remindOnce({ type: modal, cat: c, tag: tg, amount: n }, date, lang, data.currency) : undefined;
        if (edit) {
          // Eski, kategorisiz kayıtların başlığı korunur
          updateTx(edit.id, { title: cat ? catLabel(cat, lang) : edit.title, cat: cat || undefined, tag: tg, amount: n, date, nid });
          if (repeat && editRec) updateRec(editRec.id, { cat: c, tag: tg, amount: n, day: dayNum });
        } else {
          addTx({ type: modal, title: catLabel(c, lang), cat: c, tag: tg, amount: n, date, nid });
        }
      }
      const k = [0, 1, 2].find((i) => monthAdd(cur, i) === date.slice(0, 7));
      if (k !== undefined) setOff(k);
      close();
    } catch (e) {
      setErr(String(e));
    }
  }

  function stopRepeat(rid: string) {
    Alert.alert(
      L('Tekrar durdurulsun mu?', 'Stop repeating?'),
      L('Gelecek aylardan kalkar. Daha önce eklenmiş kayıtlar kalır.', 'It is removed from upcoming months. Entries already added stay.'),
      [
        { text: L('Vazgeç', 'Cancel'), style: 'cancel' },
        {
          text: L('Durdur', 'Stop'),
          style: 'destructive',
          onPress: () => {
            removeRec(rid);
            close();
          },
        },
      ]
    );
  }

  async function remove(item: Item) {
    if (item.virtual) {
      if (item.rid) stopRepeat(item.rid);
      return;
    }
    if (item.nid) {
      try {
        await Notifications.cancelScheduledNotificationAsync(item.nid);
      } catch {}
    }
    removeTx(item.id);
  }

  function card(item: Item) {
    const color = catColor(item.cat);
    const isInc = item.type === 'income';
    const big = !isInc && base > 0 && item.amount > base * 0.3;
    const pct = base > 0 ? Math.round((item.amount / base) * 100) : 0;
    const total = isInc ? income : expense;
    const sharePct = total > 0 ? (item.amount / total) * 100 : 0;
    const share = sharePct > 0 && sharePct < 1 ? '<1' : String(Math.round(sharePct));
    const icon = item.virtual ? '🔁 ' : item.date > today() ? '⏰ ' : '';
    return (
      <TouchableOpacity
        key={item.id}
        activeOpacity={0.7}
        onPress={() => openEdit(item)}
        style={[s.cItem, { borderLeftColor: big ? '#d35400' : color }, big && s.cBig]}
      >
        <TouchableOpacity onPress={() => remove(item)} style={s.cDel} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={{ fontSize: 16, color: '#999' }}>×</Text>
        </TouchableOpacity>
        <Text style={s.cTitle} numberOfLines={1}>
          {item.cat ? catLabel(item.cat, lang) : item.title}
        </Text>
        {item.tag ? (
          <View style={[s.pill, { backgroundColor: color + '22' }]}>
            <Text style={[s.pillText, { color }]} numberOfLines={1}>
              {item.tag}
            </Text>
          </View>
        ) : null}
        <Text style={[s.cAmt, { color: isInc ? '#2e9e5b' : '#c0392b' }]}>{money(item.amount, data.currency)}</Text>
        <Text style={s.cShare}>
          {isInc ? L(`Toplam gelir: %${share}`, `${share}% of income`) : L(`Toplam gider: %${share}`, `${share}% of expenses`)}
        </Text>
        <Text style={s.cMeta}>
          {icon}
          {item.date.slice(8)}.{item.date.slice(5, 7)}
          {item.by ? '  ·  ' + item.by : ''}
        </Text>
        {big ? (
          <Text style={s.cWarn}>
            {salary > 0 ? L(`⚠ Maaşa oranı: %${pct}`, `⚠ ${pct}% of salary`) : L(`⚠ Gelire oranı: %${pct}`, `⚠ ${pct}% of income`)}
          </Text>
        ) : null}
      </TouchableOpacity>
    );
  }

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Text style={s.h1} numberOfLines={1}>
          {data.me.trim() ? L(`Merhaba, ${data.me.trim()}`, `Hi, ${data.me.trim()}`) : L('Aile Bütçem', 'Family Budget')}
        </Text>
        <View style={[s.row, { marginBottom: 12 }]}>
          {tabs.map((x) => (
            <TouchableOpacity key={x.off} style={[s.tab, off === x.off && s.tabOn]} onPress={() => setOff(x.off)}>
              <Text style={[s.tabText, off === x.off && s.tabTextOn]}>{x.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={s.card}>
          <Text style={s.label}>{t('home.remaining')}</Text>
          <Text style={[s.big, left < 0 && { color: '#ff6b6b' }]}>{money(left, data.currency)}</Text>
          {off === 0 ? (
            <Text style={s.sub}>{t('home.perDay', { amount: money(perDay, data.currency), days: daysLeft })}</Text>
          ) : (
            <Text style={s.sub}>{monthName(target)}</Text>
          )}
          <View style={s.row}>
            <View style={s.half}>
              <Text style={s.label}>{t('home.income')}</Text>
              <Text style={s.mid}>{money(income, data.currency)}</Text>
            </View>
            <View style={s.half}>
              <Text style={s.label}>{t('home.expenses')}</Text>
              <Text style={s.mid}>{money(expense, data.currency)}</Text>
            </View>
          </View>
        </View>

        <View style={[s.row, { marginTop: 14 }]}>
          <TouchableOpacity style={[s.addBtn, { backgroundColor: '#2e9e5b' }]} onPress={() => setModal('income')}>
            <Text style={s.addText}>{t('home.addIncome')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.addBtn, { backgroundColor: '#c0392b' }]} onPress={() => setModal('expense')}>
            <Text style={s.addText}>{t('home.addExpense')}</Text>
          </TouchableOpacity>
        </View>

        {base > 0 && (
          <Text style={s.legend}>
            {L('⚠ = maaşın %30\'undan büyük gider', '⚠ = expense over 30% of salary')}
          </Text>
        )}

        <View style={s.cols}>
          <View style={s.col}>
            <Text style={s.colHead}>{t('home.income')}</Text>
            <Text style={[s.colTotal, { color: '#2e9e5b' }]}>{money(income, data.currency)}</Text>
            {incItems.length === 0 && <Text style={s.empty}>—</Text>}
            {incItems.map(card)}
          </View>
          <View style={s.col}>
            <Text style={s.colHead}>{t('home.expenses')}</Text>
            <Text style={[s.colTotal, { color: '#c0392b' }]}>{money(expense, data.currency)}</Text>
            {expItems.length === 0 && <Text style={s.empty}>—</Text>}
            {expItems.map(card)}
          </View>
        </View>
      </ScrollView>

      <Modal visible={modal !== null} animationType="slide" transparent onRequestClose={close}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.sheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={s.sheetTitle}>
                {modal ? t('form.' + modal) : ''}
                {edit ? L(' · Düzenle', ' · Edit') : ''}
              </Text>
              <TextInput
                style={s.input}
                placeholder={t('form.amount')}
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={setAmount}
                autoFocus={!edit}
              />

              <Text style={s.fieldLabel}>{L('Kalem', 'Category')}</Text>
              <View style={s.chips}>
                {cats.map((c) => (
                  <TouchableOpacity
                    key={c.key}
                    style={[s.chip, cat === c.key && { backgroundColor: catColor(c.key) }]}
                    onPress={() => setCat(c.key)}
                  >
                    <Text style={[s.chipText, cat === c.key && s.chipTextOn]}>{lang === 'tr' ? c.tr : c.en}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={s.fieldLabel}>{L('Etiket (isteğe bağlı)', 'Tag (optional)')}</Text>
              <TextInput
                style={s.input}
                placeholder={L('ör. Garanti, Çekmeköy, şirket adı', 'e.g. Chase, Apartment 1, employer')}
                value={tag}
                onChangeText={setTag}
              />
              {recentTags.length > 0 && (
                <View style={[s.chips, { marginTop: 8 }]}>
                  {recentTags.map((x) => (
                    <TouchableOpacity key={x} style={[s.chip, tag === x && s.chipOn]} onPress={() => setTag(x)}>
                      <Text style={[s.chipText, tag === x && s.chipTextOn]}>{x}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {edit?.virtual ? (
                <>
                  <Text style={s.fieldLabel}>{L('Ayın kaçında', 'Day of month')}</Text>
                  <TextInput style={s.input} value={day} onChangeText={setDay} keyboardType="number-pad" maxLength={2} />
                  <Text style={s.note}>
                    {L('🔁 Değişiklik henüz gelmemiş tüm ayları etkiler', '🔁 Changes apply to all upcoming months')}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={s.fieldLabel}>{L('Tarih', 'Date')}</Text>
                  <TextInput
                    style={s.input}
                    value={dateText}
                    onChangeText={(x) => setDateText(maskDate(x, dateText))}
                    placeholder={L('gün.ay.yıl', 'day.month.year')}
                    keyboardType="number-pad"
                    selectTextOnFocus
                  />
                  <View style={[s.chips, { marginTop: 8 }]}>
                    <TouchableOpacity style={[s.chip, date === today() && s.chipOn]} onPress={() => setDate(today())}>
                      <Text style={[s.chipText, date === today() && s.chipTextOn]}>{L('Bugün', 'Today')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[s.chip, date === ago(1) && s.chipOn]} onPress={() => setDate(ago(1))}>
                      <Text style={[s.chipText, date === ago(1) && s.chipTextOn]}>{L('Dün', 'Yesterday')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[s.chip, date === ago(-1) && s.chipOn]} onPress={() => setDate(ago(-1))}>
                      <Text style={[s.chipText, date === ago(-1) && s.chipTextOn]}>{L('Yarın', 'Tomorrow')}</Text>
                    </TouchableOpacity>
                  </View>
                  {!repeat && !editRec && date > today() ? (
                    <Text style={s.note}>
                      {L('🔔 O gün saat 09:00\'da hatırlatılır', '🔔 You will be reminded at 09:00 that day')}
                    </Text>
                  ) : null}

                  <TouchableOpacity style={s.repeatRow} onPress={() => setRepeat(!repeat)}>
                    <Text style={s.repeatText}>
                      {editRec ? L('Sonraki aylara da uygula', 'Apply to upcoming months too') : L('Her ay tekrarla', 'Repeat every month')}
                    </Text>
                    <View style={[s.box, repeat && s.boxOn]}>
                      {repeat ? <Text style={s.boxTick}>✓</Text> : null}
                    </View>
                  </TouchableOpacity>
                  {repeat && !editRec ? (
                    <Text style={s.note}>
                      {L('🔔 Her ay o gün saat 09:00\'da hatırlatılır', '🔔 You will be reminded at 09:00 on that day every month')}
                    </Text>
                  ) : null}
                </>
              )}
              {editRec ? (
                <TouchableOpacity style={s.stopBtn} onPress={() => stopRepeat(editRec.id)}>
                  <Text style={s.stopText}>{L('Tekrarı durdur', 'Stop repeating')}</Text>
                </TouchableOpacity>
              ) : null}
              {err ? <Text style={s.err}>{err}</Text> : null}
              <View style={[s.row, { marginTop: 18 }]}>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={close}>
                  <Text style={[s.btnText, { color: '#0B1F4B' }]}>{t('form.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#FFD60A' }]} onPress={save}>
                  <Text style={[s.btnText, { color: '#0B1F4B' }]}>{t('form.save')}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f4f6fb' },
  h1: { fontSize: 28, fontWeight: '700', color: '#0B1F4B', marginBottom: 12 },
  tab: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 18, backgroundColor: 'white', borderWidth: 1.5, borderColor: '#0B1F4B' },
  tabOn: { backgroundColor: '#0B1F4B' },
  tabText: { color: '#0B1F4B', fontSize: 14, fontWeight: '700' },
  tabTextOn: { color: 'white' },
  card: { backgroundColor: '#0B1F4B', borderRadius: 16, padding: 18 },
  label: { color: '#aab6d6', fontSize: 13 },
  big: { color: 'white', fontSize: 34, fontWeight: '700', marginVertical: 4 },
  sub: { color: '#FFD60A', fontSize: 13, marginBottom: 14 },
  row: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  mid: { color: 'white', fontSize: 18, fontWeight: '600' },
  addBtn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  addText: { color: 'white', fontWeight: '700', fontSize: 16 },
  legend: { fontSize: 12, color: '#d35400', marginTop: 12 },
  cols: { flexDirection: 'row', gap: 8, marginTop: 14, alignItems: 'flex-start' },
  col: { flex: 1 },
  colHead: { fontSize: 15, fontWeight: '700', color: '#0B1F4B' },
  colTotal: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  empty: { color: '#7a859f', marginTop: 4 },
  cItem: { backgroundColor: 'white', borderRadius: 10, padding: 10, marginBottom: 8, borderLeftWidth: 5, borderLeftColor: '#95a5a6' },
  cBig: { backgroundColor: '#fff1e0' },
  cDel: { position: 'absolute', top: 6, right: 8, zIndex: 2 },
  cTitle: { fontSize: 14, fontWeight: '700', color: '#0B1F4B', paddingRight: 14 },
  pill: { alignSelf: 'flex-start', borderRadius: 10, paddingVertical: 2, paddingHorizontal: 8, marginTop: 4, maxWidth: '100%' },
  pillText: { fontSize: 12, fontWeight: '600' },
  cAmt: { fontSize: 16, fontWeight: '700', marginTop: 6 },
  cShare: { fontSize: 12, fontWeight: '600', color: '#5b6785', marginTop: 2 },
  cMeta: { fontSize: 11, color: '#7a859f', marginTop: 2 },
  cWarn: { fontSize: 12, fontWeight: '700', color: '#d35400', marginTop: 4 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: 'white', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36, maxHeight: '88%' },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#0B1F4B', marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, padding: 12, marginTop: 10, fontSize: 16 },
  fieldLabel: { fontSize: 13, color: '#7a859f', marginTop: 16 },
  note: { fontSize: 13, color: '#0B1F4B', marginTop: 8 },
  err: { fontSize: 14, color: '#c0392b', marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipText: { color: '#0B1F4B', fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: 'white' },
  repeatRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  repeatText: { fontSize: 16, color: '#0B1F4B', fontWeight: '600' },
  box: { width: 30, height: 30, borderRadius: 8, borderWidth: 2, borderColor: '#0B1F4B', alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: '#0B1F4B' },
  boxTick: { color: 'white', fontSize: 18, fontWeight: '700' },
  stopBtn: { marginTop: 14, padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: '#c0392b', alignItems: 'center' },
  stopText: { color: '#c0392b', fontWeight: '700', fontSize: 15 },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { fontWeight: '700', fontSize: 16 },
});