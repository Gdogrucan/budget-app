import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, Modal, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore, money, today } from '../store';

export default function Home() {
  const { t } = useTranslation();
  const { data, addTx, removeTx } = useStore();
  const [modal, setModal] = useState<null | 'income' | 'expense'>(null);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');

  const now = new Date();
  const ym = today().slice(0, 7);
  const monthTxs = data.txs.filter((x) => x.date.startsWith(ym));
  const income = monthTxs.filter((x) => x.type === 'income').reduce((s, x) => s + x.amount, 0);
  const expense = monthTxs.filter((x) => x.type === 'expense').reduce((s, x) => s + x.amount, 0);
  const left = income - expense;
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = lastDay - now.getDate() + 1;
  const perDay = left > 0 ? left / daysLeft : 0;

  function close() {
    setModal(null);
    setTitle('');
    setAmount('');
  }

  function save() {
    if (!modal) return;
    const n = Number(amount.replace(',', '.'));
    if (!isFinite(n) || n <= 0) return;
    addTx({
      type: modal,
      title: title.trim() || t('form.' + modal),
      amount: n,
      date: today(),
    });
    close();
  }

  const header = (
    <View>
      <Text style={s.h1}>{t('home.title')}</Text>
      <View style={s.card}>
        <Text style={s.label}>{t('home.remaining')}</Text>
        <Text style={[s.big, left < 0 && { color: '#ff6b6b' }]}>{money(left, data.currency)}</Text>
        <Text style={s.sub}>
          {t('home.perDay', { amount: money(perDay, data.currency), days: daysLeft })}
        </Text>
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

      <Text style={s.h2}>{t('home.recent')}</Text>
      {monthTxs.length === 0 && <Text style={s.empty}>{t('home.empty')}</Text>}
    </View>
  );

  return (
    <SafeAreaView style={s.screen}>
      <FlatList
        data={monthTxs}
        keyExtractor={(x) => x.id}
        ListHeaderComponent={header}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item }) => (
          <View style={s.item}>
            <View style={{ flex: 1 }}>
              <Text style={s.itemTitle}>{item.title}</Text>
              <Text style={s.itemDate}>
                {item.date}
                {item.by ? '  ·  ' + item.by : ''}
              </Text>
            </View>
            <Text style={[s.itemAmount, { color: item.type === 'income' ? '#2e9e5b' : '#c0392b' }]}>
              {item.type === 'income' ? '+' : '-'}
              {money(item.amount, data.currency)}
            </Text>
            <TouchableOpacity onPress={() => removeTx(item.id)} style={{ paddingLeft: 12 }}>
              <Text style={{ fontSize: 18, color: '#999' }}>×</Text>
            </TouchableOpacity>
          </View>
        )}
      />

      <Modal visible={modal !== null} animationType="slide" transparent onRequestClose={close}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle}>{modal ? t('form.' + modal) : ''}</Text>
            <TextInput
              style={s.input}
              placeholder={t('form.amount')}
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
              autoFocus
            />
            <TextInput
              style={s.input}
              placeholder={t('form.title')}
              value={title}
              onChangeText={setTitle}
            />
            <View style={[s.row, { marginTop: 14 }]}>
              <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={close}>
                <Text style={[s.btnText, { color: '#0B1F4B' }]}>{t('form.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btn, { backgroundColor: '#FFD60A' }]} onPress={save}>
                <Text style={[s.btnText, { color: '#0B1F4B' }]}>{t('form.save')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f4f6fb' },
  h1: { fontSize: 28, fontWeight: '700', color: '#0B1F4B', marginBottom: 12 },
  h2: { fontSize: 16, fontWeight: '600', color: '#0B1F4B', marginTop: 20, marginBottom: 8 },
  card: { backgroundColor: '#0B1F4B', borderRadius: 16, padding: 18 },
  label: { color: '#aab6d6', fontSize: 13 },
  big: { color: 'white', fontSize: 34, fontWeight: '700', marginVertical: 4 },
  sub: { color: '#FFD60A', fontSize: 13, marginBottom: 14 },
  row: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  mid: { color: 'white', fontSize: 18, fontWeight: '600' },
  addBtn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  addText: { color: 'white', fontWeight: '700', fontSize: 16 },
  empty: { color: '#7a859f', marginTop: 4 },
  item: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'white', borderRadius: 12, padding: 12, marginBottom: 8 },
  itemTitle: { fontSize: 16, color: '#0B1F4B', fontWeight: '600' },
  itemDate: { fontSize: 12, color: '#7a859f' },
  itemAmount: { fontSize: 16, fontWeight: '700' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: 'white', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36 },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#0B1F4B', marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, padding: 12, marginTop: 10, fontSize: 16 },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { fontWeight: '700', fontSize: 16 },
});
