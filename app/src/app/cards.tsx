import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { webNarrow } from '../web';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useStore, money, parseNum, today, showDate, numLocale } from '../store';
import type { Card, CardKind, Item } from '../store';
import { nextDue } from '../cashflow';
import AmountEdit from '../AmountEdit';
import { cardStat, cardInterest, limitColor, loanGroups, gunPosition, TR_CARD_RATES, cashOnHand } from '../cards';
import type { CardInterest } from '../cards';
import { cardLabel, loanName } from '../names';
import BankBadge from '../BankBadge';
import PayChips from '../PayChips';
import { DateField } from '../DateField';
import type { LoanGroup } from '../cards';
import { DEBT_UNITS, debtValue, isGoldUnit, unitLabel } from '../debts';
import { cachedPrices, refreshPrices } from '../prices';
import type { Prices } from '../prices';
import type { Debt } from '../store';
import { catLabel, LOAN_CATS } from '../categories';
import { confirmAction, notify } from '../confirm';
import { showToast } from '../toast';

// Kartlar: kredi kartları (limit, ekstre, son ödeme) ve banka kartları (bakiye).
// Kartla yapılan harcama gider sayılır; ekstre ödemesi gider değil, borç kapatmadır.
type Form = { kind: CardKind; bank: string; name: string; limit: string; cutDay: string; dueDay: string; balance: string; used: string; carry: string; rate: string };
const emptyForm: Form = { kind: 'credit', bank: '', name: '', limit: '', cutDay: '', dueDay: '', balance: '', used: '', carry: '', rate: '' };

