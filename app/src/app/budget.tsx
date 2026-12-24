import { useState } from 'react';
import { router } from 'expo-router';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore, money, today, numLocale, numText, parseNum, monthAdd } from '../store';
import { monthBudget, spendBase } from '../budget';
import { amtOf } from '../Suggest';
import { cardStat, approxInterest } from '../cards';
import { cardDues, carryInfo, cashMonth } from '../cashflow';
import { cardLabel } from '../names';
import { MONTHS } from '../DateField';
import { GROUPS, groupOf, catLabel, subColor } from '../categories';
import { pct } from '../pct';
import BudgetBand from '../BudgetBand';
import MonthTabs from '../MonthTabs';

// Bütçe sayfası: bu ayın gelir / gider / kalan bütçesi, harcama kaynağı, öneri ve bu ayki kart ödemeleri.
// Ana sayfa günlük kayıt içindir; burada "bu ay ne kadar harcayabilirim" sorusu cevaplanır.
const INVEST_PCT = { none: 30, entered: 20 }; // 'Bu ay ek ödemem yok' diyene yatırım önerisi %30, rutin ay %20

export default function Budget() {
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { data, setBudgetReady, updateCard } = useStore();
  const cur0 = today().slice(0, 7);
  // İleriki aylar da gezilebilir (taksitler, sabit gelir/gider, kartla harcamalarla tahmini bütçe); en uzun taksit bitişine kadar
  const lastYm = data.txs.reduce((m, x) => (x.date.slice(0, 7) > m ? x.date.slice(0, 7) : m), monthAdd(cur0, 1));
  // Geriye: ilk kaydın ayına kadar (en az geçen ay)
  const firstYm = data.txs.reduce((m, x) => (x.date.slice(0, 7) < m ? x.date.slice(0, 7) : m), monthAdd(cur0, -1));
  const [ym, setYm] = useState(cur0);
  const isCur = ym === cur0;
  const future = ym > cur0;
  const mb = monthBudget(data, ym, lang);
  const prev = monthBudget(data, monthAdd(ym, -1), lang);
  const cur = data.currency;
  const num = (n: number) => new Intl.NumberFormat(numLocale(), { maximumFractionDigits: 0 }).format(n);
  const m = (n: number) => money(n, cur);
  const ready = data.budgetReady?.[cur0];

  // Öneri: sabit gelir − sabit gider (+ ek gelirin payı) − bu ay ödenen eski kart borçları; Kalan bütçeyi aşmaz
  const sb = spendBase(monthBudget(data, cur0, lang), data.plan, amtOf(data));
  const base = sb.base;
  const investPct = ready === 'none' ? INVEST_PCT.none : INVEST_PCT.entered;
  const invest = base > 0 ? (base * investPct) / 100 : 0;
  const spend = base - invest;

  // Tek ekstre giriş ekranı: borcu olan kartlar alt alta, tutar uygulamadaki rakamla dolu gelir
  const [stmtOpen, setStmtOpen] = useState(false);
  const [stmtIn, setStmtIn] = useState<Record<string, string>>({});
  // Kartın sıradaki ödemesi (kesilmiş ekstre + dönem harcaması): ana sayfadaki ilk ödenecek satırıyla aynı rakam
  const dueList = cardDues(data, monthAdd(cur0, 1), lang);
  const dueOf = (id: string) => dueList.filter((x) => x.cardDue === id).sort((a, b) => (a.date < b.date ? -1 : 1))[0]?.amount ?? 0;
  const debtCards = data.cards.filter((c) => c.kind === 'credit' && (cardStat(data, c).used > 0.005 || dueOf(c.id) > 0.005));
  function openStmt() {
    setStmtIn(Object.fromEntries(debtCards.map((c) => [c.id, numText(dueOf(c.id), lang)])));
    setStmtOpen(true);
  }
  function saveStmt() {
    for (const c of debtCards) {
      const v = parseNum(stmtIn[c.id] ?? '', lang);
      if (!isFinite(v) || v < 0) continue;
      // Yeni ekstre girilince eski erteleme biter; ödeme ayı kartın son ödeme gününden gelir
      if (Math.abs(v - dueOf(c.id)) > 0.005) updateCard(c.id, { carry: Math.round(v * 100) / 100, carryAt: today(), deferYm: undefined });
    }
    setBudgetReady(cur0, 'entered');
    setStmtOpen(false);
  }

  // Sonraki aya ertelenen kart ödemeleri (asgari sonrası kalan ya da Ertele denen ekstre): bütçeden tekrar düşmez, sadece bilgi
  const deferred = data.cards
    .filter((c) => c.kind === 'credit')
    .map((c) => {
      const st = cardStat(data, c);
      // Sadece önceki ekstreden ödenmeyip kalan borç; yeni girilen ekstre ertelenmiş sayılmaz
      const amt = carryInfo(data, c)?.rest ? st.carryLeft : 0;
      return { c, amt: Math.round(amt * 100) / 100, interest: approxInterest(data, c, amt, 0) };
    })
    .filter((x) => x.amt > 0.005);
  const deferredSum = deferred.reduce((n, x) => n + x.amt, 0);
  const [defOpen, setDefOpen] = useState(false);
  const [srcOpen, setSrcOpen] = useState(true);

  // Harcama detayı: ana kalemler (bu ay / geçen ay), çubuk = gelire oranı
  const exps = (b: typeof mb) => b.items.filter((x) => x.type === 'expense' && !x.fromPlan);
  const byGroup = (b: typeof mb) => {
    const r: Record<string, number> = {};
    for (const x of exps(b)) r[groupOf(x.cat)] = (r[groupOf(x.cat)] ?? 0) + x.amount;
    return r;
  };
  const gNow = byGroup(mb);
  const gPrev = byGroup(prev);
  const incBase = mb.income > 0 ? mb.income : 0;
  const pctOf = (v: number, base0: number) => (base0 > 0 ? (v / base0) * 100 : 0);
  const pctTxt = (v: number) => (v > 0 && v < 1 ? pct('<1') : pct(Math.round(v)));
  const barMax = Math.max(1, incBase, ...Object.values(gNow), ...Object.values(gPrev));
  const [catOpen, setCatOpen] = useState<string | null>(null);

  const monthName = (x: string) => MONTHS[lang][Number(x.slice(5, 7)) - 1] + (x.slice(0, 4) !== cur0.slice(0, 4) ? ` ${x.slice(0, 4)}` : '');

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.screen}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={s.h1} numberOfLines={1}>{L('Bütçe', 'Budget')}</Text>
        <View style={[s.row, { marginBottom: 12 }]}>
          <MonthTabs from={firstYm} to={lastYm} value={ym} onPick={setYm} lang={lang} />
        </View>
        {!isCur ? (
          <TouchableOpacity onPress={() => setYm(cur0)} style={{ alignSelf: 'flex-start', marginTop: -4, marginBottom: 10 }}>
            <Text style={s.link}>↩ {L('Bu aya dön', 'Back to this month')}</Text>
          </TouchableOpacity>
        ) : null}

        <BudgetBand mb={mb} ym={ym} lang={lang} currency={cur} leftLabel={L('Kalan bütçe', 'Budget left')} nextCard={cashMonth(data, ym, lang).nextCard}>
          {mb.carry < -0.5 ? (
            <Text style={s.bandNote}>{prev.card > 0.5
                ? L(`Devrin içi: geçen ay kartla harcanan −${num(prev.card)}, kart dışında ${mb.carry + prev.card >= 0 ? 'artan +' : 'açık −'}${num(Math.abs(mb.carry + prev.card))}.`, `Carried over: card spending last month −${num(prev.card)}, everything else ${mb.carry + prev.card >= 0 ? '+' : '−'}${num(Math.abs(mb.carry + prev.card))}.`)
                : L(`Önceki aylardan ${num(-mb.carry)} açık bu aya devretti.`, `A shortfall of ${num(-mb.carry)} carried over from earlier months.`)}</Text>
          ) : null}
          {future ? <Text style={s.bandNote}>{L('Tahmini: her ay tekrarlananlar, taksitler ve bu aya girilen kayıtlar.', 'Estimate: repeating items, installments and entries for this month.')}</Text> : null}
        </BudgetBand>

        {/* Artı Kalan (YNAB mantığı): olduğu gibi sonraki aya devreder ya da birikime aktarılır */}
        {isCur && mb.remaining > 0.5 ? (
          <View style={[s.box, s.rowBetween]}>
            <Text style={[s.note, { flex: 1, marginTop: 0 }]}>{L(`Artan ${num(mb.remaining)} ay sonunda kendiliğinden devreder.`, `${num(mb.remaining)} left carries over by itself.`)}</Text>
            <TouchableOpacity style={s.pill} onPress={() => router.navigate(`/?add=save&amt=${Math.floor(mb.remaining)}`)}>
              <Text style={s.pillT}>{L('Birikime aktar', 'Move to savings')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Bu ay ne kadar harcayabilirim: tek cümle + iki düğme; sonra tek büyük rakam */}
        {isCur ? (
          <View style={s.box}>
            {!ready ? (
              <>
                <Text style={s.boxT}>💡 {L('Bu ay ne kadar harcayabileceğini görmek için kart ekstrelerini gir.', 'Enter your card statements to see how much you can spend.')}</Text>
                <View style={[s.row, { marginTop: 12 }]}>
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#0B1F4B' }]} onPress={openStmt}>
                    <Text style={[s.btnText, { color: 'white' }]}>{L('Ekstreleri gir', 'Enter statements')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#e8f5ee' }]} onPress={() => setBudgetReady(cur0, 'none')}>
                    <Text style={[s.btnText, { color: '#1e8449' }]}>{L('Ek ödemem yok', 'No extra payments')}</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : base > 0 ? (
              <>
                <Text style={s.label2}>{L('Bu ay harcayabileceğin', 'You can spend this month')}</Text>
                <Text style={s.bigDark}>{m(spend)}</Text>
                <Text style={s.small}>{L(`Ayrıca ${num(invest)} (%${investPct}) yatırıma ayırmanı öneririm.`, `Also put ${num(invest)} (${investPct}%) aside to invest.`)}</Text>
              </>
            ) : (
              <Text style={[s.bigDark, { color: '#c0392b' }]}>{L(`Bu ay ${num(-base)} açığın var`, `You are ${num(-base)} short this month`)}</Text>
            )}
            {ready ? (
              <TouchableOpacity onPress={() => setBudgetReady(cur0, null)} style={{ marginTop: 10 }}>
                <Text style={s.link}>{ready === 'none' ? L('✓ Ek ödeme yok · değiştir', '✓ No extra payments · change') : L('✓ Ekstreler girildi · güncelle', '✓ Statements entered · update')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* Harcama detayı: ana kalemler, gelire oranı, geçen ayla karşılaştırma; dokununca alt kalemler */}
        {GROUPS.some((g) => (gNow[g.key] ?? 0) !== 0 || (gPrev[g.key] ?? 0) !== 0) ? (
          <View style={s.box}>
            <Text style={s.boxT}>{L('Harcama detayı', 'Spending details')}</Text>
            {GROUPS.filter((g) => (gNow[g.key] ?? 0) !== 0 || (gPrev[g.key] ?? 0) !== 0).map((g) => {
              const v = gNow[g.key] ?? 0;
              const pv = gPrev[g.key] ?? 0;
              const diff = pv > 0 ? Math.round(((v - pv) / pv) * 100) : null;
              return (
                <TouchableOpacity key={g.key} style={s.catRow} onPress={() => setCatOpen(g.key)} activeOpacity={0.7}>
                  <View style={s.rowBetween}>
                    <Text style={[s.dk, { flex: 1 }]} numberOfLines={1}>{lang === 'tr' ? g.tr : g.en}</Text>
                    <Text style={s.dv}>
                      {num(v)} <Text style={s.pctT}>· {pctTxt(pctOf(v, incBase))}</Text>
                    </Text>
                    <Text style={s.detail}>{L('Detay ›', 'Details ›')}</Text>
                  </View>
                  <View style={s.barTrack}>
                    <View style={[s.bar, { width: `${Math.max(0, Math.min(100, (v / barMax) * 100))}%`, backgroundColor: g.color }]} />
                  </View>
                  <View style={[s.barTrack, { height: 5, marginTop: 2 }]}>
                    <View style={[s.bar, { width: `${Math.max(0, Math.min(100, (pv / barMax) * 100))}%`, backgroundColor: '#c8cedb' }]} />
                  </View>
                  <Text style={s.small}>
                    {L(`Geçen ay ${num(pv)}`, `Last month ${num(pv)}`)}
                    {diff !== null && diff !== 0 ? (diff > 0 ? ` · ▲ ${pct(diff)}` : ` · ▼ ${pct(-diff)}`) : ''}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <Text style={s.hint2}>{L('Renkli çubuk bu ay, gri çubuk geçen ay. Yüzde: gelirin ne kadarı.', 'Colored bar this month, grey last month. Percent of income.')}</Text>
          </View>
        ) : null}

        {/* Ödeme nasıl yapıldı: açık gelir, başlığa dokununca kapanır */}
        {mb.expense > 0 ? (
          <TouchableOpacity style={s.box} onPress={() => setSrcOpen(!srcOpen)} activeOpacity={0.7}>
            <View style={s.rowBetween}>
              <Text style={s.boxT}>{L('Ödeme nasıl yapıldı', 'How it was paid')}</Text>
              <Text style={[s.dk, { fontWeight: '700' }]}>{srcOpen ? '▴' : '▾'}</Text>
            </View>
            {srcOpen ? (
              <>
                <View style={[s.lineD, { marginTop: 10 }]}><Text style={[s.dk, { fontSize: 15 }]}>💵 {L('Nakit', 'Cash')}</Text><Text style={[s.dv, { fontSize: 15 }]}>{num(mb.bySource.cash)}</Text></View>
                <View style={[s.lineD, { marginTop: 10 }]}><Text style={[s.dk, { fontSize: 15 }]}>🏦 {L('Banka', 'Bank')}</Text><Text style={[s.dv, { fontSize: 15 }]}>{num(mb.bySource.bank)}</Text></View>
                <View style={[s.lineD, { marginTop: 10 }]}><Text style={[s.dk, { fontSize: 15 }]}>💳 {L('Kart', 'Card')}</Text><Text style={[s.dv, { fontSize: 15 }]}>{num(mb.bySource.card)}</Text></View>
                {mb.bySource.unpaid > 0 ? (
                  <View style={[s.lineD, { marginTop: 10 }]}><Text style={[s.dk, { fontSize: 15 }]}>⏳ {L('Henüz ödenmedi', 'Not paid yet')}</Text><Text style={[s.dv, { fontSize: 15 }]}>{num(mb.bySource.unpaid)}</Text></View>
                ) : null}
                <Text style={s.hint2}>{L('Kartla harcama, çekildiği ayın bütçesinden düşer. Kart borcu ödemesi gider değildir.', 'Card spending counts in the month it is made. Paying the card is not an expense.')}</Text>
              </>
            ) : null}
          </TouchableOpacity>
        ) : null}

        {/* Sonraki aya ertelenen kart ödemeleri: tek kapalı satır, dokununca kartlar */}
        {isCur && deferredSum > 0 ? (
          <TouchableOpacity style={s.box} onPress={() => setDefOpen(!defOpen)} activeOpacity={0.7}>
            <View style={s.rowBetween}>
              <Text style={[s.dk, { flex: 1 }]}>{L('Sonraki aya ertelenen kart ödemeleri', 'Card payments moved to next month')}</Text>
              <Text style={s.dv}>{num(deferredSum)} {defOpen ? '▴' : '▾'}</Text>
            </View>
            {defOpen
              ? deferred.map((x) => (
                  <View key={x.c.id} style={s.lineD}>
                    <Text style={s.dk}>{cardLabel(x.c, data.cards, lang)}</Text>
                    <Text style={s.dv}>
                      {num(x.amt)}
                      {x.interest >= 1 ? <Text style={s.pctT}>{L(` · faiz ~${num(x.interest)}/ay`, ` · ~${num(x.interest)}/mo interest`)}</Text> : null}
                    </Text>
                  </View>
                ))
              : null}
            {defOpen ? <Text style={s.hint2}>{L('Harcama zaten çekildiği ayda sayıldı; bu borç bütçeden tekrar düşmez, faizi işler.', 'Already counted when spent; it is not deducted again, interest applies.')}</Text> : null}
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity style={[s.box, s.rowBetween]} onPress={() => router.navigate('/invest')} activeOpacity={0.7}>
          <Text style={s.dk}>📊 {L('Finansal durum', 'Net worth')}</Text>
          <Text style={s.link}>→</Text>
        </TouchableOpacity>
        {isCur && ready ? (
          <TouchableOpacity style={{ marginTop: 14, alignSelf: 'center' }} onPress={openStmt}>
            <Text style={s.link}>{L('Ekstreleri gir / güncelle', 'Enter / update statements')}</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      {/* Kategori detayı: tam sayfa, alt kalemler tutar + gelire oranı (küçük: giderdeki payı) */}
      <Modal visible={catOpen !== null} animationType="slide" onRequestClose={() => setCatOpen(null)}>
        <SafeAreaView style={s.screen}>
          {catOpen
            ? (() => {
                const g = GROUPS.find((x) => x.key === catOpen)!;
                const list = exps(mb).filter((x) => groupOf(x.cat) === catOpen);
                const plist = exps(prev).filter((x) => groupOf(x.cat) === catOpen);
                const subs: Record<string, number> = {};
                const psubs: Record<string, number> = {};
                for (const x of list) subs[x.cat ?? catOpen] = (subs[x.cat ?? catOpen] ?? 0) + x.amount;
                for (const x of plist) psubs[x.cat ?? catOpen] = (psubs[x.cat ?? catOpen] ?? 0) + x.amount;
                const keys = [...new Set([...Object.keys(subs), ...Object.keys(psubs)])].sort((a, b) => (subs[b] ?? 0) - (subs[a] ?? 0));
                const total = gNow[catOpen] ?? 0;
                const mx = Math.max(1, ...keys.map((k) => Math.max(subs[k] ?? 0, psubs[k] ?? 0)));
                return (
                  <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
                    <View style={[s.row, { alignItems: 'center' }]}>
                      <Text style={[s.h1, { flex: 1, marginBottom: 0 }]}>{lang === 'tr' ? g.tr : g.en} · {monthName(ym)}</Text>
                      <TouchableOpacity onPress={() => setCatOpen(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                        <Text style={{ fontSize: 28, color: '#5b6785' }}>×</Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={s.note}>
                      {num(total)} · {L(`gelirin ${pctTxt(pctOf(total, incBase))}`, `${pctTxt(pctOf(total, incBase))} of income`)} · {L(`giderin ${pctTxt(pctOf(total, mb.expense))}`, `${pctTxt(pctOf(total, mb.expense))} of spending`)}
                    </Text>
                    <View style={s.box}>
                      {keys.map((k) => {
                        const v = subs[k] ?? 0;
                        const pv = psubs[k] ?? 0;
                        return (
                          <View key={k} style={s.catRow}>
                            <View style={s.rowBetween}>
                              <Text style={s.dk}>{k === catOpen ? L('Diğer / genel', 'General') : catLabel(k, lang)}</Text>
                              <Text style={s.dv}>
                                {num(v)} <Text style={s.pctT}>· {pctTxt(pctOf(v, incBase))}</Text>
                              </Text>
                            </View>
                            <View style={s.barTrack}>
                              <View style={[s.bar, { width: `${Math.max(0, Math.min(100, (v / mx) * 100))}%`, backgroundColor: subColor(k) }]} />
                            </View>
                            <View style={[s.barTrack, { height: 5, marginTop: 2 }]}>
                              <View style={[s.bar, { width: `${Math.max(0, Math.min(100, (pv / mx) * 100))}%`, backgroundColor: '#c8cedb' }]} />
                            </View>
                            <Text style={s.small}>
                              {L(`giderin ${pctTxt(pctOf(v, mb.expense))}`, `${pctTxt(pctOf(v, mb.expense))} of spending`)} · {L(`geçen ay ${num(pv)}`, `last month ${num(pv)}`)}
                            </Text>
                          </View>
                        );
                      })}
                      {!keys.length ? <Text style={s.note}>—</Text> : null}
                    </View>
                  </ScrollView>
                );
              })()
            : null}
        </SafeAreaView>
      </Modal>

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
  detail: { fontSize: 12, color: '#6c4fd8', fontWeight: '700', backgroundColor: '#f3efff', borderRadius: 8, paddingVertical: 3, paddingHorizontal: 8, overflow: 'hidden' },
  bandNote: { color: '#aab6d6', fontSize: 11, marginTop: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  pill: { backgroundColor: '#e8f5ee', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 16 },
  pillT: { color: '#1e8449', fontWeight: '700', fontSize: 13 },
  label2: { color: '#5b6785', fontSize: 13 },
  catRow: { marginTop: 12 },
  pctT: { color: '#7a859f', fontSize: 12, fontWeight: '600' },
  barTrack: { height: 9, backgroundColor: '#f0f2f7', borderRadius: 5, overflow: 'hidden', marginTop: 6 },
  bar: { height: '100%', borderRadius: 5 },
});
