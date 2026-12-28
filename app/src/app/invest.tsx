import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, StyleSheet, KeyboardAvoidingView, Platform, RefreshControl, Linking } from 'react-native';
import { webNarrow } from '../web';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useStore, money, today, showDate, parseNum, numText } from '../store';
import type { Asset, AssetKind, Tx } from '../store';
import { confirmAction } from '../confirm';
import PayChips from '../PayChips';
import { DateField } from '../DateField';
import { KINDS, CRYPTO, assetName, choices, isLive, isMoney } from '../assets';
import { autoExtras, cachedPrices, convert, goldSpot, refreshPrices, searchCoins, unitPrice, usdRateOn } from '../prices';
import type { Prices } from '../prices';
import { catLabel } from '../categories';
import { cardStat, loanGroups, gunPosition, cashOnHand } from '../cards';
import { debtValue, isGoldUnit } from '../debts';

const GREEN = '#2e9e5b';
const RED = '#c0392b';
const TERMS = [32, 92, 181, 365];

function addDays(iso: string, n: number) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function daysBetween(a: string, b: string) {
  return Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);
}
// Mevduat: bir vadede gelecek tahmini net faiz
function depositEstimate(a: Pick<Asset, 'qty' | 'rate' | 'term'>) {
  if (!a.rate) return 0;
  return Math.round((a.qty * a.rate * (a.term ?? 32)) / 365) / 100;
}