export default function Cards() {
  const insets = useSafeAreaInsets();
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { addTransfer, removeTransfer } = useStore();
  const [draw, setDraw] = useState<null | { from: string; amt: string; err: string }>(null); // Para çek
  const { data, addCard, updateCard, removeCard, addCardPay, removeCardPay, addTx, updateLoan, closeLoan, removeTxGroup, setLoanMeta, addDebt, updateDebt, removeDebt, unCardLoan } = useStore();
  const [loanId, setLoanId] = useState<string | null>(null); // açık kredi (taksit grubu)
  const [loanAmt, setLoanAmt] = useState('');
  const [loanDay, setLoanDay] = useState('');
  const [loanPrin, setLoanPrin] = useState(''); // çekilen tutar
  const [loanTot, setLoanTot] = useState(''); // toplam geri ödeme (banka)
  const [loanFeeS, setLoanFeeS] = useState(''); // masraf
  const [loanErr, setLoanErr] = useState('');
  const [loanEdit, setLoanEdit] = useState(false); // kredi penceresi: false bilgi, true düzenleme
  const cur = data.currency;
  // Kartın içindeki küçük kutular için kuruşsuz
  const fmt0 = (n: number) => {
    try {
      return new Intl.NumberFormat(numLocale(), { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n);
    } catch {
      return `${Math.round(n)} ${cur}`;
    }
  };

  const [form, setForm] = useState<Form | null>(null); // kart ekle / düzenle
  const [editId, setEditId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null); // detay
  const [action, setAction] = useState<null | 'pay' | 'diff' | 'balance'>(null);
  // Ekstre farkı: 'open' = bu dönem (henüz kesilmedi, bugüne yazılır), 'last' = son kesilen ekstre
  const [diffPer, setDiffPer] = useState<'open' | 'last'>('open');
  const [stmtItem, setStmtItem] = useState<Item | null>(null); // ekstre tutarı girişi
  const [debtMode, setDebtMode] = useState<'' | 'same' | 'more'>('');
  const [amount, setAmount] = useState('');
  const [from, setFrom] = useState<string>(''); // ödeme hangi hesaptan ('' = nakit)
  const [err, setErr] = useState('');
  const [showAllTx, setShowAllTx] = useState(false);
  const [addMenu, setAddMenu] = useState(false);
  // Alacak / verecek
  const [debtForm, setDebtForm] = useState<null | { id?: string; person: string; dir: Debt['dir']; unit: string; qty: string; note: string; due: string; moved: boolean; pay: string }>(null); // due: ödeme günü ('' yok); moved: para hesaba girdi / hesaptan çıktı (yeni kayıtta)
  const [debtErr, setDebtErr] = useState('');
  const [settle, setSettle] = useState<null | { amt: string; pay: string; none: boolean }>(null); // alacak/verecek kapatma: nasıl ödendi
  const [prices, setPrices] = useState<Prices>({});
  const needGold = data.debts.some((x) => isGoldUnit(x.unit));
  useEffect(() => {
    let live = true;
    (async () => {
      const old = await cachedPrices();
      if (live) setPrices(old);
      if (!data.debts.length) return;
      const r = await refreshPrices(old, data.assets, data.currency, needGold);
      if (live) setPrices(r.prices);
    })();
    return () => {
      live = false;
    };
  }, [data.debts.length, needGold, data.currency]);

  const open = data.cards.find((c) => c.id === openId) ?? null;

  // Krediler, avanslar, finansmanlar ve günler: taksit kayıtlarından özet
  const now = today();
  type LoanRow = LoanGroup & { advance: boolean; bank: string; color: string };
  const loanMap: Record<string, LoanRow> = {};
  for (const g of loanGroups(data, now)) {
    // Bölüm başlığı türü söylüyor; satırda sadece banka / firma adı (nakit avansta tür kalsın, karıştırılmasın)
    const kind = g.cat === 'advance' ? L('Taksitli nakit avans · ', 'Installment cash advance · ') : '';
    const color = g.cat === 'finance' ? '#6c3483' : g.cat === 'advance' ? '#7d3c98' : g.cat === 'gun' ? '#b7950b' : '#7f8c8d';
    loanMap[g.g] = { ...g, advance: g.cat === 'advance', bank: kind + ((g.cat === 'debt' || g.cat === 'advance' ? loanName(g.tag, lang) : g.tag) || L('Kredi', 'Loan')), color };
  }
  const loans = Object.values(loanMap).filter((x) => x.left > 0 || x.late > 0).sort((a, b) => b.rest - a.rest);
  // Kapanan krediler: kalan taksiti olmayanlar (erken kapatılan ya da süresi biten)
  const closed = Object.values(loanMap).filter((x) => x.left === 0 && x.late === 0).sort((a, b) => ((a.payDate ?? a.last) < (b.payDate ?? b.last) ? 1 : -1));
  const [showClosed, setShowClosed] = useState(false);
  const [closing, setClosing] = useState<null | { amt: string; date: string }>(null);
  const debits = data.cards.filter((c) => c.kind === 'debit');

  const numTxt = (n: number) => (lang === 'tr' ? String(n).replace('.', ',') : String(n));

  // Kredi özeti: bankanın toplam geri ödemesi yazıldıysa o esas alınır (girilmemiş eski taksitler aradaki farkı taşır).
  // Faiz = toplam geri ödeme − çekilen; maliyet = faiz + masraf; yıllık oran taksitlerden (bankaların yıllık maliyet oranı mantığı).
  function loanCost(g: string, principal: number, totalRepay?: number, fee0?: number) {
    const grp = data.txs.filter((t) => t.inst?.g === g).sort((a, b) => a.inst!.i - b.inst!.i);
    if (!grp.length || !(principal > 0)) return undefined;
    const n = grp[0].inst!.n;
    const minI = grp[0].inst!.i;
    const byI = new Map(grp.map((t) => [t.inst!.i, t.amount]));
    const pays = Array.from({ length: n }, (_, k) => byI.get(k + 1) ?? grp[0].amount);
    const computed = pays.reduce((a, b) => a + b, 0);
    const instTotal = totalRepay && totalRepay > 0 ? totalRepay : computed;
    // Banka rakamıyla fark varsa (ör. ilk taksit farklıydı) girilmemiş eski taksitlere dağıt
    const diff = instTotal - computed;
    if (Math.abs(diff) > 0.01) {
      const early = minI > 1 ? minI - 1 : 1;
      for (let k = 0; k < early; k++) pays[k] += diff / early;
    }
    const fee = fee0 ?? grp[0].fee ?? 0;
    const interest = instTotal - principal;
    const pv = (r: number) => pays.reduce((sum, p, k) => sum + p / Math.pow(1 + r, k + 1), 0) + fee;
    let yearly: number | undefined;
    if (instTotal + fee > principal) {
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 80; k++) {
        const mid = (lo + hi) / 2;
        if (pv(mid) > principal) lo = mid;
        else hi = mid;
      }
      yearly = Math.pow(1 + lo, 12) - 1;
    }
    const t0 = today();
    const fut = grp.filter((t) => t.date >= t0);
    const rest = fut.reduce((a, t) => a + t.amount, 0);
    return { instTotal, fee, interest, totalCost: interest + fee, yearly, rest, left: fut.length, paid: instTotal - rest, total: instTotal + fee, cost: interest + fee };
  }

  function startAdd(kind: 'credit' | 'debit' = 'credit') {
    setEditId(null);
    setForm({ ...emptyForm, kind });
    setErr('');
  }
  function startEdit(c: Card) {
    setEditId(c.id);
    setForm({
      kind: c.kind,
      bank: c.bank,
      name: c.name,
      limit: c.limit ? String(c.limit) : '',
      cutDay: c.cutDay ? String(c.cutDay) : '',
      dueDay: c.dueDay ? String(c.dueDay) : '',
      // Kayıtlardan hesaplanan güncel bakiye (son mutabakattaki değer değil); değiştirilmezse mutabakat yapılmaz
      balance: c.kind === 'debit' ? numTxt(Math.round(cardStat(data, c).balance * 100) / 100) : '',
      used: c.kind === 'credit' ? String(Math.round(cardStat(data, c).used * 100) / 100) : '',
      carry: c.kind === 'credit' && cardStat(data, c).carryLeft > 0 ? String(Math.round(cardStat(data, c).carryLeft * 100) / 100) : '',
      rate: c.rate ? numTxt(c.rate) : '',
    });
    setErr('');
  }
  function saveCard() {
    if (!form) return;
    const day = (s: string) => {
      const n = Number(s);
      return Number.isInteger(n) && n >= 1 && n <= 31 ? n : NaN;
    };
    if (!form.bank.trim()) return setErr(L('Banka adını yaz', 'Enter the bank name'));
    if (form.kind === 'credit') {
      const limit = parseNum(form.limit, lang);
      const cutDay = day(form.cutDay);
      const dueDay = day(form.dueDay);
      if (!isFinite(limit) || limit <= 0) return setErr(L('Kart limitini yaz', 'Enter the card limit'));
      if (!isFinite(cutDay)) return setErr(L('Hesap kesim günü 1-31 arası olmalı', 'Statement day must be 1-31'));
      if (!isFinite(dueDay)) return setErr(L('Son ödeme günü 1-31 arası olmalı', 'Due day must be 1-31'));
      const usedN = form.used.trim() ? parseNum(form.used, lang) : undefined;
      const carryN = form.carry.trim() ? parseNum(form.carry, lang) : 0;
      if (usedN !== undefined && !(usedN >= 0)) return setErr(L('Kullanılan limiti sayı olarak yaz', 'Enter the used amount as a number'));
      if (!(carryN >= 0)) return setErr(L('Ekstre borcunu sayı olarak yaz', 'Enter the unpaid statement as a number'));
      const rateN = form.rate.trim() ? parseNum(form.rate.replace('%', ''), lang) : undefined;
      if (rateN !== undefined && !(rateN > 0 && rateN < 50)) return setErr(L('Faiz oranını aylık yüzde olarak yaz (ör. 3,58)', 'Enter the monthly rate in percent (e.g. 3.5)'));
      const old = editId ? data.cards.find((x) => x.id === editId) : undefined;
      // Kullanılan limit bankadakiyle eşitlenir: uygulamadaki harcamalar dışındaki kısım açılış borcu olur
      const base = old ? cardStat(data, old).base : 0;
      const oldCarry = old ? cardStat(data, old).carryLeft : 0;
      const c = {
        kind: 'credit' as const,
        bank: form.bank.trim(),
        name: form.name.trim(),
        limit,
        cutDay,
        dueDay,
        ...(usedN !== undefined ? { opening: Math.round((usedN - base) * 100) / 100 } : {}),
        ...(Math.abs(carryN - oldCarry) > 0.005 ? { carry: carryN, carryAt: today(), deferYm: undefined } : {}),
        // Tutar ya da günler elle değişince satırdaki kalemle yazılmış ekstre günleri geçersiz
        ...(Math.abs(carryN - oldCarry) > 0.005 || cutDay !== old?.cutDay || dueDay !== old?.dueDay ? { carryCover: undefined, carryDue: undefined, carryRest: undefined } : {}),
        rate: rateN,
      };
      if (editId) updateCard(editId, c);
      else addCard(c);
    } else {
      const bal = form.balance.trim() ? parseNum(form.balance, lang) : 0;
      if (!isFinite(bal)) return setErr(L('Bakiyeyi sayı olarak yaz', 'Enter the balance as a number'));
      const c = { kind: 'debit' as const, bank: form.bank.trim(), name: form.name.trim() };
      if (editId) {
        const old = data.cards.find((x) => x.id === editId);
        // Bakiye değiştiyse yeni başlangıç noktası olur (formda güncel hesaplanan bakiye gösterilir)
        const now0 = old ? Math.round(cardStat(data, old).balance * 100) / 100 : NaN;
        updateCard(editId, Math.abs(now0 - bal) < 0.005 ? c : { ...c, balance: bal, balanceAt: Date.now() });
      } else addCard({ ...c, balance: bal, balanceAt: Date.now() });
    }
    setForm(null);
  }

  // Kart için girilen toplam borç bankadan alındıysa bu dönemin harcamasını zaten içerir; fark bir de üstüne eklenirse
  // borç iki kez sayılır. Uygulama bunu bilemez: açılış borcu olan kartta bankadaki toplam sorulur.
  const diffAdd = (() => {
    if (action !== 'diff' || !open || !((open.opening ?? 0) > 0.005)) return 0;
    const st = cardStat(data, open);
    const d = Math.round((parseNum(amount, lang) - (diffPer === 'open' ? st.openPeriod : st.lastStatement)) * 100) / 100;
    return d > 0 ? d : 0;
  })();
  function startAction(a: 'pay' | 'diff' | 'balance', c: Card) {
    const st = cardStat(data, c);
    setAction(a);
    setErr('');
    setFrom('');
    setDiffPer('open');
    setDebtMode('');
    setAmount(a === 'pay' && st.toPay > 0 ? String(Math.round(st.toPay * 100) / 100) : a === 'balance' ? String(Math.round(st.balance * 100) / 100) : '');
  }
  function doAction() {
    if (!open || !action) return;
    const n = parseNum(amount, lang);
    if (!isFinite(n) || (action !== 'balance' && n <= 0)) return setErr(L('Geçerli bir tutar yaz', 'Enter a valid amount'));
    const st = cardStat(data, open);
    if (action === 'pay') {
      addCardPay({ cardId: open.id, amount: n, date: today(), from: from || undefined });
      showToast(L(`${money(n, cur)} kart ödemesi kaydedildi`, `${money(n, cur)} card payment saved`));
    } else if (action === 'diff') {
      // Ekstrede olup uygulamaya girilmemiş harcamalar: fark gider olarak eklenir
      // Bu dönem: bugüne yazılır (ekstre kesilince bütçeye düşer); son ekstre: kesim gününe yazılır
      const rec = diffPer === 'open' ? st.openPeriod : st.lastStatement;
      const diff = Math.round((n - rec) * 100) / 100;
      if (diff <= 0) return setErr(L('Girdiğin tutar uygulamadaki harcamalardan büyük değil; eklenecek fark yok.', 'Not larger than recorded spending; nothing to add.'));
      if (diffAdd && !debtMode) return setErr(L('Bankadaki toplam kart borcunu seç', 'Pick the total balance your bank shows'));
      // Toplam aynı kalacaksa fark, kayıtsız eski borçtan (opening) harcamaya taşınır
      if (diffAdd && debtMode === 'same') updateCard(open.id, { opening: Math.round(((open.opening ?? 0) - diff) * 100) / 100 });
      const date = diffPer === 'open' ? today() : st.lastCut;
      addTx({ type: 'expense', title: catLabel('other', lang), cat: 'other', tag: diffPer === 'open' ? L('Kayıtsız harcama (bu dönem)', 'Unrecorded spending (this period)') : L('Kayıtsız harcama (ekstre farkı)', 'Unrecorded spending (statement difference)'), amount: diff, date, pay: open.id });
      // Onay alttaki şeritte; kart penceresi kendiliğinden kapanır
      showToast(L(`${money(diff, cur)} kartla harcama eklendi`, `${money(diff, cur)} card spending added`), L(`${showDate(date)} tarihine, ${cardLabel(open, data.cards, lang)}`, `On ${showDate(date)}, ${cardLabel(open, data.cards, lang)}`));
      setAction(null);
      setOpenId(null);
      return;
    } else {
      updateCard(open.id, { balance: n, balanceAt: Date.now() });
    }
    setAction(null);
  }

  // Faiz sayacı: son ödeme günü geçmiş, tamamı ödenmemiş ekstre için tahmini faiz
  const interestOf = (c: Card, st0: ReturnType<typeof cardStat>) => cardInterest(data, c, st0, now);
  const pctTxt = (n: number) => '%' + numTxt(Math.round(n * 100) / 100);
  function interestBox(f: CardInterest, full: boolean) {
    const ddmm = showDate(f.stmtDate).slice(0, 5);
    return (
      <View style={[s.intBox, full && s.intBoxFull]}>
        <Text style={[s.intHead, full && { color: '#7a4b00' }]}>
          {L(`${money(f.left, cur)} ödenmedi, faiz işliyor`, `${money(f.left, cur)} unpaid, interest is accruing`)}
        </Text>
        <Text style={[s.intLine, full && { color: '#5c3a00' }]}>
          {f.days > 0
            ? L(`Son ${f.days} günde tahmini ~${money(f.soFar, cur)}`, `Last ${f.days} days: est. ~${money(f.soFar, cur)}`)
            : L('Bugün başladı', 'Started today')}
          {L(` · Ekstre gününe kadar tahmini ~${money(f.toStmt, cur)} faiz eklenir${f.tax ? ' (vergiler dahil)' : ''}.`, ` · ~${money(f.toStmt, cur)} interest expected by the ${ddmm} statement${f.tax ? ' (incl. taxes)' : ''}.`)}
        </Text>
        {full ? (
          <Text style={s.intNote}>
            {L(
              `Aylık ${pctTxt(f.rate)} ${f.custom ? '(senin girdiğin oran)' : `(TCMB azami oranı, ${f.stmtTotal < 30000 ? '30.000 TL altı' : f.stmtTotal < 180000 ? '30.000–180.000 TL' : '180.000 TL üzeri'} dönem borcu)`}${f.tax ? ' + KKDF ve BSMV' : ''} ile hesaplandı; bankanın tutarı biraz farklı olabilir. Kalanı erken ödersen o günden sonra faiz işlemez. Oranı Düzenle'den değiştirebilirsin.`,
              `Monthly ${pctTxt(f.rate)}${f.custom ? ' (your rate)' : ' (CBRT maximum)'}${f.tax ? ' + taxes' : ''}; your bank's figure may differ a little. Paying the rest early stops further interest. Change the rate under Edit.`
            )}
          </Text>
        ) : null}
      </View>
    );
  }

  function cardView(c: Card) {
    const st = cardStat(data, c);
    const credit = c.kind === 'credit';
    return (
      <TouchableOpacity key={c.id} style={[s.card, { backgroundColor: credit ? '#0B1F4B' : '#0f5c55' }]} onPress={() => { setOpenId(c.id); setShowAllTx(false); }} activeOpacity={0.85}>
        <View style={s.cardTop}>
          <BankBadge bank={c.bank} />
          <Text style={s.bank} numberOfLines={1}>
            {cardLabel(c, data.cards, lang)}
          </Text>
          <Text style={s.kind}>{credit ? L('Kredi kartı', 'Credit card') : L('Banka hesabı', 'Bank account')}</Text>
        </View>
        {credit ? (
          <>
            <View style={s.amtRow}>
              <Text style={[s.big, st.available < 0 && { color: '#ff6b6b' }]}>{money(st.available, cur)}</Text>
              <Text style={s.lbl}>{L('kalan limit', 'available')}</Text>
            </View>
            <View style={s.track}>
              <View style={{ width: `${Math.min(100, st.ratio * 100)}%`, height: '100%', backgroundColor: limitColor(st.ratio), borderRadius: 4 }} />
            </View>
            <Text style={s.small}>
              {L('Limit', 'Limit')} {money(c.limit ?? 0, cur)} · {L('kullanılan', 'used')} {money(st.used, cur)}
            </Text>
            {st.carryLeft > 0 ? (
              st.carryLate ? (
                interestOf(c, st) ? null : <Text style={s.carryWarn}>⚠ {L(`Ekstreden kalan ${money(st.carryLeft, cur)} · faiz işliyor`, `Unpaid statement ${money(st.carryLeft, cur)} · interest accrues`)}</Text>
              ) : (
                <Text style={[s.carryWarn, { backgroundColor: '#FFD60A', color: '#0B1F4B' }]}>
                  {L(`Ödenecek ekstre ${money(st.carryLeft, cur)} · son ödeme ${showDate(c.carryDue ?? st.due)}`, `Statement ${money(st.carryLeft, cur)} · due ${showDate(c.carryDue ?? st.due)}`)}
                </Text>
              )
            ) : null}
            {interestOf(c, st) ? interestBox(interestOf(c, st)!, false) : null}
            {/* Ekstre tutarı elle girildiyse yukarıdaki satır yeter; uygulamadaki toplam ikinci bir rakam olmasın */}
            {st.toPay > 0 && !(c.carryDue && st.carryLeft > 0) ? (
              <Text style={[s.due, st.daysToDue <= 3 && { color: '#ff6b6b' }]}>
                {L('Ödenecek', 'To pay')} {money(st.toPay, cur)} · {L('son ödeme', 'due')} {showDate(st.due)}{' '}
                {st.daysToDue >= 0 ? L(`(${st.daysToDue} gün kaldı)`, `(${st.daysToDue} days left)`) : L('(gecikti)', '(overdue)')}
              </Text>
            ) : (
              <Text style={s.due}>
                {L('Bu dönem', 'This period')} {money(st.openPeriod, cur)} · {L('kesim', 'statement')} {showDate(st.nextCut).slice(0, 5)} · {L('son ödeme', 'due')} {showDate(st.nextDue).slice(0, 5)}
              </Text>
            )}
          </>
        ) : (
          <>
            <View style={s.amtRow}>
              <Text style={[s.big, st.balance < 0 && { color: '#ff6b6b' }]}>{money(st.balance, cur)}</Text>
              <Text style={s.lbl}>{L('bakiye', 'balance')}</Text>
            </View>
          </>
        )}
      </TouchableOpacity>
    );
  }

  const openTxs = open
    ? (() => {
        // Önce bugüne kadar olanlar (en yenisi üstte), sonra gelecek taksitler (en yakını önce)
        const all = data.txs.filter((x) => x.pay === open.id);
        const t = today();
        const past = all.filter((x) => x.date <= t).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
        const future = all.filter((x) => x.date > t).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
        return [...past, ...future];
      })()
    : [];
  const openPays = open ? data.cardPays.filter((x) => x.cardId === open.id).slice(0, 10) : [];
  const st = open ? cardStat(data, open) : null;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f4f6fb' }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={s.headRow}>
          <Text style={s.h1}>{L('Cüzdan', 'Wallet')}</Text>
          <TouchableOpacity style={s.addBtn} onPress={() => setAddMenu(true)}>
            <Text style={s.addText}>{L('+ Ekle', '+ Add')}</Text>
          </TouchableOpacity>
        </View>
        {/* Açıklama sadece ilk kullanımda; kart eklendikten sonra yer kaplamasın */}
        {data.cards.length === 0 ? (
          <Text style={s.note}>
            {L(
              'Kartla yaptığın harcama, harcadığın gün gider sayılır. Ekstre ödemesi gider değildir, kartın borcunu kapatır.',
              'Card spending counts as an expense on the day you spend. Paying the statement is not an expense; it clears the card balance.'
            )}
          </Text>
        ) : null}
        {data.cards.length === 0 && loans.length === 0 ? (
          <Text style={s.empty}>
            {L(
              'Henüz kart yok. Kredi kartını eklersen kalan limitini ve son ödeme gününü takip edersin; harcama girerken ödemeyi o kartla seçebilirsin.',
              'No cards yet. Add a credit card to track its available limit and due date; then pick it as the payment when adding an expense.'
            )}
          </Text>
        ) : null}
        {/* Özet: hesaplar, kart borcu, kredi kalanı, alacak / verecek */}
        {(() => {
          const debitsL = data.cards.filter((c) => c.kind === 'debit');
          const creditsL = data.cards.filter((c) => c.kind === 'credit');
          const cash = debitsL.reduce((n, c) => n + cardStat(data, c).balance, 0);
          const inHand = cashOnHand(data);
          const cardDebt = creditsL.reduce((n, c) => n + cardStat(data, c).used, 0);
          const creditIds = new Set(creditsL.map((c) => c.id));
          const loanLeft = loans.filter((x) => x.cat !== 'gun' && !(x.pay && creditIds.has(x.pay))).reduce((n, x) => n + x.rest + x.lateExtra * x.monthly, 0);
          const owed = data.debts.filter((x) => x.dir === 'owed').reduce((n, x) => n + (debtValue(x, cur, prices) ?? 0), 0);
          const owe = data.debts.filter((x) => x.dir === 'owe').reduce((n, x) => n + (debtValue(x, cur, prices) ?? 0), 0);
          if (!data.cards.length && !loans.length && !data.debts.length) return null;
          const cell = (label: string, v: number, color = 'white') => (
            <View style={s.sumCell}>
              <Text style={s.sumL}>{label}</Text>
              <Text style={[s.sumV, { color }]} numberOfLines={1} adjustsFontSizeToFit>
                {money(v, cur)}
              </Text>
            </View>
          );
          return (
            <View style={s.sumCard}>
              {debitsL.length ? cell(L('Hesaplarda', 'In accounts'), cash, cash < 0 ? '#ff8a80' : '#7ee2a8') : null}
              {data.transfers.length ? cell(L('Nakit (elde)', 'Cash in hand'), inHand, inHand < 0 ? '#ff8a80' : '#7ee2a8') : null}
              {creditsL.length ? cell(L('Kart borcu', 'Card debt'), cardDebt, '#ffb3a7') : null}
              {loanLeft > 0 ? cell(L('Kredi / taksit kalanı', 'Loans left'), loanLeft, '#ffb3a7') : null}
              {owed > 0 ? cell(L('Alacak', 'Owed to me'), owed, '#7ee2a8') : null}
              {owe > 0 ? cell(L('Verecek', 'I owe'), owe, '#ffb3a7') : null}
            </View>
          );
        })()}

        {data.cards.some((c) => c.kind === 'debit') ? (
          <>
            <Text style={s.loansTitle}>{L('Banka hesapları', 'Bank accounts')}</Text>
            {data.cards
              .filter((c) => c.kind === 'debit')
              .map((c) => {
                const b = cardStat(data, c).balance;
                return (
                  <TouchableOpacity key={c.id} style={[s.loan, { borderLeftColor: '#0f5c55' }]} onPress={() => startEdit(c)} activeOpacity={0.7}>
                    <View style={[s.loanTop, { alignItems: 'center' }]}>
                      <BankBadge bank={c.bank} size={22} />
                      <Text style={[s.loanBank, { flex: 1 }]} numberOfLines={1}>
                        {cardLabel(c, data.cards, lang)}
                      </Text>
                      <Text style={[s.loanV, { color: b < 0 ? '#c0392b' : '#1e8449' }]}>{money(b, cur)}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            {/* Para çek: hesaptan nakde; gider değil, nakit harcanınca gider olur */}
            <TouchableOpacity style={[s.loan, { borderLeftColor: '#2e9e5b', alignItems: 'center' }]} onPress={() => setDraw({ from: data.cards.find((c) => c.kind === 'debit')?.id ?? '', amt: '', err: '' })}>
              <Text style={[s.loanBank, { color: '#1e8449' }]}>💵 {L('Para çek', 'Withdraw cash')}</Text>
            </TouchableOpacity>
            {/* Para gönder: havale / EFT (eşe, aileye, herkese); kime + açıklama ile gider olarak yazılır */}
            <TouchableOpacity style={[s.loan, { borderLeftColor: '#2563eb', alignItems: 'center' }]} onPress={() => router.navigate('/?add=send')}>
              <Text style={[s.loanBank, { color: '#2563eb' }]}>📤 {L('Para gönder (havale / EFT)', 'Send money (transfer)')}</Text>
            </TouchableOpacity>
            {data.transfers.slice(-3).reverse().map((t) => {
              const c = data.cards.find((k) => k.id === t.from);
              return (
                <View key={t.id} style={[s.loanTop, { paddingHorizontal: 6, marginTop: 4 }]}>
                  <Text style={[s.note, { flex: 1, marginBottom: 0 }]} numberOfLines={1}>
                    {showDate(t.date)} · {c ? cardLabel(c, data.cards, lang) : '—'} → {L('nakit', 'cash')} {money(t.amount, cur)}
                  </Text>
                  <TouchableOpacity onPress={() => confirmAction({ title: L('Bu para çekme silinsin mi?', 'Delete this withdrawal?'), yes: L('Sil', 'Delete'), no: L('Vazgeç', 'Cancel'), onYes: () => removeTransfer(t.id) })} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Text style={{ color: '#c0392b', fontWeight: '700' }}>×</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </>
        ) : null}
        {data.cards.some((c) => c.kind === 'credit') ? <Text style={s.loansTitle}>{L('Kredi kartları', 'Credit cards')}</Text> : null}
        {data.cards.filter((c) => c.kind === 'credit').map(cardView)}

        {loans.length ? (
          <>
            <Text style={s.loansTitle}>{L('Krediler ve taksitler', 'Loans & installments')}</Text>
            {[...loans.filter((x) => x.cat !== 'gun'), ...loans.filter((x) => x.cat === 'gun')].map((x, k, arr) => (
              <View key={x.g}>
              {x.cat === 'gun' && (k === 0 || arr[k - 1].cat !== 'gun') ? <Text style={s.loansTitle}>{L('Gün', 'Paluwagan')}</Text> : null}
              <TouchableOpacity
                key={x.g}
                style={[s.loan, { borderLeftColor: x.color }, x.late > 0 && s.loanLate]}
                activeOpacity={0.7}
                onPress={() => {
                  setLoanId(x.g);
                  setLoanAmt(String(x.monthly));
                  setLoanPrin(x.principal ? String(x.principal) : '');
                  {
                    const t0x = data.txs.find((t) => t.inst?.g === x.g);
                    setLoanTot(t0x?.totalRepay ? String(t0x.totalRepay) : '');
                    setLoanFeeS(t0x?.fee ? String(t0x.fee) : '');
                  }
                  setLoanDay(x.next ? String(Number(x.next.slice(8, 10))) : '');
                  setLoanErr('');
                  setLoanEdit(false);
                  setClosing(null);
                }}
              >
                <View style={s.loanTop}>
                  <Text style={s.loanBank} numberOfLines={1}>{x.bank}</Text>
                  {x.late > 0 ? <Text style={s.lateBadge}>{L(`${x.late} taksit gecikme`, `${x.late} overdue`)}</Text> : null}
                  {x.cat === 'gun' ? (
                    (() => {
                      const pos = gunPosition(x, now);
                      return <Text style={[s.loanV, pos >= 0 && { color: '#1e8449' }]}>{(pos >= 0 ? L('alacak ', 'owed ') : L('borç ', 'owe ')) + money(Math.abs(pos), cur)}</Text>;
                    })()
                  ) : (
                    <Text style={s.loanV}>
                      <Text style={s.loanSub}>{L('kalan ', 'left ')}</Text>
                      {money(x.rest + x.lateExtra * x.monthly, cur)}
                    </Text>
                  )}
                </View>
                <Text style={s.loanSub} numberOfLines={1}>
                  {`${x.n - x.left}/${x.n} · ${money(x.monthly, cur)}${L('/ay', '/mo')}`}
                  {x.next ? L(` · sıradaki ${showDate(x.next).slice(0, 5)}`, ` · next ${showDate(x.next).slice(0, 5)}`) : ''}
                  {x.deliver ? (x.n - x.left >= x.deliver ? L(' · teslim alındı', ' · delivered') : L(` · teslim ${x.deliver}. taksit`, ` · delivery at #${x.deliver}`)) : ''}
                  {x.cat === 'gun' && x.gunTurn
                    ? x.gunNext
                      ? L(` · sıran ${showDate(x.gunNext).slice(3)}`, ` · your turn ${showDate(x.gunNext).slice(3)}`)
                      : L(' · sıranı aldın', ' · payout received')
                    : ''}
                </Text>
                <View style={s.loanTrack}>
                  <View style={{ width: `${Math.round(((x.n - x.left) / x.n) * 100)}%`, height: '100%', backgroundColor: '#2e9e5b', borderRadius: 2 }} />
                </View>
              </TouchableOpacity>
              </View>
            ))}
          </>
        ) : null}

        {closed.length ? (
          <View style={s.archive}>
            <TouchableOpacity style={s.loanTop} onPress={() => setShowClosed(!showClosed)}>
              <Text style={s.archTitle}>
                {showClosed ? '▾ ' : '▸ '}
                {L(`Kapanan krediler (${closed.length})`, `Closed loans (${closed.length})`)}
              </Text>
            </TouchableOpacity>
            {showClosed
              ? closed.map((x) => {
                  const total = x.paidSum + x.payoff + (x.fee ?? 0);
                  const months = Math.max(1, Math.round((Date.parse((x.payDate ?? x.last) + 'T12:00:00') - Date.parse(x.first + 'T12:00:00')) / (30.44 * 86400000)) + (x.minI - 1) + 1);
                  return (
                    <View key={x.g} style={s.closedCard}>
                      <View style={s.loanTop}>
                        <Text style={s.loanBank} numberOfLines={1}>{x.bank}</Text>
                        <TouchableOpacity
                          onPress={() =>
                            confirmAction({
                              title: L('Arşivden silinsin mi?', 'Remove from archive?'),
                              message: L('Bu kredinin bütün taksit kayıtları da silinir; geçmiş ayların giderleri değişir.', 'All installment records are deleted too; past months change.'),
                              yes: L('Sil', 'Delete'),
                              no: L('Vazgeç', 'Cancel'),
                              onYes: () => removeTxGroup(x.g),
                            })
                          }
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text style={s.x}>×</Text>
                        </TouchableOpacity>
                      </View>
                      <Text style={s.loanSub}>
                        {showDate(x.first)} → {showDate(x.payDate ?? x.last)} · {L(`${months} ay`, `${months} months`)}
                        {x.payoff ? L(' · erken kapatıldı', ' · paid off early') : ''}
                      </Text>
                      <Text style={s.loanSub}>
                        {x.principal ? `${L('Çekilen', 'Borrowed')} ${money(x.principal, cur)} · ` : ''}
                        {L('Taksitler', 'Installments')} {money(x.paidSum, cur)}
                        {x.payoff ? ` · ${L('Kapama', 'Payoff')} ${money(x.payoff, cur)}` : ''}
                        {x.fee ? ` · ${L('Ücret', 'Fee')} ${money(x.fee, cur)}` : ''}
                      </Text>
                      <Text style={s.closedV}>
                        {L('Toplam ödenen', 'Total paid')} {money(total, cur)}
                        {x.principal ? L(` · faiz/maliyet ${money(total - x.principal, cur)} (%${Math.round(((total - x.principal) / x.principal) * 100)})`, ` · cost ${money(total - x.principal, cur)} (${Math.round(((total - x.principal) / x.principal) * 100)}%)`) : ''}
                      </Text>
                    </View>
                  );
                })
              : null}
          </View>
        ) : null}
        {data.debts.length ? (
          <>
            <Text style={s.loansTitle}>{L('Alacak / Verecek', 'Owed / Owing')}</Text>
            {data.debts.map((x) => {
              const v = debtValue(x, cur, prices);
              const owe = x.dir === 'owe';
              return (
                <TouchableOpacity
                  key={x.id}
                  style={[s.loan, { borderLeftColor: owe ? '#c0392b' : '#1e8449' }]}
                  activeOpacity={0.7}
                  onPress={() => {
                    setDebtErr('');
                    setSettle(null);
                    setDebtForm({ id: x.id, person: x.person, dir: x.dir, unit: x.unit, qty: String(x.qty), note: x.note, due: x.due ?? '', moved: false, pay: '' });
                  }}
                >
                  <View style={s.loanTop}>
                    <Text style={s.loanBank} numberOfLines={1}>
                      {x.person}
                      <Text style={s.loanSub}>{owe ? L('  · borcum', '  · I owe') : L('  · alacağım', '  · owes me')}</Text>
                    </Text>
                    <Text style={[s.loanV, !owe && { color: '#1e8449' }]}>{v === undefined ? '—' : money(v, cur)}</Text>
                  </View>
                  <Text style={s.loanSub} numberOfLines={1}>
                    {isGoldUnit(x.unit) ? `${numTxt(x.qty)} × ${unitLabel(x.unit, lang)}` : money(x.qty, x.unit)}
                    {x.note ? ` · ${x.note}` : ''}
                    {isGoldUnit(x.unit) ? L(' · güncel altın fiyatıyla', ' · at today’s gold price') : ''}
                  </Text>
                  {x.due ? <Text style={[s.loanSub, x.due < today() && { color: '#c0392b' }]}>{L(`Ödeme günü ${showDate(x.due)}`, `Due ${showDate(x.due)}`)}</Text> : null}
                </TouchableOpacity>
              );
            })}
          </>
        ) : null}
      </ScrollView>

      {/* + Ekle: kart burada eklenir; kredi, nakit avans ve finansman gider formunu o modda açar (taksitler gider olduğu için tek giriş yolu) */}
      <Modal visible={draw !== null} transparent animationType="fade" onRequestClose={() => setDraw(null)}>
        <KeyboardAvoidingView style={s.backdropCenter} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[s.pop, { padding: 18 }]}>
            {draw ? (
              <>
                <Text style={s.sheetTitle}>💵 {L('Para çek', 'Withdraw cash')}</Text>
                <Text style={s.note}>{L('Hesaptan düşer, nakde eklenir. Gider sayılmaz; nakitle harcayınca "Nakit" seçip gider girersin.', 'Moves money from the account to cash. Not an expense; spend it as "Cash".')}</Text>
                <Text style={s.label}>{L('Hangi hesaptan?', 'From which account?')}</Text>
                <PayChips cards={data.cards.filter((c) => c.kind === 'debit')} all={data.cards} value={draw.from} lang={lang} cashLabel={null} onPick={(id) => setDraw({ ...draw, from: id, err: '' })} />
                <Text style={s.label}>{L('Tutar', 'Amount')}</Text>
                <TextInput style={s.input} value={draw.amt} onChangeText={(v) => setDraw({ ...draw, amt: v, err: '' })} keyboardType="decimal-pad" autoFocus />
                {draw.err ? <Text style={s.err}>{draw.err}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#eef0f6' }]} onPress={() => setDraw(null)}>
                    <Text style={[s.btnText, { color: '#5b6785' }]}>{L('Vazgeç', 'Cancel')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.btn, { backgroundColor: '#1e8449' }]}
                    onPress={() => {
                      const v = parseNum(draw.amt, lang);
                      if (!draw.from) return setDraw({ ...draw, err: L('Hesabı seç', 'Pick the account') });
                      if (!(v > 0)) return setDraw({ ...draw, err: L('Tutarı yaz', 'Enter the amount') });
                      addTransfer({ from: draw.from, amount: Math.round(v * 100) / 100, date: today() });
                      setDraw(null);
                    }}
                  >
                    <Text style={[s.btnText, { color: 'white' }]}>{L('Çek', 'Withdraw')}</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <Modal visible={addMenu} transparent animationType="fade" onRequestClose={() => setAddMenu(false)}>
        <TouchableOpacity style={s.backdropCenter} activeOpacity={1} onPress={() => setAddMenu(false)}>
          <View style={[s.pop, { padding: 12 }]}>
            {[
              { k: 'credit', t: L('Kredi kartı', 'Credit card'), d: L('Limit, hesap kesim ve son ödeme günü', 'Limit, statement and due day') },
              { k: 'debit', t: L('Banka hesabı', 'Bank account'), d: L('Bakiye; ödemeyi bu hesaptan seçersen bakiyeden düşer', 'Balance; payments from it reduce it') },
              { k: 'debt', t: L('Kredi', 'Loan'), d: L('İhtiyaç, taşıt, konut kredisi', 'Personal, car or home loan') },
              { k: 'advance', t: L('Taksitli nakit avans', 'Installment cash advance'), d: L('Banka hesabından ya da kredi kartından', 'From a bank account or credit card') },
              { k: 'finance', t: L('Tasarruf finansmanı', 'Savings finance'), d: L('Eminevim, Katılımevim gibi', 'Interest-free home/car savings plans') },
              { k: 'gun', t: L('Gün', 'Paluwagan'), d: L('Her ay para ya da altın koyup sırayla alınan gün', 'Rotating savings group') },
              { k: 'debt_p', t: L('Alacak / Verecek', 'Owed / Owing'), d: L('Kişilere borcun ya da kişilerden alacağın (TL ya da altın)', 'Money or gold between people') },
            ].map((o) => (
              <TouchableOpacity
                key={o.k}
                style={s.menuItem}
                onPress={() => {
                  setAddMenu(false);
                  if (o.k === 'credit' || o.k === 'debit') startAdd(o.k);
                  else if (o.k === 'debt_p') {
                    setDebtErr('');
                    setSettle(null);
                    setDebtForm({ person: '', dir: 'owe', unit: cur, qty: '', note: '', due: '', moved: false, pay: '' });
                  } else router.navigate({ pathname: '/', params: { add: o.k } });
                }}
              >
                <Text style={s.menuT}>{o.t}</Text>
                <Text style={s.small2}>{o.d}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Kredi: önce bilgi ekranı (Düzenle, Erken kapattım, Sil burada); Düzenle'ye basınca form. Telefonda kayar, düğmeler altta sabit */}
      <Modal visible={loanId !== null} transparent animationType="fade" onRequestClose={() => setLoanId(null)}>
        <KeyboardAvoidingView style={s.backdropCenter} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[s.pop, { padding: 18 }]}>
            {(() => {
              const x = loanId ? loanMap[loanId] : undefined;
              if (!x) return null;
              const save = () => {
                const amt = parseNum(loanAmt, lang);
                const day = Number(loanDay);
                if (!isFinite(amt) || amt <= 0) return setLoanErr(L('Geçerli bir taksit tutarı yaz', 'Enter a valid installment'));
                if (!Number.isInteger(day) || day < 1 || day > 31) return setLoanErr(L('Ödeme günü 1-31 arası olmalı', 'Due day must be 1-31'));
                const pr = loanPrin.trim() ? parseNum(loanPrin, lang) : undefined;
                const tr = loanTot.trim() ? parseNum(loanTot, lang) : undefined;
                const fe = loanFeeS.trim() ? parseNum(loanFeeS, lang) : undefined;
                if (pr !== undefined && !(pr > 0)) return setLoanErr(L('Çekilen tutarı doğru yaz', 'Enter the amount borrowed'));
                if (tr !== undefined && !(tr > 0)) return setLoanErr(L('Toplam geri ödemeyi doğru yaz', 'Enter the total repayment'));
                if (fe !== undefined && !(fe >= 0)) return setLoanErr(L('Masrafı doğru yaz', 'Enter the fees'));
                updateLoan(x.g, { amount: amt, day });
                setLoanMeta(x.g, { principal: pr, totalRepay: tr, fee: fe });
                setLoanEdit(false);
              };
              const del = () =>
                confirmAction({
                  title: L('Kredi tamamen silinsin mi?', 'Delete the whole loan?'),
                  message: L('Geçmiş ve gelecek bütün taksitleri silinir. Yanlış girdiysen bunu kullan.', 'All past and future installments are deleted. Use this if it was entered by mistake.'),
                  yes: L('Sil', 'Delete'),
                  no: L('Vazgeç', 'Cancel'),
                  onYes: () => {
                    removeTxGroup(x.g);
                    setLoanId(null);
                  },
                });
              // Eski kayıtlarda kredi taksitleri kredi kartıyla ödenmiş girilmiş olabilir (11 Ara'dan beri seçilemiyor)
              const cardPaid = x.cat !== 'advance' && data.txs.some((t) => t.inst?.g === x.g && t.pay && data.cards.some((c) => c.id === t.pay && c.kind === 'credit'));
              const kindName = x.cat === 'debt' ? L('Kredi', 'Loan') : x.cat === 'finance' ? L('Tasarruf finansmanı', 'Savings finance') : x.cat === 'gun' ? L('Gün', 'Paluwagan') : '';
              const costInfo = (() => {
                const pr = parseNum(loanPrin, lang);
                const tr = loanTot.trim() ? parseNum(loanTot, lang) : undefined;
                const fe = loanFeeS.trim() ? parseNum(loanFeeS, lang) : undefined;
                const c = pr > 0 ? loanCost(x.g, pr, tr, fe) : undefined;
                if (!c) return null;
                const pc = (v: number) => (lang === 'tr' ? `%${Math.round((v / pr) * 100)}` : `${Math.round((v / pr) * 100)}%`);
                return (
                  <View style={s.costBox}>
                    <Text style={s.small2}>
                      {L('Çekilen', 'Borrowed')} {money(pr, cur)} · {L('Toplam geri ödeme', 'Total repayment')} {money(c.instTotal, cur)}
                      {tr ? '' : L(' (taksitlerden hesaplandı)', ' (from installments)')}
                    </Text>
                    <Text style={s.costV}>
                      {L('Faiz', 'Interest')} {money(c.interest, cur)} ({pc(c.interest)})
                      {c.fee ? ` + ${L('masraf', 'fees')} ${money(c.fee, cur)} = ${money(c.totalCost, cur)}` : ''}
                      {c.yearly !== undefined ? L(` · yıllık ~%${Math.round(c.yearly * 1000) / 10}`, ` · ~${Math.round(c.yearly * 1000) / 10}%/yr`) : ''}
                    </Text>
                    <Text style={s.small2}>
                      {L('Ödenen', 'Paid')} {money(c.paid, cur)} · {L(`Kalan ${c.left} taksit`, `${c.left} left`)} {money(c.rest, cur)}
                    </Text>
                  </View>
                );
              })();
              const row = (k: string, v: string, red = false) => (
                <View style={s.infoRow}>
                  <Text style={s.infoK}>{k}</Text>
                  <Text style={[s.infoV, red && { color: '#c0392b' }]}>{v}</Text>
                </View>
              );
              return (
                <>
                  <View style={[s.loanTop, { alignItems: 'center' }]}>
                    <Text style={[s.sheetTitle, { flex: 1, marginBottom: 2 }]} numberOfLines={2}>{x.bank}</Text>
                    <TouchableOpacity onPress={() => setLoanId(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel={L('Kapat', 'Close')}>
                      <Text style={s.formX}>×</Text>
                    </TouchableOpacity>
                  </View>
                  {kindName ? <Text style={[s.small2, { marginBottom: 6 }]}>{loanEdit ? L(`${kindName} · Düzenle`, `${kindName} · Edit`) : kindName}</Text> : null}
                  <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
                  {closing ? (
                    <View style={s.closeBox}>
                      <Text style={s.label}>{L('Krediyi kaça kapattın?', 'Payoff amount?')}</Text>
                      <TextInput style={s.input} value={closing.amt} onChangeText={(v) => setClosing({ ...closing, amt: v })} keyboardType="decimal-pad" selectTextOnFocus />
                      <Text style={s.small2}>
                        {L(`Kalan taksitler toplamı ${money(x.rest, cur)}. Kapama tutarı o günün gideri olarak yazılır, kalan taksitler silinir, kredi Kapanan krediler arşivine gider.`, `Remaining ${money(x.rest, cur)}. The payoff is recorded as that day's expense.`)}
                      </Text>
                      <View style={[s.chips, { marginTop: 10 }]}>
                        <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => setClosing(null)}>
                          <Text style={[s.btnText, { color: '#0B1F4B', fontSize: 14 }]}>{L('Vazgeç', 'Cancel')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[s.btn, { backgroundColor: '#1e8449' }]}
                          onPress={() => {
                            const v = parseNum(closing.amt, lang);
                            if (!(v > 0)) return setLoanErr(L('Kapama tutarını yaz', 'Enter the payoff amount'));
                            closeLoan(x.g, v, closing.date);
                            setClosing(null);
                            setLoanId(null);
                          }}
                        >
                          <Text style={[s.btnText, { color: 'white', fontSize: 14 }]}>{L('Kapat ve arşivle', 'Close & archive')}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : null}
                  {!loanEdit ? (
                    <>
                      {row(L('Taksit', 'Installments'), `${x.n - x.left}/${x.n} ${L('ödendi', 'paid')}`)}
                      {row(L('Aylık taksit', 'Monthly'), money(x.monthly, cur))}
                      {x.next ? row(L('Sıradaki taksit', 'Next'), showDate(x.next)) : null}
                      {row(L('Kalan borç', 'Remaining'), money(x.rest + x.lateExtra * x.monthly, cur))}
                      {row(L('Bitiş', 'Ends'), showDate(x.last))}
                      {x.late > 0 ? row(L('Gecikmedeki taksit', 'Overdue'), String(x.late), true) : null}
                      {x.cat === 'gun' ? null : costInfo ?? <Text style={[s.small2, { marginTop: 8 }]}>{L('Düzenle\'den çekilen tutarı yazarsan faizini ve toplam maliyetini görürsün.', 'Add the amount borrowed under Edit to see interest and total cost.')}</Text>}
                      {cardPaid ? (
                        <View style={s.fixBox}>
                          <Text style={s.fixT}>{L('Bu kredinin taksitleri kredi kartıyla ödenmiş görünüyor; bu yüzden kart borcuna ekleniyor ve kendiliğinden ödendi sayılıyor.', 'This loan\'s installments are marked as paid by credit card.')}</Text>
                          <TouchableOpacity
                            style={{ backgroundColor: '#0B1F4B', marginTop: 8, padding: 10, borderRadius: 12, alignItems: 'center' }}
                            onPress={() =>
                              confirmAction({
                                title: L('Kart ödemesi kaldırılsın mı?', 'Remove the card payment?'),
                                message: L('Geçmiş taksitler ödendi sayılır (kart borcundan düşer); gelecek taksitler ödenecekte görünür, Öde\'ye basınca hesabı seçersin.', 'Past installments stay paid (removed from card debt); future ones show under To pay.'),
                                yes: L('Düzelt', 'Fix'),
                                no: L('Vazgeç', 'Cancel'),
                                onYes: () => unCardLoan(x.g),
                              })
                            }
                          >
                            <Text style={[s.btnText, { color: 'white', fontSize: 14 }]}>{L('Kart ödemesini kaldır', 'Remove card payment')}</Text>
                          </TouchableOpacity>
                        </View>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <Text style={s.label}>{L('Aylık taksit', 'Monthly installment')}</Text>
                      <TextInput style={s.input} value={loanAmt} onChangeText={setLoanAmt} keyboardType="decimal-pad" selectTextOnFocus />
                      <Text style={s.label}>{L('Son ödeme günü (ayın kaçı)', 'Due day (day of month)')}</Text>
                      <TextInput style={s.input} value={loanDay} onChangeText={setLoanDay} keyboardType="number-pad" selectTextOnFocus maxLength={2} />
                      <Text style={s.small2}>{L('Değişiklik sadece ödenmemiş taksitlere uygulanır.', 'Changes apply only to unpaid installments.')}</Text>
                      <Text style={s.label}>{L('Gecikmedeki taksit', 'Overdue installments')}</Text>
                      <View style={[s.chips, { alignItems: 'center' }]}>
                        <TouchableOpacity style={s.step} onPress={() => setLoanMeta(x.g, { late: Math.max(0, x.late - 1) })}>
                          <Text style={s.stepT}>−</Text>
                        </TouchableOpacity>
                        <Text style={[s.lateN, x.late > 0 && { color: '#c0392b' }]}>{x.late}</Text>
                        <TouchableOpacity style={s.step} onPress={() => setLoanMeta(x.g, { late: x.late + 1, lateAt: today() })}>
                          <Text style={s.stepT}>+</Text>
                        </TouchableOpacity>
                        {x.late > 0 ? (
                          <TouchableOpacity style={s.paidLate} onPress={() => setLoanMeta(x.g, { late: x.late - 1 })}>
                            <Text style={s.paidLateT}>{L('Geciken taksiti ödedim', 'Paid an overdue one')}</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                      <Text style={s.small2}>{L('Ödemediğin taksit varsa sayısını gir; her ödemede en eski taksit düşer.', 'Set how many are unpaid; each payment clears the oldest.')}</Text>
                      {x.cat === 'gun' ? null : (
                        <>
                          <Text style={s.label}>{x.advance ? L('Çekilen nakit', 'Cash received') : x.cat === 'finance' ? L('Finansman tutarı', 'Financing amount') : L('Çekilen tutar', 'Amount borrowed')}</Text>
                          <TextInput style={s.input} value={loanPrin} onChangeText={setLoanPrin} keyboardType="decimal-pad" selectTextOnFocus />
                          <View style={s.chips}>
                            <View style={{ flex: 1 }}>
                              <Text style={s.label}>{L('Toplam geri ödeme', 'Total repayment')}</Text>
                              <TextInput placeholderTextColor="#aab3c5" style={s.input} value={loanTot} onChangeText={setLoanTot} keyboardType="decimal-pad" selectTextOnFocus placeholder={L('ödeme planından', 'from the schedule')} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={s.label}>{x.cat === 'finance' ? L('Organizasyon ücreti', 'Organisation fee') : L('Masraf (varsa)', 'Fees (if any)')}</Text>
                              <TextInput style={s.input} value={loanFeeS} onChangeText={setLoanFeeS} keyboardType="decimal-pad" selectTextOnFocus />
                            </View>
                          </View>
                          {costInfo ?? <Text style={s.small2}>{L('Çekilen tutarı yazarsan faizini, ödediğini ve kalanını görürsün.', 'Enter the amount borrowed to see interest, paid and remaining.')}</Text>}
                        </>
                      )}
                    </>
                  )}
                  </ScrollView>
                  {loanErr ? <Text style={s.err}>{loanErr}</Text> : null}
                  <View style={s.footer}>
                    {loanEdit ? (
                      <View style={s.chips}>
                        <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => { setLoanEdit(false); setLoanErr(''); }}>
                          <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Vazgeç', 'Cancel')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[s.btn, { backgroundColor: '#FFD60A' }]} onPress={save}>
                          <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Kaydet', 'Save')}</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <>
                        <View style={s.chips}>
                          <TouchableOpacity style={[s.btn, { backgroundColor: '#FFD60A' }]} onPress={() => setLoanEdit(true)}>
                            <Text style={[s.btnText, { color: '#0B1F4B' }]}>✎ {L('Düzenle', 'Edit')}</Text>
                          </TouchableOpacity>
                          {x.cat === 'gun' ? null : (
                            <TouchableOpacity style={[s.btn, { backgroundColor: '#eef7f1' }]} onPress={() => setClosing({ amt: '', date: today() })}>
                              <Text style={[s.btnText, { color: '#1e8449', fontSize: 14 }]}>{L('Erken kapattım', 'Paid off early')}</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                        <View style={[s.chips, { marginTop: 8 }]}>
                          <TouchableOpacity style={[s.btn, { backgroundColor: '#fdecea' }]} onPress={del}>
                            <Text style={[s.btnText, { color: '#c0392b', fontSize: 14 }]}>{L('Sil', 'Delete')}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => setLoanId(null)}>
                            <Text style={[s.btnText, { color: '#0B1F4B', fontSize: 14 }]}>{L('Kapat', 'Close')}</Text>
                          </TouchableOpacity>
                        </View>
                      </>
                    )}
                  </View>
                </>
              );
            })()}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Alacak / verecek */}
      <Modal visible={debtForm !== null} transparent animationType="slide" onRequestClose={() => setDebtForm(null)}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[s.sheet, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
              {debtForm && settle ? (
                // Kapatırken para el değiştirdiyse gelir (alacak) ya da gider (verecek) yazılır, seçilen hesabın bakiyesi güncellenir
                <>
                  <Text style={s.sheetTitle}>{L('Nasıl ödendi?', 'How was it settled?')}</Text>
                  <Text style={s.small2}>
                    {debtForm.dir === 'owed' ? L(`${debtForm.person} sana ödedi: gelir olarak yazılır.`, `${debtForm.person} paid you: recorded as income.`) : L(`${debtForm.person} kişisine ödedin: gider olarak yazılır.`, `You paid ${debtForm.person}: recorded as an expense.`)}
                  </Text>
                  <Text style={s.label}>{L('Tutar', 'Amount')}</Text>
                  <TextInput style={s.input} value={settle.amt} onChangeText={(v) => setSettle({ ...settle, amt: v })} keyboardType="decimal-pad" selectTextOnFocus />
                  <Text style={s.label}>{debtForm.dir === 'owed' ? L('Hangi hesaba geldi?', 'Into which account?') : L('Nereden ödedin?', 'Paid from?')}</Text>
                  <PayChips cards={debtForm.dir === 'owed' ? debits : data.cards} all={data.cards} value={settle.pay} lang={lang} onPick={(id) => setSettle({ ...settle, pay: id, none: false })} />
                  <TouchableOpacity style={[s.chip, { alignSelf: 'flex-start', marginTop: 10 }, settle.none && s.chipOn]} onPress={() => setSettle({ ...settle, none: !settle.none })}>
                    <Text style={[s.chipText, settle.none && { color: 'white' }]}>{L('Para el değiştirmedi (ör. borç silindi)', 'No money changed hands')}</Text>
                  </TouchableOpacity>
                </>
              ) : debtForm ? (
                <>
                  <Text style={s.sheetTitle}>{L('Alacak / Verecek', 'Owed / Owing')}</Text>
                  <View style={s.chips}>
                    {(['owe', 'owed'] as const).map((d) => (
                      <TouchableOpacity key={d} style={[s.chip, debtForm.dir === d && s.chipOn]} onPress={() => setDebtForm({ ...debtForm, dir: d })}>
                        <Text style={[s.chipText, debtForm.dir === d && { color: 'white' }]}>{d === 'owe' ? L('Ben borçluyum', 'I owe') : L('Bana borçlu', 'Owes me')}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Text style={s.label}>{L('Kim', 'Who')}</Text>
                  <TextInput placeholderTextColor="#aab3c5" style={s.input} value={debtForm.person} onChangeText={(v) => setDebtForm({ ...debtForm, person: v })} placeholder={L('ör. Alperen', 'e.g. Alperen')} maxLength={30} />
                  <Text style={s.label}>{L('Ne olarak', 'In')}</Text>
                  <View style={s.chips}>
                    {/* Kullanıcının para birimi başta; listede yoksa (ör. GBP) eklenir */}
                    {[DEBT_UNITS.find((u) => u.code === cur) ?? { code: cur, tr: cur, en: cur }, ...DEBT_UNITS.filter((u) => u.code !== cur)].map((u) => (
                      <TouchableOpacity key={u.code} style={[s.chip, debtForm.unit === u.code && s.chipOn]} onPress={() => setDebtForm({ ...debtForm, unit: u.code })}>
                        <Text style={[s.chipText, debtForm.unit === u.code && { color: 'white' }]}>{u[lang]}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Text style={s.label}>{isGoldUnit(debtForm.unit) ? L('Kaç adet / gram', 'How many') : L('Tutar', 'Amount')}</Text>
                  <TextInput style={s.input} value={debtForm.qty} onChangeText={(v) => setDebtForm({ ...debtForm, qty: v })} keyboardType="decimal-pad" selectTextOnFocus />
                  {(() => {
                    const q = parseNum(debtForm.qty, lang);
                    const v = q > 0 ? debtValue({ unit: debtForm.unit, qty: q }, cur, prices) : undefined;
                    return isGoldUnit(debtForm.unit) && v !== undefined ? <Text style={s.small2}>{L(`Bugünkü değeri ~${money(v, cur)}`, `Worth ~${money(v, cur)} today`)}</Text> : null;
                  })()}
                  <Text style={s.label}>{L('Not (isteğe bağlı)', 'Note (optional)')}</Text>
                  <TextInput placeholderTextColor="#aab3c5" style={s.input} value={debtForm.note} onChangeText={(v) => setDebtForm({ ...debtForm, note: v })} placeholder={L('ör. el borcu', 'e.g. personal loan')} maxLength={40} />
                  {/* Ödeme günü: o gün Ödenecek'te (alacakta Beklenen'de) görünür; Öde / Geldi ile borç kapanır */}
                  <Text style={s.label}>{debtForm.dir === 'owe' ? L('Ne zaman ödeyeceksin? (isteğe bağlı)', 'When will you pay? (optional)') : L('Ne zaman ödeyecek? (isteğe bağlı)', 'When will they pay? (optional)')}</Text>
                  {debtForm.due ? (
                    <DateField
                      value={debtForm.due}
                      onChange={(v) => setDebtForm({ ...debtForm, due: v })}
                      lang={lang}
                      extra={
                        <TouchableOpacity style={s.chip} onPress={() => setDebtForm({ ...debtForm, due: '' })}>
                          <Text style={s.chipText}>{L('Kaldır', 'Remove')}</Text>
                        </TouchableOpacity>
                      }
                    />
                  ) : (
                    <TouchableOpacity style={[s.chip, { alignSelf: 'flex-start' }]} onPress={() => setDebtForm({ ...debtForm, due: today() })}>
                      <Text style={s.chipText}>{L('+ Ödeme günü ekle', '+ Add due date')}</Text>
                    </TouchableOpacity>
                  )}
                  {debtForm.due ? <Text style={s.small2}>{debtForm.dir === 'owe' ? L("O gün Ödenecek'te görünür. Öde'ye basınca gider olarak yazılır ve borç kapanır.", 'It shows under To pay on that day. Paying it records an expense and closes the debt.') : L("O gün Beklenen'de görünür. Geldi'ye basınca gelir olarak yazılır ve alacak kapanır.", 'It shows under Expected on that day. Marking it received records income and closes it.')}</Text> : null}
                  {/* Yeni kayıtta para el değiştirdiyse gelir (borç alındı) / gider (borç verildi) yazılır; ayrıca gelir girmeye gerek kalmaz */}
                  {!debtForm.id && !isGoldUnit(debtForm.unit) ? (
                    <>
                      <Text style={s.label}>{debtForm.dir === 'owe' ? L('Para hesabına girdi mi?', 'Did the money come into your account?') : L('Para hesabından çıktı mı?', 'Did the money leave your account?')}</Text>
                      <View style={s.chips}>
                        {[false, true].map((b) => (
                          <TouchableOpacity key={String(b)} style={[s.chip, debtForm.moved === b && s.chipOn]} onPress={() => setDebtForm({ ...debtForm, moved: b })}>
                            <Text style={[s.chipText, debtForm.moved === b && { color: 'white' }]}>{b ? L('Evet', 'Yes') : L('Hayır', 'No')}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      {debtForm.moved ? (
                        <>
                          <Text style={s.small2}>{debtForm.dir === 'owe' ? L('Gelir olarak yazılır, ayrıca gelir girmene gerek yok.', 'Recorded as income, no need to add it again.') : L('Gider olarak yazılır.', 'Recorded as an expense.')}</Text>
                          <Text style={s.label}>{debtForm.dir === 'owe' ? L('Hangi hesaba?', 'Into which account?') : L('Hangi hesaptan?', 'From which account?')}</Text>
                          <PayChips cards={debits} all={data.cards} value={debtForm.pay} lang={lang} onPick={(id) => setDebtForm({ ...debtForm, pay: id })} />
                        </>
                      ) : null}
                    </>
                  ) : null}
                  {debtForm.id ? (
                    <TouchableOpacity
                      style={[s.btn, { backgroundColor: '#eef7f1', marginTop: 14 }]}
                      onPress={() => {
                        const x = data.debts.find((d) => d.id === debtForm.id);
                        const v = x ? debtValue(x, cur, prices) : undefined;
                        setDebtErr('');
                        setSettle({ amt: v !== undefined ? numTxt(Math.round(v * 100) / 100) : '', pay: debits.length ? '?' : '', none: false }); // hesap seçilmeden kapanmasın (para nakit sayılıp bakiyeye girmiyordu)
                      }}
                    >
                      <Text style={[s.btnText, { color: '#1e8449', fontSize: 14 }]}>{L('Ödendi / kapandı', 'Settled')}</Text>
                    </TouchableOpacity>
                  ) : null}
                </>
              ) : null}
            </ScrollView>
            <View style={s.footer}>
              {debtErr ? <Text style={[s.err, { marginTop: 0, marginBottom: 8 }]}>{debtErr}</Text> : null}
              <View style={s.chips}>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => (settle ? setSettle(null) : setDebtForm(null))}>
                  <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Vazgeç', 'Cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.btn, { backgroundColor: settle ? '#1e8449' : '#FFD60A' }]}
                  onPress={() => {
                    if (!debtForm) return;
                    if (settle) {
                      if (!settle.none) {
                        const v = parseNum(settle.amt, lang);
                        if (!(v > 0)) return setDebtErr(L('Ödenen tutarı yaz', 'Enter the amount'));
                        if (settle.pay === '?') return setDebtErr(debtForm.dir === 'owed' ? L('Paranın geldiği hesabı seç (ya da Nakit)', 'Pick the account (or Cash)') : L('Hangi hesaptan ödediğini seç (ya da Nakit)', 'Pick the account (or Cash)'));
                        const owed = debtForm.dir === 'owed';
                        addTx({
                          type: owed ? 'income' : 'expense',
                          title: catLabel('other', lang),
                          cat: 'other',
                          tag: `${debtForm.person}${owed ? L(' · alacak', ' · owed') : L(' · borç', ' · debt')}`,
                          amount: Math.round(v * 100) / 100,
                          date: today(),
                          pay: settle.pay || undefined,
                          paid: true,
                        });
                      }
                      removeDebt(debtForm.id!);
                      setSettle(null);
                      setDebtForm(null);
                      return;
                    }
                    const q = parseNum(debtForm.qty, lang);
                    if (!debtForm.person.trim()) return setDebtErr(L('Kişinin adını yaz', 'Enter a name'));
                    if (!(q > 0)) return setDebtErr(L('Miktarı yaz', 'Enter the amount'));
                    const val = debtValue({ unit: debtForm.unit, qty: q }, cur, prices);
                    if ((debtForm.due || debtForm.moved) && val === undefined) return setDebtErr(L('Güncel fiyat alınamadı, biraz sonra tekrar dene', 'Price not available yet, try again shortly'));
                    const due = debtForm.due || undefined;
                    const dueAmt = due ? val : undefined;
                    if (debtForm.id) {
                      // Tarih kayıtta ilk girildiği gün kalır
                      const old = data.debts.find((d) => d.id === debtForm.id);
                      updateDebt(debtForm.id, { person: debtForm.person.trim(), dir: debtForm.dir, unit: debtForm.unit, qty: q, note: debtForm.note.trim(), due }, dueAmt ?? (old?.due ? 0 : undefined));
                    } else {
                      const start = debtForm.moved && val ? { amount: Math.round(val * 100) / 100, pay: debtForm.pay || undefined } : undefined;
                      addDebt({ person: debtForm.person.trim(), dir: debtForm.dir, unit: debtForm.unit, qty: q, note: debtForm.note.trim(), date: today(), due }, { start, dueAmt });
                    }
                    setDebtForm(null);
                  }}
                >
                  <Text style={[s.btnText, { color: settle ? 'white' : '#0B1F4B' }]}>{settle ? L('Kapat', 'Settle') : L('Kaydet', 'Save')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Kart ekle / düzenle */}
      <Modal visible={form !== null} transparent animationType="slide" onRequestClose={() => setForm(null)}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[s.sheet, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
              <Text style={s.sheetTitle}>{editId ? (form?.kind === 'debit' ? L('Banka hesabını düzenle', 'Edit bank account') : L('Kartı düzenle', 'Edit card')) : L('Kart ekle', 'Add card')}</Text>
              {form ? (
                <>
                  {/* Tür sadece yeni eklemede seçilir; kayıtlı hesap karta çevrilemez */}
                  {editId ? null : (
                  <View style={s.chips}>
                    {(['credit', 'debit'] as const).map((k) => (
                      <TouchableOpacity
                        key={k}
                        style={[s.chip, form.kind === k && s.chipOn]}
                        onPress={() => !editId && setForm({ ...form, kind: k })}
                        disabled={!!editId}
                      >
                        <Text style={[s.chipText, form.kind === k && { color: 'white' }]}>{k === 'credit' ? L('Kredi kartı', 'Credit card') : L('Banka hesabı', 'Bank account')}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  )}
                  <Text style={s.label}>{L('Banka', 'Bank')}</Text>
                  <TextInput placeholderTextColor="#aab3c5" style={s.input} value={form.bank} onChangeText={(v) => setForm({ ...form, bank: v })} placeholder={L('ör. Garanti BBVA', 'e.g. BDO')} maxLength={30} />
                  <Text style={s.label}>{L('Kart adı (isteğe bağlı)', 'Card name (optional)')}</Text>
                  <TextInput placeholderTextColor="#aab3c5" style={s.input} value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} placeholder={L('ör. Bonus, Miles&Smiles', 'e.g. Platinum')} maxLength={30} />
                  {form.kind === 'credit' ? (
                    <>
                      <Text style={s.label}>{L('Kart limiti', 'Card limit')}</Text>
                      <TextInput style={s.input} value={form.limit} onChangeText={(v) => setForm({ ...form, limit: v })} keyboardType="decimal-pad" selectTextOnFocus />
                      <View style={s.chips}>
                        <View style={{ flex: 1 }}>
                          <Text style={s.label}>{L('Hesap kesim günü', 'Statement day')}</Text>
                          <TextInput style={s.input} value={form.cutDay} onChangeText={(v) => setForm({ ...form, cutDay: v })} keyboardType="number-pad" selectTextOnFocus maxLength={2} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={s.label}>{L('Son ödeme günü', 'Due day')}</Text>
                          <TextInput style={s.input} value={form.dueDay} onChangeText={(v) => setForm({ ...form, dueDay: v })} keyboardType="number-pad" selectTextOnFocus maxLength={2} />
                        </View>
                      </View>
                      <Text style={s.label}>{L('Güncel borç (bankadaki, taksitler dahil)', 'Current balance at the bank (incl. installments)')}</Text>
                      <TextInput style={s.input} value={form.used} onChangeText={(v) => setForm({ ...form, used: v })} keyboardType="decimal-pad" selectTextOnFocus />
                      <Text style={s.small2}>{L('Bankadaki toplam borç: bu ayın ekstresi, taksitler ve yeni dönem harcamaları birlikte. Sonra girdiğin harcamalar üstüne eklenir.', 'Total at the bank: statement, installments and new spending together. New spending you enter is added on top.')}</Text>
                      <Text style={s.label}>{L('Bu ay ödenecek ekstre (dönem borcu, isteğe bağlı)', 'Statement amount due (optional)')}</Text>
                      <TextInput style={s.input} value={form.carry} onChangeText={(v) => setForm({ ...form, carry: v })} keyboardType="decimal-pad" selectTextOnFocus />
                      <Text style={s.small2}>{L('Ekstrenin henüz ödenmemiş kısmı. Taksitler ve gelecek dönem bu ikisinin farkından çıkar. Son ödeme günü geçtiyse "faiz işliyor" uyarısı çıkar, ödedikçe düşer.', 'The unpaid part of the latest statement. Installments and the next period are the difference. After the due date an interest warning shows until paid.')}</Text>
                      <Text style={s.label}>{L('Aylık faiz oranı % (isteğe bağlı)', 'Monthly interest rate % (optional)')}</Text>
                      <TextInput
                        style={s.input}
                        value={form.rate}
                        onChangeText={(v) => setForm({ ...form, rate: v })}
                        keyboardType="decimal-pad" selectTextOnFocus
                        placeholder={cur === 'TRY' ? L(`Boş: TCMB azamisi (%${numTxt(TR_CARD_RATES.tiers[0].rate)}–%${numTxt(TR_CARD_RATES.tiers[2].rate)})`, `Empty: CBRT maximum`) : L('ör. 3', 'e.g. 3')}
                        placeholderTextColor="#b3bccf"
                        maxLength={6}
                      />
                      <Text style={s.small2}>
                        {cur === 'TRY'
                          ? L('Ekstre tamamı ödenmezse kalan için tahmini faizi gösterir. Bankanın oranını biliyorsan yaz; boşsa TCMB\'nin izin verdiği en yüksek oran kullanılır.', 'Used to estimate interest on an unpaid statement. Leave empty to use the CBRT maximum.')
                          : L('Ekstre tamamı ödenmezse kalan için tahmini faizi gösterir.', 'Used to estimate interest when the statement is not paid in full. Check your bank statement for the rate.')}
                      </Text>
                    </>
                  ) : (
                    <>
                      <Text style={s.label}>{L('Hesaptaki para (bakiye)', 'Money in the account (balance)')}</Text>
                      <TextInput style={s.input} value={form.balance} onChangeText={(v) => setForm({ ...form, balance: v })} keyboardType="decimal-pad" selectTextOnFocus />
                    </>
                  )}
                </>
              ) : null}
            </ScrollView>
            <View style={s.footer}>
              {err ? <Text style={[s.err, { marginTop: 0, marginBottom: 8 }]}>{err}</Text> : null}
              <View style={s.chips}>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => setForm(null)}>
                  <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Vazgeç', 'Cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#FFD60A' }]} onPress={saveCard}>
                  <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Kaydet', 'Save')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Kart detayı */}
      <Modal visible={open !== null && form === null} transparent animationType="fade" onRequestClose={() => { setOpenId(null); setAction(null); }}>
        <KeyboardAvoidingView style={s.backdropCenter} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.pop}>
            <ScrollView keyboardShouldPersistTaps="handled">
              {open && st ? (
                <>
                  {/* Kartın kendisi: aynı renk ve düzen, içinde temel bilgiler */}
                  <View style={[s.face, { backgroundColor: open.kind === 'credit' ? '#0B1F4B' : '#0f5c55' }]}>
                    <View style={s.cardTop}>
                      <BankBadge bank={open.bank} />
                      <Text style={s.bank} numberOfLines={1}>
                        {cardLabel(open, data.cards, lang)}
                      </Text>
                      <TouchableOpacity onPress={() => { setOpenId(null); setAction(null); }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                        <Text style={s.faceX}>×</Text>
                      </TouchableOpacity>
                    </View>
                    {open.kind === 'credit' ? (
                      <>
                        <Text style={s.lbl}>{L('Kalan limit', 'Available')}</Text>
                        <Text style={[s.big, st.available < 0 && { color: '#ff6b6b' }]}>{money(st.available, cur)}</Text>
                        <View style={s.track}>
                          <View style={{ width: `${Math.min(100, st.ratio * 100)}%`, height: '100%', backgroundColor: limitColor(st.ratio), borderRadius: 4 }} />
                        </View>
                        <Text style={s.small}>
                          {L('Limit', 'Limit')} {money(open.limit ?? 0, cur)} · {L('kullanılan', 'used')} {money(st.used, cur)}
                        </Text>
                        <View style={s.faceRow}>
                          <View style={s.faceCell}>
                            <Text style={s.faceK}>{L('Ödenecek', 'To pay')}</Text>
                            <Text style={s.faceV} numberOfLines={1} adjustsFontSizeToFit>{fmt0(open.carryDue && st.carryLeft > 0 ? nextDue(data, open, lang).amount : st.toPay)}</Text>
                          </View>
                          <View style={s.faceCell}>
                            <Text style={s.faceK}>{L('Son ödeme', 'Due')}</Text>
                            <Text style={[s.faceV, st.toPay > 0 && st.daysToDue <= 3 && { color: '#ff6b6b' }]}>
                              {showDate(st.toPay > 0 ? st.due : st.nextDue).slice(0, 5)}
                              {st.toPay > 0 ? (st.daysToDue >= 0 ? L(` · ${st.daysToDue} gün`, ` · ${st.daysToDue}d`) : L(' · gecikti', ' · late')) : ''}
                            </Text>
                          </View>
                          <View style={s.faceCell}>
                            <Text style={s.faceK}>{L('Bu dönem', 'This period')}</Text>
                            <Text style={s.faceV} numberOfLines={1} adjustsFontSizeToFit>{fmt0(st.openPeriod)}</Text>
                          </View>
                        </View>
                      </>
                    ) : (
                      <>
                        <Text style={s.lbl}>{L('Bakiye', 'Balance')}</Text>
                        <Text style={[s.big, st.balance < 0 && { color: '#ff6b6b' }]}>{money(st.balance, cur)}</Text>
                      </>
                    )}
                  </View>
                  <View style={{ padding: 16 }}>
                  {open.kind === 'credit' && interestOf(open, st) ? interestBox(interestOf(open, st)!, true) : null}
                  {open.kind === 'credit' && !action ? (
                    <TouchableOpacity style={s.diffBar} onPress={() => setStmtItem(nextDue(data, open, lang))}>
                      <Text style={s.diffText}>{L('✎ Ekstre tutarını gir →', '✎ Enter the statement amount →')}</Text>
                    </TouchableOpacity>
                  ) : null}
                  <AmountEdit item={stmtItem} lang={lang} onClose={() => setStmtItem(null)} />
                  {open.kind === 'credit' && !action ? (
                    <TouchableOpacity style={s.diffBar} onPress={() => startAction('diff', open)}>
                      <Text style={s.diffText}>{L('🧾 Bankadaki harcama tutarı farklı mı? Gir →', '🧾 Bank shows different spending? Enter it →')}</Text>
                    </TouchableOpacity>
                  ) : null}

                  {action ? (
                    <View style={s.actionBox}>
                      <Text style={s.label}>
                        {action === 'pay'
                          ? L('Ödenen tutar', 'Amount paid')
                          : action === 'diff'
                            ? diffPer === 'open'
                              ? L(`Bu dönem bankada görünen harcama (uygulamada ${money(st.openPeriod, cur)})`, `Spending this period at the bank (recorded: ${money(st.openPeriod, cur)})`)
                              : L(`Son ekstre tutarı (uygulamada ${money(st.lastStatement, cur)})`, `Last statement total (recorded: ${money(st.lastStatement, cur)})`)
                            : L('Hesaptaki güncel para', 'Current money in the account')}
                      </Text>
                      {action === 'diff' ? (
                        <View style={[s.chips, { marginBottom: 8 }]}>
                          {(['open', 'last'] as const).map((k) => (
                            <TouchableOpacity key={k} style={[s.chip, diffPer === k && s.chipOn]} onPress={() => setDiffPer(k)}>
                              <Text style={[s.chipText, diffPer === k && { color: 'white' }]}>
                                {k === 'open'
                                  ? L(`Bu dönem (ekstre ${showDate(st.nextCut)})`, `This period (cut ${showDate(st.nextCut)})`)
                                  : L(`Son ekstre (${showDate(st.lastCut)} kesildi)`, `Last statement (cut ${showDate(st.lastCut)})`)}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      ) : null}
                      <TextInput style={s.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" selectTextOnFocus autoFocus />
                      {diffAdd ? (
                        <>
                          <Text style={s.label}>{L('Bankada bu kartın toplam borcu hangisi? (taksitler dahil)', 'Which total balance does your bank show? (incl. installments)')}</Text>
                          <View style={s.chips}>
                            {(['same', 'more'] as const).map((k) => (
                              <TouchableOpacity key={k} style={[s.chip, debtMode === k && s.chipOn]} onPress={() => setDebtMode(k)}>
                                <Text style={[s.chipText, debtMode === k && { color: 'white' }]}>{money(st.used + (k === 'more' ? diffAdd : 0), cur)}</Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                          <Text style={s.small2}>{L('Küçük olan: bu harcama girdiğin toplam borcun içinde. Büyük olan: borcun üstüne eklenecek yeni harcama.', 'Lower: this spending is already in the total you entered. Higher: it is new and adds to the balance.')}</Text>
                        </>
                      ) : null}
                      {action === 'pay' && debits.length ? (
                        <>
                          <Text style={s.label}>{L('Hangi hesaptan?', 'Paid from')}</Text>
                          <PayChips cards={debits} all={data.cards} value={from} lang={lang} onPick={setFrom} />
                        </>
                      ) : null}
                      {err ? <Text style={s.err}>{err}</Text> : null}
                      <View style={[s.chips, { marginTop: 12 }]}>
                        <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => setAction(null)}>
                          <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Vazgeç', 'Cancel')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[s.btn, { backgroundColor: '#FFD60A' }]} onPress={doAction}>
                          <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Kaydet', 'Save')}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <View style={[s.chips, { marginTop: 12 }]}>
                      {open.kind === 'credit' ? (
                        <>
                          <TouchableOpacity style={s.actBtn} onPress={() => startAction('pay', open)}>
                            <Text style={s.actText}>{L('💳 Ödeme yaptım', '💳 I paid')}</Text>
                          </TouchableOpacity>
                        </>
                      ) : (
                        <TouchableOpacity style={s.actBtn} onPress={() => startAction('balance', open)}>
                          <Text style={s.actText}>{L('Bakiyeyi güncelle', 'Update balance')}</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity style={s.actBtn} onPress={() => startEdit(open)}>
                        <Text style={s.actText}>{L('Düzenle', 'Edit')}</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  <Text style={s.section}>{L('Bu kartla yapılanlar', 'On this card')}</Text>
                  {openTxs.length === 0 ? <Text style={s.small2}>{L('Henüz harcama yok', 'Nothing yet')}</Text> : null}
                  {(showAllTx ? openTxs : openTxs.slice(0, 5)).map((x) => (
                    <View key={x.id} style={s.line}>
                      <Text style={s.lineDate}>{showDate(x.date)}</Text>
                      <Text style={s.lineText} numberOfLines={1}>
                        {x.cat ? catLabel(x.cat, lang) : x.title}
                        {x.tag ? ` · ${x.tag}` : ''}
                        {x.inst ? ` (${x.inst.i}/${x.inst.n})` : ''}
                      </Text>
                      <Text style={[s.lineAmt, x.type === 'income' && { color: '#2e9e5b' }]}>{money(x.amount, cur)}</Text>
                    </View>
                  ))}
                  {openTxs.length > 5 && !showAllTx ? (
                    <TouchableOpacity onPress={() => setShowAllTx(true)} style={{ paddingVertical: 8 }}>
                      <Text style={s.more}>{L(`Tümünü gör (${openTxs.length}) ›`, `See all (${openTxs.length}) ›`)}</Text>
                    </TouchableOpacity>
                  ) : null}
                  {openPays.length ? <Text style={s.section}>{L('Ödemeler', 'Payments')}</Text> : null}
                  {openPays.map((p) => (
                    <View key={p.id} style={s.line}>
                      <Text style={s.lineDate}>{showDate(p.date)}</Text>
                      <Text style={s.lineText}>{L('Ödeme', 'Payment')}</Text>
                      <Text style={[s.lineAmt, { color: '#2e9e5b' }]}>{money(p.amount, cur)}</Text>
                      <TouchableOpacity onPress={() => removeCardPay(p.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Text style={s.x}>×</Text>
                      </TouchableOpacity>
                    </View>
                  ))}

                  <View style={[s.chips, { marginTop: 18 }]}>
                    <TouchableOpacity
                      style={[s.btn, { backgroundColor: '#fdecea' }]}
                      onPress={() =>
                        confirmAction({
                          title: L('Kart silinsin mi?', 'Delete this card?'),
                          message: L('Bu kartla girilen harcamalar silinmez, nakit sayılır.', 'Expenses paid with it stay, counted as cash.'),
                          yes: L('Sil', 'Delete'),
                          no: L('Vazgeç', 'Cancel'),
                          onYes: () => {
                            removeCard(open.id);
                            setOpenId(null);
                          },
                        })
                      }
                    >
                      <Text style={[s.btnText, { color: '#c0392b' }]}>{L('Kartı sil', 'Delete card')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => { setOpenId(null); setAction(null); }}>
                      <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Kapat', 'Close')}</Text>
                    </TouchableOpacity>
                  </View>
                  </View>
                </>
              ) : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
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
  empty: { fontSize: 14, color: '#7a859f', marginTop: 24, textAlign: 'center' },
  card: { borderRadius: 14, padding: 14, marginBottom: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
  bank: { color: 'white', fontSize: 16, fontWeight: '800', flex: 1 },
  intBox: { marginTop: 8, backgroundColor: 'rgba(255,214,10,0.14)', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 8 },
  intBoxFull: { marginTop: 0, marginBottom: 4, backgroundColor: '#fff6d6', borderWidth: 1, borderColor: '#f5d36b', padding: 10 },
  intHead: { color: '#FFD60A', fontSize: 12, fontWeight: '800' },
  intLine: { color: '#f3e7b3', fontSize: 12, marginTop: 2 },
  intNote: { color: '#7a6a3a', fontSize: 11, marginTop: 6, lineHeight: 15 },
  cardName: { fontWeight: '500', color: '#c9d3ee' },
  kind: { color: '#aab6d6', fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  lbl: { color: '#aab6d6', fontSize: 12 },
  amtRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  big: { color: 'white', fontSize: 22, fontWeight: '800' },
  track: { height: 6, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 4, marginTop: 8, overflow: 'hidden' },
  small: { color: '#c9d3ee', fontSize: 12, marginTop: 6 },
  carryWarn: { color: 'white', backgroundColor: '#c0392b', borderRadius: 8, paddingVertical: 4, paddingHorizontal: 8, fontSize: 12, fontWeight: '800', marginTop: 8, alignSelf: 'flex-start', overflow: 'hidden' },
  due: { color: '#FFD60A', fontSize: 13, fontWeight: '600', marginTop: 4 },
  backdropCenter: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)', padding: 14 },
  pop: { backgroundColor: 'white', borderRadius: 20, overflow: 'hidden', maxHeight: '90%', ...webNarrow },
  footer: { borderTopWidth: 1, borderTopColor: '#eef0f6', paddingTop: 12, marginTop: 8 },
  formX: { fontSize: 28, lineHeight: 28, color: '#7a859f', fontWeight: '600', paddingLeft: 12 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#eef0f6' },
  infoK: { fontSize: 14, color: '#7a859f' },
  infoV: { fontSize: 14, fontWeight: '700', color: '#0B1F4B' },
  fixBox: { marginTop: 12, backgroundColor: '#fff6d6', borderWidth: 1, borderColor: '#f5d36b', borderRadius: 10, padding: 10 },
  fixT: { fontSize: 13, color: '#5c3a00' },
  face: { padding: 18, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
  faceX: { color: '#c9d3ee', fontSize: 22, fontWeight: '700', paddingLeft: 8 },
  faceRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  faceCell: { flex: 1, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 10, padding: 8 },
  faceK: { color: '#aab6d6', fontSize: 10, fontWeight: '700' },
  faceV: { color: 'white', fontSize: 13, fontWeight: '700', marginTop: 2 },
  more: { color: '#6c4fd8', fontWeight: '700', fontSize: 13 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  diffBar: { borderWidth: 1.5, borderColor: '#FFD60A', backgroundColor: '#fffbe6', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 4 },
  diffText: { color: '#0B1F4B', fontWeight: '700', fontSize: 14 },
  sheet: { backgroundColor: 'white', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 24, maxHeight: '92%', ...webNarrow },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#0B1F4B', marginBottom: 10 },
  label: { fontSize: 13, color: '#7a859f', marginTop: 12, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 18, paddingVertical: 7, paddingHorizontal: 14, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipText: { color: '#0B1F4B', fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 12, padding: 12, fontSize: 16 },
  err: { color: '#c0392b', marginTop: 10, fontWeight: '600' },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { fontWeight: '700', fontSize: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: '48%', flexGrow: 1, backgroundColor: '#f4f6fb', borderRadius: 10, padding: 10 },
  cellK: { fontSize: 11, color: '#7a859f', fontWeight: '600' },
  cellV: { fontSize: 15, color: '#0B1F4B', fontWeight: '700', marginTop: 2 },
  actionBox: { marginTop: 8 },
  actBtn: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1.5, borderColor: '#0B1F4B' },
  actText: { color: '#0B1F4B', fontWeight: '700', fontSize: 14 },
  section: { fontSize: 14, fontWeight: '700', color: '#5b6785', marginTop: 18, marginBottom: 6 },
  small2: { fontSize: 13, color: '#7a859f' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#eef0f6' },
  lineDate: { fontSize: 12, color: '#7a859f', width: 76 },
  lineText: { flex: 1, fontSize: 14, color: '#0B1F4B' },
  lineAmt: { fontSize: 14, fontWeight: '700', color: '#c0392b' },
  x: { fontSize: 16, color: '#999', paddingLeft: 4 },
  loansTitle: { fontSize: 18, fontWeight: '700', color: '#0B1F4B', marginTop: 10, marginBottom: 8 },
  loan: { backgroundColor: 'white', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 8, borderLeftWidth: 4, borderLeftColor: '#7f8c8d' },
  loanTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  loanBank: { fontSize: 15, fontWeight: '800', color: '#0B1F4B', flex: 1 },
  loanSub: { fontSize: 12, color: '#7a859f', marginTop: 2 },
  loanTrack: { height: 4, backgroundColor: '#eef0f6', borderRadius: 2, marginTop: 6, overflow: 'hidden' },
  menuItem: { paddingVertical: 12, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: '#eef0f6' },
  menuT: { fontSize: 16, fontWeight: '700', color: '#0B1F4B' },
  loanK: { fontSize: 11, color: '#7a859f' },
  loanV: { fontSize: 15, fontWeight: '800', color: '#c0392b' },
  costBox: { backgroundColor: '#fdf2f0', borderRadius: 10, padding: 10, marginTop: 8 },
  costV: { fontSize: 14, fontWeight: '800', color: '#c0392b', marginTop: 4 },
  sumCard: { backgroundColor: '#0B1F4B', borderRadius: 14, padding: 12, flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: 6 },
  sumCell: { width: '50%', paddingRight: 8 },
  sumL: { color: '#aab6d6', fontSize: 11 },
  sumV: { fontSize: 16, fontWeight: '800' },
  loanLate: { borderWidth: 1.5, borderColor: '#c0392b', borderLeftColor: '#c0392b' },
  lateBadge: { fontSize: 10, fontWeight: '800', color: 'white', backgroundColor: '#c0392b', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  step: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#e8ecf6', alignItems: 'center', justifyContent: 'center' },
  stepT: { fontSize: 20, fontWeight: '700', color: '#0B1F4B' },
  lateN: { fontSize: 18, fontWeight: '800', color: '#0B1F4B', minWidth: 24, textAlign: 'center' },
  paidLate: { backgroundColor: '#c0392b', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10 },
  paidLateT: { color: 'white', fontWeight: '700', fontSize: 13 },
  closeBox: { backgroundColor: '#eef7f1', borderRadius: 12, padding: 12, marginBottom: 8 },
  archive: { marginTop: 10, backgroundColor: '#eef0f6', borderRadius: 12, padding: 12 },
  archTitle: { fontSize: 15, fontWeight: '700', color: '#0B1F4B' },
  closedCard: { backgroundColor: 'white', borderRadius: 10, padding: 10, marginTop: 8 },
  closedV: { fontSize: 13, fontWeight: '800', color: '#c0392b', marginTop: 4 },
  loanNote: { fontSize: 12, color: '#7a859f', marginTop: 2 },
});
