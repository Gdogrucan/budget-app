import { useState } from 'react';
import { router } from 'expo-router';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore, money, today, numLocale, numText, parseNum } from '../store';
import type { Item } from '../store';
import { monthBudget } from '../budget';
import { computeSuggestion, amtOf } from '../Suggest';
import { cardStat, cardDueNow, approxInterest } from '../cards';
import { cardLabel } from '../names';
import { MONTHS } from '../DateField';

// Bütçe sayfası: bu ayın gelir / gider / kalan bütçesi, harcama kaynağı, öneri ve bu ayki kart ödemeleri.
// Ana sayfa günlük kayıt içindir; burada "bu ay ne kadar harcayabilirim" sorusu cevaplanır.
const INVEST_PCT = { none: 30, entered: 20 }; // 'Bu ay ek ödemem yok' diyene yatırım önerisi %30, rutin ay %20

export default function Budget() {
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { data, setBudgetReady, setCardChoice, updateCard } = useStore();
  const ym = today().slice(0, 7);
  const mb = monthBudget(data, ym, lang);
  const cur = data.currency;
  const num = (n: number) => new Intl.NumberFormat(numLocale(), { maximumFractionDigits: 0 }).format(n);
  const m = (n: number) => money(n, cur);
  const ready = data.budgetReady?.[ym];

  // Öneri: sabit gelir − sabit gider (+ ek gelirin payı) − bu ay ödenen eski kart borçları − kart ödemeleri (seçime göre, faiz dahil)
  const sug = computeSuggestion(mb.items, data.plan, amtOf(data));
  const cardOldPaid = mb.items.filter((x) => x.type === 'expense' && x.cat === 'card_old' && !x.fromPlan).reduce((n, x) => n + x.amount, 0);
  const dueBudget = (id: string) => (mb.dues.find((x) => x.cardDue === id) as (Item & { budgetAmt?: number }) | undefined)?.budgetAmt ?? 0;
  // Kartın bu ay bütçeye yükü: elle girilen ekstrenin uygulamada olmayan kısmı, seçilen ödemeye göre (+ faiz)
  const need = (r: (typeof mb.rows)[number]) => {
    const own = dueBudget(r.c.id);
    if (r.due <= 0) return 0;
    return Math.max(0, own * (r.pay / r.due)) + r.interest;
  };
  const cardNeed = mb.rows.reduce((n, r) => n + need(r), 0);
  const base = sug.base - cardOldPaid - cardNeed;
  // Asgari ödenirse açık ne olur
  const minNeed = mb.rows.reduce((n, r) => n + (r.due > 0 ? dueBudget(r.c.id) * (r.min / r.due) : 0) + approxInterest(data, r.c, r.due, r.min), 0);
  const baseIfMin = sug.base - cardOldPaid - minNeed;
  const investPct = ready === 'none' ? INVEST_PCT.none : INVEST_PCT.entered;
  const invest = base > 0 ? (base * investPct) / 100 : 0;
  const spend = base - invest;
  const life = data.plan.life ?? 60;
  const joy = data.plan.joy ?? 20;

  // Tek ekstre giriş ekranı: borcu olan kartlar alt alta, tutar uygulamadaki rakamla dolu gelir
  const [stmtOpen, setStmtOpen] = useState(false);
  const [stmtIn, setStmtIn] = useState<Record<string, string>>({});
  const debtCards = data.cards.filter((c) => c.kind === 'credit').filter((c) => {
    const st = cardStat(data, c);
    return st.used > 0.005 || cardDueNow(data, c, st) > 0.005;
  });
  function openStmt() {
    setStmtIn(Object.fromEntries(debtCards.map((c) => [c.id, numText(Math.round(cardDueNow(data, c) * 100) / 100, lang)])));
    setStmtOpen(true);
  }
  function saveStmt() {
    for (const c of debtCards) {
      const v = parseNum(stmtIn[c.id] ?? '', lang);
      if (!isFinite(v) || v < 0) continue;
      const was = Math.round(cardDueNow(data, c) * 100) / 100;
      if (Math.abs(v - was) > 0.005) updateCard(c.id, { carry: Math.round(v * 100) / 100, carryAt: today() });
    }
    setBudgetReady(ym, 'entered');
    setStmtOpen(false);
  }

  const [otherIn, setOtherIn] = useState<Record<string, string>>({});
  const monthName = MONTHS[lang][Number(ym.slice(5, 7)) - 1];

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={s.h1}>{L(`Bütçe · ${monthName}`, `Budget · ${monthName}`)}</Text>

        <View style={s.card}>
          <Text style={s.label}>{L('Kalan bütçe', 'Budget left')}</Text>
          <Text style={[s.big, mb.remaining < 0 && { color: '#ff6b6b' }]}>{m(mb.remaining)}</Text>
          <View style={s.line}><Text style={s.lk}>{L('Ay başı', 'Start of month')}</Text><Text style={s.lv}>{num(mb.carry + mb.opening)}</Text></View>
          <View style={s.line}><Text style={s.lk}>{L('Gelir', 'Income')}</Text><Text style={s.lv}>+{num(mb.income)}</Text></View>
          <View style={s.line}><Text style={s.lk}>{L('Gider', 'Expenses')}</Text><Text style={s.lv}>−{num(mb.expense)}</Text></View>
          {mb.adjust ? (
            <View style={s.line}><Text style={s.lk}>{L('Kart ödeme seçimi', 'Card payment choice')}</Text><Text style={s.lv}>{mb.adjust > 0 ? '+' : '−'}{num(Math.abs(mb.adjust))}</Text></View>
          ) : null}
          <Text style={[s.lk, { marginTop: 10 }]}>{L('Gider nereden çıktı', 'Paid from')}</Text>
          <View style={s.line}><Text style={s.lk}>💵 {L('Nakit', 'Cash')}</Text><Text style={s.lv}>{num(mb.bySource.cash)}</Text></View>
          <View style={s.line}><Text style={s.lk}>🏦 {L('Banka', 'Bank')}</Text><Text style={s.lv}>{num(mb.bySource.bank)}</Text></View>
          <View style={s.line}><Text style={s.lk}>💳 {L('Kart', 'Card')}</Text><Text style={s.lv}>{num(mb.bySource.card)}</Text></View>
          {mb.bySource.unpaid > 0 ? (
            <View style={s.line}><Text style={s.lk}>⏳ {L('Henüz ödenmedi', 'Not paid yet')}</Text><Text style={s.lv}>{num(mb.bySource.unpaid)}</Text></View>
          ) : null}
          <Text style={s.hint}>{L('Kartla harcama, ekstre kesildiği gün bütçeden düşer.', 'Card spending counts when the statement is cut.')}</Text>
        </View>

        {/* Öneri: kart ve ödeme girişleri tamamlanmadan verilmez (yoksa fazla bütçe önerilir) */}
        <View style={s.box}>
          <Text style={s.boxT}>💡 {L('Bu ay ne kadar harcayabilirim?', 'How much can I spend this month?')}</Text>
          {!ready ? (
            <>
              <Text style={s.warn}>{L('Bütçe, kart ve ödeme girişlerini bekliyor.', 'Waiting for card and payment entries.')}</Text>
              <Text style={s.note}>{L('Kart ekstrelerini ve bu ayki ödemelerini gir; öneri ondan sonra hesaplanır.', 'Enter card statements and this month’s payments first.')}</Text>
              <View style={[s.row, { marginTop: 10 }]}>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#0B1F4B' }]} onPress={openStmt}>
                  <Text style={[s.btnText, { color: 'white' }]}>{L('Ekstreleri gir', 'Enter statements')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#e8f5ee' }]} onPress={() => setBudgetReady(ym, 'none')}>
                  <Text style={[s.btnText, { color: '#1e8449' }]}>{L('Bu ay ek ödemem yok', 'No extra payments')}</Text>
                </TouchableOpacity>
              </View>
            </>
          ) : base > 0 ? (
            <>
              <Text style={s.bigDark}>{m(base)}</Text>
              <Text style={s.note}>
                {L('Sabit gelir − sabit giderler − kart ödemeleri', 'Fixed income − fixed costs − card payments')}
                {sug.extraSpend > 0 ? L(` (+ ek gelirin %${sug.extraPct}'i)`, ` (+ ${sug.extraPct}% of extra income)`) : ''}
              </Text>
              <View style={s.lineD}><Text style={s.dk}>📈 {L(`Yatırım (%${investPct})`, `Invest (${investPct}%)`)}</Text><Text style={s.dv}>{num(invest)}</Text></View>
              <View style={s.lineD}><Text style={s.dk}>🛒 {L('Yaşam', 'Living')}</Text><Text style={s.dv}>{num((spend * life) / Math.max(1, life + joy))}</Text></View>
              <View style={s.lineD}><Text style={s.dk}>🎉 {L('Keyif', 'Leisure')}</Text><Text style={s.dv}>{num((spend * joy) / Math.max(1, life + joy))}</Text></View>
              {ready === 'none' ? <Text style={s.note}>{L('Bu ay ek ödemen olmadığı için yatırım önerisi %30.', 'No extra payments this month, so 30% goes to investing.')}</Text> : null}
            </>
          ) : (
            <>
              <Text style={[s.bigDark, { color: '#c0392b' }]}>{L(`Bu ay ${num(-base)} açığın var`, `You are ${num(-base)} short this month`)}</Text>
              {mb.rows.length && baseIfMin > base + 1 ? (
                <Text style={s.note}>
                  {baseIfMin > 0
                    ? L(`Kartlarda asgari ödersen açık kapanır, ${num(baseIfMin)} kalır (faiz dahil, yaklaşık).`, `Paying the minimum on cards leaves ${num(baseIfMin)} (approx., incl. interest).`)
                    : L(`Kartlarda asgari ödersen açık ${num(-baseIfMin)} olur (faiz dahil, yaklaşık).`, `Paying the minimum cuts it to ${num(-baseIfMin)} (approx., incl. interest).`)}
                </Text>
              ) : null}
            </>
          )}
          {ready ? (
            <TouchableOpacity onPress={() => setBudgetReady(ym, null)} style={{ marginTop: 10 }}>
              <Text style={s.link}>{ready === 'none' ? L('✓ Bu ay ek ödeme yok · değiştir', '✓ No extra payments · change') : L('✓ Ekstreler girildi · değiştir', '✓ Statements entered · change')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Bu ayki kart ödemeleri: seçim bütçeyi anında değiştirir */}
        {mb.rows.length ? (
          <View style={s.box}>
            <Text style={s.boxT}>💳 {L('Bu ayki kart ödemeleri', 'Card payments this month')}</Text>
            {mb.rows.map((r) => (
              <View key={r.c.id} style={s.cardRow}>
                <View style={s.lineD}>
                  <Text style={s.dk}>{cardLabel(r.c, data.cards, lang)}</Text>
                  <Text style={s.dv}>{m(r.due)}</Text>
                </View>
                <Text style={s.small}>
                  {L(`Asgari ${num(r.min)}`, `Minimum ${num(r.min)}`)}{r.st.carryLeft > 0.005 && r.st.carryLate ? L(' · son ödeme geçti, faiz işliyor', ' · overdue, accruing') : ''}
                </Text>
                <View style={[s.row, { marginTop: 6, flexWrap: 'wrap' }]}>
                  {(['full', 'min', 'other'] as const).map((k) => (
                    <TouchableOpacity
                      key={k}
                      style={[s.chip, r.mode === k && s.chipOn]}
                      onPress={() => {
                        if (k === 'other') setOtherIn({ ...otherIn, [r.c.id]: numText(Math.round(r.pay), lang) });
                        setCardChoice(r.c.id, k === 'full' ? null : { ym, mode: k, ...(k === 'other' ? { amt: r.pay } : {}) });
                      }}
                    >
                      <Text style={[s.chipText, r.mode === k && s.chipTextOn]}>{k === 'full' ? L('Tamamı', 'Full') : k === 'min' ? L('Asgari', 'Minimum') : L('Başka tutar', 'Other')}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {r.mode === 'other' ? (
                  <TextInput
                    style={s.input}
                    value={otherIn[r.c.id] ?? numText(r.pay, lang)}
                    keyboardType="decimal-pad"
                    selectTextOnFocus
                    onChangeText={(v) => {
                      setOtherIn({ ...otherIn, [r.c.id]: v });
                      const n = parseNum(v, lang);
                      if (isFinite(n) && n >= 0) setCardChoice(r.c.id, { ym, mode: 'other', amt: n });
                    }}
                  />
                ) : null}
                <Text style={[s.small, r.interest > 0 && { color: '#c0392b' }]}>
                  {r.after > 0
                    ? L(`Ödeyeceğin ${num(r.pay)} · kalan borç ${num(r.after)} · yaklaşık faiz ${num(r.interest)}`, `Paying ${num(r.pay)} · left ${num(r.after)} · approx. interest ${num(r.interest)}`)
                    : L('Tamamı ödenirse faiz yok', 'No interest if paid in full')}
                </Text>
              </View>
            ))}
            <Text style={s.hint2}>{L('Faiz yaklaşıktır (vergiler dahil). Asgarinin altında kalan kısma gecikme faizi de eklenir.', 'Interest is approximate (taxes incl.). Paying under the minimum adds late interest.')}</Text>
          </View>
        ) : null}

        <TouchableOpacity style={[s.btn, { backgroundColor: '#eef0f6', marginTop: 12 }]} onPress={openStmt}>
          <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Ekstreleri gir / güncelle', 'Enter / update statements')}</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={stmtOpen} transparent animationType="fade" onRequestClose={() => setStmtOpen(false)}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.pop}>
            <Text style={s.sheetTitle}>{L('Bu ayki ekstreler', 'This month’s statements')}</Text>
            <Text style={s.note}>{L('Borcu olan kartlar. Tutar uygulamadaki rakamla dolu gelir; bankadakiyle farklıysa düzelt.', 'Cards with a balance. Fix the amount if your bank says otherwise.')}</Text>
            <ScrollView style={{ maxHeight: 360, flexShrink: 1 }}>
              {debtCards.map((c) => (
                <View key={c.id} style={[s.row, { alignItems: 'center', marginTop: 10 }]}>
                  <Text style={[s.dk, { flex: 1 }]}>{cardLabel(c, data.cards, lang)}</Text>
                  <TextInput style={[s.input, { flex: 1, marginTop: 0 }]} value={stmtIn[c.id] ?? ''} onChangeText={(v) => setStmtIn({ ...stmtIn, [c.id]: v })} keyboardType="decimal-pad" selectTextOnFocus />
                </View>
              ))}
              {!debtCards.length ? <Text style={s.note}>{L('Borcu olan kart yok.', 'No card balances.')}</Text> : null}
            </ScrollView>
            <TouchableOpacity
              style={{ marginTop: 12 }}
              onPress={() => {
                saveStmt();
                router.navigate('/?add=expense');
              }}
            >
              <Text style={s.link}>+ {L('Başka ödeme ekle (kira, fatura, borç...)', 'Add another payment')}</Text>
            </TouchableOpacity>
            <View style={[s.row, { marginTop: 16 }]}>
              <TouchableOpacity style={[s.btn, { backgroundColor: '#eef0f6' }]} onPress={() => setStmtOpen(false)}>
                <Text style={[s.btnText, { color: '#5b6785' }]}>{L('Vazgeç', 'Cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btn, { backgroundColor: '#0B1F4B' }]} onPress={saveStmt}>
                <Text style={[s.btnText, { color: 'white' }]}>{L('Kaydet', 'Save')}</Text>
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
  h1: { fontSize: 26, fontWeight: '700', color: '#0B1F4B', marginBottom: 12 },
  card: { backgroundColor: '#0B1F4B', borderRadius: 16, padding: 18 },
  label: { color: '#aab6d6', fontSize: 12 },
  big: { color: 'white', fontSize: 30, fontWeight: '700', marginVertical: 4 },
  line: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  lk: { color: '#aab6d6', fontSize: 13 },
  lv: { color: 'white', fontSize: 13, fontWeight: '700' },
  hint: { color: '#7f8db3', fontSize: 11, marginTop: 10 },
  hint2: { color: '#7a859f', fontSize: 11, marginTop: 10 },
  box: { backgroundColor: 'white', borderRadius: 14, padding: 16, marginTop: 12 },
  boxT: { fontSize: 15, fontWeight: '800', color: '#0B1F4B' },
  bigDark: { fontSize: 24, fontWeight: '800', color: '#0B1F4B', marginTop: 8 },
  warn: { color: '#c0392b', fontWeight: '700', marginTop: 8, fontSize: 14 },
  note: { fontSize: 13, color: '#5b6785', marginTop: 6 },
  link: { color: '#2563eb', fontWeight: '600', fontSize: 13 },
  lineD: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  dk: { color: '#0B1F4B', fontSize: 14 },
  dv: { color: '#0B1F4B', fontSize: 14, fontWeight: '700' },
  small: { color: '#7a859f', fontSize: 12, marginTop: 4 },
  cardRow: { borderTopWidth: 1, borderTopColor: '#eef0f6', paddingTop: 8, marginTop: 10 },
  row: { flexDirection: 'row', gap: 8 },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipText: { color: '#0B1F4B', fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: 'white' },
  input: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, padding: 10, marginTop: 8, fontSize: 16, backgroundColor: 'white' },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { fontWeight: '700', fontSize: 15 },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.45)' },
  pop: { backgroundColor: 'white', borderRadius: 18, padding: 18, width: '100%', maxWidth: 420, maxHeight: '90%' },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#0B1F4B', marginBottom: 6 },
});