export default function Invest() {
  const insets = useSafeAreaInsets();
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith('tr') ? 'tr' : 'en';
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { data, loaded, updateAsset, addAssetWithTx, removeAssetAndTx, sellAsset, removeSold, depositPaid, saveFixedAsset, removeFixedAsset } = useStore();
  const { assets, currency } = data;

  const [prices, setPrices] = useState<Prices>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef<Prices | null>(null);
  const running = useRef<Promise<void>>(Promise.resolve());

  const refresh = useCallback(() => {
    running.current = running.current.then(async () => {
      const old = latest.current ?? (await cachedPrices());
      setPrices(old);
      const r = await refreshPrices(old, assets, currency, data.debts.some((x) => isGoldUnit(x.unit)));
      latest.current = r.prices;
      setPrices(r.prices);
      setFailed(r.failed);
    });
    return running.current;
  }, [assets, currency]);

  useFocusEffect(
    useCallback(() => {
      if (loaded) refresh();
    }, [loaded, refresh])
  );

  // Alış günü kuru olmayan varlıklar için geçmiş kur bir kez çekilir (dolar bazında getiri)
  const tried = useRef(new Set<string>());
  useEffect(() => {
    if (!loaded) return;
    for (const a of assets) {
      if (a.usdRate !== undefined || tried.current.has(a.id)) continue;
      tried.current.add(a.id);
      usdRateOn(a.date, a.cur).then((r) => {
        if (r) updateAsset(a.id, { usdRate: r });
      });
    }
  }, [loaded, assets]);

  // ---------- Ekle / düzenle formu ----------
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Asset | null>(null);
  const [kind, setKind] = useState<AssetKind>('gold');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const [buy, setBuy] = useState('');
  const [manual, setManual] = useState('');
  const [buyCur, setBuyCur] = useState('');
  const [date, setDate] = useState(today());
  const [prem, setPrem] = useState(''); // altın: kuyumcu farkı %
  const [rate, setRate] = useState(''); // mevduat: yıllık net faiz %
  const [term, setTerm] = useState(32);
  const [termOther, setTermOther] = useState(''); // mevduat: listede olmayan vade (gün)
  const [next, setNext] = useState('');
  const [toBudget, setToBudget] = useState(false);
  const [payFrom, setPayFrom] = useState(''); // gider olarak yazılırsa hangi hesaptan / karttan ödendi ('' nakit)
  const [buyTotal, setBuyTotal] = useState(false); // alış: 1 adet fiyatı mı, toplam ödenen mi
  const [coinQ, setCoinQ] = useState('');
  const [coinRes, setCoinRes] = useState<{ id: string; name: string; symbol: string }[]>([]);
  // Formda seçilen altın / döviz / coinin güncel fiyatı yoksa hemen çek (alış fiyatı boş bırakılınca lazım)
  useEffect(() => {
    if (!open || !isLive(kind) || !code) return;
    const fake = { id: '_', by: '', kind, code, name: '', qty: 1, buy: 1, cur: currency, date: today() } as Asset;
    if (unitPrice(fake, currency, prices).price !== undefined) return;
    refreshPrices(latest.current ?? prices, [...assets, fake], currency).then((r) => {
      latest.current = r.prices;
      setPrices(r.prices);
    });
  }, [open, kind, code]);
  // Listede olmayan coin: CoinGecko'da ara (yazmayı bırakınca)
  useEffect(() => {
    if (coinQ.trim().length < 2) return setCoinRes([]);
    const t = setTimeout(() => searchCoins(coinQ.trim()).then(setCoinRes), 400);
    return () => clearTimeout(t);
  }, [coinQ]);
  const [err, setErr] = useState('');
  useEffect(() => setErr(''), [kind, code, name, qty, buy, manual, date, buyCur, prem, rate]);

  const moneyKind = isMoney(kind);
  // Döviz alırken aynı para olamaz: USD uygulamasında dolar varsayılan olarak TL ile alınmış sayılır
  const sameAsAsset = (c: string) => kind === 'fx' && code === c;
  const formCur = buyCur || (edit ? edit.cur : sameAsAsset(currency) ? (currency === 'TRY' ? 'USD' : 'TRY') : currency);
  const curChoices = Array.from(new Set([currency, 'TRY', 'USD', 'EUR'])).filter((c) => !sameAsAsset(c));
  const qtyN = parseNum(qty, lang);
  const buyRaw = moneyKind ? 1 : parseNum(buy, lang);
  const buyGiven = moneyKind || (buy.trim() !== '' && buyRaw > 0);
  // Alış fiyatı boşsa (eski birikim) bugünkü fiyat maliyet sayılır
  const nowUnit = !moneyKind ? (manual.trim() ? parseNum(manual, lang) : unitPrice({ kind, code, name, qty: 1, buy: 1, cur: formCur, date, id: '', by: '' } as Asset, formCur, prices).price) : 1;
  const buyN = moneyKind ? 1 : buyGiven ? (buyTotal && parseNum(qty, lang) > 0 ? buyRaw / parseNum(qty, lang) : buyRaw) : nowUnit ?? NaN;
  // Alış bu ay ya da geçen aydaysa gidere yazmak doğal; daha eskiyse eski birikimdir
  const recentBuy = date.slice(0, 7) >= addDays(today(), -40).slice(0, 7);

  // Yakın tarihli altın alışında kuyumcu farkı otomatik
  const spot = kind === 'gold' ? goldSpot(code, formCur, prices) : undefined;
  const recent = Math.abs(daysBetween(date, today())) <= 3;
  const autoPrem = !edit && kind === 'gold' && recent && spot && buyN > 0 ? buyN / spot - 1 : undefined;

  function show(a: Asset | null) {
    setEdit(a);
    setKind(a?.kind ?? 'gold');
    setCode(a?.code ?? 'gram');
    setName(a?.name ?? '');
    setQty(a ? numText(a.qty, lang) : '');
    setBuy(a && !isMoney(a.kind) && !a.costUnknown ? numText(a.buy, lang) : '');
    setManual(a?.manual !== undefined ? numText(a.manual, lang) : '');
    setDate(a?.date ?? today());
    setBuyCur('');
    setPrem(a?.prem !== undefined ? numText(Math.round(a.prem * 1000) / 10, lang) : '');
    setRate(a?.rate !== undefined ? numText(a.rate, lang) : '');
    setTerm(a?.term ?? 32);
    setTermOther(a?.term && !TERMS.includes(a.term) ? String(a.term) : '');
    setNext(a?.next ?? '');
    setToBudget(false);
    setPayFrom(data.cards.find((c) => c.kind === 'debit')?.id ?? '');
    setBuyTotal(!a); // yeni kayıtta varsayılan: toplam ödenen (Gider formundaki gibi)
    setCoinQ('');
    setCoinRes([]);
    setErr('');
    setOpen(true);
  }
  function pickKind(k: AssetKind) {
    setKind(k);
    setCode(choices(k)[0]?.code ?? '');
  }

  function save() {
    const man = manual.trim() ? parseNum(manual, lang) : undefined;
    if (!isLive(kind) && !moneyKind && !name.trim()) return setErr(L('Varlığın adını yaz', 'Enter a name'));
    if (!(qtyN > 0) || !isFinite(qtyN)) return setErr(moneyKind ? L('Geçerli bir tutar yaz', 'Enter a valid amount') : L('Geçerli bir miktar yaz', 'Enter a valid quantity'));
    if (!(buyN > 0) || !isFinite(buyN)) return setErr(buyGiven ? L('Geçerli bir alış fiyatı yaz', 'Enter a valid buy price') : L('Güncel fiyat bulunamadı; alış fiyatını ya da güncel fiyatı yaz', 'No current price; enter the buy or current price'));
    if (sameAsAsset(formCur)) return setErr(L('Hangi parayla aldığını seç', 'Pick the currency you paid with'));
    if (man !== undefined && (!(man > 0) || !isFinite(man))) return setErr(L('Güncel fiyat geçersiz', 'Current price is not valid'));
    const premN = prem.trim() ? parseNum(prem, lang) : undefined;
    if (premN !== undefined && !(premN > -20 && premN < 100)) return setErr(L('Kuyumcu farkını yüzde olarak yaz (ör. 6)', 'Enter the dealer premium as a percent'));
    const rateN = rate.trim() ? parseNum(rate, lang) : undefined;
    if (rateN !== undefined && !(rateN >= 0 && rateN < 200)) return setErr(L('Faiz oranını yüzde olarak yaz (ör. 40)', 'Enter the rate as a percent'));

    const base = { kind, code: moneyKind ? formCur : code, name: isLive(kind) && choices(kind).some((c) => c.code === code) ? '' : name.trim(), qty: qtyN, buy: buyN, cur: formCur, date, manual: moneyKind ? undefined : man, ...(!buyGiven ? { costUnknown: true } : edit ? { costUnknown: undefined } : {}) };
    const dep = kind === 'deposit' ? { rate: rateN, term, next: next || addDays(date, term) } : {};
    if (edit) {
      const moved = edit.date !== date || edit.cur !== formCur;
      updateAsset(edit.id, { ...base, ...dep, ...(kind === 'gold' ? { prem: premN !== undefined ? premN / 100 : undefined } : {}), ...(moved ? { usdRate: undefined } : {}) });
      if (moved) tried.current.delete(edit.id);
      setOpen(false);
      return;
    }
    const extras = autoExtras(base, currency, prices, assets);
    const a = { ...base, ...dep, ...extras, ...(premN !== undefined ? { prem: premN / 100 } : {}) };
    let tx: Omit<Tx, 'id' | 'by' | 'assetId'> | null = null;
    if (toBudget && buyGiven) {
      const amt = convert(qtyN * buyN, formCur, currency, prices);
      if (amt === undefined) return setErr(L('Kur alınamadı, gidere yazılamıyor. İnterneti kontrol et ya da "gider olarak yaz"ı kapat.', 'Exchange rate unavailable; turn off "add as expense" or retry.'));
      tx = { type: 'expense', title: catLabel('save', lang), cat: 'save', tag: assetName(base, lang), amount: Math.round(amt * 100) / 100, date, ...(payFrom && data.cards.some((c) => c.id === payFrom) ? { pay: payFrom } : {}) };
    }
    addAssetWithTx(a, tx);
    setOpen(false);
  }

  function remove(a: Asset) {
    const linked = !!a.txId && data.txs.some((x) => x.id === a.txId);
    confirmAction({
      title: L('Varlık silinsin mi?', 'Delete this asset?'),
      message: linked
        ? L(`${assetName(a, lang)}\n\nAna ekrandaki bağlı Yatırım gideri de silinsin mi? İptal dersen sadece varlık silinir.`, `${assetName(a, lang)}\n\nDelete the linked expense too? Cancel deletes only the asset.`)
        : assetName(a, lang),
      yes: linked ? L('İkisini de sil', 'Delete both') : L('Sil', 'Delete'),
      no: L('Vazgeç', 'Cancel'),
      ...(linked
        ? {
            onNo: {
              text: L('Sadece varlığı sil', 'Only the asset'),
              run: () => {
                removeAssetAndTx(a.id);
                setOpen(false);
              },
            },
          }
        : {}),
      onYes: () => {
        removeAssetAndTx(a.id, linked ? a.txId : undefined);
        setOpen(false);
      },
    });
  }

  // ---------- Satış ----------
  const [selling, setSelling] = useState<Asset | null>(null);
  const [sQty, setSQty] = useState('');
  const [sPrice, setSPrice] = useState('');
  const [sCur, setSCur] = useState('');
  const [sDate, setSDate] = useState(today());
  const [sIncome, setSIncome] = useState(true);
  const [sErr, setSErr] = useState('');
  function startSell(a: Asset) {
    setOpen(false);
    setSelling(a);
    setSQty(numText(a.qty, lang));
    const { price } = unitPrice(a, a.cur, prices);
    setSPrice(!isMoney(a.kind) && price ? numText(Math.round(price * 100) / 100, lang) : '');
    setSCur(a.cur);
    setSDate(today());
    setSIncome(true);
    setSErr('');
  }
  const sm = selling ? isMoney(selling.kind) : false;
  const sQtyN = parseNum(sQty, lang);
  const sPriceN = sm ? 1 : parseNum(sPrice, lang);
  function doSell() {
    if (!selling) return;
    if (!(sQtyN > 0) || sQtyN > selling.qty + 1e-9) return setSErr(L(`Miktar 0 ile ${numText(selling.qty, lang)} arasında olmalı`, `Quantity must be between 0 and ${selling.qty}`));
    if (!(sPriceN > 0) || !isFinite(sPriceN)) return setSErr(L('Satış fiyatını yaz', 'Enter the sell price'));
    if (selling.kind === 'fx' && sCur === selling.code) return setSErr(L('Hangi paraya sattığını seç', 'Pick the currency you sold for'));
    let income: Omit<Tx, 'id' | 'by'> | null = null;
    if (sIncome) {
      const amt = convert(sQtyN * sPriceN, sCur, currency, prices);
      if (amt === undefined) return setSErr(L('Kur alınamadı; "gelire yaz"ı kapat ya da sonra dene.', 'Exchange rate unavailable; turn off "add as income" or retry.'));
      income = {
        type: 'income',
        title: catLabel('invest_sale', lang),
        cat: 'invest_sale',
        tag: `${assetName(selling, lang)} ${sm ? L('çekildi', 'withdrawn') : L('satışı', 'sale')}`,
        amount: Math.round(amt * 100) / 100,
        date: sDate,
      };
    }
    sellAsset(selling.id, Math.min(sQtyN, selling.qty), { sellPrice: sPriceN, sellCur: sCur, sellDate: sDate }, income);
    setSelling(null);
  }

  // ---------- Mevduat faizi geldi mi? ----------
  const [depAmt, setDepAmt] = useState<Record<string, string>>({});
  const due = assets.filter((a) => a.kind === 'deposit' && a.next && a.next <= today());
  const [depErr, setDepErr] = useState('');
  function depositAnswer(a: Asset, mode: 'income' | 'principal' | 'skip') {
    setDepErr('');
    const amt = parseNum(depAmt[a.id] ?? numText(depositEstimate(a), lang), lang);
    if (mode !== 'skip' && !(amt > 0)) return setDepErr(L('Gelen faiz tutarını yaz', 'Enter the interest received'));
    let income: Omit<Tx, 'id' | 'by'> | null = null;
    if (mode === 'income') {
      const v = convert(amt, a.cur, currency, prices);
      if (v === undefined) return setDepErr(L('Kur alınamadı, sonra dene', 'Exchange rate unavailable, retry later'));
      income = { type: 'income', title: catLabel('invest_in', lang), cat: 'invest_in', tag: `${assetName(a, lang)} ${L('faizi', 'interest')}`, amount: Math.round(v * 100) / 100, date: today() };
    }
    depositPaid(a.id, mode === 'skip' ? 0 : amt, mode, income);
  }

  // ---------- Hesaplar ----------
  const rows = assets.map((a) => {
    const { price, at } = unitPrice(a, currency, prices);
    const cost = convert(a.buy * a.qty, a.cur, currency, prices);
    const value = price === undefined ? undefined : price * a.qty;
    // Dolar bazında: maliyet alış günü kuruyla, değer bugünkü kurla dolara çevrilir
    const costUsd = a.usdRate ? (a.buy * a.qty) / a.usdRate : undefined;
    const valueUsd = value === undefined ? undefined : convert(value, currency, 'USD', prices);
    return { a, price, at, cost, value, costUsd, valueUsd };
  });
  const known = rows.filter((r) => r.value !== undefined && r.cost !== undefined);
  const total = known.reduce((n, r) => n + (r.value ?? 0), 0);
  const cost = known.reduce((n, r) => n + (r.cost ?? 0), 0);
  const missing = rows.length - known.length;
  const usdRows = rows.filter((r) => r.costUsd !== undefined && r.valueUsd !== undefined);
  const usdCost = usdRows.reduce((n, r) => n + (r.costUsd ?? 0), 0);
  const usdValue = usdRows.reduce((n, r) => n + (r.valueUsd ?? 0), 0);

  // Dağılım: türlere göre güncel değer payı
  const byKind = KINDS.map((k) => ({ k, v: known.filter((r) => r.a.kind === k.key).reduce((n, r) => n + (r.value ?? 0), 0) })).filter((x) => x.v > 0);
  const tlLinked = known.filter((r) => isMoney(r.a.kind) && r.a.cur === 'TRY').reduce((n, r) => n + (r.value ?? 0), 0);

  // Net durum: varlıklar − (kalan kredi/finansman taksitleri + kredi kartı borcu). Kartla ödenen nakit avans kart borcunda sayılır.
  const t0 = today();
  const creditIds = new Set(data.cards.filter((c) => c.kind === 'credit').map((c) => c.id));
  // Gün: sıradan önce alacak (varlığa), sonra borç. Gecikmedeki taksitler de borca eklenir.
  let loanDebt = 0;
  let gunCredit = 0;
  for (const g of loanGroups(data, t0)) {
    if (g.cat === 'gun') {
      const pos = gunPosition(g, t0);
      if (pos > 0) gunCredit += pos;
      else loanDebt += -pos;
      continue;
    }
    if (!(g.pay && creditIds.has(g.pay))) loanDebt += g.rest;
    loanDebt += g.lateExtra * g.monthly;
  }
  const cardDebt = data.cards.filter((c) => c.kind === 'credit').reduce((n, c) => n + Math.max(0, cardStat(data, c).used), 0);
  // Kişiler arası: alacak varlığa, borç borca (altın güncel fiyatla)
  const personOwe = data.debts.filter((x) => x.dir === 'owe').reduce((n, x) => n + (debtValue(x, currency, prices) ?? 0), 0);
  const personOwed = data.debts.filter((x) => x.dir === 'owed').reduce((n, x) => n + (debtValue(x, currency, prices) ?? 0), 0);
  const debt = loanDebt + cardDebt + personOwe;
  // Banka hesaplarındaki para da varlıktır (banka kartı bakiyeleri)
  const bankCash = data.cards.filter((c) => c.kind === 'debit').reduce((n, c) => n + cardStat(data, c).balance, 0); // eksi bakiye (ek hesap) varlığı azaltır
  const inHand = cashOnHand(data); // Para çek ile çekilip harcanmamış nakit
  const assetsAll = total + gunCredit + bankCash + inHand + personOwed;
  const fixedSum = data.fixedAssets.reduce((n, x) => n + x.value, 0); // duran varlıklar (ev, araç)

  // Arşiv: kâr/zarar satışın para biriminde
  const soldRows = data.sold.map((x) => {
    const costSell = x.cur === x.sellCur ? x.buy * x.qty : convert(x.buy * x.qty, x.cur, x.sellCur, prices);
    const got = x.sellPrice * x.qty;
    const profit = costSell === undefined ? undefined : got - costSell;
    const profitHome = profit === undefined ? undefined : convert(profit, x.sellCur, currency, prices);
    return { x, costSell, got, profit, profitHome, approx: x.cur !== x.sellCur };
  });
  const realized = soldRows.reduce((n, r) => n + (r.profitHome ?? 0), 0);
  const [showSold, setShowSold] = useState(false);
  const [sortBy, setSortBy] = useState<'value' | 'gain' | 'qty' | 'price'>('value');
  const [openKinds, setOpenKinds] = useState<string[]>([]);
  const [fx, setFx] = useState<null | { id?: string; kind: 'home' | 'car' | 'other'; name: string; value: string; err?: string }>(null);

  function pct(diff: number, base: number) {
    const p = numText(Math.abs(Math.round((diff / base) * 1000) / 10), lang);
    return lang === 'tr' ? `%${p}` : `${p}%`;
  }
  // İşaretli yüzde; sıfıra çok yakınsa işaretsiz %0
  function spct(diff: number, base: number) {
    if (Math.abs(diff / base) < 0.0005) return lang === 'tr' ? '%0' : '0%';
    return (diff < 0 ? '-' : '+') + pct(diff, base);
  }
  function gain(value: number, base: number, cur = currency) {
    const diff = value - base;
    const sign = diff < 0 ? '-' : '+';
    return `${sign}${money(Math.abs(diff), cur)} (${sign}${pct(diff, base)})`;
  }
  function stamp(ms: number) {
    const d = new Date(ms);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  const premText = (p: number) => (lang === 'tr' ? `%${numText(Math.round(p * 1000) / 10, lang)}` : `${Math.round(p * 1000) / 10}%`);

  const used = (k: AssetKind) => assets.some((a) => a.kind === k && a.manual === undefined);
  const sources = [
    used('gold') ? { label: 'Gold: xaus.com', url: 'https://xaus.com' } : null,
    used('crypto') ? { label: 'Powered by CoinGecko', url: 'https://www.coingecko.com' } : null,
    prices.fx ? { label: 'Rates By Exchange Rate API', url: 'https://www.exchangerate-api.com' } : null,
    assets.some((a) => a.usdRate && a.cur !== 'USD') ? { label: 'Exchange rates: Frankfurter (frankfurter.dev)', url: 'https://frankfurter.dev' } : null,
  ].filter((x) => x !== null);

  // Gruplar ve sıralama
  const SORTS = [
    { k: 'value', tr: 'Toplam değer', en: 'Value' },
    { k: 'gain', tr: 'En çok kâr', en: 'Gain' },
    { k: 'qty', tr: 'Adet', en: 'Quantity' },
    { k: 'price', tr: 'Fiyat', en: 'Price' },
  ] as const;
  const sorter = (x: (typeof rows)[number], y: (typeof rows)[number]) => {
    const f = (r: (typeof rows)[number]) =>
      sortBy === 'gain' ? (r.value ?? 0) - (r.cost ?? 0) : sortBy === 'qty' ? r.a.qty : sortBy === 'price' ? r.price ?? 0 : r.value ?? 0;
    return f(y) - f(x);
  };
  const FIX_KINDS = [
    { k: 'home' as const, tr: 'Ev', en: 'Home' },
    { k: 'car' as const, tr: 'Araç', en: 'Car' },
    { k: 'other' as const, tr: 'Diğer', en: 'Other' },
  ];
  const assetRow = ({ a, price, at, cost: c, value, costUsd, valueUsd }: (typeof rows)[number]) => (
          <TouchableOpacity key={a.id} activeOpacity={0.7} onPress={() => show(a)} style={[s.item, { borderLeftColor: KINDS.find((k) => k.key === a.kind)?.color }]}>
            <View style={s.line}>
              <Text style={s.title} numberOfLines={1}>
                {assetName(a, lang)}
              </Text>
              <Text style={s.value}>{value === undefined ? '—' : money(value, currency)}</Text>
              <TouchableOpacity onPress={() => remove(a)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text style={s.quickX}>×</Text>
              </TouchableOpacity>
            </View>
            {isMoney(a.kind) ? (
              <Text style={s.meta}>
                {money(a.qty, a.cur)}
                {a.kind === 'deposit' && a.rate ? L(` · yıllık %${numText(a.rate, lang)} · ${a.term ?? 32} gün`, ` · ${a.rate}%/yr · ${a.term ?? 32} days`) : ''}
                {a.kind === 'deposit' && a.rate ? L(` · faiz ~${money(depositEstimate(a), a.cur)}`, ` · ~${money(depositEstimate(a), a.cur)} interest`) : ''}
                {a.kind === 'deposit' && a.next ? ` · ${showDate(a.next)}` : ''}
              </Text>
            ) : (
              <>
                <View style={s.line}>
                  <Text style={s.meta}>
                    {numText(a.qty, lang)} × {money(a.buy, a.cur)}
                  </Text>
                  {value !== undefined && c !== undefined ? (
                    <Text style={[s.itemGain, { color: value < c ? RED : GREEN }]}>{gain(value, c)}</Text>
                  ) : (
                    <Text style={[s.itemGain, { color: '#d35400' }]}>{isLive(a.kind) ? L('Fiyat bekleniyor', 'Waiting for price') : L('Güncel fiyatı yaz', 'Enter current price')}</Text>
                  )}
                </View>
                <Text style={s.meta}>
                  {a.costUnknown ? L('Alış fiyatı bilinmiyor · ', 'Cost unknown · ') : ''}
                  {a.costUnknown ? L('eklenme: ', 'added: ') : L('Alış: ', 'Bought: ')}
                  {showDate(a.date)}
                  {price !== undefined ? L('  ·  Şimdi: ', '  ·  Now: ') + money(price, currency) : ''}
                  {price !== undefined ? (at ? ` (${stamp(at)})` : L(' (elle)', ' (manual)')) : ''}
                </Text>
                {(costUsd !== undefined && valueUsd !== undefined && currency !== 'USD') || (a.kind === 'gold' && a.prem) ? (
                  <Text style={s.meta}>
                    {costUsd !== undefined && valueUsd !== undefined && currency !== 'USD' ? (
                      <Text style={{ color: valueUsd < costUsd ? RED : GREEN, fontWeight: '600' }}>
                        {L('Dolar bazında ', 'In USD ')}
                        {spct(valueUsd - costUsd, costUsd)}
                      </Text>
                    ) : null}
                    {a.kind === 'gold' && a.prem ? L(`${costUsd !== undefined ? '  ·  ' : ''}kuyumcu farkı ${premText(a.prem)}`, `${costUsd !== undefined ? '  ·  ' : ''}dealer premium ${premText(a.prem)}`) : ''}
                  </Text>
                ) : null}
              </>
            )}
          </TouchableOpacity>
        );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.screen}>
      <ScrollView
        contentContainerStyle={{ padding: 16 }}
        refreshControl={
          <RefreshControl
            refreshing={busy}
            onRefresh={async () => {
              setBusy(true);
              await refresh();
              setBusy(false);
            }}
          />
        }
      >
        <Text style={s.h1}>{L('Yatırımlar', 'Investments')}</Text>

        <View style={s.card}>
          <Text style={s.label}>{L('Güncel değer', 'Current value')}</Text>
          <Text style={s.big}>{money(total, currency)}</Text>
          {cost > 0 ? <Text style={[s.gain, { color: total < cost ? '#ff8a80' : '#7ee2a8' }]}>{gain(total, cost)}</Text> : null}
          <Text style={s.label}>
            {L('Maliyet: ', 'Cost: ')}
            {money(cost, currency)}
            {usdCost > 0 && currency !== 'USD'
              ? L(`  ·  Dolar bazında ${spct(usdValue - usdCost, usdCost)}`, `  ·  In USD ${spct(usdValue - usdCost, usdCost)}`)
              : ''}
          </Text>
          {byKind.length > 0 && total > 0 ? (
            <>
              <View style={s.mix}>
                {byKind.map(({ k, v }) => (
                  <View key={k.key} style={{ flex: v / total, backgroundColor: k.color }} />
                ))}
              </View>
              <Text style={s.mixText}>{byKind.map(({ k, v }) => `${k[lang]} ${pct(v, total)}`).join('  ·  ')}</Text>
              {tlLinked > 0 ? <Text style={s.mixText}>{L(`TL nakit ve mevduat: ${pct(tlLinked, total)}`, `TRY cash & deposits: ${pct(tlLinked, total)}`)}</Text> : null}
            </>
          ) : null}
          {missing > 0 ? (
            <Text style={s.warn}>{L(`${missing} varlığın güncel fiyatı yok, toplama dahil değil`, `${missing} without a current price, not in the total`)}</Text>
          ) : null}
          {debt > 0 || assetsAll > 0 || fixedSum > 0 ? (
            // Finansal durum (bilanço): eldekiler − borçlar, ara toplamlar ayrı satırda
            <View style={[s.net, { flexDirection: 'column', alignItems: 'stretch' }]}>
              <Text style={s.label}>{L('Finansal durum', 'Balance sheet')}</Text>
              {[
                { h: L('Eldekiler', 'What you have'), sum: assetsAll, rows: [
                  [L('Banka hesapları', 'Bank accounts'), bankCash],
                  [L('Nakit', 'Cash'), inHand],
                  [L('Yatırımlar', 'Investments'), total],
                  [L('Alacaklar', 'Owed to you'), personOwed],
                  [L('Günden alacak', 'Paluwagan'), gunCredit],
                ] as [string, number][] },
                ...(fixedSum > 0
                  ? [{ h: L('Duran varlıklar', 'Property'), sum: fixedSum, rows: data.fixedAssets.map((x) => [x.name || (x.kind === 'home' ? L('Ev', 'Home') : x.kind === 'car' ? L('Araç', 'Car') : L('Diğer', 'Other')), x.value]) as [string, number][] }]
                  : []),
                { h: L('Borçlar', 'Debts'), sum: debt, rows: [
                  [L('Kart borcu', 'Card debt'), cardDebt],
                  [L('Krediler ve taksitler', 'Loans'), loanDebt],
                  [L('Kişilere borç', 'Owed to people'), personOwe],
                ] as [string, number][] },
              ].map((g) => (
                <View key={g.h} style={{ marginTop: 8 }}>
                  {g.rows.filter(([, v]) => Math.abs(v) >= 0.5).map(([k, v]) => (
                    <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={s.netSub}>{k}</Text>
                      <Text style={s.netSub}>{money(v, currency)}</Text>
                    </View>
                  ))}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.2)', marginTop: 2, paddingTop: 2 }}>
                    <Text style={[s.netSub, { fontWeight: '800', color: 'white' }]}>{g.h}</Text>
                    <Text style={[s.netSub, { fontWeight: '800', color: 'white' }]}>{money(g.sum, currency)}</Text>
                  </View>
                </View>
              ))}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                <Text style={[s.label, { marginTop: 0 }]}>{L('Net durum', 'Net worth')}{fixedSum > 0 ? L(' (eldekiler − borçlar + duran varlıklar)', ' (assets − debts + property)') : ''}</Text>
                <Text style={[s.netV, assetsAll + fixedSum - debt < 0 && { color: '#ff8a80' }]}>{money(assetsAll + fixedSum - debt, currency)}</Text>
              </View>
            </View>
          ) : null}
        </View>

        <TouchableOpacity style={s.addBtn} onPress={() => show(null)}>
          <Text style={s.addText}>{L('+ Varlık ekle', '+ Add asset')}</Text>
        </TouchableOpacity>

        {failed ? (
          <Text style={s.fail}>
            {L('Bazı fiyatlar alınamadı. Varsa son bilinen fiyat gösteriliyor, yenilemek için aşağı çek.', 'Some prices could not be loaded. Last known prices are shown if available. Pull down to retry.')}
          </Text>
        ) : null}

        {due.map((a) => (
          <View key={'due' + a.id} style={s.due}>
            <Text style={s.dueTitle}>🏦 {L(`${assetName(a, lang)} faizi geldi mi?`, `Did the ${assetName(a, lang)} interest arrive?`)}</Text>
            <Text style={s.meta}>{L(`Tahmini tutar yazıldı; gelen net tutarla düzelt (${a.cur}):`, `Estimate filled in; correct it (${a.cur}):`)}</Text>
            <TextInput style={s.input} value={depAmt[a.id] ?? numText(depositEstimate(a), lang)} onChangeText={(v) => setDepAmt({ ...depAmt, [a.id]: v })} keyboardType="decimal-pad" selectTextOnFocus />
            <View style={[s.chips, { marginTop: 10 }]}>
              <TouchableOpacity style={[s.dueBtn, { backgroundColor: GREEN }]} onPress={() => depositAnswer(a, 'income')}>
                <Text style={s.dueBtnText}>{L('Hesabıma geçti → gelire yaz', 'Paid out → income')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.dueBtn, { backgroundColor: '#0B1F4B' }]} onPress={() => depositAnswer(a, 'principal')}>
                <Text style={s.dueBtnText}>{L('Mevduatta kaldı → anaparaya ekle', 'Kept → add to principal')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.dueBtn, { backgroundColor: '#e8ecf6' }]} onPress={() => depositAnswer(a, 'skip')}>
                <Text style={[s.dueBtnText, { color: '#0B1F4B' }]}>{L('Bu dönem gelmedi', 'Not this time')}</Text>
              </TouchableOpacity>
            </View>
            {depErr ? <Text style={s.err}>{depErr}</Text> : null}
          </View>
        ))}

        {rows.length === 0 ? (
          <Text style={s.empty}>
            {L(
              'Henüz varlık yok. Altın, döviz ve kriptonun fiyatı otomatik gelir; hisse ve fonda elle yazarsın. Ana ekranda Yatırım gideri girince de buraya düşer.',
              'No assets yet. Gold, currency and crypto prices load automatically. Investment expenses on Home also appear here.'
            )}
          </Text>
        ) : null}

        {/* Varlıklar türe göre kapalı gruplar: yanda toplam değer ve kâr/zarar; açılınca seçilen sıralamayla */}
        {rows.length > 1 ? (
          <View style={[s.chips, { marginTop: 4, marginBottom: 4 }]}>
            <Text style={[s.meta, { alignSelf: 'center' }]}>{L('Sırala:', 'Sort:')}</Text>
            {SORTS.map((o) => (
              <TouchableOpacity key={o.k} style={[s.sortChip, sortBy === o.k && s.sortChipOn]} onPress={() => setSortBy(o.k)}>
                <Text style={[s.sortT, sortBy === o.k && { color: 'white' }]}>{o[lang]}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        {KINDS.map((k) => {
          const list = rows.filter((r) => r.a.kind === k.key).sort(sorter);
          if (!list.length) return null;
          const v = list.reduce((n, r) => n + (r.value ?? 0), 0);
          const kc = list.filter((r) => r.value !== undefined && r.cost !== undefined);
          const c0 = kc.reduce((n, r) => n + (r.cost ?? 0), 0);
          const v0 = kc.reduce((n, r) => n + (r.value ?? 0), 0);
          const isOpen = openKinds.includes(k.key) || new Set(rows.map((r) => r.a.kind)).size === 1;
          return (
            <View key={'k-' + k.key}>
              <TouchableOpacity activeOpacity={0.7} onPress={() => setOpenKinds(isOpen ? openKinds.filter((x) => x !== k.key) : [...openKinds, k.key])} style={[s.item, s.groupHead, { borderLeftColor: k.color }]}>
                <View style={s.line}>
                  <Text style={s.title} numberOfLines={1}>
                    {k[lang]} <Text style={s.meta}>({list.length})</Text>
                  </Text>
                  <Text style={s.value}>{money(v, currency)}</Text>
                  <Text style={[s.meta, { marginLeft: 6 }]}>{isOpen ? '▴' : '▾'}</Text>
                </View>
                {c0 > 0 && !isMoney(k.key) ? <Text style={[s.itemGain, { color: v0 < c0 ? RED : GREEN, textAlign: 'right' }]}>{gain(v0, c0)}</Text> : null}
              </TouchableOpacity>
              {isOpen ? list.map(assetRow) : null}
            </View>
          );
        })}

        {/* Duran varlıklar: ev, araç (elle tahmini değer); Net durum'a eklenir */}
        <View style={[s.line, { marginTop: 18 }]}>
          <Text style={[s.archTitle, { flex: 1 }]}>{L('Duran varlıklar (ev, araç)', 'Property (home, car)')}</Text>
          <TouchableOpacity onPress={() => setFx({ kind: 'home', name: '', value: '' })} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={{ color: '#2563eb', fontWeight: '700' }}>{L('+ Ekle', '+ Add')}</Text>
          </TouchableOpacity>
        </View>
        {data.fixedAssets.length === 0 ? (
          <Text style={s.meta}>{L('Ev ya da araç varsa tahmini değerini gir; kredin varken Net durum eksi görünmesin.', 'Add your home or car with an estimated value so net worth is right.')}</Text>
        ) : null}
        {data.fixedAssets.map((x) => (
          <TouchableOpacity key={x.id} style={[s.item, { borderLeftColor: '#6d4c41' }]} onPress={() => setFx({ id: x.id, kind: x.kind, name: x.name, value: numText(x.value, lang) })} activeOpacity={0.7}>
            <View style={s.line}>
              <Text style={s.title} numberOfLines={1}>{x.kind === 'home' ? '🏠' : x.kind === 'car' ? '🚗' : '📦'} {x.name || FIX_KINDS.find((k) => k.k === x.kind)![lang]}</Text>
              <Text style={s.value}>{money(x.value, currency)}</Text>
            </View>
            <Text style={s.meta}>{L(`Tahmini değer · ${showDate(x.date)}`, `Estimated · ${showDate(x.date)}`)}</Text>
          </TouchableOpacity>
        ))}

        {soldRows.length ? (
          <View style={s.archive}>
            <TouchableOpacity style={s.line} onPress={() => setShowSold(!showSold)}>
              <Text style={s.archTitle}>
                {showSold ? '▾ ' : '▸ '}
                {L(`Satılanlar (${soldRows.length})`, `Sold (${soldRows.length})`)}
              </Text>
              <Text style={[s.itemGain, { color: realized < 0 ? RED : GREEN }]}>
                {realized < 0 ? '-' : '+'}
                {money(Math.abs(realized), currency)}
              </Text>
            </TouchableOpacity>
            {showSold
              ? soldRows.map(({ x, costSell, got, profit, approx }) => (
                  <View key={x.id} style={s.soldCard}>
                    <View style={s.line}>
                      <Text style={s.soldName} numberOfLines={1}>
                        {assetName(x, lang)}
                        {!isMoney(x.kind) ? ` · ${numText(x.qty, lang)}` : ''}
                      </Text>
                      <TouchableOpacity
                        onPress={() =>
                          confirmAction({
                            title: L('Arşivden silinsin mi?', 'Remove from archive?'),
                            message: L('Satışı gelire yazdıysan o gelir ana ekranda kalır.', 'Any income entry on Home stays.'),
                            yes: L('Sil', 'Delete'),
                            no: L('Vazgeç', 'Cancel'),
                            onYes: () => removeSold(x.id),
                          })
                        }
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={s.x}>×</Text>
                      </TouchableOpacity>
                    </View>
                    {!isMoney(x.kind) ? (
                      <Text style={s.meta}>
                        {L('Alış', 'Buy')} {showDate(x.date)} · {money(x.buy, x.cur)} → {L('Satış', 'Sell')} {showDate(x.sellDate)} · {money(x.sellPrice, x.sellCur)}
                      </Text>
                    ) : (
                      <Text style={s.meta}>
                        {showDate(x.date)} → {showDate(x.sellDate)}
                      </Text>
                    )}
                    <Text style={s.meta}>
                      {costSell !== undefined ? `${approx ? '≈' : ''}${money(costSell, x.sellCur)} → ${money(got, x.sellCur)}` : money(got, x.sellCur)}
                      {profit !== undefined && costSell ? (
                        <Text style={{ color: profit < 0 ? RED : GREEN, fontWeight: '700' }}>
                          {'  '}
                          {profit < 0 ? '-' : '+'}
                          {money(Math.abs(profit), x.sellCur)} ({profit < 0 ? '-' : '+'}
                          {pct(profit, costSell)})
                        </Text>
                      ) : null}
                      {`  ·  ${Math.max(0, daysBetween(x.date, x.sellDate))} ${L('gün', 'days')}`}
                    </Text>
                  </View>
                ))
              : null}
          </View>
        ) : null}

        {used('gold') ? (
          <Text style={s.foot}>
            {L(
              'Altın ons fiyatından hesaplanır. Yakın tarihte aldığın altında, yazdığın fiyattan kuyumcu farkı otomatik bulunur ve değer o farkla gösterilir. Kuyumcu geri alırken daha düşük fiyat verir.',
              'Gold is valued from the spot price plus the dealer premium found from your recent buy price. Dealers buy back lower.'
            )}
          </Text>
        ) : null}
        {rows.length > 0 || soldRows.length > 0
          ? sources.map((x) => (
              <Text key={x.url} style={s.link} onPress={() => Linking.openURL(x.url)}>
                {x.label}
              </Text>
            ))
          : null}
      </ScrollView>

      {/* Ekle / düzenle */}
      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[s.sheet, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
              <Text style={s.sheetTitle}>{edit ? L('Varlığı düzenle', 'Edit asset') : L('Varlık ekle', 'Add asset')}</Text>

              <View style={s.chips}>
                {KINDS.map((k) => (
                  <TouchableOpacity key={k.key} style={[s.chip, kind === k.key && { backgroundColor: k.color }]} onPress={() => pickKind(k.key)}>
                    <Text style={[s.chipText, kind === k.key && s.chipTextOn]}>{k[lang]}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {isLive(kind) ? (
                <>
                  <Text style={s.fieldLabel}>{L('Hangisi', 'Which one')}</Text>
                  <View style={s.chips}>
                    {choices(kind).map((c) => (
                      <TouchableOpacity key={c.code} style={[s.chip, code === c.code && s.chipOn]} onPress={() => { setCode(c.code); setName(''); }}>
                        <Text style={[s.chipText, code === c.code && s.chipTextOn]}>{c[lang]}</Text>
                      </TouchableOpacity>
                    ))}
                    {kind === 'crypto' && code && !CRYPTO.some((c) => c.code === code) ? (
                      <View style={[s.chip, s.chipOn]}>
                        <Text style={[s.chipText, s.chipTextOn]}>{name || code}</Text>
                      </View>
                    ) : null}
                  </View>
                  {kind === 'crypto' ? (
                    <>
                      <Text style={s.fieldLabel}>{L('Listede yoksa ara', 'Not listed? Search')}</Text>
                      <TextInput placeholderTextColor="#aab3c5" style={s.input} value={coinQ} onChangeText={setCoinQ} placeholder={L('ör. render, pepe', 'e.g. render, pepe')} autoCapitalize="none" />
                      {coinRes.length ? (
                        <View style={s.chips}>
                          {coinRes.map((c) => (
                            <TouchableOpacity
                              key={c.id}
                              style={[s.chip, code === c.id && s.chipOn]}
                              onPress={() => {
                                setCode(c.id);
                                setName(`${c.name} (${c.symbol})`);
                                setCoinQ('');
                                setCoinRes([]);
                              }}
                            >
                              <Text style={[s.chipText, code === c.id && s.chipTextOn]}>
                                {c.symbol} · {c.name}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      ) : null}
                    </>
                  ) : null}
                </>
              ) : (
                <>
                  <Text style={s.fieldLabel}>{moneyKind ? L('Nerede (isteğe bağlı)', 'Where (optional)') : L('Adı', 'Name')}</Text>
                  <TextInput placeholderTextColor="#aab3c5"
                    style={s.input}
                    value={name}
                    onChangeText={setName}
                    placeholder={moneyKind ? L('ör. Garanti, kumbara', 'e.g. bank name') : L('ör. THYAO, fon kodu, arsa', 'e.g. AAPL, fund code, land')}
                  />
                  {kind === 'deposit' && formCur === 'PHP' ? (
                    <View style={s.chips}>
                      {[
                        { n: 'Pag-IBIG MP2', t: 365 },
                        { n: 'Time deposit', t: 92 },
                      ].map((o) => (
                        <TouchableOpacity
                          key={o.n}
                          style={[s.chip, name === o.n && s.chipOn]}
                          onPress={() => {
                            setName(o.n);
                            setTerm(o.t);
                            if (!edit) setNext('');
                          }}
                        >
                          <Text style={[s.chipText, name === o.n && s.chipTextOn]}>{o.n}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}
                </>
              )}

              {moneyKind ? (
                <>
                  <Text style={s.fieldLabel}>{L('Tutar', 'Amount')}</Text>
                  <TextInput style={s.input} value={qty} onChangeText={setQty} keyboardType="decimal-pad" selectTextOnFocus />
                </>
              ) : null}

              <Text style={s.fieldLabel}>{moneyKind ? L('Para birimi', 'Currency') : L('Hangi parayla aldın', 'Paid in')}</Text>
              <View style={[s.chips, { marginBottom: 4 }]}>
                {curChoices.map((c) => (
                  <TouchableOpacity key={c} style={[s.chip, formCur === c && s.chipOn]} onPress={() => setBuyCur(c)}>
                    <Text style={[s.chipText, formCur === c && s.chipTextOn]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {!moneyKind ? (
                <>
                  <View style={[s.chips, { marginTop: 14 }]}>
                    {[true, false].map((t) => (
                      <TouchableOpacity key={String(t)} style={[s.chip, buyTotal === t && s.chipOn]} onPress={() => setBuyTotal(t)}>
                        <Text style={[s.chipText, buyTotal === t && s.chipTextOn]}>{t ? L('Toplam ne ödedim', 'Total paid') : L('1 adedin fiyatı', 'Price per unit')}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {/* Ödenen tutar ve miktar yan yana (Gider > Yatırım formundaki gibi) */}
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                    <View style={{ flex: 1.4 }}>
                      <Text style={s.fieldLabel}>{buyTotal ? L(`Ödediğin (${formCur})`, `Paid (${formCur})`) : L(`1 adet (${formCur})`, `Per unit (${formCur})`)}</Text>
                      <TextInput style={s.input} value={buy} onChangeText={setBuy} keyboardType="decimal-pad" selectTextOnFocus placeholder={L('bilmiyorsan boş', 'blank if unknown')} placeholderTextColor="#aab3c5" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.fieldLabel}>{kind === 'gold' && (code === 'gram' || code === 'gram22') ? L('Kaç gram', 'Grams') : kind === 'gold' ? L('Kaç adet', 'How many') : L('Miktar', 'Quantity')}</Text>
                      <TextInput style={s.input} value={qty} onChangeText={setQty} keyboardType="decimal-pad" selectTextOnFocus />
                    </View>
                  </View>
                  {qtyN > 0 && buyN > 0 && buyGiven ? (
                    <Text style={s.note}>
                      {buyTotal ? L('1 adet: ', 'Per unit: ') + money(buyN, formCur) : L('Toplam maliyet: ', 'Total cost: ') + money(qtyN * buyN, formCur)}
                    </Text>
                  ) : null}
                  {!buyGiven ? (
                    <Text style={s.note}>
                      {L('Alış fiyatı bilinmiyorsa bugünkü fiyat maliyet sayılır; kâr/zarar bugünden itibaren izlenir. Gidere yazılmaz.', 'If unknown, today’s price is used as cost; not added as an expense.')}
                    </Text>
                  ) : null}
                  {autoPrem !== undefined && autoPrem > -0.05 && autoPrem < 0.6 && !prem.trim() ? (
                    <Text style={s.note}>
                      {L(`Ons fiyatına göre kuyumcu farkı ${premText(autoPrem)}; değer bu farkla hesaplanır.`, `Dealer premium ${premText(autoPrem)} over spot; value uses it.`)}
                    </Text>
                  ) : null}
                </>
              ) : null}

              <Text style={s.fieldLabel}>{kind === 'deposit' ? L('Açılış tarihi', 'Opened on') : L('Alış tarihi', 'Buy date')}</Text>
              <DateField value={date} onChange={setDate} lang={lang} max={today()} />

              {kind === 'deposit' ? (
                <>
                  <Text style={s.fieldLabel}>{L('Yıllık net faiz %', 'Yearly net rate %')}</Text>
                  <TextInput style={s.input} value={rate} onChangeText={setRate} keyboardType="decimal-pad" selectTextOnFocus />
                  <Text style={s.fieldLabel}>{L('Vade', 'Term')}</Text>
                  <View style={s.chips}>
                    {TERMS.map((d) => (
                      <TouchableOpacity
                        key={d}
                        style={[s.chip, term === d && !termOther && s.chipOn]}
                        onPress={() => {
                          setTerm(d);
                          setTermOther('');
                          if (!edit) setNext('');
                        }}
                      >
                        <Text style={[s.chipText, term === d && !termOther && s.chipTextOn]}>{L(`${d} gün`, `${d} days`)}</Text>
                      </TouchableOpacity>
                    ))}
                    {/* Diğer: 1 (günlük), 30, 45 gün gibi vadeler */}
                    <TextInput
                      style={[s.input, { width: 110, marginTop: 0, paddingVertical: 8 }, termOther ? { borderColor: '#0B1F4B', borderWidth: 2 } : null]}
                      value={termOther}
                      onChangeText={(v) => {
                        const d = v.replace(/[^0-9]/g, '');
                        setTermOther(d);
                        const k = Number(d);
                        if (Number.isInteger(k) && k >= 1 && k <= 1830) {
                          setTerm(k);
                          if (!edit) setNext('');
                        } else if (!d) setTerm(32);
                      }}
                      keyboardType="number-pad"
                      selectTextOnFocus
                      maxLength={4}
                      placeholder={L('Diğer (gün)', 'Other (days)')}
                      placeholderTextColor="#aab3c5"
                    />
                  </View>
                  <Text style={s.fieldLabel}>{L('Sıradaki faiz günü', 'Next interest day')}</Text>
                  <DateField value={next || addDays(date, term)} onChange={setNext} lang={lang} />
                  {rate.trim() && qtyN > 0 ? (
                    <Text style={s.note}>
                      {L(
                        `Her vadede tahmini net faiz ~${money(depositEstimate({ qty: qtyN, rate: parseNum(rate, lang), term }), formCur)}. O gün "faiz geldi mi?" diye sorulur.`,
                        `Estimated interest per term ~${money(depositEstimate({ qty: qtyN, rate: parseNum(rate, lang), term }), formCur)}.`
                      )}
                    </Text>
                  ) : null}
                </>
              ) : null}

              {!moneyKind ? (
                <>
                  <Text style={s.fieldLabel}>
                    {isLive(kind)
                      ? L(`1 adedin güncel fiyatı (${formCur}) · boşsa otomatik`, `Current price per unit (${formCur}) · automatic if empty`)
                      : L(`1 adedin güncel fiyatı (${formCur})`, `Current price per unit (${formCur})`)}
                  </Text>
                  <TextInput style={s.input} value={manual} onChangeText={setManual} keyboardType="decimal-pad" selectTextOnFocus />
                </>
              ) : null}

              {kind === 'gold' && (edit || prem.trim() || !recent) ? (
                <>
                  <Text style={s.fieldLabel}>{L('Kuyumcu farkı % (isteğe bağlı)', 'Dealer premium % (optional)')}</Text>
                  <TextInput style={s.input} value={prem} onChangeText={setPrem} keyboardType="decimal-pad" selectTextOnFocus />
                </>
              ) : null}

              {!edit ? (
                <TouchableOpacity style={s.toggle} onPress={() => setToBudget(!toBudget)}>
                  <View style={[s.box, toBudget && s.boxOn]}>{toBudget ? <Text style={s.tick}>✓</Text> : null}</View>
                  <Text style={s.toggleText}>
                    {L('Ana ekranda Yatırım gideri olarak da yaz', 'Also add as an Investment expense on Home')}
                    {!recentBuy ? L('\nEski birikimse kapat, yoksa o ayın bütçesi eksiye düşer.', '\nTurn off for old savings.') : ''}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {!edit && toBudget ? (
                <>
                  <Text style={s.fieldLabel}>{L('Hangi hesaptan / karttan ödedin?', 'Paid from which account or card?')}</Text>
                  <PayChips cards={data.cards} all={data.cards} value={payFrom} lang={lang} onPick={setPayFrom} />
                </>
              ) : null}

              {edit ? (
                <View style={s.btnRow}>
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#eef7f1' }]} onPress={() => startSell(edit)}>
                    <Text style={[s.btnText, { color: GREEN }]}>{isMoney(edit.kind) ? L('Çektim / bozdum', 'Withdrew') : L('Sattım', 'Sold')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#fdecea' }]} onPress={() => remove(edit)}>
                    <Text style={[s.btnText, { color: RED }]}>{L('Sil', 'Delete')}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </ScrollView>
            {/* Kaydet / Vazgeç altta sabit */}
            <View style={s.footer}>
              {err ? <Text style={[s.err, { marginTop: 0, marginBottom: 8 }]}>{err}</Text> : null}
              <View style={[s.btnRow, { marginTop: 0 }]}>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => setOpen(false)}>
                  <Text style={s.btnText}>{L('Vazgeç', 'Cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.btn, { backgroundColor: '#FFD60A' }]} onPress={save}>
                  <Text style={s.btnText}>{L('Kaydet', 'Save')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Satış */}
      <Modal visible={fx !== null} animationType="slide" transparent onRequestClose={() => setFx(null)}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[s.sheet, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
            {fx ? (
              <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
                <Text style={s.sheetTitle}>{L('Duran varlık', 'Property')}</Text>
                <View style={s.chips}>
                  {FIX_KINDS.map((k) => (
                    <TouchableOpacity key={k.k} style={[s.chip, fx.kind === k.k && s.chipOn]} onPress={() => setFx({ ...fx, kind: k.k })}>
                      <Text style={[s.chipText, fx.kind === k.k && s.chipTextOn]}>{k[lang]}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={s.fieldLabel}>{L('Ad (isteğe bağlı)', 'Name (optional)')}</Text>
                <TextInput style={s.input} value={fx.name} onChangeText={(v) => setFx({ ...fx, name: v })} placeholder={L('ör. Ev, Corolla', 'e.g. Home, Corolla')} placeholderTextColor="#aab3c5" />
                <Text style={s.fieldLabel}>{L(`Tahmini bugünkü değeri (${currency})`, `Estimated value today (${currency})`)}</Text>
                <TextInput style={s.input} value={fx.value} onChangeText={(v) => setFx({ ...fx, value: v, err: '' })} keyboardType="decimal-pad" selectTextOnFocus />
                <Text style={s.note}>{L('Fiyatı kendin güncellersin; otomatik çekilmez. Sigorta, yakıt, bakım giderleri ana ekranda girilir.', 'You update the value yourself.')}</Text>
                {fx.err ? <Text style={s.err}>{fx.err}</Text> : null}
                <View style={[s.btnRow, { marginTop: 16 }]}>
                  {fx.id ? (
                    <TouchableOpacity
                      style={[s.btn, { backgroundColor: '#fdecea' }]}
                      onPress={() => confirmAction({ title: L('Silinsin mi?', 'Delete?'), yes: L('Sil', 'Delete'), no: L('Vazgeç', 'Cancel'), onYes: () => { removeFixedAsset(fx.id!); setFx(null); } })}
                    >
                      <Text style={[s.btnText, { color: '#c0392b' }]}>{L('Sil', 'Delete')}</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => setFx(null)}>
                    <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Vazgeç', 'Cancel')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.btn, { backgroundColor: '#FFD60A' }]}
                    onPress={() => {
                      const v = parseNum(fx.value, lang);
                      if (!(v > 0)) return setFx({ ...fx, err: L('Tahmini değeri yaz', 'Enter the value') });
                      saveFixedAsset({ id: fx.id, kind: fx.kind, name: fx.name.trim(), value: Math.round(v * 100) / 100, date: today() });
                      setFx(null);
                    }}
                  >
                    <Text style={[s.btnText, { color: '#0B1F4B' }]}>{L('Kaydet', 'Save')}</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <Modal visible={selling !== null} animationType="slide" transparent onRequestClose={() => setSelling(null)}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[s.sheet, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
              {selling ? (
                <>
                  <Text style={s.sheetTitle}>
                    {assetName(selling, lang)} · {sm ? L('çektim', 'withdraw') : L('sattım', 'sell')}
                  </Text>
                  <Text style={s.meta}>
                    {sm ? L(`Elindeki: ${money(selling.qty, selling.cur)}`, `Held: ${money(selling.qty, selling.cur)}`) : L(`Elindeki: ${numText(selling.qty, lang)} adet`, `Held: ${selling.qty}`)}
                  </Text>
                  <Text style={s.fieldLabel}>{sm ? L('Çekilen tutar', 'Amount withdrawn') : L('Kaç adet sattın', 'How many sold')}</Text>
                  <TextInput style={s.input} value={sQty} onChangeText={setSQty} keyboardType="decimal-pad" selectTextOnFocus />
                  {!sm ? (
                    <>
                      <Text style={s.fieldLabel}>{L('Hangi paraya sattın', 'Sold for')}</Text>
                      <View style={s.chips}>
                        {Array.from(new Set([selling.cur, currency, 'TRY', 'USD', 'EUR']))
                          .filter((c) => !(selling.kind === 'fx' && c === selling.code))
                          .map((c) => (
                            <TouchableOpacity key={c} style={[s.chip, sCur === c && s.chipOn]} onPress={() => setSCur(c)}>
                              <Text style={[s.chipText, sCur === c && s.chipTextOn]}>{c}</Text>
                            </TouchableOpacity>
                          ))}
                      </View>
                      <Text style={s.fieldLabel}>{L(`1 adedin satış fiyatı (${sCur}) · komisyon düşülmüş`, `Sell price per unit (${sCur}) · net of fees`)}</Text>
                      <TextInput style={s.input} value={sPrice} onChangeText={setSPrice} keyboardType="decimal-pad" selectTextOnFocus />
                    </>
                  ) : null}
                  <Text style={s.fieldLabel}>{L('Tarih', 'Date')}</Text>
                  <DateField value={sDate} onChange={setSDate} lang={lang} max={today()} />
                  {sQtyN > 0 && sPriceN > 0 && !sm
                    ? (() => {
                        const c = selling.cur === sCur ? selling.buy * sQtyN : convert(selling.buy * sQtyN, selling.cur, sCur, prices);
                        const got = sQtyN * sPriceN;
                        return (
                          <Text style={s.note}>
                            {L('Satış tutarı ', 'Proceeds ')}
                            {money(got, sCur)}
                            {c ? (
                              <Text style={{ color: got < c ? RED : GREEN, fontWeight: '700' }}>
                                {'  ·  '}
                                {L('kâr/zarar ', 'P/L ')}
                                {gain(got, c, sCur)}
                              </Text>
                            ) : null}
                          </Text>
                        );
                      })()
                    : null}
                  <TouchableOpacity style={s.toggle} onPress={() => setSIncome(!sIncome)}>
                    <View style={[s.box, sIncome && s.boxOn]}>{sIncome ? <Text style={s.tick}>✓</Text> : null}</View>
                    <Text style={s.toggleText}>{L('Bu tutarı o ayın gelirine yaz (Yatırım satışı)', 'Add it to that month’s income (Investment sale)')}</Text>
                  </TouchableOpacity>
                  <Text style={[s.meta, { marginTop: 8 }]}>{L('Satılan kısım Satılanlar arşivine gider, kalanı listede kalır.', 'The sold part goes to the Sold archive; the rest stays.')}</Text>
                </>
              ) : null}
            </ScrollView>
            {selling ? (
              <View style={s.footer}>
                {sErr ? <Text style={[s.err, { marginTop: 0, marginBottom: 8 }]}>{sErr}</Text> : null}
                <View style={[s.btnRow, { marginTop: 0 }]}>
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#e8ecf6' }]} onPress={() => setSelling(null)}>
                    <Text style={s.btnText}>{L('Vazgeç', 'Cancel')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#FFD60A' }]} onPress={doSell}>
                    <Text style={s.btnText}>{L('Kaydet', 'Save')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  sortChip: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 14, backgroundColor: '#e8ecf6' },
  sortChipOn: { backgroundColor: '#0B1F4B' },
  sortT: { color: '#0B1F4B', fontSize: 12, fontWeight: '600' },
  groupHead: { paddingVertical: 12 },
  screen: { flex: 1, backgroundColor: '#f4f6fb' },
  h1: { fontSize: 28, fontWeight: '700', color: '#0B1F4B', marginBottom: 12 },
  card: { backgroundColor: '#0B1F4B', borderRadius: 16, padding: 16 },
  label: { color: '#aab6d6', fontSize: 13 },
  big: { color: 'white', fontSize: 30, fontWeight: '700', marginVertical: 2 },
  gain: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  warn: { color: '#FFD60A', fontSize: 13, marginTop: 8 },
  mix: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 10, backgroundColor: 'rgba(255,255,255,0.1)' },
  mixText: { color: '#c9d3ee', fontSize: 11, marginTop: 4 },
  net: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' },
  netSub: { color: '#c9d3ee', fontSize: 11, marginTop: 2 },
  netV: { color: 'white', fontSize: 18, fontWeight: '800' },
  addBtn: { backgroundColor: '#FFD60A', padding: 14, borderRadius: 12, alignItems: 'center', marginTop: 14, marginBottom: 14 },
  addText: { color: '#0B1F4B', fontWeight: '700', fontSize: 16 },
  fail: { color: '#d35400', fontSize: 13, marginBottom: 12 },
  empty: { color: '#7a859f', fontSize: 15, lineHeight: 21 },
  due: { backgroundColor: '#fff8db', borderRadius: 12, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#f1c40f' },
  dueTitle: { fontSize: 15, fontWeight: '700', color: '#0B1F4B', marginBottom: 4 },
  dueBtn: { paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10 },
  dueBtnText: { color: 'white', fontWeight: '700', fontSize: 13 },
  item: { backgroundColor: 'white', borderRadius: 10, padding: 12, marginBottom: 8, borderLeftWidth: 5 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 3 },
  title: { flexShrink: 1, fontSize: 16, fontWeight: '700', color: '#0B1F4B' },
  value: { fontSize: 16, fontWeight: '700', color: '#0B1F4B' },
  itemGain: { fontSize: 13, fontWeight: '700' },
  meta: { flexShrink: 1, fontSize: 12, color: '#7a859f' },
  archive: { marginTop: 10, backgroundColor: '#eef0f6', borderRadius: 12, padding: 12 },
  archTitle: { fontSize: 15, fontWeight: '700', color: '#0B1F4B' },
  soldCard: { backgroundColor: 'white', borderRadius: 10, padding: 10, marginTop: 8 },
  soldName: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: '#0B1F4B' },
  x: { fontSize: 16, color: '#999', paddingLeft: 4 },
  foot: { fontSize: 12, color: '#7a859f', marginTop: 8, marginBottom: 6 },
  link: { fontSize: 12, color: '#2980b9', paddingVertical: 4 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  quickX: { color: '#9aa5c0', fontSize: 20, fontWeight: '700', paddingLeft: 10, lineHeight: 22 },
  sheet: { backgroundColor: 'white', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 24, maxHeight: '90%', ...webNarrow },
  footer: { borderTopWidth: 1, borderTopColor: '#eef0f6', paddingTop: 12, marginTop: 8 },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: '#0B1F4B', marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, padding: 12, marginTop: 8, fontSize: 16, backgroundColor: 'white' },
  fieldLabel: { fontSize: 13, color: '#7a859f', marginTop: 16 },
  note: { fontSize: 13, color: '#0B1F4B', marginTop: 8 },
  err: { fontSize: 14, color: '#c0392b', marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipText: { color: '#0B1F4B', fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: 'white' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: '#0B1F4B', alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: '#0B1F4B' },
  tick: { color: 'white', fontWeight: '800', fontSize: 14 },
  toggleText: { flex: 1, fontSize: 14, color: '#0B1F4B', fontWeight: '600' },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 18 },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#0B1F4B', fontWeight: '700', fontSize: 16 },
});
