import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { View, Text, TextInput, TouchableOpacity, Modal, Image, ScrollView, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { webNarrow } from '../web';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as Notifications from 'expo-notifications';
import BudgetBand from '../BudgetBand';
import MonthTabs, { monthDiff } from '../MonthTabs';
import { useStore, money, today, monthAdd, monthItems, parseNum, numText, carryFor, isEstimate, pendingCheck, showDate, occurrence as occurrenceOf, numLocale } from '../store';
import type { Item } from '../store';
import { DateField, MONTHS } from '../DateField';
import { confirmAction, notify } from '../confirm';
import { REMINDERS, remindOnce, syncReminders } from '../reminders';
import { INCOME_CATS, GROUPS, SUBS_PRESETS, SIDE_PRESETS, FIXED_CATS, LOAN_CATS, FINANCE_PRESETS, EXTRA_INCOME_CATS, OPENING_CAT, catLabel, catColor, groupOf } from '../categories';
import { SuggestPanel, computeSuggestion, planLines, amtOf } from '../Suggest';
import { AnalysisView } from '../Analysis';
import type { PlanLine } from '../Suggest';
import { pickReceipt, pickPdf, openPdf, isPdfDoc, deleteReceipt } from '../receipts';
import { DocThumb } from '../DocThumb';
import { DOCS_ON } from '../features';
import { useLocked } from '../AppLock';
import { track } from '../analytics';
import { VoiceButton } from '../VoiceButton';
import { updateWidget } from '../widget/update';
import type { VoiceResult } from '../voice';
import { Onboarding, AddToHomeBanner, BackupBanner, MonthSummaryModal, useAutoSummary } from '../FirstRun';
import { KINDS, choices, isLive, isMoney } from '../assets';
import { cardStat, cardInterest, cashOnHand, approxInterest } from '../cards';
import { monthBudget, spendBase } from '../budget';
import { cardPaidItems, cashMonth } from '../cashflow';
import { cardLabel, loanName, LOAN_KINDS } from '../names';
import PayChips from '../PayChips';
import AmountEdit from '../AmountEdit';
import { showToast } from '../toast';
import { pct as fmtPct } from '../pct';
import { cachedPrices, autoExtras, goldSpot } from '../prices';
import type { AssetKind, Asset, Tx } from '../store';

function moneyShort(n: number, cur: string) {
  try {
    return new Intl.NumberFormat(numLocale(), { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n)} ${cur}`;
  }
}

export default function Home() {
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { addInstallments, addLoan, removeTxGroup, data, loaded, addTx, updateTx, removeTx, addRec, updateRec, removeRec, setPlanCfg, replacePlanTxs, addAssetWithTx, addTxs, payRec, setRecAmount, setLoanMeta, addCardPay, updateCard, setRecon, removeAssetAndTx, removeCardPay, removeDebt } = useStore();
  const [suggest, setSuggest] = useState(false);
  const [voiceKey, setVoiceKey] = useState(0); // widget'taki 'Sesle' dinlemeyi başlatır
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [listCat, setListCat] = useState<string | null>(null); // bütçe kartının 'Tümünü gör' listesi
  const [modal, setModal] = useState<null | 'income' | 'expense'>(null);
  const [edit, setEdit] = useState<Item | null>(null);
  const [day, setDay] = useState('');
  const [cat, setCat] = useState('');
  const [tag, setTag] = useState('');
  const [amount, setAmount] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [pay, setPay] = useState(''); // ödeme: '' nakit, yoksa kart id'si
  const [inst, setInst] = useState(1); // taksit sayısı (kredi kartı)
  const [subsMore, setSubsMore] = useState(false); // abonelik listesinin tamamı
  const [loanN, setLoanN] = useState(''); // kredi: toplam taksit
  const [loanK, setLoanK] = useState(''); // kredi: kaçıncı taksitte
  const [orgFee, setOrgFee] = useState(''); // tasarruf finansmanı: organizasyon ücreti (bir kez)
  const [deliver, setDeliver] = useState(''); // tasarruf finansmanı: kaçıncı taksitte teslim
  const [advCash, setAdvCash] = useState(''); // nakit avans: çekilen tutar (gelir olarak yazılır)
  const [instText, setInstText] = useState(''); // kart taksiti: elle yazılan sayı
  // Yatırım gideri: ne alındı (Yatırım ekranına varlık olarak düşer)
  const [invKind, setInvKind] = useState<AssetKind>('cash');
  const [invCode, setInvCode] = useState('');
  const [invQty, setInvQty] = useState('');
  const [invName, setInvName] = useState('');
  const [invRate, setInvRate] = useState('');
  const [principal, setPrincipal] = useState(''); // kredi: çekilen tutar
  const [totalRepay, setTotalRepay] = useState(''); // kredi: bankanın toplam geri ödeme rakamı
  const [loanFee, setLoanFee] = useState(''); // kredi: dosya masrafı, sigorta
  const [loanKind, setLoanKind] = useState(''); // kredi türü: İhtiyaç / Taşıt / Konut (adın sonuna eklenir)
  const [gunTurn, setGunTurn] = useState(''); // gün: senin sıran
  const [gunUnit, setGunUnit] = useState(''); // gün: '' = para, yoksa altın kodu (quarter, gram)
  const [gunQty, setGunQty] = useState('1');
  const [gunTimes, setGunTimes] = useState(1); // gün: ayda kaç ödeme (paluwagan 15 günde bir dönebilir)
  const [gunRounds, setGunRounds] = useState(''); // gün: kaç tur döner
  const [cashNow, setCashNow] = useState(''); // devreden para: bugün hesaplardaki toplam
  const [subsOther, setSubsOther] = useState(false); // listede olmayan abonelik: elle yaz
  const [paidNow, setPaidNow] = useState(true); // geçmiş tarihli gider: ödendi mi? (hayırsa gecikmiş ödenecek olur)
  const [repayTouched, setRepayTouched] = useState(false); // kredi: toplam geri ödeme elle değiştirildi mi
  // Kayıttan sonra kısa bildirim: ortak alt şerit (src/toast.tsx)
  const setToast = (m: string) => { if (m) showToast(m); };
  const [refundAmt, setRefundAmt] = useState<string | null>(null); // iade: açıkken tutar
  const [flash, setFlash] = useState<{ id: string; cat: string; type: string } | null>(null); // yeni kaydın grubu açık gelsin

  // Zaten ekli abonelikler (tekrar girilemesin): her ay tekrarlananlar + bu ayın tek seferlikleri; düzenlenen kayıt hariç
  function takenSubs(ym: string) {
    const norm = (x?: string) => (x ?? '').trim().toLocaleLowerCase();
    const skipRec = edit?.rid;
    const fromRecs = data.recs.filter((r) => r.cat === 'subs' && r.id !== skipRec).map((r) => norm(r.tag));
    const fromTxs = data.txs.filter((x) => x.cat === 'subs' && !x.rid && x.id !== edit?.id && x.date.startsWith(ym)).map((x) => norm(x.tag));
    return new Set([...fromRecs, ...fromTxs].filter(Boolean));
  }
  const [date, setDate] = useState(today());
  const [err, setErr] = useState('');
  const [photo, setPhoto] = useState('');
  const [viewPhoto, setViewPhoto] = useState('');
  const [off, setOff] = useState(0);
  const [autoSum, closeAutoSum] = useAutoSummary();
  const [sumYm, setSumYm] = useState<string | null>(null); // elle açılan ay özeti

  // Tekrarlanan gelir/giderlerin ve kredi taksitlerinin hatırlatmalarını güncel tut.
  // Sadece kredi taksitleri değişince yeniden kurulur (her gider girişinde değil)
  const loanKey = data.txs
    .filter((x) => (LOAN_CATS.includes(x.cat ?? '') && x.inst) || x.debtId)
    .map((x) => `${x.id}:${x.date}:${x.amount}:${x.late ?? 0}:${x.paid ?? ''}`)
    .join('|') + data.cards.map((c) => `${c.id}:${c.cutDay ?? ''}:${c.dueDay ?? ''}`).join('|');
  useEffect(() => {
    if (loaded) syncReminders(data.recs, data.txs, data.cards, lang, data.currency);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, data.recs, loanKey, lang, data.currency]);

  const now = new Date();
  const cur = today().slice(0, 7);
  const target = monthAdd(cur, off);
  const items = monthItems(data, target);
  // Başlangıç bakiyesi gelir değil: gelir listesinde görünmez, özet kartında 'Ay başında' satırında
  const incItems = items.filter((x) => x.type === 'income' && x.cat !== OPENING_CAT);
  const openingSum = items.filter((x) => x.type === 'income' && x.cat === OPENING_CAT).reduce((n, x) => n + x.amount, 0);
  // Öneri kapalıysa onaylanmış bütçe kartları da görünmez (kayıtlar silinmez, açınca geri gelir)
  // Kart ekstreleri son ödeme gününün ayında ödenecekler arasında (ertelendiyse ertelendiği ayda); 'Öde' deyince kart ödemesi olur
  const mb = monthBudget(data, target, lang); // bütçe: sadece harcama önerisi için
  const cash = cashMonth(data, target, lang); // ana sayfa rakamları: nakit akışı
  // Android ana ekran widget'ı: bu ayın Kalan'ı (veri değişince yenilenir)
  useEffect(() => {
    if (!loaded || Platform.OS !== 'android') return;
    const ym = today().slice(0, 7);
    const b = cashMonth(data, ym, lang);
    const f = (n: number) => money(Math.round(n), data.currency);
    updateWidget({ ym, month: MONTHS[lang][Number(ym.slice(5, 7)) - 1], left: f(b.remaining), income: f(b.income), expense: f(b.expense), negative: b.remaining < 0, lang, at: Date.now() });
  }, [loaded, data, lang]);
  // Harcama önerisi sınırı: kart ödemeleri düşülür, Kalan bütçeyi aşmaz (ekside öneri yok)
  const sugLimit = spendBase(mb, data.plan, amtOf(data)).base;
  // Ödenmiş kart ekstresi tek satır: içindeki eski borç kaydı (card_old) ayrıca listelenmez
  const cardPaid = cardPaidItems(data, target, lang);
  const mergedPay = new Set(cardPaid.map((x) => x.payId));
  const expItems = [...items.filter((x) => x.type === 'expense' && (data.suggestOn || !x.fromPlan) && !(x.payId && mergedPay.has(x.payId))), ...cardPaid, ...cash.dues];
  // Onaylanmış bütçesi olan kalemlerin harcamaları ayrı kart olmaz, bütçe kartının sağ yarısında listelenir
  const planCats = new Set(expItems.filter((x) => x.fromPlan).map((x) => x.cat));
  const expCards: Item[] = [];
  // Abonelikler tek bir grup kartında toplanır (her biri ayrı kart olup sütunu doldurmasın)
  const subsItems = expItems.filter((x) => x.cat === 'subs' && !x.fromPlan);
  for (const x of expItems) {
    if (x.cat === 'subs' && !x.fromPlan) {
      if (x === subsItems[0]) expCards.push({ ...x, id: 'group-subs' });
    } else if (x.fromPlan || !planCats.has(groupOf(x.cat))) expCards.push(x);
  }
  // Ödenecek / ödendi: tarihi gelmemiş ya da (taksit, tekrar) tarihi geçip onaylanmamış kayıtlar 'Ödenecek'te kalır.
  // Kredi kartıyla ödenenler ve abonelikler kendiliğinden ödenir, onay istemez.
  const tdy = today();
  const creditIds = new Set(data.cards.filter((c) => c.kind === 'credit').map((c) => c.id));
  const prevYm = monthAdd(cur, -1);
  const isPending = pendingCheck(data);
  // Bu ay görünümünde geçen aydan kalmış onaylanmamış taksitler de en üstte (gecikmiş)
  // 'Ödendi mi? Hayır' denen geçmiş tarihli giderler de (hangi aydan olursa olsun) bu ayda gecikmiş görünür
  const overdue: Item[] = off === 0 ? data.txs.filter((x) => x.type === 'expense' && ((x.date.startsWith(prevYm) && x.inst) || (x.paid === false && x.date < `${cur}-01`)) && isPending(x)) : [];
  const pendExp = [...overdue, ...expItems.filter(isPending)].sort((a, b) => (a.date < b.date ? -1 : 1));
  // Geçen aydan kalıp bu ay ödenen taksitler: Ödendi'de görünür (tutarı geçen ayın giderinde sayılı)
  const latePaid: Item[] = off === 0 ? data.txs.filter((x) => x.type === 'expense' && x.paid && x.paidOn?.startsWith(cur) && x.date < `${cur}-01`) : [];
  const pendExpThis = expItems.filter((x) => isPending(x)).reduce((n, x) => n + x.amount, 0);
  // Vadesi geçmiş ayda kalmış tahsil edilmemiş alacak da bu ayda beklenende
  const overdueInc: Item[] = off === 0 ? data.txs.filter((x) => x.type === 'income' && x.paid === false && x.date < `${cur}-01` && isPending(x)) : [];
  const pendInc = [...overdueInc, ...incItems.filter(isPending)].sort((a, b) => (a.date < b.date ? -1 : 1));
  // Ödenmişlerde kart ödemeleri tek grup kartında
  const pendIncSum = pendInc.reduce((n, x) => n + x.amount, 0);
  const cardPayItems = expItems.filter((x) => x.cat === 'card_old' && !isPending(x));
  const paidExpCards: Item[] = [];
  for (const x of expCards) {
    if (x.id !== 'group-subs' && isPending(x)) continue;
    if (x.cat === 'card_old') {
      if (x === cardPayItems[0]) paidExpCards.push({ ...x, id: 'group-cardpay' });
      continue;
    }
    paidExpCards.push(x);
  }
  // Aynı türden 2 ve üzeri kayıt tek kutuda (ödenecekler hariç; onların düğmesi var)
  function grouped(list: Item[]): Item[] {
    const count: Record<string, number> = {};
    for (const x of list) if (!x.fromPlan && !x.id.startsWith('group-')) count[x.cat ?? ''] = (count[x.cat ?? ''] ?? 0) + 1;
    const seen = new Set<string>();
    const out: Item[] = [];
    for (const x of list) {
      const k = x.cat ?? '';
      if (x.fromPlan || x.id.startsWith('group-') || count[k] < 2) {
        out.push(x);
        continue;
      }
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ ...x, id: `grp-${x.type}-${k}` });
    }
    return out;
  }
  const income = incItems.reduce((s, x) => s + x.amount, 0);
  // Gider ve Harcanabilir sadece gerçekleşen harcamayla hesaplanır; onaylanmış öneriler bütçedir, gider sayılmaz
  // Kalan nakit: gelir + geçen aydan kalan para − hesaptan çıkan (kartla harcama, ekstresinin son ödeme ayında)
  const expense = cash.expense;
  const budgetLeft = expItems.filter((x) => x.fromPlan).reduce((s, x) => s + x.amount, 0);
  const carry = cash.carry;
  const left = cash.remaining;
  // Sabit = her ay tekrarlanan. Sabit gider, öneri hesabıyla aynı kurala göre.
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = lastDay - now.getDate() + 1;
  // Günlük harcama önerisi bütçeden: kartla harcanan da düşülmüş olsun
  const spendable = Math.min(left, mb.remaining);
  const perDay = spendable > 0 ? spendable / daysLeft : 0;
  // Uzun tutarlar pastanın yanına sığsın (web'de adjustsFontSizeToFit çalışmıyor)
  // Kartın sol yarısına sığsın diye kuruşsuz yazılır ve uzunluğuna göre küçülür (web'de adjustsFontSizeToFit çalışmıyor)
  const leftText = moneyShort(left, data.currency);
  const bigSize = Math.max(18, Math.min(30, Math.floor(160 / (leftText.length * 0.6))));

  function monthName(ym: string) {
    const m = Number(ym.slice(5, 7)) - 1;
    return MONTHS[lang][m];
  }
  // Kullanım bu ay başladıysa ve geçen aya hiç kayıt yoksa 'geçen ay' sekmesi gösterilmez
  const usedFrom = (() => {
    const tss = data.txs.map((x) => x.ts).filter((t): t is number => typeof t === 'number' && t > 0);
    if (!tss.length) return cur;
    const d0 = new Date(Math.min(...tss));
    return `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}`;
  })();
  const hidePrev = usedFrom >= cur && !data.txs.some((x) => x.date.startsWith(monthAdd(cur, -1)) && !x.fromPlan);
  useEffect(() => {
    if (hidePrev && off === -1) setOff(0);
  }, [hidePrev, off]);
  // Ay sekmeleri: önceki / bu / sonraki ay; sağa kaydırınca ileri aylar en uzun taksit / kredi bitişine kadar
  // Kartla harcamanın ödemesi bir sonraki aya düşer; o ayın da sekmesi olsun
  const lastYm = data.txs.reduce((m, x) => {
    const own = x.pay && creditIds.has(x.pay) ? monthAdd(x.date.slice(0, 7), 1) : x.date.slice(0, 7);
    return own > m ? own : m;
  }, cur);
  const maxOff = Math.min(120, Math.max(1, monthDiff(cur, lastYm)));
  const offOf = (ym: string) => {
    const k = monthDiff(cur, ym);
    return k >= -1 && k <= maxOff + 1 ? k : undefined;
  };

  // Gider: önce ana kalem (Sabit, Yaşam, Keyif, Yatırım, Diğer), sonra altında tür
  const mainGroup = modal === 'expense' && cat ? GROUPS.find((g) => g.key === groupOf(cat)) : undefined;
  // Kredi taksiti kredi kartıyla ödenmez: seçilirse taksitler kartla ödenmiş sayılıp ödeneceklerde görünmüyordu
  const payCards = modal === 'income' || (modal === 'expense' && LOAN_CATS.includes(cat)) ? data.cards.filter((c) => c.kind === 'debit') : data.cards;
  const payCard = data.cards.find((c) => c.id === pay);
  // Maaş: yattığı hesap varsayılan gelsin (önceki maaş kaydının hesabı, yoksa ilk banka hesabı)
  useEffect(() => {
    if (modal !== 'income' || cat !== 'salary' || edit || pay) return;
    const prev = data.recs.find((r) => r.type === 'income' && r.cat === 'salary' && r.pay && data.cards.some((c) => c.id === r.pay))?.pay;
    const first = data.cards.find((c) => c.kind === 'debit')?.id;
    if (prev || first) setPay((prev || first)!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal, cat]);
  // Favori ödeme yolu (15 Ara kararı): günlük harcamada en çok kullanılan kredi kartı (kayıt sayısına göre) seçili gelir;
  // sabit ödeme, havale/para gönderme ve kirada maaşın yattığı hesap. Kullanıcı seçimi değiştirdiyse dokunulmaz.
  const [payTouched, setPayTouched] = useState(false);
  const debit0 = (id?: string) => !!id && data.cards.some((c) => c.id === id && c.kind === 'debit');
  const salaryAcc =
    data.txs.filter((x) => x.type === 'income' && x.cat === 'salary' && debit0(x.pay)).sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.pay ||
    data.recs.find((r) => r.type === 'income' && r.cat === 'salary' && debit0(r.pay))?.pay ||
    // Maaş hesabı bilinmiyorsa en çok kullanılan banka hesabı
    Object.entries(data.txs.reduce<Record<string, number>>((m, x) => (debit0(x.pay) ? { ...m, [x.pay!]: (m[x.pay!] ?? 0) + 1 } : m), {})).sort((a, b) => b[1] - a[1])[0]?.[0] ||
    '';
  const favCard = (() => {
    const count: Record<string, number> = {};
    for (const x of data.txs) {
      if (x.type !== 'expense' || !x.pay || x.inst || x.rid || x.fromPlan || groupOf(x.cat) === 'fixed') continue;
      if (!data.cards.some((c) => c.id === x.pay && c.kind === 'credit')) continue;
      count[x.pay] = (count[x.pay] ?? 0) + 1;
    }
    return Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  })();
  const isRoutineCat = (c: string) => !c || !(groupOf(c) === 'fixed' || c === 'send');
  const favPay = modal === 'expense' && isRoutineCat(cat) && favCard ? favCard : salaryAcc;
  useEffect(() => {
    if (modal !== 'expense' || edit || loanMode || payTouched || invMode) return;
    if (favPay && favPay !== pay) setPay(favPay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal, cat]);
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
  // Yeni kredi girişi: Borç/Kredi seçilince taksit bilgileri sorulur
  const loanMode = modal === 'expense' && LOAN_CATS.includes(cat) && !edit;
  const isAdvance = cat === 'advance';
  const isFinance = cat === 'finance';
  const isGun = cat === 'gun';
  // Kart / Kredi'den gelindiyse form kapanınca oraya geri dönülür
  const [backTo, setBackTo] = useState('');
  const invMode = modal === 'expense' && !edit && !loanMode && groupOf(cat) === 'save';
  // Kart / Kredi'den açılan kredi formu: sadece krediye ait alanlar (kategori, ödeme şekli, belge gizli)
  const dedicated = loanMode && backTo !== '';

  // Kart / Kredi sekmesindeki '+ Ekle' menüsü buraya ?add=debt|advance|finance ile gelir: gider formu o modda açılır
  const params = useLocalSearchParams<{ add?: string; amt?: string }>();
  const locked = useLocked();
  useEffect(() => {
    if (!loaded || locked || !params.add) return;
    // Widget'tan: sesle ekle ya da hızlı gider (ana sayfada kalır)
    if (params.add === 'voice' || params.add === 'quick') {
      if (params.add === 'voice') setVoiceKey((k) => k + 1);
      else openNew('expense');
      router.setParams({ add: '' });
      return;
    }
    // Cüzdan > Para gönder: havale / EFT gideri (kime, açıklama), maaş hesabından; kapanınca Cüzdan'a döner
    if (params.add === 'send') {
      openNew('expense');
      setCat('send');
      setBackTo('/cards');
      router.setParams({ add: '' });
      return;
    }
    // Bütçe sayfası 'Birikime aktar': Yatırım > Birikim, tutar bu ayın artı Kalan'ı
    if (params.add === 'save') {
      openNew('expense');
      setCat('save');
      const a = Number((params as { amt?: string }).amt);
      if (a > 0) setAmount(numText(Math.round(a * 100) / 100, lang));
      setBackTo('/budget');
      router.setParams({ add: '' });
      return;
    }
    // Bütçe sayfasındaki 'Başka ödeme ekle': boş gider formu, kapanınca Bütçe'ye döner
    if (params.add === 'expense') {
      openNew('expense');
      setBackTo('/budget');
      router.setParams({ add: '' });
      return;
    }
    if (!LOAN_CATS.includes(params.add)) return;
    setCat(params.add);
    setModal('expense');
    setBackTo('/cards');
    router.setParams({ add: '' });
  }, [loaded, locked, params.add]);

  const formScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Kredi formu: toplam geri ödeme = aylık taksit × taksit sayısı, elle değiştirilene kadar kendiliğinden dolar
  useEffect(() => {
    if (!loanMode || cat !== 'debt' || repayTouched) return;
    const n0 = parseNum(amount, lang);
    const t0 = Number(loanN);
    setTotalRepay(n0 > 0 && Number.isInteger(t0) && t0 >= 2 ? numText(Math.round(n0 * t0 * 100) / 100, lang) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, loanN, loanMode, cat]);
  // 'Her ay tekrarla' sadece gelirde ve sabit olabilecek giderlerde (kira, fatura, abonelik, eğitim); kredi kendi taksitleriyle gelir
  const canRepeat = !loanMode && (modal === 'income' || FIXED_CATS.includes(cat) || !!editRec);
  // Geçmiş tarihli yeni gider: 'Ödendi mi?' sorulur (kredi kartıyla, taksitli ya da tekrarlıysa sorulmaz)
  const askPaid = modal === 'expense' && !edit && !loanMode && !invMode && !repeat && inst <= 1 && date < today() && !(payCard?.kind === 'credit');
  // İleri tarihli gider ödenecekte bekler; ödeme şekli Öde'ye basınca sorulur. Kartla tekrarlanan (abonelik) kayıtta kart seçimi kalır
  const futureNoPay = modal === 'expense' && !loanMode && !invMode && !repeat && !editRec && !edit?.virtual && date > today();
  const hidePay = futureNoPay || (askPaid && !paidNow);

  function openEdit(item: Item) {
    // Kart ekstresi ödemesi düzenlenmez: yanlışsa × ile silinip Öde ile yeniden girilir (borç geri gelir)
    if (item.id.startsWith('cp-')) return notify(item.tag ?? '', L('Bu kart ödemesini değiştirmek için × ile sil, sonra Öde ile yeniden gir.', 'To change this card payment, delete it with × and pay again.'));
    // Ödenmiş kredi taksiti değiştirilemez (ödeme yöntemi vb. sonradan değişirse bakiye şaşar)
    if (item.inst && item.paid && LOAN_CATS.includes(item.cat ?? '')) {
      const nm = item.cat === 'advance' ? `${loanName(item.tag, lang)} · ${L('Avans', 'Advance')}` : item.cat === 'debt' ? loanName(item.tag, lang) : item.tag || catLabel(item.cat ?? '', lang);
      const kind = item.cat === 'debt' && !(item.tag ?? '').includes('·') ? L(' · Kredi', ' · Loan') : '';
      // Gerçekte ne zaman ve hangi hesaptan ödendiği (Öde ile onaylandıysa); eski kayıtlarda bilinmiyorsa yazılmaz
      const pd = item.paidOn ?? (item.paidTs ? (() => { const d = new Date(item.paidTs); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })() : undefined);
      const src = item.pay ? data.cards.find((c) => c.id === item.pay) : undefined;
      const srcName = src ? cardLabel(src, data.cards, lang) : item.paidTs ? L('Nakit / diğer', 'Cash / other') : undefined;
      const due = item.deferred ?? item.date;
      notify(
        `${nm}${kind}, ${item.inst.i}/${item.inst.n}`,
        L(
          `Taksit ${money(item.amount, data.currency)} · vade ${showDate(due)}${item.deferred ? ' (ertelendi)' : ''}\nÖdendi: ${pd ? showDate(pd) : 'tarih kayıtlı değil'}${srcName ? ` · ${srcName}` : ''}\n\nÖdenmiş taksit değiştirilemez. Krediyi Cüzdan > Krediler'den düzenleyebilirsin.`,
          `Installment ${money(item.amount, data.currency)} · due ${showDate(due)}${item.deferred ? ' (deferred)' : ''}\nPaid: ${pd ? showDate(pd) : 'date not recorded'}${srcName ? ` · ${srcName}` : ''}\n\nA paid installment cannot be changed. Edit the loan in Wallet > Loans.`
        )
      );
      return;
    }
    const rec = item.virtual ? data.recs.find((r) => r.id === item.rid) : undefined;
    setEdit(item);
    setCat(item.cat ?? '');
    setTag(item.tag ?? '');
    setAmount(numText(item.amount, lang));
    setDate(item.date);
    setDay(rec ? String(rec.day) : '');
    setPhoto(item.photo ?? '');
    setPay(item.pay ?? '');
    setInst(1);
    setRepeat(false);
    setErr('');
    setModal(item.type);
  }

  // Sesli giriş: anlaşılan tutar, kategori, ödeme ve gün dolu form açılır; kayıt kullanıcı Kaydet'e basınca olur
  function openVoice(r: VoiceResult) {
    const d = new Date();
    d.setDate(d.getDate() + r.dayOffset);
    const p = (n: number) => String(n).padStart(2, '0');
    setDate(off === 0 ? `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` : occurrenceOf(target, Number(today().slice(8, 10))));
    if (r.amount) setAmount(numText(r.amount, lang));
    if (r.cat) setCat(r.cat);
    if (r.pay !== null && (r.pay === '' || data.cards.some((c) => c.id === r.pay))) {
      setPay(r.pay);
      setPayTouched(true);
    }
    if (r.note && (!r.cat || r.cat === 'other')) setTag(r.note.charAt(0).toLocaleUpperCase('tr-TR') + r.note.slice(1));
    setModal(r.type);
  }

  // Geçen ay ya da gelecek ay sekmesindeyken yeni kayıt o ayın tarihiyle açılır
  function openNew(m: 'income' | 'expense') {
    setDate(off === 0 ? today() : occurrenceOf(target, Number(today().slice(8, 10))));
    setModal(m);
  }

  // Gelir formundan taksitli nakit avans: yazılmış tutar çekilen nakittir, taksit tutarı ayrıca sorulur; kapanınca ana sayfada kalır
  function openAdvance() {
    setAdvCash(amount);
    setAmount('');
    setPay('');
    setTag('');
    setRepeat(false);
    setErr('');
    setCat('advance');
    setModal('expense');
    setBackTo('/');
  }

  function close() {
    setReconMark(false);
    if (backTo) {
      router.navigate(backTo as '/cards');
      setBackTo('');
    }
    setModal(null);
    setEdit(null);
    setDay('');
    setCat('');
    setTag('');
    setAmount('');
    setRepeat(false);
    setDate(today());
    setErr('');
    setPhoto('');
    setPay('');
    setInst(1);
    setSubsMore(false);
    setSubsOther(false);
    setLoanN('');
    setLoanK('');
    setAdvCash('');
    setOrgFee('');
    setDeliver('');
    setInvKind('cash');
    setInvCode('');
    setInvQty('');
    setInvName('');
    setInvRate('');
    setPrincipal('');
    setTotalRepay('');
    setLoanFee('');
    setLoanKind('');
    setGunTurn('');
    setGunUnit('');
    setGunQty('1');
    setGunRounds('');
    setGunTimes(1);
    setCashNow('');
    setInstText('');
    setPaidNow(true);
    setRepayTouched(false);
    setPayTouched(false);
    setRefundAmt(null);
  }

  // Vazgeçince kaydedilmemiş yeni fotoğraf telefonda kalmasın
  function discard() {
    if (photo && photo !== (edit?.photo ?? '')) deleteReceipt(photo);
    close();
  }

  // Belge ekle: galeriden fotoğraf ya da dosyalardan PDF (e-fatura)
  async function addDoc(kind: 'image' | 'pdf') {
    setErr('');
    try {
      const uri = kind === 'pdf' ? (await pickPdf())?.uri : await pickReceipt();
      if (!uri) return;
      if (photo && photo !== (edit?.photo ?? '')) deleteReceipt(photo);
      setPhoto(uri);
    } catch (e) {
      setErr(L('Belge eklenemedi', 'Could not add the document') + ': ' + String(e instanceof Error ? e.message : e));
    }
  }

  function openDoc(uri: string) {
    if (isPdfDoc(uri)) openPdf(uri).catch(() => {});
    else setViewPhoto(uri);
  }

  // Harcama önerisi onaylanınca kalemler o aya gider olarak yazılır (tekrar onaylanırsa eskileri yenilenir)
  const planConfirmed = data.txs.some((x) => x.fromPlan && x.date.startsWith(target));
  function confirmPlan(lines: PlanLine[]) {
    const date = off === 0 ? today() : `${target}-01`;
    const total = lines.reduce((s, x) => s + x.amount, 0);
    const finish = (lst: PlanLine[]) => {
      replacePlanTxs(
        target,
        lst.map((x) => ({ type: 'expense' as const, title: catLabel(x.cat, lang), cat: x.cat, tag: L('Öneri', 'Suggested'), amount: x.amount, budget: x.amount, date }))
      );
      setSuggest(false); // onaylandıktan sonra öneri kutuları ekranda durmasın
    };
    confirmAction({
      title: planConfirmed ? L('Öneri güncellensin mi?', 'Update the suggestion?') : L('Öneri onaylansın mı?', 'Confirm the suggestion?'),
      message: L(
        `${lines.length} kalem, toplam ${money(total, data.currency)} bu ayın bütçesi olarak ayrılacak. Bütçe gider sayılmaz; bu kalemlere gerçek harcama girdikçe kalan bütçe azalır.` + (planConfirmed ? ' Önceki onaylanan kalemler silinip yenileri yazılır.' : ''),
        `${lines.length} items, ${money(total, data.currency)} in total, will be set aside as this month's budget. Budgets are not counted as expenses; real spending reduces what's left.` + (planConfirmed ? ' Previously confirmed items are replaced.' : '')
      ),
      yes: L('Onayla', 'Confirm'),
      no: L('Vazgeç', 'Cancel'),
      onYes: () => finish(lines),
    });
  }

  // Bir kez onaylandıysa, bütçesi olmayan aya (bu ay ya da ileri aylar) ayarlardaki oranlarla otomatik uygulanır
  useEffect(() => {
    if (!loaded || !data.suggestOn || data.autoPlan !== true || planConfirmed || target < cur) return;
    const lines = planLines(items, data.plan, amtOf(data), sugLimit);
    if (!lines.length) return;
    replacePlanTxs(
      target,
      lines.map((x) => ({ type: 'expense' as const, title: catLabel(x.cat, lang), cat: x.cat, tag: L('Öneri', 'Suggested'), amount: x.amount, budget: x.amount, date: `${target}-01` }))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, data.autoPlan, planConfirmed, target]);

  async function save() {
    setErr('');
    if (!modal) return;
    // Başlangıç bakiyesi eksi ya da sıfır olabilir ("-77.639,74" gibi; binlik ayraçlı eksi de okunur)
    const isRefund = !!edit?.refundOf; // iade kaydı eksi tutarla durur
    const neg = (cat === OPENING_CAT || isRefund) && amount.trim().startsWith('-');
    const n0 = neg ? -parseNum(amount.trim().slice(1), lang) : parseNum(amount, lang);
    const n = isRefund ? -Math.abs(n0) : n0;
    if (!isFinite(n) || (n <= 0 && cat !== OPENING_CAT && !isRefund) || (isRefund && n === 0)) {
      setErr(L('Geçerli bir tutar yaz', 'Enter a valid amount'));
      return;
    }
    const tg = tag.trim();
    if (modal === 'expense' && cat === 'fixed') {
      setErr(L('Sabit giderin türünü seç: Kira, Kredi, Faturalar...', 'Pick the type of fixed expense: Rent, Loan, Bills...'));
      return;
    }
    if ((cat || 'other') === 'subs' && tg && takenSubs(date.slice(0, 7)).has(tg.toLocaleLowerCase())) {
      setErr(L(`${tg} zaten ekli. Değiştirmek için Dijital abonelikler kartından aç.`, `${tg} is already added. Open it from the Subscriptions card to change it.`));
      return;
    }
    // Henüz gelmemiş tekrar kalemi: kuralın kendisi değişir
    if (edit?.virtual) {
      const dayNum = Number(day);
      if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) {
        setErr(L('Gün 1 ile 31 arasında olmalı', 'Day must be between 1 and 31'));
        return;
      }
      // Tutara dokunulmadıysa kural da değişmez (satırdaki tutar sadece bu aya özel olabilir)
      if (edit.rid) {
        updateRec(edit.rid, { cat: cat || 'other', tag: tg, day: dayNum });
        if (Math.abs(n - edit.amount) > 0.005) setRecAmount(edit.rid, n);
      }
      close();
      return;
    }
    try {
      const c = cat || 'other';
      const dayNum = Number(date.slice(8, 10));
      if (edit?.nid) await Notifications.cancelScheduledNotificationAsync(edit.nid).catch(() => {});
      const p = pay && data.cards.some((x) => x.id === pay) && !hidePay ? pay : undefined;
      if (loanMode) {
        const total = Number(loanN);
        const at = Number(loanK || '1');
        // Taksitli nakit avans: kredi kartından ya da banka hesabından
        const advCard = isAdvance ? data.cards.find((c) => c.id === pay) : undefined;
        if (isAdvance && !advCard) {
          setErr(L('Nakit avansı çektiğin hesabı ya da kartı seç', 'Pick the account or card you took the advance from'));
          return;
        }
        if (!isAdvance && !tg) {
          setErr(isGun ? L('Güne bir ad ver (ör. İş yeri günü)', 'Name the group') : isFinance ? L('Firmayı seç ya da yaz', 'Pick or type the company') : L('Krediyi aldığın bankayı yaz', 'Enter the lending bank'));
          return;
        }
        const dlv = deliver.trim() ? Number(deliver) : undefined;
        if (isFinance && dlv !== undefined && (!Number.isInteger(dlv) || dlv < 1 || dlv > total)) {
          setErr(L(`Teslim taksiti 1 ile ${total} arasında olmalı`, `Delivery installment must be between 1 and ${total}`));
          return;
        }
        if (!Number.isInteger(total) || total < 2 || total > 360) {
          setErr(L('Toplam taksit sayısını yaz (2-360)', 'Enter the total number of installments (2-360)'));
          return;
        }
        if (!Number.isInteger(at) || at < 1 || at > total) {
          setErr(L(`Kaçıncı taksitte olduğun 1 ile ${total} arasında olmalı`, `Current installment must be between 1 and ${total}`));
          return;
        }
        if (isAdvance && advCard) {
          const bank = advCard.bank + (advCard.name ? ` ${advCard.name}` : '');
          const cash = parseNum(advCash, lang);
          const cut = loanFee.trim() ? parseNum(loanFee, lang) : 0;
          if (!(cut >= 0)) {
            setErr(L('Kesilen sigorta / masraf tutarını doğru yaz', 'Enter a valid insurance / fee amount'));
            return;
          }
          if (backTo === '/' && !(cash > 0)) {
            setErr(L('Çekilen nakit tutarını yaz', 'Enter the cash received'));
            return;
          }
          addLoan({ type: 'expense', title: catLabel('advance', lang), cat: 'advance', tag: bank, amount: n, date, pay: advCard.id, ...(isFinite(cash) && cash > 0 ? { principal: cash } : {}), ...(cut > 0 ? { fee: cut } : {}) }, total, at);
          // Bankanın kestiği sigorta / masraf bir kez, bugünün gideri: hesaptan çekildiyse hesaptan, karttan çekildiyse karttan düşer
          if (cut > 0) addTx({ type: 'expense', title: catLabel('loan_fee', lang), cat: 'loan_fee', tag: `${bank} ${L('avans sigortası / masrafı', 'advance insurance / fee')}`, amount: cut, date: today(), pay: advCard.id });
          // Hesaptan çekilende taksitler kredi gibi Ödenecek'te bekler, para hesabın bakiyesine eklenir; karttan çekilende taksitler kart ekstresine girer.
          // Çekilen nakit bugünün geliri olarak yazılır (tarih alanı ilk taksitin ödeme günüdür): o parayla yapılan harcamalar ayrıca gider olduğu için, taksitler gider sayılınca para iki kez düşmesin
          if (isFinite(cash) && cash > 0) addTx({ type: 'income', title: catLabel('advance_in', lang), cat: 'advance_in', tag: bank, amount: cash, date: today(), ...(advCard.kind === 'debit' ? { pay: advCard.id } : {}) });
        } else if (isGun) {
          // total = kişi sayısı; her ay biri alır, diğerleri öder. Kendi sıranda ödemezsin, (kişi − 1) × tutar alırsın.
          const turn = Number(gunTurn);
          const rounds = Number(gunRounds || '1');
          if (!Number.isInteger(turn) || turn < 1 || turn > total) {
            setErr(L(`Sıran 1 ile ${total} arasında olmalı`, `Your turn must be between 1 and ${total}`));
            return;
          }
          if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10) {
            setErr(L('Tur sayısı 1-10 arası olmalı', 'Rounds must be 1-10'));
            return;
          }
          const N = total * rounds;
          // Ayda birden fazla ödeme varsa ay mantığı korunur, aylık tutar = ödeme × sayı
          const mult = gunUnit ? 1 : gunTimes;
          const nm = Math.round(n * mult * 100) / 100;
          const g = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          const day = Number(date.slice(8, 10));
          const gold = gunUnit ? { gunGold: { code: gunUnit, qty: parseNum(gunQty, lang) || 1 } } : {};
          const list: Omit<Tx, 'id' | 'by'>[] = [];
          for (let m = at; m <= N; m++) {
            const d0 = occurrenceOf(monthAdd(date.slice(0, 7), m - at), day);
            if (((m - 1) % total) + 1 === turn) {
              list.push({ type: 'income', title: catLabel('gun_in', lang), cat: 'gun_in', tag: tg, amount: Math.round(nm * (total - 1) * 100) / 100, date: d0, gunG: g });
            } else {
              list.push({ type: 'expense', title: catLabel('gun', lang), cat: 'gun', tag: tg, amount: nm, date: d0, pay: p, inst: { g, i: m, n: N }, gunTurn: turn, gunN: total, gunAt: at, ...gold });
            }
          }
          addTxs(list);
        } else if (isFinance) {
          const pr = parseNum(principal, lang);
          const fee0 = parseNum(orgFee, lang);
          addLoan({ type: 'expense', title: catLabel('finance', lang), cat: 'finance', tag: tg, amount: n, date, pay: p, deliver: dlv, ...(isFinite(pr) && pr > 0 ? { principal: pr } : {}), ...(isFinite(fee0) && fee0 > 0 ? { fee: fee0 } : {}) }, total, at);
          // Organizasyon ücreti bir kez ödenir; ayrı masraf olarak bugüne yazılır
          const fee = parseNum(orgFee, lang);
          if (isFinite(fee) && fee > 0) addTx({ type: 'expense', title: catLabel('loan_fee', lang), cat: 'loan_fee', tag: `${tg} ${L('organizasyon ücreti', 'organisation fee')}`, amount: fee, date: today() });
        } else {
          const pr = parseNum(principal, lang);
          const tr = parseNum(totalRepay, lang);
          const fe = parseNum(loanFee, lang);
          addLoan(
            { type: 'expense', title: catLabel('debt', lang), cat: 'debt', tag: (() => { const k = LOAN_KINDS.find((x) => x.key === loanKind); return k && tg ? `${tg} · ${k[lang]}` : tg; })(), amount: n, date, pay: p, ...(isFinite(pr) && pr > 0 ? { principal: pr } : {}), ...(isFinite(tr) && tr > 0 ? { totalRepay: tr } : {}), ...(isFinite(fe) && fe > 0 ? { fee: fe } : {}) },
            total,
            at
          );
        }
        track('entry_added', { type: 'loan' });
        // Gelirden açılan avansta para bu aya yazılır: bu ay gösterilir. Diğerlerinde ilk taksitin ayı
        const k0 = backTo === '/' ? 0 : offOf(date.slice(0, 7));
        if (k0 !== undefined) setOff(k0);
        close();
        return;
      }
      if (!edit && inst > 1 && payCard?.kind === 'credit' && modal === 'expense') {
        addInstallments({ type: modal, title: catLabel(c, lang), cat: c, tag: tg, amount: n, date, pay: p, photo: photo || undefined }, inst);
      } else if (repeat && canRepeat && !editRec) {
        addRec({ type: modal, cat: c, tag: tg, amount: n, day: dayNum, from: date.slice(0, 7), pay: p }, edit?.id);
      } else {
        const nid = date > today() ? await remindOnce({ type: modal, cat: c, tag: tg, amount: n }, date, lang, data.currency) : undefined;
        if (edit) {
          // Eski, kategorisiz kayıtların başlığı korunur
          // Öneri giderinde ekranda kalan tutar düzenlenir; bütçe, o kalemdeki gerçek harcama kadar yukarıda tutulur
          const budget = edit.fromPlan && edit.budget !== undefined ? n + (edit.spent ?? 0) : undefined;
          updateTx(edit.id, { title: cat ? catLabel(cat, lang) : edit.title, cat: cat || undefined, tag: tg, amount: n, date, nid, photo: photo || undefined, pay: p, ...(budget !== undefined ? { budget } : {}) });
          if (edit.photo && edit.photo !== photo) deleteReceipt(edit.photo);
          if (repeat && canRepeat && editRec) updateRec(editRec.id, { cat: c, tag: tg, amount: n, day: dayNum, pay: p });
        } else if (invMode) {
          const a = await investAsset(n, tg);
          if (!a) return;
          addAssetWithTx(a, { type: 'expense', title: catLabel(c, lang), cat: c, tag: tg || assetLabel(a), amount: n, date, nid, photo: photo || undefined, pay: p });
        } else {
          addTx({ type: modal, title: catLabel(c, lang), cat: c, tag: tg, amount: n, date, nid, photo: photo || undefined, pay: p, ...(reconMark ? { recon: true } : {}), ...(askPaid && !paidNow ? { paid: false } : {}) });
          setReconMark(false);
        }
      }
      if (!edit) track('entry_added', { type: modal });
      const ym = date.slice(0, 7);
      const k = offOf(ym);
      if (k !== undefined && !(k === -1 && hidePrev && !data.txs.some((x) => x.date.startsWith(ym)))) setOff(k);
      // Kısa bildirim: hangi kaleme ve (başka aysa) hangi aya yazıldı; kalemin grup kutusu açık gelir
      if (!edit) {
        const where = c === 'other' && modal === 'expense' ? L("Diğer'e yazıldı", 'Saved under Other') : L(`${catLabel(c, lang)} kaydedildi`, `${catLabel(c, lang)} saved`);
        const away = ym !== target && k === undefined ? L(` · ${monthName(ym)} ${ym.slice(0, 4)} ayında`, ` · in ${monthName(ym)} ${ym.slice(0, 4)}`) : '';
        setToast(`✓ ${where}${away}`);
        setFlash({ id: `grp-${modal}-${c}`, cat: c, type: modal });
        setTimeout(() => setToast(''), 3500);
        setTimeout(() => setFlash(null), 6000);
      }
      close();
    } catch (e) {
      setErr(String(e));
    }
  }

  function assetLabel(a: Omit<Asset, 'id' | 'by' | 'txId'>) {
    const k = KINDS.find((x) => x.key === a.kind);
    const c = choices(a.kind).find((x) => x.code === a.code);
    return a.name || (c ? c[lang] : k ? k[lang] : '');
  }
  // Yatırım giderinden varlık: nakit/mevduatta adet = tutar; diğerlerinde birim fiyat = tutar / miktar
  async function investAsset(n: number, tg: string): Promise<Omit<Asset, 'id' | 'by' | 'txId'> | null> {
    const cur = data.currency;
    if (isMoney(invKind)) {
      const r = invRate.trim() ? parseNum(invRate, lang) : undefined;
      if (r !== undefined && !(r >= 0 && r < 200)) {
        setErr(L('Faiz oranını yüzde olarak yaz (ör. 42)', 'Enter the interest rate as a percent'));
        return null;
      }
      const dep = invKind === 'deposit';
      const nx = new Date(date + 'T12:00:00');
      nx.setDate(nx.getDate() + 32);
      const next = `${nx.getFullYear()}-${String(nx.getMonth() + 1).padStart(2, '0')}-${String(nx.getDate()).padStart(2, '0')}`;
      return { kind: invKind, code: cur, name: invName.trim() || tg, qty: n, buy: 1, cur, date, usdRate: undefined, ...(dep ? { rate: r, term: 32, next } : {}) };
    }
    const q = invQty.trim() ? parseNum(invQty, lang) : isLive(invKind) ? NaN : 1;
    if (!(q > 0) || !isFinite(q)) {
      setErr(L('Kaç adet / gram aldığını yaz', 'Enter how many units you bought'));
      return null;
    }
    const name = isLive(invKind) ? '' : invName.trim() || tg;
    if (!isLive(invKind) && !name) {
      setErr(L('Ne aldığını yaz (ör. THYAO, fon kodu)', 'Enter what you bought'));
      return null;
    }
    const code = isLive(invKind) ? invCode || choices(invKind)[0]?.code || '' : '';
    if (invKind === 'fx' && code === cur) {
      setErr(L('Kendi para biriminle aynı dövizi seçemezsin', 'Pick a different currency'));
      return null;
    }
    const a = { kind: invKind, code, name, qty: q, buy: n / q, cur, date };
    return { ...a, ...autoExtras(a, cur, await cachedPrices(), data.assets) };
  }

  function stopRepeat(rid: string) {
    confirmAction({
      title: L('Tekrar durdurulsun mu?', 'Stop repeating?'),
      message: L('Gelecek aylardan kalkar. Daha önce eklenmiş kayıtlar kalır.', 'It is removed from upcoming months. Entries already added stay.'),
      yes: L('Durdur', 'Stop'),
      no: L('Vazgeç', 'Cancel'),
      onYes: () => {
        removeRec(rid);
        close();
      },
    });
  }

  async function remove(item: Item) {
    if (item.virtual) {
      if (item.rid) stopRepeat(item.rid);
      return;
    }
    // Öneri bütçesi: silinirse otomatik öneri hemen geri ekliyordu; kayıt kalır, bu ay için gizlenir
    if (item.fromPlan) {
      confirmAction({
        title: L(`${catLabel(item.cat, lang)} bütçesi bu ay kaldırılsın mı?`, `Remove the ${catLabel(item.cat, lang)} budget this month?`),
        message: L('Harcamaların silinmez. Geri getirmek için bütçeyi ↻ ile yeniden uygula.', 'Your spending stays. Use ↻ to apply the budget again.'),
        yes: L('Kaldır', 'Remove'),
        no: L('Vazgeç', 'Cancel'),
        onYes: () => updateTx(item.id, { planHidden: true }),
      });
      return;
    }
    // Tekrarlanan kaydın bu ayki kaydı: sadece bu ay mı, gelecek aylar da mı?
    const liveRec = item.rid ? data.recs.find((r) => r.id === item.rid) : undefined;
    if (liveRec && !item.inst) {
      confirmAction({
        title: L('Her ay tekrarlanan kayıt', 'Repeating entry'),
        message: `${item.tag || catLabel(item.cat ?? '', lang)} · ${money(item.amount, data.currency)}`,
        yes: L('Gelecek ayları da durdur', 'Stop future months too'),
        no: L('Vazgeç', 'Cancel'),
        onNo: {
          text: L('Sadece bu ayı sil', 'Delete this month only'),
          run: () => {
            deleteReceipt(item.photo);
            removeTx(item.id);
          },
        },
        onYes: () => {
          deleteReceipt(item.photo);
          removeTx(item.id);
          removeRec(liveRec.id);
        },
      });
      return;
    }
    if (item.nid) {
      try {
        await Notifications.cancelScheduledNotificationAsync(item.nid);
      } catch {}
    }
    if (item.inst) {
      const g = item.inst.g;
      confirmAction({
        title: L('Taksitli alışveriş silinsin mi?', 'Delete the installment purchase?'),
        message: L(`Bu alışverişin ${item.inst.n} taksitinin hepsi silinir.`, `All ${item.inst.n} installments of this purchase will be deleted.`),
        yes: L('Hepsini sil', 'Delete all'),
        no: L('Vazgeç', 'Cancel'),
        onYes: () => {
          deleteReceipt(item.photo);
          removeTxGroup(g);
        },
      });
      return;
    }
    // Yatırım gideri: varlığın da silinip silinmeyeceği sorulur; "Sadece gideri sil"de varlık Yatırım ekranında kalır
    const linkedAsset = item.assetId ? data.assets.find((a) => a.id === item.assetId) : undefined;
    if (linkedAsset) {
      confirmAction({
        title: L('Yatırım gideri silinsin mi?', 'Delete this investment expense?'),
        message: L('Yatırım ekranındaki varlık da silinsin mi?', 'Delete the asset in the Investments tab too?'),
        yes: L('İkisini de sil', 'Delete both'),
        no: L('Vazgeç', 'Cancel'),
        onNo: {
          text: L('Sadece gideri sil', 'Only the expense'),
          run: () => {
            deleteReceipt(item.photo);
            removeTx(item.id);
          },
        },
        onYes: () => {
          deleteReceipt(item.photo);
          removeAssetAndTx(linkedAsset.id, item.id);
        },
      });
      return;
    }
    deleteReceipt(item.photo);
    // Kart ödemesi: ödeme kaydıyla birlikte silinir, kart borcu geri gelir
    if (item.payId) removeCardPay(item.payId);
    else removeTx(item.id);
  }

  // İade (15 Ara kuralı): girildiği gün, aynı kalemde eksi gider olarak yazılır; gelir sayılmaz.
  // Karta iadeyse o an açık olan ekstreden düşer (aynı kart), hesaba iadeyse bakiyeye eklenir.
  // Taksitli alışverişte kalan taksitler silinir, ödenmiş/çekilmiş taksitler eksi olarak döner.
  const canRefund = (x: Item | null) => !!x && x.type === 'expense' && !x.virtual && !x.fromPlan && !x.refundOf && x.amount > 0 && !x.cardDue && x.cat !== 'card_old' && !LOAN_CATS.includes(x.cat ?? '') && !x.assetId && x.cat !== OPENING_CAT;
  function saveRefund(x: Item) {
    const t = today();
    const base = { type: 'expense' as const, title: x.title, cat: x.cat, pay: x.pay, refundOf: x.id, date: t, paid: true };
    const nm = x.tag || catLabel(x.cat ?? '', lang);
    if (x.inst) {
      const grp = data.txs.filter((y) => y.inst?.g === x.inst!.g);
      const past = grp.filter((y) => y.date <= t);
      for (const y of grp.filter((y) => y.date > t)) removeTx(y.id);
      const back = Math.round(past.reduce((n, y) => n + y.amount, 0) * 100) / 100;
      if (back > 0) addTx({ ...base, tag: `${nm} · ${L('iade', 'refund')}`, amount: -back });
      setToast(L(`↩ İade kaydedildi · kalan taksitler iptal`, '↩ Refund saved · remaining installments cancelled'));
    } else {
      const v = parseNum(refundAmt ?? '', lang);
      if (!(v > 0) || v > x.amount + 0.005) return setErr(L(`İade tutarı 0 ile ${num(x.amount)} arasında olmalı`, `Refund must be between 0 and ${num(x.amount)}`));
      addTx({ ...base, tag: `${nm} · ${L('iade', 'refund')}`, amount: -Math.round(v * 100) / 100 });
      setToast(L(`↩ ${num(v)} iade kaydedildi`, `↩ ${num(v)} refund saved`));
    }
    setTimeout(() => setToast(''), 3500);
    close();
  }

  // Onay sorarak silme (taksit ve yatırım giderinde remove kendi sorusunu sorar)
  function askRemove(item: Item) {
    if (item.inst || item.assetId || item.virtual || item.fromPlan || (item.rid && data.recs.some((r) => r.id === item.rid))) return void remove(item);
    confirmAction({
      title: L('Kayıt silinsin mi?', 'Delete this entry?'),
      message: `${item.tag || catLabel(item.cat ?? '', lang)} · ${money(item.amount, data.currency)}`,
      yes: L('Sil', 'Delete'),
      no: L('Vazgeç', 'Cancel'),
      onYes: () => void remove(item),
    });
  }

  function num(n: number) {
    try {
      return new Intl.NumberFormat(numLocale(), { maximumFractionDigits: 0 }).format(n);
    } catch {
      return String(Math.round(n));
    }
  }

  function catSubs(cat?: string) {
    return expItems
      .filter((x) => !x.fromPlan && !x.cardDue && (x.cat === cat || (groupOf(x.cat) === cat && x.cat !== 'card_old' && (cat !== 'fixed' || x.cat !== 'subs'))))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  // Ödendi kutusu (Lyn notu): bütçesi olmayan ana kalem her ay aynı tek kutu. Solda harcanan ve gelirin yüzdesi,
  // sağda son 3 kayıt + 'Tümü ›'. İleri tarihli / ödenecek kayıtlar soluk ve 'planlandı'; ekstresi kesilmemiş kart harcaması 💳
  function groupBox(g: (typeof GROUPS)[number]) {
    const all = catSubs(g.key);
    if (!all.length) return null;
    const done = all.filter((x) => !isPending(x));
    const spent = done.reduce((n, x) => n + x.amount, 0);
    const planned = all.filter(isPending).reduce((n, x) => n + x.amount, 0);
    const pct = income > 0 ? (spent / income) * 100 : 0;
    const subs = all.slice(0, 3);
    return (
      <View key={'gb-' + g.key} style={[s.cItem, { borderLeftColor: g.color }]}>
        <TouchableOpacity style={s.cHead} onPress={() => setListCat(g.key)} activeOpacity={0.7}>
          <Text style={[s.cTitle, { flex: 1 }]} numberOfLines={1}>{lang === 'tr' ? g.tr : g.en}</Text>
          <Text style={s.detail}>{L('Detay ›', 'Details ›')}</Text>
        </TouchableOpacity>
        <View style={s.split}>
          <TouchableOpacity style={s.splitL} onPress={() => setListCat(g.key)} activeOpacity={0.7}>
            <Text style={s.splitLbl}>{L('Harcanan', 'Spent')}</Text>
            <Text style={s.splitNum}>{num(spent)}</Text>
            {pct > 0 ? <Text style={[s.splitLbl, { marginTop: 4 }]}>{L(`gelirin ${fmtPct(pct < 1 ? '<1' : String(Math.round(pct)))}`, `${fmtPct(pct < 1 ? '<1' : String(Math.round(pct)))} of income`)}</Text> : null}
            {planned > 0 ? <Text style={[s.splitLbl, { marginTop: 4, color: '#8a94ad' }]}>{L(`+ ${num(planned)} planlandı`, `+ ${num(planned)} planned`)}</Text> : null}
          </TouchableOpacity>
          <View style={s.splitR}>
            <Text style={s.splitLbl}>{L('Son kayıtlar', 'Latest')}</Text>
            {subs.map((x) => (
              <TouchableOpacity key={x.id} onPress={() => openEdit(x)} activeOpacity={0.6} style={[s.subRow, isPending(x) && s.planned]}>
                <View style={s.subLine}>
                  <Text style={s.subDate}>
                    {x.virtual ? '🔁' : ''}
                    {x.date.slice(8)}.{x.date.slice(5, 7)}
                    {x.cutOn && x.cutOn > tdy ? ' 💳' : ''}
                  </Text>
                  <Text style={s.subAmt}>{num(x.amount)}</Text>
                </View>
                <Text style={s.subTag} numberOfLines={1}>
                  {[isPending(x) ? L('planlandı', 'planned') : '', x.cat !== g.key ? catLabel(x.cat, lang) : '', LOAN_CATS.includes(x.cat ?? '') && x.tag ? loanName(x.tag, lang) : x.tag, x.inst ? `${x.inst.i}/${x.inst.n}` : ''].filter(Boolean).join(' · ')}
                  {x.photo ? ' 📎' : ''}
                </Text>
              </TouchableOpacity>
            ))}
            {all.length > 3 ? (
              <TouchableOpacity onPress={() => setListCat(g.key)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                <Text style={s.seeAll} numberOfLines={1}>{L(`Tümü (${all.length}) ›`, `All (${all.length}) ›`)}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
    );
  }

  // Onaylanmış öneri kartı: solda öneri ve kalan, sağda o kalemde gerçekleşen harcamalar (tarih, tutar, etiket)
  function planCard(item: Item) {
    const color = catColor(item.cat);
    const budget = item.budget ?? item.amount;
    const spent = item.spent ?? 0;
    const over = spent > budget;
    // En yeni harcamalar üstte; kart uzamasın diye son 3 tanesi, gerisi 'Tümünü gör' ile
    const all = catSubs(item.cat);
    const subs = all.slice(0, 3);
    return (
      <View key={item.id} style={[s.cItem, { borderLeftColor: color }]}>
        <View style={s.cHead}>
          <TouchableOpacity style={{ flex: 1, minWidth: 0 }} onPress={() => openEdit(item)}>
            <Text style={s.cTitle} numberOfLines={1}>
              {catLabel(item.cat, lang)}
            </Text>
          </TouchableOpacity>
          {all.length ? (
            <TouchableOpacity onPress={() => setListCat(item.cat ?? null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}>
              <Text style={s.detail}>{L('Detay ›', 'Details ›')}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => remove(item)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={s.cX}>×</Text>
          </TouchableOpacity>
        </View>
        <View style={s.split}>
          <TouchableOpacity style={s.splitL} onPress={() => openEdit(item)} activeOpacity={0.7}>
            <Text style={s.splitLbl}>{L('Öneri', 'Budget')}</Text>
            <Text style={s.splitNum}>{num(budget)}</Text>
            <Text style={[s.splitLbl, { marginTop: 4 }]}>{L('Kalan', 'Left')}</Text>
            {/* Aşılınca kalan eksi ve kırmızı; "Bütçede kalan" toplamına 0 girer (Harcanabilir zaten gerçek harcamayla düştü) */}
            <Text style={[s.splitNum, { color: over ? '#c0392b' : '#2e9e5b', fontWeight: over ? '800' : '700' }]}>{num(budget - spent)}</Text>
          </TouchableOpacity>
          <View style={s.splitR}>
            <Text style={s.splitLbl}>{L('Gerçekleşen', 'Actual')}</Text>
            {subs.length === 0 ? <Text style={s.subNone}>—</Text> : null}
            {subs.map((x) => (
              <TouchableOpacity key={x.id} onPress={() => openEdit(x)} activeOpacity={0.6} style={[s.subRow, isPending(x) && s.planned]}>
                <View style={s.subLine}>
                  <Text style={s.subDate}>
                    {x.virtual ? '🔁' : ''}
                    {x.date.slice(8)}.{x.date.slice(5, 7)}
                    {x.cutOn && x.cutOn > tdy ? ' 💳' : ''}
                  </Text>
                  <Text style={s.subAmt}>{num(x.amount)}</Text>
                  <TouchableOpacity onPress={() => remove(x)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                    <Text style={s.subX}>×</Text>
                  </TouchableOpacity>
                </View>
                {x.tag || x.photo || x.cat !== item.cat || isPending(x) ? (
                  <Text style={s.subTag} numberOfLines={1}>
                    {[isPending(x) ? L('planlandı', 'planned') : '', x.cat !== item.cat ? catLabel(x.cat, lang) : '', x.tag].filter(Boolean).join(' · ')}
                    {x.photo ? ' 📎' : ''}
                  </Text>
                ) : null}
              </TouchableOpacity>
            ))}
            {all.length > 3 ? (
              <TouchableOpacity onPress={() => setListCat(item.cat ?? null)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                <Text style={s.seeAll} numberOfLines={1}>
                  {L(`Tümü (${all.length}) ›`, `All (${all.length}) ›`)}
                </Text>
              </TouchableOpacity>
            ) : null}
            {all.length > 1 ? <Text style={s.subTotal} numberOfLines={1}>{L('Toplam', 'Total')} {num(spent)}</Text> : null}
          </View>
        </View>
      </View>
    );
  }

  // Normal kart: başlık ve etiket bir satırda, tutar, altında tarih · kişi · oran (kart kısa kalsın)
  // Abonelikler grup kartı: toplam ve her aboneliğin adı/bedeli; en pahalı 5'i, gerisi 'Tümü' ile
  // Ödendi / Geldi: tekrarlayan kayıt gerçek kayda çevrilir; geçen aydan kalan taksit ödenince kredinin gecikme sayacı da düşer
  // from: ödemenin çıktığı banka hesabı ('' nakit); verilmezse kaydın kendi ödeme bilgisi kalır
  // Ertelenmiş eski taksit varken sonraki taksitte Öde'ye basılırsa ödeme önce eski taksidi kapatır
  // (ertelenen taksit sonraki taksitten sonraya kaymış olabilir; banka da en eski taksitten düşer)
  function instTarget(item: Item): Item {
    if (!item.inst || item.cardDue || item.virtual) return item;
    const older = data.txs
      .filter((x) => x.inst?.g === item.inst!.g && x.inst.i < item.inst!.i && !x.paid && x.deferred)
      .sort((a, b) => a.inst!.i - b.inst!.i)[0];
    return older ?? item;
  }
  function markPaid(item0: Item, from?: string) {
    const item = instTarget(item0);
    if (item !== item0) {
      const payP0 = from === undefined ? {} : { pay: from || undefined };
      // Kapanan eski taksit ödendiği güne taşınır; geçmiş aydan ertelendiyse kredinin gecikme sayacı da düşer
      updateTx(item.id, { paid: true, paidTs: Date.now(), ...payP0, date: today() });
      if (item.deferred && item.deferred < `${cur}-01`) {
        const g = data.txs.find((x) => x.inst?.g === item.inst!.g && (x.late ?? 0) > 0);
        if (g) setLoanMeta(item.inst!.g, { late: Math.max(0, (g.late ?? 0) - 1) });
      }
      return;
    }
    if (item.cardDue) {
      addCardPay({ cardId: item.cardDue, amount: item.amount, date: today(), ...(from ? { from } : {}) }, item.cardUpto);
      updateCard(item.cardDue, { deferYm: undefined });
      return;
    }
    const payP = from === undefined ? {} : { pay: from || undefined };
    if (item.virtual && item.rid) payRec(item.rid, item.date, from);
    // 'Ödenmedi' denip sonra ödenen geçmiş ay gideri ödendiği güne taşınır (iki ayda birden görünmesin)
    else if (item.paid === false && item.date < `${cur}-01`) updateTx(item.id, { paid: true, paidTs: Date.now(), ...payP, date: today() });
    else updateTx(item.id, { paid: true, paidTs: Date.now(), ...payP, ...(item.date < `${cur}-01` ? { paidOn: today() } : {}) });
    // Alacak / verecek vadesi ödendi: borç kapanır (ödenen kayıt gelir/gider olarak kalır)
    if (item.debtId) removeDebt(item.debtId);
    if (item.inst && (item.deferred ?? item.date) < `${cur}-01`) {
      const g = data.txs.find((x) => x.inst?.g === item.inst!.g && (x.late ?? 0) > 0);
      if (g) setLoanMeta(item.inst.g, { late: Math.max(0, (g.late ?? 0) - 1) });
    }
  }

  // Ertele: bir sonraki aya taşır, asıl tarihi saklar (borç kaybolmaz, ödenecekte kalır)
  function defer(item: Item) {
    // Bu aydan ya da geçen aydan ertelenen bir sonraki aya; gelecek aydaki kayıt kendi ayından bir sonrakine
    const own = monthAdd(item.date.slice(0, 7), 1);
    const nextYm = own > monthAdd(cur, 1) ? own : monthAdd(cur, 1);
    if (item.cardDue) return updateCard(item.cardDue, { deferYm: nextYm });
    if (item.virtual) return;
    // Geçmiş aydan kalan (gecikmiş) kayıt bu ayın aynı gününe ertelenir (gün geçtiyse gelecek aya);
    // yoksa gelecek aya atlayıp sonraki taksitle çakışır, bu ay sadece sonraki taksit ödenecek görünür
    const day = Number(item.date.slice(8, 10));
    const ym = own <= cur && occurrenceOf(cur, day) >= today() ? cur : nextYm;
    updateTx(item.id, { date: occurrenceOf(ym, day), deferred: item.deferred ?? item.date });
  }

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  // Ödeme penceresi: ödenecek satıra dokununca (kart borcunda kısmi ödeme ve hangi hesaptan)
  const [payItem, setPayItem] = useState<Item | null>(null);
  const [amtItem, setAmtItem] = useState<Item | null>(null); // kalem: sadece tutar düzeltme (ödeme açmaz)
  const [payAmt, setPayAmt] = useState('');
  const [payFrom, setPayFrom] = useState('');
  const [payErr, setPayErr] = useState('');
  function openPay(item: Item) {
    setPayItem(item);
    setPayAmt(numText(item.amount, lang));
    // Kayıtta banka hesabı seçiliyse o gelir; yoksa kullanıcı seçer (banka bakiyesi doğru kalsın)
    const own = item.pay && data.cards.some((c) => c.id === item.pay && c.kind === 'debit') ? item.pay : '';
    setPayFrom(own || (data.cards.some((c) => c.kind === 'debit') ? '?' : ''));
    setPayErr('');
  }
  // Öde düğmesi: ödenecek kayıt bugünden en fazla bir ay sonraya kadar (kart ekstresinde gelecek ay dahil)
  const payHorizon = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 31);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const canPayNow = (item: Item) => (item.cardDue ? item.date.slice(0, 7) <= monthAdd(cur, 1) : item.date <= payHorizon);
  // ---------- Hesaplar ve bakiye mutabakatı ----------
  const debits = data.cards.filter((c) => c.kind === 'debit');
  // Eldeki nakit: banka hesapları + Para çek ile çekilip henüz harcanmamış nakit
  const cashNowTotal = debits.reduce((n, c) => n + cardStat(data, c).balance, 0) + cashOnHand(data);
  const [balOpen, setBalOpen] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [balIn, setBalIn] = useState<Record<string, string>>({});
  const [diffInfo, setDiffInfo] = useState<null | { diff: number }>(null);
  // 'X fark' dökümü: hesaplardaki para ile Harcanabilir neden tutmuyor
  const [gapInfo, setGapInfo] = useState<null | { accounts: number; pend: number; exp: number; after: number; left: number; diff: number }>(null);
  const [reconMark, setReconMark] = useState(false); // fark penceresinden açılan kayıt sonraki mutabakata katılmasın
  // Referans andan beri hesaba giren/çıkan para (kredi kartıyla yapılan harcama hesabı etkilemez)
  function flowSince(ts0: number) {
    const t = today();
    let net = 0;
    for (const x of data.txs) {
      if (x.recon || x.fromPlan || x.cat === OPENING_CAT || x.oldDebtOf || (x.date > t && !x.paid)) continue;
      if (x.pay && creditIds.has(x.pay)) continue;
      const sched = !!(x.inst || x.rid) || x.paid === false || x.paidTs !== undefined;
      const counted = sched ? !!x.paid && ((x.paidTs ?? x.ts ?? 0) > ts0) : (x.ts ?? 0) > ts0;
      if (counted) net += x.type === 'income' ? x.amount : -x.amount;
    }
    for (const y of data.cardPays) if (y.ts > ts0) net -= y.amount;
    return net;
  }
  function openBalances() {
    setBalIn(Object.fromEntries(debits.map((c) => [c.id, numText(Math.round(cardStat(data, c).balance * 100) / 100, lang)])));
    setBalOpen(true);
  }
  function saveBalances() {
    const now = Date.now();
    let actual = 0;
    for (const c of debits) {
      const v = parseNum(balIn[c.id] ?? '', lang);
      const b = isFinite(v) ? v : cardStat(data, c).balance;
      actual += b;
      updateCard(c.id, { balance: Math.round(b * 100) / 100, balanceAt: now });
    }
    const r = data.recon;
    // İlk güncelleme ve uygulamanın ilk ayıysa: ay başındaki para (başlangıç bakiyesi) bugünkü paradan geriye hesaplanır
    if (!r && !data.txs.some((x) => x.date < `${cur}-01` && !x.inst && !x.rid)) {
      const t = today();
      // Vadesinden önce Öde ile ödenmiş kayıt (ör. 20'sindeki taksit 9'unda) bugün hesaptan çıkmış sayılır; yoksa ay başındaki para eksik çıkar ve gider iki kez düşer
      const mine = data.txs.filter((y) => y.date.startsWith(cur) && (y.date <= t || !!y.paid) && !y.fromPlan && y.cat !== OPENING_CAT && !y.recon);
      const sched = (y: Tx) => !!(y.inst || y.rid) && !y.paid;
      const inc = mine.filter((y) => y.type === 'income' && !sched(y)).reduce((n, y) => n + y.amount, 0);
      const out = mine.filter((y) => y.type === 'expense' && !y.oldDebtOf && !(y.pay && creditIds.has(y.pay)) && !sched(y)).reduce((n, y) => n + y.amount, 0);
      const paid = data.cardPays.filter((y) => y.date.startsWith(cur) && y.date <= t).reduce((n, y) => n + y.amount, 0);
      const v = Math.round((actual - inc + out + paid) * 100) / 100;
      const old = data.txs.find((y) => y.cat === OPENING_CAT && y.date.startsWith(cur));
      if (old) updateTx(old.id, { amount: v });
      else addTx({ type: 'income', title: catLabel(OPENING_CAT, lang), cat: OPENING_CAT, tag: '', amount: v, date: `${cur}-01`, recon: true });
    }
    setRecon({ ts: now, total: Math.round(actual * 100) / 100 });
    setBalOpen(false);
    if (r) {
      const diff = Math.round((actual - (r.total + flowSince(r.ts))) * 100) / 100;
      if (Math.abs(diff) >= 100) setDiffInfo({ diff });
    }
  }
  const reconOld = debits.length > 0 && (!data.recon || Date.now() - data.recon.ts > 30 * 86400000);

  function doPay() {
    if (!payItem) return;
    if (payFrom === '?') return setPayErr(payItem.type === 'income' ? L('Paranın geldiği hesabı seç', 'Pick the account it came into') : L('Hangi hesaptan ödediğini seç', 'Pick the account you paid from'));
    if (payItem.cardDue) {
      const v = parseNum(payAmt, lang);
      if (!(v > 0)) return setPayErr(L('Ödediğin tutarı yaz', 'Enter the amount paid'));
      if (v > payItem.amount + 0.005) return setPayErr(L('Borçtan fazla olamaz', 'More than the balance'));
      addCardPay({ cardId: payItem.cardDue, amount: Math.round(v * 100) / 100, date: today(), ...(payFrom ? { from: payFrom } : {}) }, payItem.cardUpto);
      if (v >= payItem.amount - 0.005) updateCard(payItem.cardDue, { deferYm: undefined });
    } else markPaid(payItem, payFrom);
    setPayItem(null);
  }
  function groupCard(head: Item) {
    const isInc = head.type === 'income';
    const list = (isInc ? incItems : expItems).filter((x) => x.cat === head.cat && !x.fromPlan && !isPending(x)).sort((a, b) => (a.date < b.date ? 1 : -1));
    const total = list.reduce((n, x) => n + x.amount, 0);
    // Yeni eklenen kayıt bu gruptaysa kutu birkaç saniye açık gelir
    const flashOn = flash?.id === head.id;
    const open = openGroups[head.id] ?? flashOn;
    const newest = flashOn ? list.reduce<Item | undefined>((m, x) => (!m || (x.ts ?? 0) > (m.ts ?? 0) ? x : m), undefined) : undefined;
    // Gelirin %30'undan büyük gider grup içinde de görünsün
    const isBig = (x: Item) => !isInc && income > 0 && x.amount > income * 0.3;
    const anyBig = list.some(isBig);
    return (
      <TouchableOpacity key={head.id} activeOpacity={0.7} onPress={() => setOpenGroups({ ...openGroups, [head.id]: !open })} style={[s.cItem, { borderLeftColor: anyBig ? '#d35400' : catColor(head.cat) }, anyBig && s.cBig]}>
        <View style={s.cHead}>
          <Text style={[s.cTitle, { flex: 1 }]} numberOfLines={1}>
            {head.cat ? catLabel(head.cat, lang) : head.title} <Text style={s.subsCount}>({list.length})</Text>
          </Text>
          <Text style={[s.cAmt, { color: isInc ? '#2e9e5b' : PAID_GREY }]}>{isInc ? '' : '✓ '}{moneyShort(total, data.currency)}</Text>
        </View>
        <Text style={s.grpMeta}>
          {open ? L('▾ kapat', '▾ hide') : L(`▸ ${list.length} kayıt · dokun, aç`, `▸ ${list.length} entries · tap to open`)}
          {(() => {
            // Tek kayıtlardaki gibi grupta da toplamdaki payı
            const base = isInc ? income : expense;
            const sp = base > 0 ? (total / base) * 100 : 0;
            return sp > 0 ? ` · ${fmtPct(sp < 1 ? '<1' : String(Math.round(sp)))}` : '';
          })()}
        </Text>
        {open
          ? list.map((x) => (
              <TouchableOpacity key={x.id} style={[s.subsRow, newest?.id === x.id && s.flashRow]} onPress={() => openEdit(x)} activeOpacity={0.6}>
                <Text style={[s.subsName, isBig(x) && { color: '#d35400', fontWeight: '700' }]} numberOfLines={1}>
                  {x.tag || catLabel(x.cat ?? '', lang)} · {x.date.slice(8)}.{x.date.slice(5, 7)}
                </Text>
                <Text style={[s.subsAmt, isBig(x) && { color: '#d35400' }]}>{num(x.amount)}</Text>
                <Text style={s.editMark}>✎</Text>
                <TouchableOpacity onPress={() => askRemove(x)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={[s.cX, { paddingLeft: 10 }]}>×</Text>
                </TouchableOpacity>
              </TouchableOpacity>
            ))
          : null}
      </TouchableOpacity>
    );
  }

  const [payCardsOpen, setPayCardsOpen] = useState(false);
  const [paidOpen, setPaidOpen] = useState<string[]>([]); // Ödendi'de açık ana kalem grupları
  const [payCardOpen, setPayCardOpen] = useState<string[]>([]); // çok ödemeli kartlardan açık olanlar (etikete göre)
  // Kart ödemeleri: kapalıyken tek satır toplam; dokununca her kart bir satır, karta dokununca o kartın ödemeleri tarihleriyle
  function cardPayCard() {
    const list = [...cardPayItems].sort((a, b) => (a.date < b.date ? 1 : -1));
    const total = list.reduce((n, x) => n + x.amount, 0);
    const byCard: { tag: string; items: Item[]; sum: number }[] = [];
    for (const x of list) {
      const k = x.tag ?? '';
      let g = byCard.find((y) => y.tag === k);
      if (!g) byCard.push((g = { tag: k, items: [], sum: 0 }));
      g.items.push(x);
      g.sum += x.amount;
    }
    return (
      <TouchableOpacity key="group-cardpay" activeOpacity={0.7} onPress={() => setPayCardsOpen(!payCardsOpen)} style={[s.cItem, { borderLeftColor: catColor('card_old') }]}>
        <View style={s.cHead}>
          <Text style={[s.cTitle, { flex: 1 }]} numberOfLines={1}>
            {L('Kart ödemeleri', 'Card payments')}
          </Text>
          <Text style={[s.cAmt, { color: PAID_GREY }]}>✓ {moneyShort(total, data.currency)}</Text>
        </View>
        <Text style={s.grpMeta}>{payCardsOpen ? L('▾ kapat', '▾ hide') : L(`▸ ${byCard.length} kart · dokun, aç`, `▸ ${byCard.length} cards · tap to open`)}</Text>
        {payCardsOpen ? (
        <View style={{ marginTop: 3 }}>
          {byCard.map((g) => {
            return (
              <View key={g.tag}>
                <TouchableOpacity
                  style={s.subsRow}
                  onPress={() => (g.items.length === 1 ? openEdit(g.items[0]) : setPayCardOpen(payCardOpen.includes(g.tag) ? payCardOpen.filter((t) => t !== g.tag) : [...payCardOpen, g.tag]))}
                  activeOpacity={0.6}
                >
                  <Text style={s.subsName} numberOfLines={1}>
                    {g.tag}
                  </Text>
                  {/* Çok ödemeli kart kapalı: toplam ve 'N ödeme ▾'; dokununca ödemeler ✎ × ile açılır */}
                  {g.items.length > 1 ? <Text style={[s.grpMeta, { marginTop: 0, marginRight: 6 }]}>{L(`${g.items.length} ödeme`, `${g.items.length} payments`)} {payCardOpen.includes(g.tag) ? '▴' : '▾'}</Text> : null}
                  <Text style={s.subsAmt}>{num(g.sum)}</Text>
                  {g.items.length === 1 ? (
                    <>
                      <TouchableOpacity onPress={() => openEdit(g.items[0])} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }} accessibilityLabel={L('Düzenle', 'Edit')}>
                        <Text style={s.editMark}>✎</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => askRemove(g.items[0])} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel={L('Sil', 'Delete')}>
                        <Text style={[s.cX, { paddingLeft: 8 }]}>×</Text>
                      </TouchableOpacity>
                    </>
                  ) : null}
                </TouchableOpacity>
                {/* Birden çok ödemesi olan kart açılınca her ödeme ayrı satırda ✎ ve × ile */}
                {g.items.length > 1 && payCardOpen.includes(g.tag)
                  ? g.items.map((x) => (
                      <TouchableOpacity key={x.id} style={[s.subsRow, { paddingLeft: 12 }]} onPress={() => openEdit(x)} activeOpacity={0.6}>
                        <Text style={[s.subsName, { fontSize: 11 }]}>{x.date.slice(8)}.{x.date.slice(5, 7)}</Text>
                        <Text style={[s.subsAmt, { fontSize: 11, fontWeight: '600' }]}>{num(x.amount)}</Text>
                        <Text style={s.editMark}>✎</Text>
                        <TouchableOpacity onPress={() => askRemove(x)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel={L('Sil', 'Delete')}>
                          <Text style={[s.cX, { paddingLeft: 8 }]}>×</Text>
                        </TouchableOpacity>
                      </TouchableOpacity>
                    ))
                  : null}
              </View>
            );
          })}
        </View>
        ) : null}
      </TouchableOpacity>
    );
  }

  function subsCard() {
    const list = [...subsItems].sort((a, b) => b.amount - a.amount);
    const total = list.reduce((s, x) => s + x.amount, 0);
    return (
      <View key="group-subs" style={[s.cItem, { borderLeftColor: catColor('subs') }]}>
        <View style={s.cHead}>
          <Text style={[s.cTitle, { flex: 1 }]} numberOfLines={1}>
            {catLabel('subs', lang)} <Text style={s.subsCount}>({list.length})</Text>
          </Text>
          <TouchableOpacity
            onPress={() => {
              setCat('subs');
              setRepeat(true);
              setModal('expense');
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={s.subsAdd}>{L('+ Ekle', '+ Add')}</Text>
          </TouchableOpacity>
        </View>
        <Text style={[s.cAmt, { color: '#0B1F4B' }]}>{money(total, data.currency)}</Text>
        <View style={{ marginTop: 4 }}>
          {list.slice(0, 5).map((x) => (
            <TouchableOpacity key={x.id} style={s.subsRow} onPress={() => openEdit(x)} activeOpacity={0.6}>
              <Text style={s.subsName} numberOfLines={1}>
                {x.pay ? payIcon(x.pay) + ' ' : ''}
                {x.tag || catLabel('subs', lang)}
              </Text>
              <Text style={s.subsAmt}>{num(x.amount)}</Text>
              <Text style={s.editMark}>✎</Text>
              <TouchableOpacity onPress={() => remove(x)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel={L('Sil', 'Delete')}>
                <Text style={[s.cX, { paddingLeft: 8 }]}>×</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          ))}
          {list.length > 5 ? (
            <TouchableOpacity onPress={() => setListCat('subs')} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
              <Text style={s.seeAll}>{L(`Tümü (${list.length}) ›`, `All (${list.length}) ›`)}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  }

  // Ödeme simgesi: banka hesabında 🏦, kredi kartında 💳
  function payIcon(id?: string) {
    const c = id ? data.cards.find((x) => x.id === id) : undefined;
    return c ? (c.kind === 'credit' ? '💳' : '🏦') : '';
  }
  const isRepeating = (x: Item) => !!x.virtual || (!!x.rid && data.recs.some((r) => r.id === x.rid));

  function card(item: Item) {
    if (item.id === 'group-subs') return subsCard();
    if (item.id === 'group-cardpay') return cardPayCard();
    if (item.id.startsWith('grp-')) return groupCard(item);
    if (item.fromPlan) return planCard(item);
    const color = catColor(item.cat);
    const isInc = item.type === 'income';
    const big = !isInc && income > 0 && item.amount > income * 0.3;
    const pct = income > 0 ? Math.round((item.amount / income) * 100) : 0;
    const total = isInc ? income : expense;
    const sharePct = total > 0 ? (item.amount / total) * 100 : 0;
    const share = sharePct > 0 && sharePct < 1 ? '<1' : String(Math.round(sharePct));
    const pend = isPending(item);
    const late = pend ? Math.round((Date.parse(tdy + 'T12:00:00') - Date.parse(item.date + 'T12:00:00')) / 86400000) : 0;
    // Kart ekstresinde faiz işliyorsa bugüne kadarki tahmini faiz
    const dueCard = item.cardDue && item.late ? data.cards.find((c) => c.id === item.cardDue) : undefined;
    const fi = dueCard ? cardInterest(data, dueCard) : null;
    const dateLabel = item.cardDue
      ? item.late
        ? fi && fi.soFar >= 1
          ? L(`faiz ~${moneyShort(fi.soFar, data.currency)}`, `interest ~${moneyShort(fi.soFar, data.currency)}`)
          : L('faiz işliyor', 'accruing')
        : `${item.date.slice(8)}.${item.date.slice(5, 7)}`
      : pend
        ? late > 0
          ? L(`${late} gün gecikti`, `${late}d late`)
          : late === 0
            ? L('bugün', 'today')
            : `${item.date.slice(8)}.${item.date.slice(5, 7)}`
        : `${item.date.slice(8)}.${item.date.slice(5, 7)}`;
    const isLate = pend && (late > 0 || !!(item.cardDue && item.late));
    // Gelecek aylardaki gider de ertelenebilir (bütçeyi önceden planlarken), Öde sadece yakın vadede
    // Kart ekstresinde sadece kesilmiş kısım ertelenir
    const canDefer = pend && !isInc && !item.virtual && !(item.cardDue && !item.cardOwed);
    const payButtons =
      pend && (canPayNow(item) || (canDefer && !item.cardDue)) ? (
        <>
          {canPayNow(item) ? (
            <TouchableOpacity style={s.payBtn} onPress={() => openPay(item)} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}>
              <Text style={s.payBtnT}>{isInc ? L('Geldi', 'Got it') : L('Öde', 'Pay')}</Text>
            </TouchableOpacity>
          ) : null}
          {canDefer ? (
            <TouchableOpacity style={s.deferBtn} onPress={() => defer(item)} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}>
              <Text style={s.deferBtnT}>{L('Ertele', 'Defer')}</Text>
            </TouchableOpacity>
          ) : null}
        </>
      ) : null;
    const btnRow = !!payButtons && !(isLate && item.cardDue);
    const actions = (
      <>
        {pend ? (
          <TouchableOpacity style={s.penBtn} onPress={() => setAmtItem(item)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }} accessibilityRole="button" accessibilityLabel={L('Tutarı düzelt', 'Edit amount')}>
            <Text style={s.penT}>✎</Text>
          </TouchableOpacity>
        ) : (
          <Text style={s.editMark}>✎</Text>
        )}
        {!isLate || !item.cardDue ? payButtons : null}
        {item.cardDue ? null : (
          <TouchableOpacity onPress={() => remove(item)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={s.cX}>×</Text>
          </TouchableOpacity>
        )}
      </>
    );
    // Tek kutu: üstte ad ve tutar; altta tarih ve işaretler; ödenecekse Öde / Ertele kendi satırında
    return (
      <TouchableOpacity
        key={item.id}
        activeOpacity={0.7}
        onPress={() => (pend && canPayNow(item) && !isInc ? openPay(item) : item.cardDue ? router.navigate('/cards') : openEdit(item))}
        style={[s.cItem, { borderLeftColor: big ? '#d35400' : color }, big && s.cBig, pend && s.cPend, isLate && s.cLate]}
      >
        <View style={s.cHead}>
          <Text style={[s.cTitle, { flex: 1 }]} numberOfLines={2}>
            {/* Kart ödemesi, kredi ve finansmanda banka / firma adı yeter (dar sütunda kategori adı yer kaplıyor) */}
            {(item.cat === 'card_old' || LOAN_CATS.includes(item.cat ?? '')) && item.tag ? (item.cat === 'advance' ? `${loanName(item.tag, lang)} · ${L('Avans', 'Advance')}` : item.cat === 'debt' ? loanName(item.tag, lang) : item.cat === 'gun' ? `${catLabel('gun', lang)} · ${item.tag}` : item.tag) : item.cat ? catLabel(item.cat, lang) : item.title}
            {item.tag && item.cat !== 'card_old' && !LOAN_CATS.includes(item.cat ?? '') ? <Text style={[s.cTag, { color }]}> · {item.tag}</Text> : null}
          </Text>
          {/* Renk: gelir yeşil; giderde ödenen soluk gri ✓, ödenecek lacivert, sadece gecikmiş kırmızı */}
          <Text style={[s.cAmt, { color: isInc ? '#2e9e5b' : isLate ? '#c0392b' : pend ? '#0B1F4B' : PAID_GREY }]} numberOfLines={1}>
            {!isInc && !pend && !item.fromPlan ? '✓ ' : ''}
            {moneyShort(item.amount, data.currency)}
          </Text>
        </View>
        {isLate ? (
          // Gecikmiş kart ekstresinde Öde / Ertele etiketin yanında; alttaki satırda faiz tutarı tam görünür
          <View style={[s.cLine, { marginTop: 3 }]}>
            <Text style={s.lateTag} numberOfLines={1}>
              ⚠ {item.cardDue ? L('Gecikti', 'Late') : dateLabel}
            </Text>
            <View style={{ flex: 1 }} />
            {item.cardDue ? payButtons : null}
          </View>
        ) : null}
        <View style={s.cLine}>
          <Text style={[s.cMeta, isLate && { color: '#c0392b', fontWeight: '700' }]} numberOfLines={2}>
            {isLate && !item.cardDue ? '' : dateLabel}
            {item.deferred ? L(` · ${item.deferred.slice(8)}.${item.deferred.slice(5, 7)}'den ertelendi`, ` · deferred from ${item.deferred.slice(8)}.${item.deferred.slice(5, 7)}`) : ''}
            {item.paidOn && !pend ? L(` · ${item.paidOn.slice(8)}.${item.paidOn.slice(5, 7)}'de ödendi (geçen ayın)`, ` · paid ${item.paidOn.slice(8)}.${item.paidOn.slice(5, 7)}`) : ''}
            {!pend ? ` · ${fmtPct(share)}` : ''}
            {item.pay ? ' ' + payIcon(item.pay) : ''}
            {item.cardDue && item.cutOn && item.cutOn > tdy ? L(` son ödeme · kesim ${item.cutOn.slice(8)}.${item.cutOn.slice(5, 7)}, artabilir`, ` due · closes ${item.cutOn.slice(8)}.${item.cutOn.slice(5, 7)}, may grow`) : item.cardDue && !item.late ? L(' son ödeme', ' due') : ''}
            {!item.cardDue && item.cutOn && item.cutOn > tdy ? L(` ekstreye gidecek (${item.cutOn.slice(8)}.${item.cutOn.slice(5, 7)})`, ` to statement (${item.cutOn.slice(8)}.${item.cutOn.slice(5, 7)})`) : ''}
            {item.inst ? `${isLate && !item.cardDue ? '' : ' · '}${item.inst.i}/${item.inst.n}` : ''}
            {item.photo ? ' 📎' : ''}
          </Text>
          {isRepeating(item) ? <Text style={s.recTag} numberOfLines={1}>{L('🔁 her ay', '🔁 monthly')}</Text> : null}
          {!btnRow ? actions : null}
        </View>
        {/* Dar sütunda Öde / Ertele / Geldi ayrı satırda: tarih ve 'her ay' etiketi sıkışıp harf harf kırılmasın */}
        {btnRow ? <View style={[s.cLine, { justifyContent: 'flex-end', marginTop: 4 }]}>{actions}</View> : null}
      </TouchableOpacity>
    );
  }
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.screen}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
        <Text style={s.h1} numberOfLines={1}>
          {data.me.trim() ? L(`Merhaba, ${data.me.trim()}`, `Hi, ${data.me.trim()}`) : L('Aile Bütçem', 'Family Budget')}
        </Text>
        <View style={[s.row, { marginBottom: off === 0 ? 12 : 6, alignItems: 'center' }]}>
          <MonthTabs from={monthAdd(cur, hidePrev ? 0 : -1)} to={monthAdd(cur, maxOff)} value={target} onPick={(ym) => setOff(monthDiff(cur, ym))} lang={lang} />
          <TouchableOpacity style={s.analysisBtn} onPress={() => setShowAnalysis(true)}>
            <Text style={s.analysisText}>📊 {L('Analiz', 'Analysis')}</Text>
          </TouchableOpacity>
        </View>

        {off !== 0 ? (
          <TouchableOpacity onPress={() => setOff(0)} style={{ alignSelf: 'flex-start', marginBottom: 10 }} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
            <Text style={{ color: '#2563eb', fontWeight: '700', fontSize: 13 }}>↩ {L('Bu aya dön', 'Back to this month')}</Text>
          </TouchableOpacity>
        ) : null}
        <AddToHomeBanner lang={lang} />
        <BackupBanner lang={lang} />
        {off === -1 && items.some((x) => !x.fromPlan) ? (
          <TouchableOpacity style={s.sumBtn} onPress={() => setSumYm(target)}>
            <Text style={s.sumBtnT}>🗓 {L(`${monthName(target)} özetini gör`, `See ${monthName(target)} in review`)}</Text>
            <Text style={s.sumBtnS}>{L('Gelir, Gider, Kalan ve en çok nereye harcandı →', 'Income, expenses, what is left →')}</Text>
          </TouchableOpacity>
        ) : null}
        {data.assets.some((a) => a.kind === 'deposit' && a.next && a.next <= today()) ? (
          <TouchableOpacity style={s.depBanner} onPress={() => router.navigate('/invest')}>
            <Text style={s.depBannerText}>🏦 {L('Mevduat faizi geldi mi? Yatırım ekranında onayla →', 'Deposit interest due? Confirm in Investments →')}</Text>
          </TouchableOpacity>
        ) : null}
        {reconOld && off === 0 ? (
          <TouchableOpacity style={s.depBanner} onPress={openBalances}>
            <Text style={s.depBannerText}>
              🏦 {data.recon ? L('Hesap bakiyelerini güncelle (1 dk), farkı kontrol edelim →', 'Update account balances (1 min) →') : L('Hesap bakiyelerini bir kez gir; sonra uygulama farkı kendisi kontrol eder →', 'Enter account balances once; the app checks differences later →')}
            </Text>
          </TouchableOpacity>
        ) : null}
        <BudgetBand mb={cash} ym={target} lang={lang} currency={data.currency} leftLabel={L('Kalan nakit', 'Cash left')} nextCard={cash.nextCard} est={isEstimate(data, target)} onDevir={() => setStartOpen(!startOpen)} devirOpen={startOpen}>
          {startOpen ? (
            <Text style={[s.small, { marginTop: 6 }]}>
              {openingSum ? L(`Başlangıç bakiyesi ${num(openingSum)}`, `Opening ${num(openingSum)}`) + '\n' : ''}
              {carry ? L(`Geçen aydan kalan ${num(carry)}`, `From last month ${num(carry)}`) + '\n' : ''}
              {L('Kartla harcama burada ekstresinin ödeneceği ayda düşer. Çekildiği ayın bütçesi Bütçe sayfasında.', 'Card spending counts here in the month its bill is due. The Budget page counts it when spent.')}
            </Text>
          ) : null}
          {startOpen && items.some((x) => x.type === 'income' && x.cat === OPENING_CAT && !x.virtual) ? (
            // Başlangıç bakiyesi gelir listesinde görünmez; yanlış hesaplandıysa buradan düzeltilir
            <TouchableOpacity onPress={() => openEdit(items.find((x) => x.type === 'income' && x.cat === OPENING_CAT && !x.virtual)!)} style={{ marginTop: 6 }}>
              <Text style={[s.small, { marginTop: 0, color: '#FFD60A', fontWeight: '700' }]}>✎ {L('Başlangıç bakiyesini düzelt', 'Edit opening balance')}</Text>
            </TouchableOpacity>
          ) : null}
        </BudgetBand>
        {off === 0 ? (
          <View style={s.bandUnder}>
            <Text style={s.bandUnderT} numberOfLines={2}>
              {perDay > 0 ? L(`Günde ortalama ${num(perDay)} harcayabilirsin`, `About ${num(perDay)} a day`) : L('Bu ay bütçe ekside', 'Over budget this month')}
              {pendExpThis > 0 ? <Text style={{ color: '#b7791f', fontWeight: '700' }}>{L(` · Ödenecek ${num(pendExpThis)}`, ` · To pay ${num(pendExpThis)}`)}</Text> : null}
              {pendIncSum > 0 ? L(` · Beklenen ${num(pendIncSum)}`, ` · Expected ${num(pendIncSum)}`) : ''}
            </Text>
            {debits.length
              ? (() => {
                  // Eldeki nakit: hesaplardaki para (nakit akışı). Kayıtlarla tutuyor mu: her şey ödenip beklenenler gelince,
                  // Kalan nakitle aynı olmalı
                  const pendSum = pendExp.filter((x) => !x.cardDue).reduce((n, x) => n + x.amount, 0);
                  const after = cashNowTotal - pendSum + pendIncSum;
                  const expect = cash.remaining + cash.dues.reduce((n, x) => n + x.amount, 0); // ödenmemiş ekstreler hesaptan henüz çıkmadı
                  const diff = Math.round(after - expect);
                  const ok = Math.abs(diff) < 100;
                  return (
                    <TouchableOpacity onPress={() => (!data.recon || ok ? openBalances() : setGapInfo({ accounts: cashNowTotal, pend: pendSum, exp: pendIncSum, after, left: expect, diff }))} activeOpacity={0.7}>
                      <Text style={s.bandUnderT} numberOfLines={1}>
                        🏦 {L('Eldeki nakit', 'Cash at hand')} <Text style={{ fontWeight: '800', color: cashNowTotal < 0 ? '#c0392b' : '#0B1F4B' }}>{moneyShort(cashNowTotal, data.currency)}</Text>
                        <Text style={!ok && data.recon ? { color: '#b7791f', fontWeight: '700' } : null}>
                          {' · '}
                          {!data.recon ? L('bakiyeleri gir →', 'enter balances →') : ok ? L('kayıtlarla tutuyor ✓', 'matches ✓') : L(`${num(Math.abs(diff))} fark, nedenini gör →`, `${num(Math.abs(diff))} off, see why →`)}
                        </Text>
                      </Text>
                    </TouchableOpacity>
                  );
                })()
              : null}
          </View>
        ) : null}

        <View style={[s.row, { marginTop: 10 }]}>
          <TouchableOpacity style={[s.addBtn, { backgroundColor: '#2e9e5b' }]} onPress={() => openNew('income')}>
            <Text style={s.addText}>{t('home.addIncome')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.addBtn, { backgroundColor: '#c0392b' }]} onPress={() => openNew('expense')}>
            <Text style={s.addText}>{t('home.addExpense')}</Text>
          </TouchableOpacity>
        </View>



        <View style={s.cols}>
          <View style={s.col}>
            <Text style={s.colHead}>{t('home.income')}</Text>
            {incItems.length === 0 && (
              <Text style={s.empty}>{items.length === 0 && off >= 0 ? L('Maaş gibi gelirlerini "+ Gelir" ile ekle; her ay tekrarlanabilir.', 'Add income like your salary with "+ Income"; it can repeat monthly.') : '—'}</Text>
            )}
            {pendInc.length ? (
              <>
                <Text style={s.secHead}>{L('Beklenen', 'Expected')} · {num(pendInc.reduce((n, x) => n + x.amount, 0))}</Text>
                {pendInc.map(card)}
                <Text style={s.secHead}>{L('Gelen', 'Received')} · {num(income - pendInc.reduce((n, x) => n + x.amount, 0))}</Text>
              </>
            ) : null}
            {grouped(incItems.filter((x) => !isPending(x))).map(card)}
          </View>
          <View style={s.col}>
            <Text style={s.colHead}>{t('home.expenses')}</Text>
            {!data.suggestOn ? null : planConfirmed && !suggest ? (
              <View style={s.planNote}>
                <Text style={s.planNoteText} numberOfLines={1}>
                  {data.autoPlan === true ? L('✓ Bütçe uygulandı · her ay', '✓ Budget applied · monthly') : L('✓ Bütçe uygulandı', '✓ Budget applied')}
                </Text>
                <TouchableOpacity onPress={() => confirmPlan(planLines(items, data.plan, amtOf(data), sugLimit))} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={s.redoText}>↻</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={[s.sugBtn, suggest && s.sugBtnOn]} onPress={() => setSuggest(!suggest)}>
                <Text style={[s.sugText, suggest && { color: 'white' }]}>
                  {suggest ? L('Öneriyi gizle', 'Hide suggestion') : L('💡 Harcama önerisi', '💡 Spending suggestion')}
                </Text>
              </TouchableOpacity>
            )}
            {suggest && data.suggestOn && (
              <SuggestPanel
                limit={sugLimit}
                items={items}
                cfg={data}
                setCfg={setPlanCfg}
                currency={data.currency}
                lang={lang}
                confirmed={planConfirmed}
                onConfirm={confirmPlan}
              />
            )}
            {expItems.length === 0 && pendExp.length === 0 && (
              <Text style={s.empty}>{items.length === 0 && off >= 0 ? L('Kira, fatura ve harcamaları "+ Gider" ile ekle. Kayda dokununca düzenlersin.', 'Add rent, bills and spending with "+ Expense". Tap an entry to edit it.') : '—'}</Text>
            )}
            {pendExp.length ? (
              <>
                <Text style={s.secHead}>{L('Ödenecek', 'To pay')} · {num(pendExp.reduce((n, x) => n + x.amount, 0))}</Text>
                {pendExp.map(card)}
                <Text style={s.secHead}>{L('Ödendi', 'Paid')} · {num(expItems.filter((x) => !x.fromPlan && !isPending(x) && !(x.pay && creditIds.has(x.pay))).reduce((n, x) => n + x.amount, 0))}</Text>
              </>
            ) : null}
            {cash.cardSpend > 0.5 ? (
              <Text style={[s.small, { color: '#5b6785' }]}>💳 {L(`Aşağıda kartla harcanan ${num(cash.cardSpend)} de var; ödeneceği ayda düşer.`, `Includes ${num(cash.cardSpend)} on cards below; it counts when the bill is due.`)}</Text>
            ) : null}
            {latePaid.map(card)}
            {/* Ödendi: her ana kalem her ay aynı tek kutu (bütçesi varsa bütçe kutusu), sonra abonelikler ve kart ödemeleri */}
            {GROUPS.map((g) => {
              const plan = paidExpCards.find((x) => x.fromPlan && x.cat === g.key);
              return plan ? planCard(plan) : groupBox(g);
            })}
            {paidExpCards.filter((x) => x.id === 'group-subs').map(card)}
            {paidExpCards.filter((x) => x.id === 'group-cardpay').map(card)}
          </View>
        </View>
      </ScrollView>

      {/* Bakiye güncelleme */}
      <Modal visible={balOpen} transparent animationType="fade" onRequestClose={() => setBalOpen(false)}>
        <KeyboardAvoidingView style={s.payBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.payPop}>
            <Text style={s.sheetTitle}>{L('Hesaplarında şu an ne var?', 'What is in your accounts now?')}</Text>
            <Text style={s.note}>{L('Bankadaki güncel bakiyeleri yaz. Uygulama son güncellemeden beri girdiğin kayıtlarla karşılaştırır.', 'Enter the current balances; the app compares them with your entries since last time.')}</Text>
            {debits.map((c) => (
              <View key={c.id} style={[s.row, { alignItems: 'center', marginTop: 10 }]}>
                <Text style={[s.fieldLabel, { flex: 1, marginTop: 0 }]}>{cardLabel(c, data.cards, lang)}</Text>
                <TextInput style={[s.input, { flex: 1, marginTop: 0 }]} value={balIn[c.id] ?? ''} onChangeText={(v) => setBalIn({ ...balIn, [c.id]: v })} keyboardType="decimal-pad" selectTextOnFocus />
              </View>
            ))}
            <View style={[s.row, { marginTop: 16 }]}>
              <TouchableOpacity style={[s.btn, { backgroundColor: '#eef0f6' }]} onPress={() => setBalOpen(false)}>
                <Text style={[s.btnText, { color: '#5b6785' }]}>{L('Vazgeç', 'Cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btn, { backgroundColor: '#0B1F4B' }]} onPress={saveBalances}>
                <Text style={[s.btnText, { color: 'white' }]}>{L('Kaydet', 'Save')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Fark çıktı: nasıl kapatılsın */}
      <Modal visible={diffInfo !== null} transparent animationType="fade" onRequestClose={() => setDiffInfo(null)}>
        <View style={s.payBackdrop}>
          <View style={s.payPop}>
            {diffInfo ? (
              <>
                <Text style={s.sheetTitle}>
                  {diffInfo.diff < 0
                    ? L(`Hesaplarında beklenenden ${num(-diffInfo.diff)} az var`, `${num(-diffInfo.diff)} less than expected`)
                    : L(`Hesaplarında beklenenden ${num(diffInfo.diff)} fazla var`, `${num(diffInfo.diff)} more than expected`)}
                </Text>
                <Text style={s.note}>{L('Son güncellemeden beri girdiğin gelir ve giderler bu farkı açıklamıyor. Ne oldu?', 'Your entries since last time do not explain this. What happened?')}</Text>
                <TouchableOpacity
                  style={[s.diffOpt]}
                  onPress={() => {
                    const d0 = diffInfo.diff;
                    setDiffInfo(null);
                    setReconMark(true);
                    openNew(d0 < 0 ? 'expense' : 'income');
                    setAmount(numText(Math.abs(d0), lang));
                  }}
                >
                  <Text style={s.diffOptT}>{diffInfo.diff < 0 ? L('Girmediğim bir harcama var', 'I missed an expense') : L('Girmediğim bir gelir var', 'I missed some income')}</Text>
                  <Text style={s.small2b}>{L('Form tutarı dolu açılır, kalemini seçip kaydedersin', 'Opens the form with the amount filled in')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.diffOpt]}
                  onPress={() => {
                    const d0 = diffInfo.diff;
                    addTx({ type: d0 < 0 ? 'expense' : 'income', title: catLabel('adjust', lang), cat: 'adjust', tag: '', amount: Math.abs(d0), date: today(), recon: true, paid: true });
                    setDiffInfo(null);
                  }}
                >
                  <Text style={s.diffOptT}>{L('Bilmiyorum, eşitle', 'Not sure, balance it')}</Text>
                  <Text style={s.small2b}>{L('"Açıklanamayan fark" diye kaydedilir; Analiz\'de ayrı görünür', 'Recorded as "Unexplained difference"')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setDiffInfo(null)} style={{ alignItems: 'center', marginTop: 12 }}>
                  <Text style={{ color: '#7a859f', fontWeight: '600' }}>{L('Sonra bakarım', 'Later')}</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Hesaplar ile Harcanabilir farkının dökümü */}
      <Modal visible={gapInfo !== null} transparent animationType="fade" onRequestClose={() => setGapInfo(null)}>
        <View style={s.payBackdrop}>
          <View style={s.payPop}>
            {gapInfo ? (
              <>
                <Text style={s.sheetTitle}>{L(`${num(Math.abs(gapInfo.diff))} fark neden var?`, `Why ${num(Math.abs(gapInfo.diff))} off?`)}</Text>
                <Text style={s.note}>
                  {L(
                    `Hesaplar ${num(gapInfo.accounts)} − ödenecek ${num(gapInfo.pend)} + beklenen ${num(gapInfo.exp)} = ${num(gapInfo.after)}\nKalan nakit ${num(gapInfo.left)}\nFark ${num(Math.abs(gapInfo.diff))}`,
                    `Accounts ${num(gapInfo.accounts)} − to pay ${num(gapInfo.pend)} + expected ${num(gapInfo.exp)} = ${num(gapInfo.after)}\nSpendable ${num(gapInfo.left)}\nDifference ${num(Math.abs(gapInfo.diff))}`
                  )}
                </Text>
                <Text style={s.note}>
                  {L(
                    'Genelde nakit gelir/giderden ya da hesabı seçilmemiş kayıtlardan olur: o kayıtlar Harcanabilir\'i değiştirir ama banka bakiyesini değiştirmez. Kayıtlarda hesap seçimini kontrol et ya da bakiyeleri bankadakiyle güncelle.',
                    'Usually from cash entries or entries without an account: they change Spendable but not the bank balance. Check the accounts on your entries or update balances.'
                  )}
                </Text>
                <View style={[s.row, { marginTop: 16 }]}>
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#eef0f6' }]} onPress={() => setGapInfo(null)}>
                    <Text style={[s.btnText, { color: '#5b6785' }]}>{L('Kapat', 'Close')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#0B1F4B' }]} onPress={() => { setGapInfo(null); openBalances(); }}>
                    <Text style={[s.btnText, { color: 'white' }]}>{L('Bakiyeleri güncelle', 'Update balances')}</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      <AmountEdit item={amtItem} lang={lang} onClose={() => setAmtItem(null)} />

      {/* Ödeme penceresi */}
      <Modal visible={payItem !== null} transparent animationType="fade" onRequestClose={() => setPayItem(null)}>
        <KeyboardAvoidingView style={s.payBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.payPop}>
            {payItem ? (
              <>
                <Text style={s.sheetTitle} numberOfLines={1}>
                  {payItem.cat === 'advance' ? `${loanName(payItem.tag, lang)} · ${L('Avans', 'Advance')}` : payItem.cat === 'debt' ? loanName(payItem.tag, lang) : payItem.cat === 'card_old' || LOAN_CATS.includes(payItem.cat ?? '') ? payItem.tag : catLabel(payItem.cat ?? '', lang)}
                </Text>
                <Text style={s.note}>
                  {payItem.type === 'income' ? L('Gelecek', 'Expected') : L('Ödenecek', 'Due')} <Text style={{ fontWeight: '800' }}>{money(payItem.amount, data.currency)}</Text>
                  {payItem.cardDue ? (payItem.late ? L(' · faiz işliyor', ' · accruing') : L(` · son ödeme ${showDate(payItem.date)}`, ` · due ${showDate(payItem.date)}`)) : ` · ${showDate(payItem.date)}`}
                </Text>
                {(() => {
                  const t = instTarget(payItem);
                  return t !== payItem && t.inst && payItem.inst ? (
                    <Text style={[s.note, { color: '#c0392b', fontWeight: '700' }]}>
                      {L(
                        `Bu ödeme önce ${t.deferred ? `${showDate(t.deferred)}'den ertelenen ` : ''}${t.inst.i}/${t.inst.n}. taksidi kapatır; ${payItem.inst.i}/${payItem.inst.n}. taksit ödenecekte kalır.`,
                        `This payment closes installment ${t.inst.i}/${t.inst.n}${t.deferred ? ` (deferred from ${showDate(t.deferred)})` : ''} first; ${payItem.inst.i}/${payItem.inst.n} stays due.`
                      )}
                    </Text>
                  ) : null;
                })()}
                {payItem.cardDue ? (
                  <>
                    <Text style={s.fieldLabel}>{L('Ödediğin tutar (kısmi olabilir)', 'Amount paid (can be partial)')}</Text>
                    <TextInput style={s.input} value={payAmt} onChangeText={setPayAmt} keyboardType="decimal-pad" selectTextOnFocus />
                    <Text style={s.note}>{L('Kalanı ödenecekte kalır; istersen sonra ertelersin.', 'The rest stays due; you can defer it later.')}</Text>
                    {(() => {
                      // Faiz ayrı gider yazılmaz (ekstreyle çift sayılır); eksik ödemede sadece uyarı
                      const v = parseNum(payAmt, lang);
                      const c = data.cards.find((k) => k.id === payItem.cardDue);
                      if (!c || !(v >= 0) || v >= payItem.amount - 0.005) return null;
                      const fi = approxInterest(data, c, payItem.amount, v);
                      return fi >= 1 ? (
                        <Text style={[s.note, { color: '#b7791f', fontWeight: '700' }]}>
                          {L(`⚠ Tamamı ödenmezse sonraki ekstre tahmini ${money(fi, data.currency)} faiz içerebilir, ekstreni kontrol et.`, `⚠ If not paid in full, the next statement may include about ${money(fi, data.currency)} interest. Check it.`)}
                        </Text>
                      ) : null;
                    })()}
                  </>
                ) : null}
                {/* Gelirde de sorulur: 'Geldi' deyince para seçilen hesabın bakiyesine girsin (alacak tahsili vb.) */}
                <Text style={s.fieldLabel}>{payItem.type === 'income' ? L('Hangi hesaba geldi?', 'Into which account?') : L('Hangi hesaptan ödedin?', 'Paid from which account?')}</Text>
                <PayChips cards={debits} all={data.cards} value={payFrom} lang={lang} cashLabel={L('Nakit / diğer', 'Cash / other')} onPick={(id) => { setPayFrom(id); setPayErr(''); }} />
                {!debits.length ? (
                  <Text style={s.note}>{L('Cüzdan\'a banka hesabını eklersen hesabı da seçebilirsin, bakiyeyi buna göre düşerim.', 'Add your bank account in Wallet to pick it here and keep its balance right.')}</Text>
                ) : null}
                {payErr ? <Text style={s.err}>{payErr}</Text> : null}
                <View style={[s.row, { marginTop: 16 }]}>
                  {!payItem.virtual && !(payItem.cardDue && !payItem.cardOwed) ? (
                    <TouchableOpacity
                      style={[s.btn, { backgroundColor: '#eef0f6' }]}
                      onPress={() => {
                        defer(payItem);
                        setPayItem(null);
                      }}
                    >
                      <Text style={[s.btnText, { color: '#5b6785' }]}>{L('Ertele', 'Defer')}</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#0B1F4B' }]} onPress={doPay}>
                    <Text style={[s.btnText, { color: 'white' }]}>{payItem.type === 'income' ? L('Geldi', 'Got it') : L('Öde', 'Pay')}</Text>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setAmtItem(payItem);
                    setPayItem(null);
                  }}
                  style={{ alignItems: 'center', marginTop: 14 }}
                >
                  <Text style={{ color: '#2563eb', fontWeight: '700' }}>✎ {L('Ödeme değil, tutarı düzelt', 'Just edit the amount')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setPayItem(null)} style={{ alignItems: 'center', marginTop: 12 }}>
                  <Text style={{ color: '#7a859f', fontWeight: '600' }}>{L('Vazgeç', 'Cancel')}</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={modal !== null} animationType="slide" transparent onRequestClose={discard}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[s.sheet, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
            <ScrollView ref={formScroll} keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                <Text style={[s.sheetTitle, { flex: 1 }]}>
                  {dedicated ? catLabel(cat, lang) + L(' ekle', ' · add') : modal ? t('form.' + modal) : ''}
                  {edit ? L(' · Düzenle', ' · Edit') : ''}
                </Text>
                {/* Vazgeç ile aynı iş */}
                <TouchableOpacity onPress={discard} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel={L('Vazgeç', 'Cancel')}>
                  <Text style={s.formX}>×</Text>
                </TouchableOpacity>
              </View>
              {dedicated ? null : <Text style={s.fieldLabel}>{L('Kategori', 'Category')}</Text>}
              {dedicated ? null : modal === 'income' ? (
                <View style={s.chips}>
                  {INCOME_CATS.filter((c) => c.key !== OPENING_CAT || cat === OPENING_CAT).map((c) => (
                    <TouchableOpacity key={c.key} style={[s.chip, cat === c.key && { backgroundColor: catColor(c.key) }]} onPress={() => {
                      setCat(c.key);
                      // Maaş ve kira geliri neredeyse hep her ay tekrarlanır
                      if (!edit && cat !== c.key && (c.key === 'salary' || c.key === 'rent_in')) setRepeat(true);
                    }}>
                      <Text style={[s.chipText, cat === c.key && s.chipTextOn]}>{lang === 'tr' ? c.tr : c.en}</Text>
                    </TouchableOpacity>
                  ))}
                  {/* Avans düz gelir girilirse taksitleri (borç) oluşmaz: aynı avans formu açılır, gelir ve taksitler birlikte yazılır */}
                  {!edit ? (
                    <TouchableOpacity style={s.chip} onPress={openAdvance}>
                      <Text style={s.chipText}>{catLabel('advance', lang)} ›</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : (
                <>
                  <View style={s.chips}>
                    {GROUPS.map((g) => {
                      const on = mainGroup?.key === g.key;
                      return (
                        <TouchableOpacity
                          key={g.key}
                          style={[s.chip, s.mainChip, on && { backgroundColor: g.color }]}
                          onPress={() => {
                            if (!on) {
                              setCat(g.key);
                              setRepeat(false);
                            }
                          }}
                        >
                          <Text style={[s.chipText, on && s.chipTextOn]}>{lang === 'tr' ? g.tr : g.en}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {mainGroup && mainGroup.subs.length ? (
                    <>
                      <Text style={s.fieldLabel}>{mainGroup.subRequired ? L('Tür', 'Type') : L('Tür (isteğe bağlı)', 'Type (optional)')}</Text>
                      <View style={s.chips}>
                        {mainGroup.subs.map((k) => {
                          const on = cat === k;
                          return (
                            <TouchableOpacity
                              key={k}
                              style={[s.chip, on && { backgroundColor: mainGroup.color }]}
                              onPress={() => {
                                // Seçili türe tekrar basınca ana kaleme döner
                                setCat(on ? mainGroup.key : k);
                                // Abonelik, BES katkısı ve kira neredeyse hep her ay tekrarlanır
                                if (!edit && !on && (k === 'subs' || k === 'bes' || k === 'housing')) {
                                  setRepeat(true);
                                  setInst(1);
                                }
                              }}
                            >
                              <Text style={[s.chipText, on && s.chipTextOn]}>{catLabel(k, lang)}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </>
                  ) : null}
                </>
              )}

              {invMode ? (
                // Yatırım: önce ne alındığı (varlık), altında tutar ve miktar yan yana
                <View style={s.loanBox}>
                  <Text style={s.loanHint}>{L('Ne aldın? Yatırım ekranına da eklenir; orada değeri ve kâr/zararı izlenir.', 'What did you buy? It is also added to the Investments tab.')}</Text>
                  <View style={s.chips}>
                    {KINDS.map((k) => (
                      <TouchableOpacity key={k.key} style={[s.chip, invKind === k.key && { backgroundColor: k.color }]} onPress={() => { setInvKind(k.key); setInvCode(choices(k.key)[0]?.code ?? ''); }}>
                        <Text style={[s.chipText, invKind === k.key && s.chipTextOn]}>{k[lang]}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {isLive(invKind) ? (
                    <View style={[s.chips, { marginTop: 8 }]}>
                      {choices(invKind).filter((c) => !(invKind === 'fx' && c.code === data.currency)).map((c) => {
                        const on = (invCode || choices(invKind)[0]?.code) === c.code;
                        return (
                          <TouchableOpacity key={c.code} style={[s.chip, on && s.chipOn]} onPress={() => setInvCode(c.code)}>
                            <Text style={[s.chipText, on && s.chipTextOn]}>{c[lang]}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              ) : null}
              {loanMode && isGun ? <View>{(
                <>
                        <Text style={s.fieldLabel}>{L('Gün neyle yapılıyor?', 'Paid in')}</Text>
                        <View style={s.chips}>
                          {[
                            { k: '', t: L('Para', 'Cash') },
                            { k: 'quarter', t: L('Çeyrek', 'Quarter gold') },
                            { k: 'half', t: L('Yarım', 'Half gold') },
                            { k: 'gram', t: L('Gram', 'Gram gold') },
                          ].map((o) => (
                            <TouchableOpacity
                              key={o.k}
                              style={[s.chip, gunUnit === o.k && s.chipOn]}
                              onPress={async () => {
                                setGunUnit(o.k);
                                // Altınla dönüyorsa aylık tutar güncel fiyattan hesaplanır (yukarıdaki tutar alanı dolar)
                                if (o.k) {
                                  const pr = await cachedPrices();
                                  const unit = goldSpot(o.k, data.currency, pr);
                                  if (unit) setAmount(numText(Math.round(unit * (parseNum(gunQty, lang) || 1)), lang));
                                }
                              }}
                            >
                              <Text style={[s.chipText, gunUnit === o.k && s.chipTextOn]}>{o.t}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        {gunUnit ? (
                          <>
                            <Text style={s.fieldLabel}>{gunUnit === 'gram' ? L('Ayda kaç gram', 'Grams per month') : L('Ayda kaç adet', 'How many per month')}</Text>
                            <TextInput
                              style={s.input}
                              value={gunQty}
                              onChangeText={async (v) => {
                                setGunQty(v);
                                const pr = await cachedPrices();
                                const unit = goldSpot(gunUnit, data.currency, pr);
                                const q = parseNum(v, lang);
                                if (unit && q > 0) setAmount(numText(Math.round(unit * q), lang));
                              }}
                              keyboardType="decimal-pad" selectTextOnFocus
                            />
                            <Text style={s.note}>{L('Tutar bugünkü altın fiyatından hesaplanıp aşağıya yazıldı; istersen değiştir. Her ay aynı tutar yazılır, gerekirse o ayın kaydından düzeltirsin.', 'Amount below uses today’s gold price; you can change it.')}</Text>
                          </>
                        ) : (
                          <>
                            <Text style={s.fieldLabel}>{L('Ayda kaç kez ödeniyor', 'Payments per month')}</Text>
                            <View style={s.chips}>
                              {[
                                { k: 1, t: L('Ayda 1', 'Monthly') },
                                { k: 2, t: L('Ayda 2', 'Twice (15th & 30th)') },
                                { k: 4, t: L('Haftalık', 'Weekly') },
                              ].map((o) => (
                                <TouchableOpacity key={o.k} style={[s.chip, gunTimes === o.k && s.chipOn]} onPress={() => setGunTimes(o.k)}>
                                  <Text style={[s.chipText, gunTimes === o.k && s.chipTextOn]}>{o.t}</Text>
                                </TouchableOpacity>
                              ))}
                            </View>
                            {gunTimes > 1 && parseNum(amount, lang) > 0 ? (
                              <Text style={s.note}>
                                {L('Aylık toplam: ', 'Monthly total: ') + money(parseNum(amount, lang) * gunTimes, data.currency) + L(' (ay bazında takip edilir)', ' (tracked per month)')}
                              </Text>
                            ) : null}
                          </>
                        )}
                </>
              )}</View> : null}
              <Text style={s.fieldLabel}>
                {dedicated ? (isGun ? (gunUnit ? L('Aylık tutar (bugünkü fiyatla)', 'Monthly amount (today’s price)') : gunTimes > 1 ? L('Bir ödemede senin payın', 'Your share per payment') : L('Bir kişinin aylık payı', 'Monthly share per person')) : L('Aylık taksit tutarı', 'Monthly installment')) : t('form.amount')}
              </Text>
              <View style={invMode && !isMoney(invKind) ? { flexDirection: 'row', gap: 8, alignItems: 'flex-end' } : undefined}>
              <View style={[s.amountBox, invMode && !isMoney(invKind) && { flex: 1.4 }]}>
                <Text style={s.amountSym}>{money(0, data.currency).replace(/[0-9.,\s\u00a0-]/g, '')}</Text>
                <TextInput
                  style={s.amountInput}
                  placeholder="0"
                  placeholderTextColor="#b3bccf"
                  keyboardType="decimal-pad" selectTextOnFocus
                  value={amount}
                  onChangeText={setAmount}
                  autoFocus={!edit && dedicated}
                />
              </View>
              {invMode && !isMoney(invKind) ? (
                <View style={{ flex: 1 }}>
                  <Text style={[s.fieldLabel, { marginTop: 0 }]}>{invKind === 'gold' ? (invCode === 'gram' || invCode === 'gram22' || !invCode ? L('Kaç gram', 'Grams') : L('Kaç adet', 'How many')) : L('Miktar', 'Quantity')}</Text>
                  <TextInput style={[s.input, { marginTop: 6, paddingVertical: 14 }]} value={invQty} onChangeText={setInvQty} keyboardType="decimal-pad" selectTextOnFocus />
                </View>
              ) : null}
              </View>

              {invMode ? (
                <View>
                  {isLive(invKind) ? null : (
                    <>
                      <Text style={s.fieldLabel}>{isMoney(invKind) ? L('Nerede (isteğe bağlı)', 'Where (optional)') : L('Ne aldın', 'What')}</Text>
                      <TextInput placeholderTextColor="#aab3c5" style={s.input} value={invName} onChangeText={setInvName} placeholder={isMoney(invKind) ? L('ör. Garanti, kumbara', 'e.g. bank name') : L('ör. THYAO, fon kodu', 'e.g. ticker, fund')} maxLength={30} />
                    </>
                  )}
                  {isMoney(invKind) ? (
                    invKind === 'deposit' ? (
                      <>
                        <Text style={s.fieldLabel}>{L('Yıllık net faiz % (isteğe bağlı)', 'Yearly net rate % (optional)')}</Text>
                        <TextInput style={s.input} value={invRate} onChangeText={setInvRate} keyboardType="decimal-pad" selectTextOnFocus maxLength={6} />
                      </>
                    ) : null
                  ) : (
                    <>
                      {(() => {
                        const n = parseNum(amount, lang);
                        const q = parseNum(invQty, lang);
                        return n > 0 && q > 0 ? <Text style={s.note}>{L(`1 adet: ${money(n / q, data.currency)}`, `Per unit: ${money(n / q, data.currency)}`)}</Text> : null;
                      })()}
                    </>
                  )}
                </View>
              ) : null}



              {loanMode ? (
                <View style={s.loanBox}>
                  <Text style={s.loanHint}>
                    {isGun
                      ? L('Sıran olmayan aylarda bu tutar sabit gider olur; sıran gelince diğerlerinin payı ((kişi − 1) × tutar) gelir olarak yazılır. Tur bitince yeniden başlıyorsa tur sayısını yaz.', 'Enter your share per payment. Paid twice a month? Pick it below; it is tracked as one monthly total. On your turn the others\' shares are added as income.')
                      : isFinance
                      ? L('Yukarıya aylık taksiti yaz. Taksitler teslimden önce de sonra da her ay sabit gider sayılır, çünkü para her ay cebinden çıkıyor. Organizasyon ücreti bir kez masraf olarak yazılır.', 'Enter the monthly installment above. Installments count as a fixed expense every month, before and after delivery. The organisation fee is recorded once.')
                      : L('Yukarıya aylık taksit tutarını yaz. Kalan taksitler her ay otomatik gider olarak gelir.', 'Enter the monthly installment above. Remaining installments are added every month automatically.')}
                  </Text>
                  {isAdvance ? (
                    <>
                      <Text style={s.fieldLabel}>{L('Nereden çektin?', 'Where did you take it from?')}</Text>
                      {data.cards.length ? (
                        <PayChips cards={data.cards} all={data.cards} value={pay} lang={lang} cashLabel={null} onPick={setPay} />
                      ) : (
                        <Text style={s.note}>{L('Önce Cüzdan\'dan banka hesabını ya da kredi kartını ekle.', 'Add your bank account or credit card in Wallet first.')}</Text>
                      )}
                      {payCard ? (
                        <Text style={s.note}>
                          {payCard.kind === 'debit'
                            ? L('Taksitler her ay Ödenecek\'te çıkar; Öde\'ye basınca bu hesaptan düşer.', 'Installments show under To pay each month and leave this account when you tap Pay.')
                            : L('Taksitler bu kartın ekstresine eklenir.', 'Installments are added to this card\'s statement.')}
                        </Text>
                      ) : null}
                      <Text style={s.fieldLabel}>{L('Çekilen nakit (yeni çektiysen)', 'Cash received (if just taken)')}</Text>
                      <TextInput style={s.input} value={advCash} onChangeText={setAdvCash} keyboardType="decimal-pad" selectTextOnFocus />
                      <Text style={s.note}>
                        {L('Çekilen para bugünün geliri olarak yazılır, hesaptan çektiysen bakiyesine de eklenir. O parayla yaptığın harcamaları ayrıca girersin; böylece aynı para iki kez düşmez, aradaki fark faizdir.', 'The cash is recorded as today\'s income and added to the account balance if you took it from an account. Spending it is recorded separately, so money isn\'t counted twice; the difference is the interest.')}
                      </Text>
                      <Text style={s.fieldLabel}>{L('Kesilen sigorta / masraf (varsa)', 'Insurance / fee deducted (if any)')}</Text>
                      <TextInput style={s.input} value={loanFee} onChangeText={setLoanFee} keyboardType="decimal-pad" selectTextOnFocus />
                      <Text style={s.note}>
                        {L('Bugünün gideri olarak yazılır, avansı çektiğin yerden düşer. Yukarıya kesintiden önceki tutarı yaz; ayrıca gider girme.', 'Recorded as today\'s expense from the same account or card. Enter the cash before this deduction above; don\'t add the fee again.')}
                      </Text>
                    </>
                  ) : (
                    isGun ? (
                      <>
                        <Text style={s.fieldLabel}>{L('Günün adı', 'Group name')}</Text>
                        <TextInput placeholderTextColor="#aab3c5" style={s.input} value={tag} onChangeText={setTag} placeholder={L('ör. İş yeri günü', 'e.g. Office paluwagan')} maxLength={30} />
                        <View style={s.chips}>
                          <View style={{ flex: 1 }}>
                            <Text style={s.fieldLabel}>{L('Senin sıran (kaçıncı)', 'Your turn (#)')}</Text>
                            <TextInput style={s.input} value={gunTurn} onChangeText={setGunTurn} keyboardType="number-pad" selectTextOnFocus maxLength={3} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={s.fieldLabel}>{L('Kaç tur dönecek', 'Rounds')}</Text>
                            <TextInput style={s.input} value={gunRounds} onChangeText={setGunRounds} keyboardType="number-pad" selectTextOnFocus maxLength={2} />
                          </View>
                        </View>
                      </>
                    ) : isFinance ? (
                      <>
                        <Text style={s.fieldLabel}>{L('Firma', 'Company')}</Text>
                        <View style={[s.chips, { marginBottom: 6 }]}>
                          {FINANCE_PRESETS.map((f) => (
                            <TouchableOpacity key={f} style={[s.chip, tag === f && s.chipOn]} onPress={() => setTag(f)}>
                              <Text style={[s.chipText, tag === f && s.chipTextOn]}>{f}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        <TextInput placeholderTextColor="#aab3c5" style={s.input} value={tag} onChangeText={setTag} placeholder={L('Listede yoksa yaz', 'Or type the name')} maxLength={30} />
                        <View style={s.chips}>
                          <View style={{ flex: 1 }}>
                            <Text style={s.fieldLabel}>{L('Kaçıncı taksitte teslim', 'Delivery at installment')}</Text>
                            <TextInput placeholderTextColor="#aab3c5" style={s.input} value={deliver} onChangeText={setDeliver} keyboardType="number-pad" selectTextOnFocus placeholder={L('bilmiyorsan boş', 'blank if unknown')} maxLength={3} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={s.fieldLabel}>{L('Organizasyon ücreti', 'Organisation fee')}</Text>
                            <TextInput placeholderTextColor="#aab3c5" style={s.input} value={orgFee} onChangeText={setOrgFee} keyboardType="decimal-pad" selectTextOnFocus placeholder={L('yeni katıldıysan', 'if just joined')} />
                          </View>
                        </View>
                        <Text style={s.fieldLabel}>{L('Finansman tutarı (isteğe bağlı)', 'Financing amount (optional)')}</Text>
                        <TextInput style={s.input} value={principal} onChangeText={setPrincipal} keyboardType="decimal-pad" selectTextOnFocus />
                        <Text style={s.note}>{L('Yazarsan toplam maliyetini görürsün (taksitler + organizasyon ücreti − finansman tutarı).', 'Shows the total cost (installments + fee − amount).')}</Text>
                      </>
                    ) : (
                      <>
                        <Text style={s.fieldLabel}>{L('Banka', 'Bank')}</Text>
                        <TextInput placeholderTextColor="#aab3c5" style={s.input} value={tag} onChangeText={setTag} placeholder={L('Banka adını yaz', 'Type the bank name')} maxLength={30} />
                        {cat === 'debt' ? (
                          <>
                            <Text style={s.fieldLabel}>{L('Kredi türü (isteğe bağlı)', 'Loan type (optional)')}</Text>
                            <View style={s.chips}>
                              {LOAN_KINDS.map((k) => (
                                <TouchableOpacity key={k.key} style={[s.chip, loanKind === k.key && s.chipOn]} onPress={() => setLoanKind(loanKind === k.key ? '' : k.key)}>
                                  <Text style={[s.chipText, loanKind === k.key && s.chipTextOn]}>{k[lang]}</Text>
                                </TouchableOpacity>
                              ))}
                            </View>
                          </>
                        ) : null}
                        <View style={s.chips}>
                          <View style={{ flex: 1 }}>
                            <Text style={s.fieldLabel}>{L('Çekilen tutar', 'Borrowed')}</Text>
                            <TextInput style={s.input} value={principal} onChangeText={setPrincipal} keyboardType="decimal-pad" selectTextOnFocus />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={s.fieldLabel}>{L('Toplam geri ödeme', 'Total repayment')}</Text>
                            <TextInput style={s.input} value={totalRepay} onChangeText={(v) => { setTotalRepay(v); setRepayTouched(true); }} keyboardType="decimal-pad" selectTextOnFocus />
                          </View>
                        </View>
                        <Text style={s.fieldLabel}>{L('Kredi masrafı (dosya, sigorta; varsa)', 'Fees (if any)')}</Text>
                        <TextInput style={s.input} value={loanFee} onChangeText={setLoanFee} keyboardType="decimal-pad" selectTextOnFocus />
                        <Text style={s.note}>{L('Toplam geri ödeme taksit × sayı olarak doldu; bankanın ödeme planında farklıysa düzelt. Çekilen tutarı yazarsan faizi ve toplam maliyeti görürsün.', 'Total repayment is filled as installment × count; correct it if your bank says otherwise.')}</Text>
                      </>
                    )
                  )}
                  <Text style={s.fieldLabel}>{isGun ? L('Kaç kişisiniz', 'Members') : L('Toplam taksit', 'Total installments')}</Text>
                  <View style={[s.chips, { marginBottom: 6 }]}>
                    {(isAdvance ? [3, 6, 9, 12] : isFinance ? [60, 84, 96, 120] : isGun ? [3, 4, 5, 10] : [12, 24, 36, 60, 120]).map((k) => (
                      <TouchableOpacity key={k} style={[s.chip, loanN === String(k) && s.chipOn]} onPress={() => setLoanN(String(k))}>
                        <Text style={[s.chipText, loanN === String(k) && s.chipTextOn]}>{k}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={s.chips}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.fieldLabel}>{L('Ya da sayıyı yaz', 'Or type the number')}</Text>
                      <TextInput style={s.input} value={loanN} onChangeText={setLoanN} keyboardType="number-pad" selectTextOnFocus maxLength={3} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.fieldLabel}>{isGun ? L('Bu ay kaçıncı sıra', 'This month is #') : L('Şu an kaçıncı taksit (boşsa ilk)', 'Current installment (blank = 1st)')}</Text>
                      <TextInput style={s.input} value={loanK} onChangeText={setLoanK} keyboardType="number-pad" selectTextOnFocus maxLength={3} />
                    </View>
                  </View>
                  {(() => {
                    const n = parseNum(amount, lang);
                    const total = Number(loanN);
                    const at = Number(loanK || '1');
                    if (!isFinite(n) || n <= 0 || !Number.isInteger(total) || total < 2 || !Number.isInteger(at) || at < 1 || at > total) return null;
                    const left = total - at + 1;
                    return (
                      <Text style={s.note}>
                        {L(`${left} taksit kaldı, kalan borç ${money(n * left, data.currency)}. Son taksit ${showDate(occurrenceOf(monthAdd(date.slice(0, 7), left - 1), Number(date.slice(8, 10))))}.`, `${left} installments left, ${money(n * left, data.currency)} remaining. Last one ${showDate(occurrenceOf(monthAdd(date.slice(0, 7), left - 1), Number(date.slice(8, 10))))}.`)}
                      </Text>
                    );
                  })()}
                  <Text style={s.note}>{L('Tarih: bu taksitin ödeme günü. Sonraki taksitler her ay aynı gün gelir.', 'Date: this installment\'s due date. The rest fall on the same day each month.')}</Text>
                </View>
              ) : null}

              {cat === 'subs' ? (
                <>
                  <Text style={s.fieldLabel}>{L('Servis', 'Service')}</Text>
                  <View style={s.chips}>
                    {(() => {
                      const taken = takenSubs(date.slice(0, 7));
                      return (subsMore || (tag && !SUBS_PRESETS.slice(0, 8).includes(tag) && SUBS_PRESETS.includes(tag)) ? SUBS_PRESETS : SUBS_PRESETS.slice(0, 8)).map((x) => {
                        const has = taken.has(x.toLocaleLowerCase()) && tag !== x;
                        return (
                          <TouchableOpacity
                            key={x}
                            disabled={has}
                            style={[s.chip, tag === x && s.chipOn, has && { opacity: 0.45 }]}
                            onPress={() => {
                              setTag(x);
                              setSubsOther(false);
                            }}
                          >
                            <Text style={[s.chipText, tag === x && s.chipTextOn]}>{has ? `✓ ${x}` : x}</Text>
                          </TouchableOpacity>
                        );
                      });
                    })()}
                    {!subsMore ? (
                      <TouchableOpacity style={s.chip} onPress={() => setSubsMore(true)}>
                        <Text style={s.chipText}>{L('Daha fazla ›', 'More ›')}</Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      style={[s.chip, (subsOther || (!!tag && !SUBS_PRESETS.includes(tag))) && s.chipOn]}
                      onPress={() => {
                        setSubsOther(true);
                        if (SUBS_PRESETS.includes(tag)) setTag('');
                      }}
                    >
                      <Text style={[s.chipText, (subsOther || (!!tag && !SUBS_PRESETS.includes(tag))) && s.chipTextOn]}>{L('Diğer', 'Other')}</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : null}
              {loanMode || (cat === 'subs' && !subsOther && !(tag && !SUBS_PRESETS.includes(tag))) ? null : (
              <>
              <Text style={s.fieldLabel}>{cat === 'subs' ? L('Servisin adı', 'Service name') : cat === 'send' ? L('Kime / açıklama', 'Recipient / note') : L('Etiket (isteğe bağlı)', 'Tag (optional)')}</Text>
              <TextInput placeholderTextColor="#aab3c5"
                style={s.input}
                placeholder={modal === 'income' ? L('İstersen yaz: şirket ya da kişi adı', 'Optional: employer or person') : cat === 'send' ? L('Kime, ne için (ör. Lyn · market parası)', 'To whom, what for') : L('İstersen yaz: mağaza, yer ya da kişi', 'Optional: store, place or person')}
                value={tag}
                onChangeText={setTag}
              />
              {(recentTags.length > 0 || (modal === 'income' && cat === 'side')) && cat !== 'subs' && (
                <View style={[s.chips, { marginTop: 8 }]}>
                  {/* Ek gelirde hazır etiketler: Prim, Bonus, İkramiye... (önce son kullanılanlar) */}
                  {[...recentTags, ...(modal === 'income' && cat === 'side' ? SIDE_PRESETS[lang].filter((x) => !recentTags.includes(x)) : [])].map((x) => (
                    <TouchableOpacity key={x} style={[s.chip, tag === x && s.chipOn]} onPress={() => setTag(x)}>
                      <Text style={[s.chipText, tag === x && s.chipTextOn]}>{x}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              </>
              )}

              {edit?.virtual ? (
                <>
                  <Text style={s.fieldLabel}>{L('Ayın kaçında', 'Day of month')}</Text>
                  <TextInput style={s.input} value={day} onChangeText={setDay} keyboardType="number-pad" selectTextOnFocus maxLength={2} />
                  <View style={s.recBox}>
                    <Text style={s.recBoxT}>{L('🔁 Her ay tekrarlanan kayıt: değişiklik henüz gelmemiş tüm ayları etkiler', '🔁 Repeating entry: changes apply to all upcoming months')}</Text>
                  </View>
                </>
              ) : (
                <>
                  <Text style={s.fieldLabel}>{loanMode ? L('Bu taksitin son ödeme tarihi', 'Due date of this installment') : L('Tarih', 'Date')}</Text>
                  <DateField
                    value={date}
                    onChange={setDate}
                    lang={lang}
                    scroller={dedicated ? formScroll : undefined}
                    extra={
                      // Başka ay sekmesinde Dün/Bugün kısayolu yok: tarih o ayın içinden seçilir
                      loanMode || off !== 0 ? null : (
                        <>
                          <TouchableOpacity style={[s.chip, date === ago(1) && s.chipOn]} onPress={() => setDate(ago(1))}>
                            <Text style={[s.chipText, date === ago(1) && s.chipTextOn]}>{L('Dün', 'Yest.')}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={[s.chip, date === today() && s.chipOn]} onPress={() => setDate(today())}>
                            <Text style={[s.chipText, date === today() && s.chipTextOn]}>{L('Bugün', 'Today')}</Text>
                          </TouchableOpacity>
                        </>
                      )
                    }
                  />
                  {!loanMode && date.slice(0, 7) !== target ? (
                    <View style={s.monthNote}>
                      <Text style={s.monthNoteT}>{L(`${monthName(date.slice(0, 7))} ${date.slice(0, 4)} ayına yazılacak`, `Goes into ${monthName(date.slice(0, 7))} ${date.slice(0, 4)}`)}</Text>
                      <TouchableOpacity onPress={() => setDate(off === 0 ? today() : occurrenceOf(target, Number(today().slice(8, 10))))} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Text style={s.monthNoteL}>{off === 0 ? L('Bugüne al', 'Use today') : L(`${monthName(target)}'a al`, `Move to ${monthName(target)}`)}</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                  {askPaid ? (
                    <>
                      <Text style={s.fieldLabel}>{L('Ödendi mi?', 'Already paid?')}</Text>
                      <View style={s.chips}>
                        {([true, false] as const).map((v) => (
                          <TouchableOpacity key={String(v)} style={[s.chip, paidNow === v && s.chipOn]} onPress={() => setPaidNow(v)}>
                            <Text style={[s.chipText, paidNow === v && s.chipTextOn]}>{v ? L('Evet, ödendi', 'Yes, paid') : L('Hayır, ödenecek', 'No, still due')}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      {!paidNow ? <Text style={s.note}>{L('Ödenecekte gecikmiş olarak durur; ödeyince Öde\'ye basıp hesabı seçersin.', 'It stays as overdue; tap Pay when you pay it.')}</Text> : null}
                    </>
                  ) : null}
                  {futureNoPay ? <Text style={s.note}>{L('İleri tarihli: ödenecekte bekler. Ödeyince Öde\'ye basarsın, hangi hesaptan ödendiğini o zaman sorarım.', 'Future date: it waits under To pay; I ask how it was paid when you tap Pay.')}</Text> : null}
                  {loanMode && REMINDERS ? (
                    <Text style={s.note}>{L('🔔 Her ay bu günün sabahı 09:00\'da taksit hatırlatması gelir', '🔔 You\'ll get a reminder at 09:00 on this day every month')}</Text>
                  ) : null}
                  {REMINDERS && !repeat && !editRec && date > today() ? (
                    <Text style={s.note}>
                      {L('🔔 O gün saat 09:00\'da hatırlatılır', '🔔 You will be reminded at 09:00 that day')}
                    </Text>
                  ) : null}

                  {modal === 'income' && !payCards.length && !dedicated && cat === 'salary' ? (
                    <TouchableOpacity style={s.depBanner} onPress={() => { close(); router.navigate('/cards'); }}>
                      <Text style={s.depBannerText}>🏦 {L('Önce maaşın yattığı banka hesabını ekle; bakiyen doğru kalsın. Cüzdan\'a git →', 'Add the bank account your salary goes into first. Go to Wallet →')}</Text>
                    </TouchableOpacity>
                  ) : null}
                  {modal === 'income' && !payCards.length && !dedicated && cat !== 'salary' ? (
                    <Text style={s.note}>{L('Cüzdan\'a banka hesabını eklersen gelirin hangi hesaba geldiğini sorar, bakiyeyi buna göre artırırım.', 'Add your bank account in Wallet and I will ask which account the income went into.')}</Text>
                  ) : null}
                  {payCards.length && !dedicated && !(loanMode && isAdvance) && !hidePay ? (
                    <>
                      <Text style={s.fieldLabel}>{modal === 'income' ? L('Hangi hesaba?', 'Into which account?') : L('Ödeme', 'Paid with')}</Text>
                      <PayChips
                        cards={payCards}
                        all={data.cards}
                        value={pay}
                        lang={lang}
                        first={modal === 'expense' ? favPay : undefined}
                        onPick={(id) => {
                          setPay(id);
                          setPayTouched(true);
                          setInst(1);
                        }}
                      />
                      {modal === 'expense' && payCard?.kind === 'credit' && cardStat(data, payCard).carryLeft > 0.005 && date <= cardStat(data, payCard).lastCut ? (
                        <Text style={s.note}>{L('ℹ️ Bu kartın ekstre borcunu girdin; bu harcama ekstreye ayrıca eklenmedi.', 'ℹ️ You entered this card\'s statement balance; this purchase is not added to it again.')}</Text>
                      ) : null}
                      {modal === 'expense' && payCard?.kind === 'credit' && !edit && !repeat && !loanMode ? (
                        <>
                          <Text style={s.fieldLabel}>{L('Taksit', 'Installments')}</Text>
                          <View style={s.chips}>
                            {[1, 3, 6, 9, 10, 12].map((k) => (
                              <TouchableOpacity
                                key={k}
                                style={[s.chip, inst === k && !instText && s.chipOn]}
                                onPress={() => {
                                  setInst(k);
                                  setInstText('');
                                  if (k > 1) setRepeat(false);
                                }}
                              >
                                <Text style={[s.chipText, inst === k && !instText && s.chipTextOn]}>{k === 1 ? L('Tek çekim', 'Single') : String(k)}</Text>
                              </TouchableOpacity>
                            ))}
                            <TextInput placeholderTextColor="#aab3c5"
                              style={[s.instInput, instText ? { borderColor: '#0B1F4B', borderWidth: 2 } : null]}
                              value={instText}
                              onChangeText={(v) => {
                                const d = v.replace(/[^0-9]/g, '');
                                setInstText(d);
                                const k = Number(d);
                                setInst(Number.isInteger(k) && k >= 1 && k <= 60 ? k : 1);
                              }}
                              keyboardType="number-pad" selectTextOnFocus
                              placeholder={L('Diğer', 'Other')}
                              maxLength={2}
                            />
                          </View>
                          {inst > 1 ? (
                            <Text style={s.note}>
                              {(() => {
                                const n = parseNum(amount, lang);
                                const each = isFinite(n) && n > 0 ? money(n / inst, data.currency) : '…';
                                return L(`${inst} ay boyunca her ay ${each} gider olarak yazılır.`, `${each} will be recorded each month for ${inst} months.`);
                              })()}
                            </Text>
                          ) : null}
                        </>
                      ) : null}
                      {edit?.inst ? (
                        <Text style={s.note}>{L(`Taksit ${edit.inst.i}/${edit.inst.n}`, `Installment ${edit.inst.i}/${edit.inst.n}`)}</Text>
                      ) : null}
                    </>
                  ) : null}

                  {inst > 1 || !canRepeat ? null : (
                  <TouchableOpacity style={[s.repeatRow, repeat && s.repeatRowOn]} onPress={() => { setRepeat(!repeat); setInst(1); }}>
                    <Text style={s.repeatText}>
                      🔁 {editRec ? L('Sonraki aylara da uygula', 'Apply to upcoming months too') : L('Her ay tekrarla', 'Repeat every month')}
                    </Text>
                    <View style={[s.box, repeat && s.boxOn]}>
                      {repeat ? <Text style={s.boxTick}>✓</Text> : null}
                    </View>
                  </TouchableOpacity>
                  )}
                  {editRec && !edit?.virtual ? (
                    <View style={s.recBox}>
                      <Text style={s.recBoxT}>{L('🔁 Bu kayıt her ay tekrarlanıyor. "Sonraki aylara da uygula" işaretlersen değişiklik gelecek ayları da etkiler.', '🔁 This entry repeats monthly. Tick "Apply to upcoming months" to change future months too.')}</Text>
                    </View>
                  ) : null}
                  {REMINDERS && repeat && !editRec ? (
                    <Text style={s.note}>
                      {L('🔔 Her ay o gün saat 09:00\'da hatırlatılır', '🔔 You will be reminded at 09:00 on that day every month')}
                    </Text>
                  ) : null}
                </>
              )}
              {DOCS_ON && !edit?.virtual && !(repeat && !editRec) && !dedicated ? (
                <>
                  <Text style={s.fieldLabel}>{L('Belge: fiş, fatura (isteğe bağlı)', 'Document: receipt, bill (optional)')}</Text>
                  {photo ? (
                    <View style={s.photoRow}>
                      <TouchableOpacity onPress={() => openDoc(photo)}>
                        <DocThumb uri={photo} />
                      </TouchableOpacity>
                      <View style={{ flex: 1, gap: 8 }}>
                        <TouchableOpacity style={s.photoBtn} onPress={() => openDoc(photo)}>
                          <Text style={s.photoBtnText}>{L('Aç', 'Open')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[s.photoBtn, { borderColor: '#c0392b' }]}
                          onPress={() => {
                            if (photo !== (edit?.photo ?? '')) deleteReceipt(photo);
                            setPhoto('');
                          }}
                        >
                          <Text style={[s.photoBtnText, { color: '#c0392b' }]}>{L('Kaldır', 'Remove')}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <View style={[s.row, { marginTop: 8 }]}>
                      <TouchableOpacity style={[s.photoBtn, { flex: 1 }]} onPress={() => addDoc('image')}>
                        <Text style={s.photoBtnText}>{L('🖼 Fotoğraf', '🖼 Photo')}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[s.photoBtn, { flex: 1 }]} onPress={() => addDoc('pdf')}>
                        <Text style={s.photoBtnText}>{L('📄 PDF', '📄 PDF')}</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </>
              ) : null}
              {editRec ? (
                <TouchableOpacity style={s.stopBtn} onPress={() => stopRepeat(editRec.id)}>
                  <Text style={s.stopText}>{L('Tekrarı durdur', 'Stop repeating')}</Text>
                </TouchableOpacity>
              ) : null}
              {canRefund(edit) ? (
                refundAmt === null ? (
                  <TouchableOpacity style={[s.stopBtn, { borderColor: '#2563eb' }]} onPress={() => setRefundAmt(numText(edit!.amount, lang))}>
                    <Text style={[s.stopText, { color: '#2563eb' }]}>↩ {L('İade aldım', 'I got a refund')}</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={[s.recBox, { marginTop: 14 }]}>
                    <Text style={s.recBoxT}>
                      {edit!.inst
                        ? L(`Taksitli alışveriş iadesi: kalan taksitler silinir, bugüne kadar çekilen ${num(data.txs.filter((y) => y.inst?.g === edit!.inst!.g && y.date <= today()).reduce((n, y) => n + y.amount, 0))} eksi olarak geri yazılır.`, 'Installment refund: remaining installments are removed, charged ones come back as a minus entry.')
                        : L('İade bugünün tarihiyle bu kalemde eksi olarak yazılır (gelir sayılmaz). Kartla ödendiyse açık ekstreden, hesaptan ödendiyse bakiyeye döner.', 'The refund is written today as a minus in this category (not income).')}
                    </Text>
                    {!edit!.inst ? (
                      <TextInput style={s.input} value={refundAmt} onChangeText={setRefundAmt} keyboardType="decimal-pad" selectTextOnFocus />
                    ) : null}
                    <View style={[s.row, { marginTop: 10 }]}>
                      <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => setRefundAmt(null)}>
                        <Text style={[s.btnText, { color: '#0B1F4B' }]}>{t('form.cancel')}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[s.btn, { backgroundColor: '#2563eb' }]} onPress={() => saveRefund(edit!)}>
                        <Text style={[s.btnText, { color: 'white' }]}>{L('İadeyi kaydet', 'Save refund')}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )
              ) : null}
              {edit && !edit.virtual && !editRec ? (
                <TouchableOpacity
                  style={s.stopBtn}
                  onPress={() => {
                    const it = edit;
                    close();
                    askRemove(it);
                  }}
                >
                  <Text style={s.stopText}>{L('Sil', 'Delete')}</Text>
                </TouchableOpacity>
              ) : null}
            </ScrollView>
            {/* Kaydet / Vazgeç altta sabit: uzun formda kaydırmadan ulaşılır */}
            <View style={s.footer}>
              {err ? <Text style={[s.err, { marginTop: 0, marginBottom: 8 }]}>{err}</Text> : null}
              <View style={s.row}>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={discard}>
                  <Text style={[s.btnText, { color: '#0B1F4B' }]}>{t('form.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#FFD60A' }]} onPress={save}>
                  <Text style={[s.btnText, { color: '#0B1F4B' }]}>{t('form.save')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={listCat !== null} transparent animationType="slide" onRequestClose={() => setListCat(null)}>
        <View style={s.backdrop}>
          <View style={[s.sheet, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
            <Text style={s.sheetTitle}>{listCat ? catLabel(listCat, lang) : ''}</Text>
            <ScrollView>
              {listCat
                ? catSubs(listCat).map((x) => (
                    <TouchableOpacity
                      key={x.id}
                      style={[s.listRow, isPending(x) && s.planned]}
                      onPress={() => {
                        setListCat(null);
                        openEdit(x);
                      }}
                    >
                      <Text style={s.listDate}>
                        {x.virtual ? '🔁 ' : ''}
                        {x.date.split('-').reverse().join('.')}
                      </Text>
                      <Text style={s.listTag} numberOfLines={1}>
                        {isPending(x) ? L('planlandı · ', 'planned · ') : ''}
                        {x.cutOn && x.cutOn > tdy ? '💳 ' : ''}
                        {x.tag || (x.cat !== listCat ? catLabel(x.cat, lang) : '')}
                        {x.photo ? ' 📎' : ''}
                      </Text>
                      <Text style={s.listAmt}>{money(x.amount, data.currency)}</Text>
                      <TouchableOpacity onPress={() => remove(x)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Text style={s.cX}>×</Text>
                      </TouchableOpacity>
                    </TouchableOpacity>
                  ))
                : null}
            </ScrollView>
            <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6', marginTop: 16, flexGrow: 0, flexShrink: 0, flexBasis: 'auto' }]} onPress={() => setListCat(null)}>
              <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Kapat', 'Close')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={showAnalysis} animationType="slide" onRequestClose={() => setShowAnalysis(false)}>
        {showAnalysis ? <AnalysisView start={target} onClose={() => setShowAnalysis(false)} /> : null}
      </Modal>

      <Modal visible={viewPhoto !== ''} transparent animationType="fade" onRequestClose={() => setViewPhoto('')}>
        <TouchableOpacity style={s.viewer} activeOpacity={1} onPress={() => setViewPhoto('')}>
          {viewPhoto ? <Image source={{ uri: viewPhoto }} style={s.viewerImg} resizeMode="contain" /> : null}
          <Text style={s.viewerClose}>{L('Kapatmak için dokun', 'Tap to close')}</Text>
        </TouchableOpacity>
      </Modal>

      <Onboarding />
      <MonthSummaryModal ym={sumYm ?? autoSum} onClose={() => (sumYm ? setSumYm(null) : closeAutoSum())} />
      {/* Sesli giriş: ekranın altında ortada, alt menünün hemen üstünde */}
      <VoiceButton lang={lang} cards={data.cards} onResult={openVoice} startKey={voiceKey} />
    </SafeAreaView>
  );
}

const PAID_GREY = '#8a93a8'; // ödenmiş gider tutarı
const s = StyleSheet.create({
  sumBtn: { backgroundColor: '#6c4fd8', borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 12, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  sumBtnT: { color: 'white', fontWeight: '800', fontSize: 16 },
  sumBtnS: { color: '#e4ddff', fontWeight: '600', fontSize: 12, marginTop: 2 },
  formX: { fontSize: 28, lineHeight: 28, color: '#7a859f', fontWeight: '600', paddingLeft: 12 },
  screen: { flex: 1, backgroundColor: '#f4f6fb' },
  h1: { fontSize: 28, fontWeight: '700', color: '#0B1F4B', marginBottom: 12 },
  mainChip: { paddingVertical: 10, paddingHorizontal: 16 },
  analysisBtn: { marginLeft: 'auto', paddingVertical: 9, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#6c4fd8' },
  analysisText: { color: 'white', fontWeight: '700', fontSize: 14 },
  card: { backgroundColor: '#0B1F4B', borderRadius: 16, padding: 18 },
  label: { color: '#aab6d6', fontSize: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  big: { color: 'white', fontSize: 30, fontWeight: '700', marginVertical: 4 },
  sub: { color: '#FFD60A', fontSize: 13 },
  row: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  mid: { color: 'white', fontSize: 15, fontWeight: '700' },
  small: { color: '#aab6d6', fontSize: 11, marginTop: 6 },
  smallAmt: { color: '#dfe5f5', fontSize: 13, fontWeight: '600' },
  addBtn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  addText: { color: 'white', fontWeight: '700', fontSize: 16 },
  budgetLeft: { color: '#FFD60A', fontSize: 12, marginTop: 2 },
  planNote: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, backgroundColor: '#f7f4ff' },
  planNoteText: { flex: 1, fontSize: 11, color: '#4a3d8f' },
  redoBtn: { marginTop: 6, alignSelf: 'flex-start', paddingVertical: 5, paddingHorizontal: 10, borderRadius: 8, backgroundColor: '#6c4fd8' },
  redoText: { color: '#6c4fd8', fontWeight: '800', fontSize: 15 },
  instInput: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 18, paddingVertical: 6, paddingHorizontal: 12, width: 70, fontSize: 14, textAlign: 'center' },
  loanBox: { marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: '#f4f6fb' },
  loanHint: { fontSize: 12, color: '#5b6785' },
  subsCount: { fontSize: 12, fontWeight: '500', color: '#7a859f' },
  subsAdd: { fontSize: 12, fontWeight: '700', color: '#6c4fd8' },
  cashBox: { marginTop: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', borderRadius: 8, paddingVertical: 5, paddingHorizontal: 7 },
  cashBoxT: { color: '#aab6d6', fontSize: 11 },
  cashBoxS: { color: '#7ee2a8', fontSize: 10, marginTop: 1 },
  cashLine: { color: '#aab6d6', fontSize: 11, marginTop: 4, lineHeight: 15 },
  diffOpt: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 12, padding: 12, marginTop: 10 },
  diffOptT: { fontSize: 15, fontWeight: '700', color: '#0B1F4B' },
  small2b: { fontSize: 12, color: '#7a859f', marginTop: 2 },
  payBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.45)' },
  payPop: { backgroundColor: 'white', borderRadius: 18, padding: 18, width: '100%', maxWidth: 420 },
  secHead: { fontSize: 12, fontWeight: '800', color: '#5b6785', marginTop: 4, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.3 },
  cPend: { backgroundColor: '#fffdf3', borderStyle: 'dashed', borderWidth: 1, borderColor: '#e6c84f' },
  cLate: { borderColor: '#c0392b', borderStyle: 'solid', borderWidth: 2, backgroundColor: '#fff5f4' },
  lateTag: { alignSelf: 'flex-start', backgroundColor: '#c0392b', color: 'white', fontSize: 11, fontWeight: '800', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, marginTop: 3, overflow: 'hidden' },
  payBtn: { borderWidth: 1, borderColor: '#0B1F4B', borderRadius: 6, paddingVertical: 1, paddingHorizontal: 7 },
  payBtnT: { color: '#0B1F4B', fontWeight: '800', fontSize: 11 },
  deferBtn: { borderRadius: 6, paddingVertical: 1, paddingHorizontal: 6, backgroundColor: '#eef0f6' },
  deferBtnT: { color: '#5b6785', fontWeight: '700', fontSize: 11 },
  paidBtn: { alignSelf: 'flex-start', marginTop: 5, backgroundColor: '#1e8449', borderRadius: 8, paddingVertical: 4, paddingHorizontal: 10 },
  paidBtnT: { color: 'white', fontWeight: '800', fontSize: 12 },
  subsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  subsName: { flex: 1, fontSize: 12, color: '#5b6785' },
  subsAmt: { fontSize: 12, fontWeight: '700', color: '#0B1F4B' },
  detail: { fontSize: 11, color: '#6c4fd8', fontWeight: '700', backgroundColor: '#f3efff', borderRadius: 8, paddingVertical: 2, paddingHorizontal: 7, overflow: 'hidden' },
  seeAll: { fontSize: 11, color: '#6c4fd8', fontWeight: '700', marginTop: 2 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#eef0f6' },
  listDate: { fontSize: 13, color: '#7a859f', width: 84 },
  listTag: { flex: 1, fontSize: 14, color: '#0B1F4B' },
  listAmt: { fontSize: 14, fontWeight: '700', color: '#c0392b' },
  sugBtn: { marginBottom: 8, padding: 8, borderRadius: 10, alignItems: 'center', borderWidth: 1.5, borderColor: '#6c4fd8', borderStyle: 'dashed', backgroundColor: '#f3efff' },
  sugBtnOn: { backgroundColor: '#6c4fd8', borderStyle: 'solid' },
  sugText: { color: '#6c4fd8', fontWeight: '700', fontSize: 14 },
  cols: { flexDirection: 'row', gap: 8, marginTop: 14, alignItems: 'flex-start' },
  col: { flex: 1 },
  colHead: { fontSize: 15, fontWeight: '700', color: '#0B1F4B' },
  colTotal: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  empty: { color: '#7a859f', marginTop: 4, fontSize: 12 },
  bandUnder: { marginTop: 8, backgroundColor: 'white', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: '#e1e6f2', gap: 4 },
  bandUnderT: { fontSize: 12, color: '#5b6785' },
  cardLine: { marginTop: 10, backgroundColor: 'white', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: '#e1e6f2' },
  cardLineText: { fontSize: 13, color: '#0B1F4B' },
  depBanner: { backgroundColor: '#fff8db', borderWidth: 1, borderColor: '#f1c40f', borderRadius: 10, padding: 10, marginBottom: 10 },
  depBannerText: { color: '#0B1F4B', fontWeight: '700', fontSize: 13 },
  cItem: { backgroundColor: 'white', borderRadius: 8, paddingVertical: 5, paddingHorizontal: 8, marginBottom: 5, borderLeftWidth: 5, borderLeftColor: '#95a5a6' },
  cBig: { backgroundColor: '#fff1e0' },
  cHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cX: { fontSize: 16, color: '#999', paddingLeft: 4 },
  penBtn: { borderRadius: 6, paddingVertical: 1, paddingHorizontal: 7, backgroundColor: '#fff6cc' },
  penT: { fontSize: 13, color: '#0B1F4B', fontWeight: '800' },
  editMark: { fontSize: 12, color: '#9aa5c0', paddingLeft: 6 }, // dokununca düzenleme açıldığını gösterir
  cTitle: { fontSize: 13, fontWeight: '700', color: '#0B1F4B' },
  pill: { borderRadius: 10, paddingVertical: 1, paddingHorizontal: 6, maxWidth: '50%', flexShrink: 1 },
  pillText: { fontSize: 11, fontWeight: '600' },
  cAmt: { fontSize: 13, fontWeight: '800', flexShrink: 0 },
  cLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  cDate: { fontSize: 11, color: '#7a859f', flexShrink: 0 },
  cTag: { fontSize: 12, fontWeight: '600' },
  split: { flexDirection: 'row', marginTop: 4 },
  splitL: { flex: 1, paddingRight: 6, borderRightWidth: 1, borderRightColor: '#eef0f6' },
  splitR: { flex: 1.25, paddingLeft: 6 },
  splitLbl: { fontSize: 10, color: '#7a859f', fontWeight: '600', textTransform: 'uppercase' },
  splitNum: { fontSize: 14, fontWeight: '700', color: '#0B1F4B' },
  subNone: { fontSize: 12, color: '#7a859f' },
  subRow: { paddingVertical: 2 },
  subLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  subDate: { fontSize: 11, color: '#7a859f' },
  subAmt: { flex: 1, textAlign: 'right', fontSize: 12, fontWeight: '700', color: '#c0392b' },
  subX: { fontSize: 13, color: '#bbb' },
  subTag: { fontSize: 10, color: '#5b6785' },
  subTotal: { fontSize: 10, color: '#7a859f', marginTop: 2 },
  cMeta: { fontSize: 11, color: '#7a859f', flex: 1 },
  grpMeta: { fontSize: 12, color: '#6c4fd8', fontWeight: '700', marginTop: 2 },
  cWarn: { fontSize: 12, fontWeight: '700', color: '#d35400', marginTop: 4 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: 'white', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 24, maxHeight: '88%', ...webNarrow },
  footer: { borderTopWidth: 1, borderTopColor: '#eef0f6', paddingTop: 12, marginTop: 8 },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#0B1F4B', marginBottom: 6 },
  amountBox: { flexDirection: 'row', alignItems: 'center', borderWidth: 2, borderColor: '#0b1f4d', borderRadius: 12, paddingHorizontal: 14, marginTop: 6, backgroundColor: '#fff' },
  amountSym: { fontSize: 24, fontWeight: '700', color: '#0b1f4d', marginRight: 6 },
  amountInput: { flex: 1, minWidth: 0, width: '100%', fontSize: 26, fontWeight: '700', color: '#0b1f4d', paddingVertical: 10, outlineStyle: 'none' } as any,
  input: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, padding: 12, marginTop: 10, fontSize: 16 },
  fieldLabel: { fontSize: 13, color: '#7a859f', marginTop: 16 },
  note: { fontSize: 13, color: '#0B1F4B', marginTop: 8 },
  err: { fontSize: 14, color: '#c0392b', marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipText: { color: '#0B1F4B', fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: 'white' },
  repeatRowOn: { backgroundColor: '#eef2ff', borderRadius: 10, padding: 8, marginHorizontal: -8 },
  recBox: { backgroundColor: '#eef2ff', borderWidth: 1, borderColor: '#6c4fd8', borderRadius: 10, padding: 10, marginTop: 10 },
  recBoxT: { color: '#3b2a8f', fontSize: 13, fontWeight: '700' },
  recTag: { flexShrink: 0, fontSize: 10, fontWeight: '800', color: '#6c4fd8', backgroundColor: '#efeaff', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden' },
  monthNote: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, backgroundColor: '#fff8db', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10 },
  monthNoteT: { flex: 1, fontSize: 13, color: '#7a5b00', fontWeight: '600' },
  monthNoteL: { fontSize: 13, color: '#0B1F4B', fontWeight: '800', textDecorationLine: 'underline' },
  planned: { opacity: 0.45 },
  toast: { position: 'absolute', left: 16, right: 16, bottom: 16, backgroundColor: '#0B1F4B', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, elevation: 4 },
  toastT: { color: 'white', fontWeight: '700', fontSize: 14 },
  flashRow: { backgroundColor: '#fff3b0', borderRadius: 4 },
  repeatRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  repeatText: { fontSize: 16, color: '#0B1F4B', fontWeight: '600' },
  box: { width: 30, height: 30, borderRadius: 8, borderWidth: 2, borderColor: '#0B1F4B', alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: '#0B1F4B' },
  boxTick: { color: 'white', fontSize: 18, fontWeight: '700' },
  stopBtn: { marginTop: 14, padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: '#c0392b', alignItems: 'center' },
  stopText: { color: '#c0392b', fontWeight: '700', fontSize: 15 },
  photoRow: { flexDirection: 'row', gap: 12, marginTop: 8, alignItems: 'center' },
  thumb: { width: 90, height: 120, borderRadius: 8, backgroundColor: '#e8ecf6' },
  photoBtn: { padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: '#0B1F4B', alignItems: 'center' },
  photoBtnText: { color: '#0B1F4B', fontWeight: '700', fontSize: 15 },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  viewerImg: { width: '100%', height: '85%' },
  viewerClose: { color: 'white', marginTop: 12, fontSize: 14 },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { fontWeight: '700', fontSize: 16 },
});