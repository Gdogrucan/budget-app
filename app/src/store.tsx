import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useState } from 'react';
import i18n from './i18n';
import { notify } from './confirm';
import { getLocales } from 'expo-localization';

// İlk açılışta para birimi telefonun bölgesinden: Türkiye TRY, Filipinler PHP
function deviceCurrency() {
  const l = getLocales()[0];
  const c = l?.currencyCode ?? (l?.regionCode === 'TR' ? 'TRY' : l?.regionCode === 'PH' ? 'PHP' : l?.languageCode === 'tr' ? 'TRY' : 'USD');
  return ['TRY', 'USD', 'EUR', 'GBP', 'PHP'].includes(c) ? c : 'USD';
}
import { oldDebtPart } from './cashflow';
import { catLabel, DEFAULT_PLAN, OPENING_CAT, PLAN_KEYS, PLAN_CATS, groupOf } from './categories';

export type Tx = {
  id: string;
  type: 'income' | 'expense';
  title: string;
  cat?: string;
  tag?: string;
  nid?: string;
  rid?: string;
  photo?: string; // fiş / fatura fotoğrafı
  fromPlan?: boolean; // harcama önerisi onaylanınca eklenen gider
  budget?: number; // öneri giderinin onaylanan bütçesi; ekranda (bütçe − o ay o kalemde gerçek harcama) gösterilir
  pay?: string; // ödeme: kart id'si; yoksa nakit
  inst?: { g: string; i: number; n: number }; // taksit: grup, kaçıncı, toplam
  deliver?: number; // tasarruf finansmanı: kaçıncı taksitte teslim (ev/araç)
  ts?: number; // giriliş zamanı (banka kartı bakiyesi için)
  assetId?: string; // yatırım gideri: Yatırım ekranındaki bağlı varlık
  principal?: number; // kredi: çekilen tutar (maliyet hesabı için, gruptaki bütün taksitlerde aynı)
  fee?: number; // kredi masrafı / organizasyon ücreti (maliyete eklenir)
  totalRepay?: number; // bankanın söylediği toplam geri ödeme (taksitler toplamı)
  paidOn?: string; // geçmiş aydan kalan taksit hangi gün ödendi
  late?: number; // kredi: gecikmedeki taksit sayısı (gruptaki bütün taksitlerde aynı)
  lateAt?: string; // gecikme sayısının elle artırıldığı gün; vadesi bundan (yoksa kaydın girildiği günden) önceki taksitler o sayının içindedir
  closeOf?: string; // erken kapama ödemesi: hangi kredi grubunu kapattı
  snap?: { n: number; minI: number; first: string; monthly: number; principal?: number; fee?: number }; // kapama anında kredinin özeti (taksit kaydı kalmasa da arşivde görünsün)
  gunG?: string; // gün: sıra gelince alınan toplu para (gelir), bağlı gün grubu
  gunTurn?: number; // gün: senin sıran (kaçıncı ay)
  gunN?: number; // gün: kişi sayısı (tur uzunluğu)
  gunAt?: number; // gün: uygulamaya girildiği ay (kaçıncı ay); öncesi hesaplanır
  oldDebtOf?: string; // eski kart borcuna ödeme: hangi kart (uygulama öncesi harcama, ödendiği ay gider sayılır)
  payId?: string; // bağlı kart ödemesi
  debtId?: string; // alacak/verecek vadesi: ödenince (Öde / Geldi) bağlı borç kapanır
  paid?: boolean; // ödenecek kayıt 'Ödendi' / 'Geldi' ile onaylandı; false: geçmiş tarihli ama henüz ödenmedi (gecikmiş görünür)
  planHidden?: boolean; // öneri bütçesi bu ay için kaldırıldı (otomatik öneri geri eklemesin diye kayıt durur)
  deferred?: string; // ertelendiyse asıl tarihi
  paidTs?: number; // 'Öde' ile onaylandığı an (bakiye mutabakatı için)
  recon?: boolean; // mutabakatla girilen kayıt (sonraki farka katılmaz)
  gunGold?: { code: string; qty: number }; // gün altınla dönüyorsa: tür ve adet
  refundOf?: string; // iade: hangi giderin iadesi (tutar eksi; aynı kalemde gideri azaltır, gelir sayılmaz)
  amount: number;
  date: string;
  by: string;
};
export type Item = Tx & { cutOn?: string; virtual?: boolean; spent?: number; cardDue?: string; cardUpto?: string; cardOwed?: number; cardDueOn?: string }; // cardDue: kartın ödenecek ekstresi (sanal kalem); cardUpto: içindeki son harcama günü; cardOwed: kesilmiş kısmı; cardDueOn: erteleme/gecikme öncesi son ödeme günü // spent: öneri giderinde o kalemdeki gerçek harcama
export type Rec = {
  id: string;
  type: 'income' | 'expense';
  cat: string;
  tag: string;
  amount: number;
  day: number;
  from: string;
  last: string;
  by: string;
  pay?: string; // kartla ödenen tekrar (ör. abonelik)
  amts?: Record<string, number>; // sadece o ayın tutarı (ay -> tutar); diğer aylar amount
};
export type AssetKind = 'cash' | 'deposit' | 'gold' | 'fx' | 'crypto' | 'stock' | 'fund' | 'bond' | 'bes' | 'other';
// Duran varlık: ev, araç gibi elle girilen tahmini değer (Net durum = eldekiler − borçlar + duran varlıklar)
export type FixedAsset = { id: string; kind: 'home' | 'car' | 'other'; name: string; value: number; date: string };
export type Asset = {
  id: string;
  kind: AssetKind;
  code: string; // canlı fiyatı olanlarda seçim kodu
  name: string; // hisse, fon ve diğerlerinde elle yazılan ad
  qty: number;
  buy: number; // bir adedin alış fiyatı
  cur: string; // alış fiyatının para birimi
  date: string;
  manual?: number; // elle girilen güncel fiyat (cur cinsinden)
  by: string;
  txId?: string; // bağlı Yatırım gideri (ana ekran)
  prem?: number; // altın: kuyumcu farkı (0.06 = ons fiyatının %6 üstü)
  usdRate?: number; // alış günü 1 USD = x cur (dolar bazında getiri için)
  rate?: number; // mevduat: yıllık net faiz %
  term?: number; // mevduat: vade (gün)
  next?: string; // mevduat: sıradaki faiz günü
  costUnknown?: boolean; // alış fiyatı bilinmiyordu: ekleme günündeki fiyat maliyet sayıldı
};
// Satılan varlıklar arşivde kalır: alış ve satış bilgisi, kâr/zarar buradan hesaplanır
export type Sold = Omit<Asset, 'manual' | 'txId' | 'rate' | 'term' | 'next'> & { sellPrice: number; sellCur: string; sellDate: string; incomeTxId?: string };
export type Plan = Record<string, number>; // kalem -> yüzde
// Kartlar: kredi kartında limit, hesap kesim ve son ödeme günü; banka kartında elle girilen bakiye
export type CardKind = 'credit' | 'debit';
export type Card = {
  id: string;
  kind: CardKind;
  bank: string;
  name: string;
  limit?: number;
  cutDay?: number;
  dueDay?: number;
  balance?: number; // banka kartı: son girilen bakiye
  balanceAt?: number; // o bakiyenin girildiği an
  opening?: number; // kredi kartı: uygulamaya girilmemiş eski borç (kullanılan limiti bankayla eşitlemek için)
  carry?: number; // kredi kartı: ödenmemiş ekstre borcu (asgari ödenip kalan; faiz işler)
  carryAt?: string; // o tutarın girildiği gün (sonraki kart ödemeleri bundan düşer)
  // Tutar satırdaki kalemle girildiyse hangi ekstre olduğu bellidir (yoksa carryAt'ten tahmin edilir, bkz. cashflow carryInfo)
  carryCover?: string; // bu güne kadarki harcamalar tutarın içinde
  carryDue?: string; // son ödeme günü
  carryRest?: boolean; // önceki ekstreden ödenmeyip kalan borç (faiz işler)
  deferYm?: string; // ödenmemiş ekstre bu aya ertelendi (o aya kadar ödeneceklerde görünmez)
  rate?: number; // kredi kartı: aylık akdi faiz % (boşsa TL'de TCMB azamisi, bkz. cards.ts)
};
// Kredi kartı borç ödemesi: gider değil, borç kapatma (çift sayım olmasın diye)
export type CardPay = { id: string; cardId: string; amount: number; date: string; from?: string; ts: number };
export type ChartKind = 'pie' | 'bar';
// Giderden bağımsız belge: sadece fiş, fatura ya da ev/araç sigorta poliçesi (belge kütüphanesine dönmesin diye)
export type DocKind = 'receipt' | 'invoice' | 'policy';
export type LooseDoc = { id: string; kind: DocKind; subject?: 'home' | 'car'; title: string; date: string; uri: string; by: string };
// Para çek: banka hesabından nakde aktarma (gider değil; nakit harcanınca gider olur)
export type Transfer = { id: string; from: string; amount: number; date: string; ts: number };
// Bütçe sayfası: bu ayki kart ödemesi seçimi (Tamamı / Asgari / Başka tutar)
export type CardChoice = { ym: string; mode: 'full' | 'min' | 'other'; amt?: number };
export type Data = { fixedAssets: FixedAsset[]; transfers: Transfer[]; budgetReady: Record<string, 'entered' | 'none'>; cardChoice: Record<string, CardChoice>; cards: Card[]; cardPays: CardPay[]; looseDocs: LooseDoc[]; lang: string; currency: string; me: string; txs: Tx[]; recs: Rec[]; assets: Asset[]; sold: Sold[]; debts: Debt[]; recon?: { ts: number; total: number }; plan: Plan; chart: ChartKind; autoPlan: boolean | null; suggestOn: boolean; planMode: PlanMode; planAmt: Plan }; // planMode 'amt': kalemlere yüzde yerine sabit tutar (planAmt)
export type PlanMode = 'pct' | 'amt';
// Kişiler arası alacak / verecek: TL ya da altın (gram, çeyrek...) cinsinden; altında değer güncel fiyattan
export type Debt = { id: string; person: string; dir: 'owe' | 'owed'; unit: string; qty: number; note: string; date: string; by: string; due?: string }; // due: ödeme günü (o gün Ödenecek'te görünür) // autoPlan null: kullanıcı henüz seçmedi

function cleanAmt(p: unknown): Plan {
  const out: Plan = {};
  for (const k of PLAN_CATS) {
    const v = (p as Plan | undefined)?.[k];
    if (typeof v === 'number' && isFinite(v) && v >= 0) out[k] = v;
  }
  return out;
}
function cleanPlan(p: unknown): Plan {
  const out: Plan = {};
  for (const k of PLAN_KEYS) {
    const v = (p as Plan | undefined)?.[k];
    out[k] = typeof v === 'number' && isFinite(v) && v >= 0 && v <= 100 ? v : DEFAULT_PLAN[k];
  }
  return out;
}
type Ctx = {
  data: Data;
  loaded: boolean;
  // Veri güvencesi: açılışta okunamayan veri ayrı saklanır; son iyi veri yedekte durur
  unread: string | null; // okunamayan ham veri (silinmez)
  bak: { count: number; at: number } | null; // yedekteki son iyi verinin kayıt sayısı ve zamanı
  restoreBak: () => Promise<boolean>;
  clearUnread: () => void;
  addTx: (t: Omit<Tx, 'id' | 'by'>) => void;
  updateTx: (id: string, p: Partial<Omit<Tx, 'id'>>) => void;
  removeTx: (id: string) => void;
  addLooseDoc: (x: Omit<LooseDoc, 'id' | 'by'>) => void;
  removeLooseDoc: (id: string) => void;
  addInstallments: (t: Omit<Tx, 'id' | 'by'>, n: number) => void;
  addLoan: (t: Omit<Tx, 'id' | 'by'>, n: number, from: number, g?: string) => void;
  removeTxGroup: (g: string) => void;
  updateLoan: (g: string, p: { amount?: number; day?: number; tag?: string }) => void;
  // Erken kapama: bu tarihten sonraki taksitler silinir; tutar verilirse o gün kapama ödemesi gider olarak yazılır
  closeLoan: (g: string, payoff?: number, date?: string) => void;
  addCard: (c: Omit<Card, 'id'>) => void;
  updateCard: (id: string, p: Partial<Omit<Card, 'id'>>) => void;
  removeCard: (id: string) => void;
  // upto: ödenen ekstrenin içerdiği son harcama günü (verilmezse bugün)
  addCardPay: (p: Omit<CardPay, 'id' | 'ts'>, upto?: string) => void;
  addTxs: (list: Omit<Tx, 'id' | 'by'>[]) => void;
  // Bakiye mutabakatı: hesap bakiyeleri güncellendiği an ve toplamı
  setRecon: (r: { ts: number; total: number }) => void;
  addTransfer: (t: Omit<Transfer, 'id' | 'ts'>) => void;
  removeTransfer: (id: string) => void;
  saveFixedAsset: (x: Omit<FixedAsset, 'id'> & { id?: string }) => void;
  removeFixedAsset: (id: string) => void;
  // Bütçe sayfası: bu ayın kart/ödeme girişleri tamam ('entered') ya da 'Bu ay ek ödemem yok' ('none')
  setBudgetReady: (ym: string, v: 'entered' | 'none' | null) => void;
  setCardChoice: (cardId: string, c: CardChoice | null) => void;
  // Tekrarlayan kaydın bu ayki (henüz gelmemiş) tutarı ödendi: gerçek kayda çevrilir
  payRec: (rid: string, date: string, pay?: string) => void;
  // Tekrarlayan kaydın tutarı: ym verilirse sadece o ay, verilmezse bundan sonra her ay
  setRecAmount: (rid: string, amount: number, ym?: string) => void;
  // start: borç alınca hesaba giren (gelir) / borç verince hesaptan çıkan (gider) para. dueAmt: vade kaydının tutarı (para biriminde)
  addDebt: (x: Omit<Debt, 'id' | 'by'>, extra?: { start?: { amount: number; pay?: string }; dueAmt?: number }) => void;
  updateDebt: (id: string, p: Partial<Omit<Debt, 'id'>>, dueAmt?: number) => void;
  removeDebt: (id: string) => void;
  removeCardPay: (id: string) => void;
  addRec: (r: Omit<Rec, 'id' | 'last' | 'by'>, replaceTxId?: string) => void;
  updateRec: (id: string, p: Partial<Pick<Rec, 'cat' | 'tag' | 'amount' | 'day' | 'pay'>>) => void;
  removeRec: (id: string) => void;
  addAsset: (a: Omit<Asset, 'id' | 'by'>) => void;
  updateAsset: (id: string, p: Partial<Omit<Asset, 'id'>>) => void;
  removeAsset: (id: string) => void;
  // Varlık ve (isteğe bağlı) bağlı Yatırım gideri birlikte eklenir
  addAssetWithTx: (a: Omit<Asset, 'id' | 'by' | 'txId'>, t: Omit<Tx, 'id' | 'by' | 'assetId'> | null) => void;
  removeAssetAndTx: (assetId: string, txId?: string) => void;
  sellAsset: (id: string, qty: number, sale: { sellPrice: number; sellCur: string; sellDate: string }, income: Omit<Tx, 'id' | 'by'> | null) => void;
  removeSold: (id: string) => void;
  depositPaid: (id: string, amount: number, mode: 'income' | 'principal' | 'skip', income: Omit<Tx, 'id' | 'by'> | null) => void;
  setLoanMeta: (g: string, p: { principal?: number; late?: number; lateAt?: string; fee?: number; totalRepay?: number }) => void;
  // Eski kayıt düzeltmesi: kredi kartıyla ödenmiş girilen kredi taksitleri. Geçmiştekiler ödendi kalır (kart borcundan çıkar), gelecektekiler ödenecek olur
  unCardLoan: (g: string) => void;
  setCurrency: (c: string) => void;
  setLang: (l: string) => void;
  setMe: (name: string) => void;
  setPlan: (p: Plan) => void;
  setChart: (c: ChartKind) => void;
  setAutoPlan: (on: boolean) => void;
  setSuggestOn: (on: boolean) => void;
  setPlanCfg: (c: { plan: Plan; planMode: PlanMode; planAmt: Plan }) => void;
  replacePlanTxs: (ym: string, list: Omit<Tx, 'id' | 'by'>[]) => void;
  // Yedekten yükleme: bütün veri değişir. Geçersizse hata fırlatır.
  replaceAll: (raw: unknown) => void;
};

// Kayıtlı ya da yedekten gelen veriyi güncel yapıya çevirir (eksik alanlar varsayılanla)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalize(d: any): Data {
  return {
    lang: d.lang ?? i18n.language,
    currency: d.currency ?? deviceCurrency(),
    me: d.me ?? '',
    // Bütçe alanı eklenmeden önce onaylanmış öneri giderleri: o anki tutar bütçe sayılır
    // Eski kategori yapısında onaylanmış bütçeler (Market, Eğlence...) atılır; yeni ana kalemlerle yeniden oluşur
    txs: (d.txs ?? [])
      .filter((x: Tx) => !x.fromPlan || PLAN_CATS.includes(x.cat ?? ''))
      .map((x: Tx) => ({ ...x, by: x.by ?? '', ...(x.fromPlan && x.budget === undefined ? { budget: x.amount } : {}) })),
    recs: d.recs ?? [],
    assets: d.assets ?? [],
    sold: d.sold ?? [],
    debts: d.debts ?? [],
    recon: d.recon,
    looseDocs: d.looseDocs ?? [],
    cards: d.cards ?? [],
    cardPays: d.cardPays ?? [],
    transfers: Array.isArray(d.transfers) ? d.transfers : [],
    fixedAssets: Array.isArray(d.fixedAssets) ? d.fixedAssets : [],
    budgetReady: d.budgetReady && typeof d.budgetReady === 'object' ? d.budgetReady : {},
    cardChoice: d.cardChoice && typeof d.cardChoice === 'object' ? d.cardChoice : {},
    plan: cleanPlan(d.plan),
    chart: d.chart === 'bar' ? 'bar' : 'pie',
    // Daha önce öneri onaylamış kullanıcıda otomatik uygulama açık sayılır
    autoPlan: typeof d.autoPlan === 'boolean' ? d.autoPlan : (d.txs ?? []).some((x: Tx) => x.fromPlan) ? true : null,
    suggestOn: d.suggestOn !== false,
    planMode: d.planMode === 'amt' ? 'amt' : 'pct',
    planAmt: cleanAmt(d.planAmt),
  };
}

// Alacak / verecek kaydının ana ekrandaki etiketi
function debtTag(x: Pick<Debt, 'person' | 'dir'>, lang: string) {
  const tr = lang.startsWith('tr');
  return `${x.person}${x.dir === 'owed' ? (tr ? ' · alacak' : ' · owed') : tr ? ' · borç' : ' · debt'}`;
}
// Vade günü girilmiş borç: o gün Ödenecek'te (alacakta Beklenen'de) görünen kayıt; bugün ya da geçmişse gecikmiş
function dueTx(d: Data, x: Debt, amount?: number): Tx[] {
  if (!x.due || !(amount !== undefined && amount > 0)) return [];
  const owe = x.dir === 'owe';
  return [{ id: newId() + 'd', type: owe ? 'expense' : 'income', title: catLabel('other', d.lang.startsWith('tr') ? 'tr' : 'en'), cat: 'other', tag: debtTag(x, d.lang), amount: Math.round(amount * 100) / 100, date: x.due, debtId: x.id, by: d.me, ts: Date.now(), paid: false }]; // paid:false: tarihi geçse de ödenene kadar Ödenecek'te kalır
}

const KEY = 'budget-data-v1';
const KEY_BAK = 'budget-data-v1-bak'; // son açılıştaki (ya da yedek yüklemeden önceki) dolu veri
const KEY_UNREAD = 'budget-data-v1-unread'; // açılışta okunamayan ham veri; üzerine boş yazılmadan önce buraya alınır
const StoreCtx = createContext<Ctx | null>(null);

function pad(n: number) {
  return String(n).padStart(2, '0');
}
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
// Ekranda 06.12.2026, kayıtta 2026-12-06
export function showDate(iso: string) {
  return iso.split('-').reverse().join('.');
}
// Türkçede 40.000 = kırk bin, İngilizcede 40,000. Geçersizse NaN.
export function parseNum(text: string, lang: string) {
  let x = text.replace(/\s/g, '');
  const tr = lang.startsWith('tr');
  const grouped = tr ? /^[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/ : /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/;
  if (grouped.test(x)) x = x.replace(tr ? /\./g : /,/g, '');
  return x ? Number(x.replace(',', '.')) : NaN;
}
export function numText(n: number, lang: string) {
  return lang.startsWith('tr') ? String(n).replace('.', ',') : String(n);
}
// Tutar biçimi uygulama dilini izler, telefonun bölge ayarını değil (İngilizce telefonda Türkçe uygulama "TRY 1,234.56" gösteriyordu)
export function numLocale() {
  return (i18n.language ?? '').startsWith('tr') ? 'tr-TR' : 'en-US';
}
export function money(n: number, cur: string) {
  try {
    return new Intl.NumberFormat(numLocale(), { style: 'currency', currency: cur }).format(n);
  } catch {
    return `${n.toFixed(2)} ${cur}`;
  }
}

export function monthAdd(ym: string, n: number) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function daysIn(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
export function occurrence(ym: string, day: number) {
  return `${ym}-${pad(Math.min(day, daysIn(ym)))}`;
}
// Tekrarın o ayki tutarı (sadece o ay için değiştirildiyse o)
export function recAmount(r: Rec, ym: string) {
  return r.amts?.[ym] ?? r.amount;
}
function newId() {
  return String(Date.now()) + Math.random().toString(36).slice(2, 6);
}

// Kredi kartıyla yapılan harcamanın düştüğü ekstrenin kesim günü (kart değilse null).
// Bütçede harcama, harcandığı gün değil ekstre kesildiği gün sayılır (para o ekstreyle ödenir).
export function cardCut(d: Pick<Data, 'cards'>, x: { pay?: string; date: string; type?: string; fromPlan?: boolean }): string | null {
  if (!x.pay || x.fromPlan || x.type === 'income') return null;
  const c = d.cards.find((k) => k.id === x.pay && k.kind === 'credit');
  if (!c) return null;
  const ym = x.date.slice(0, 7);
  const c0 = occurrence(ym, c.cutDay ?? 1);
  return x.date <= c0 ? c0 : occurrence(monthAdd(ym, 1), c.cutDay ?? 1);
}
// Kartla harcanmış, ekstresi henüz kesilmemiş giderler (ekstreye gidecek; bütçeye kesimde girer)
// Sadece tarihi gelmiş harcamalar: taksitli alışverişin gelecek ayların taksitleri (ve ileri tarihli kart harcamaları)
// henüz karta yansımadı, kendi aylarında görünür
export function cardPending(d: Data): Item[] {
  const t = today();
  return d.txs.filter((x) => x.type === 'expense' && !x.planHidden && x.date <= t && (cardCut(d, x) ?? '') > t).map((x) => ({ ...x, cutOn: cardCut(d, x) ?? '' }));
}

// Verilen ayın kalemleri: gerçek kayıtlar + henüz oluşmamış tekrar kalemleri (🔁)
// 15 Ara kararı (YNAB mantığı): kartla harcama da çekildiği ayın bütçesine yazılır; iki mod artık aynı.
// Kartla harcamada cutOn: düşeceği ekstrenin kesim günü (sadece gösterim: 'ekstreye gidecek')
export function monthItems(d: Data, ym: string, mode: 'budget' | 'spend' = 'budget'): Item[] {
  // 'Ödendi mi? Hayır' denen geçmiş ay gideri kendi ayında görünmez/sayılmaz: para çıkmadı, bu ayda gecikmiş olarak durur
  const curYm = today().slice(0, 7);
  const tdy = today();
  void mode;
  void tdy;
  const inMonth = (x: Tx) => x.date.startsWith(ym);
  const real: Item[] = d.txs
    .filter((x) => inMonth(x) && !x.planHidden && !(x.paid === false && ym < curYm))
    .map((x) => (cardCut(d, x) ? { ...x, cutOn: cardCut(d, x) ?? '' } : x));
  const virt: Item[] = d.recs
    .filter((r) => r.from <= ym && ym > r.last)
    .map((r) => ({
      id: `v-${r.id}-${ym}`,
      type: r.type,
      title: catLabel(r.cat, d.lang),
      cat: r.cat,
      tag: r.tag,
      amount: recAmount(r, ym),
      date: occurrence(ym, r.day),
      by: r.by,
      rid: r.id,
      pay: r.pay,
      virtual: true,
    }));
  // Öneri giderleri kalan bütçe gibi çalışır: aynı kalemdeki gerçek harcamalar düşülür (aynı para iki kez sayılmasın)
  const realSpent = (cat?: string) =>
    [...real, ...virt].filter((x) => x.type === 'expense' && groupOf(x.cat) === cat && !x.fromPlan).reduce((s, x) => s + x.amount, 0);
  const all = [...real, ...virt].map((x) =>
    x.fromPlan && x.budget !== undefined
      ? { ...x, spent: realSpent(x.cat), amount: Math.max(0, x.budget - realSpent(x.cat)) }
      : x
  );
  const asc = ym > today().slice(0, 7);
  return all.sort((a, b) => (a.date === b.date ? 0 : (a.date < b.date ? -1 : 1) * (asc ? 1 : -1)));
}

// Ödenecek / beklenen mi: tarihi gelmemiş ya da (taksit, tekrar) tarihi geçip 'Öde' / 'Geldi' denmemiş kayıt.
// Kredi kartıyla ödenenler ve abonelikler kendiliğinden ödenir, onay istemez.
export function pendingCheck(d: Data) {
  const t = today();
  const prevYm = monthAdd(t.slice(0, 7), -1);
  const credit = new Set(d.cards.filter((c) => c.kind === 'credit').map((c) => c.id));
  return (x: Item) =>
    !!x.cardDue ||
    (!x.fromPlan && !x.paid && !(x.pay && credit.has(x.pay)) && x.cat !== 'subs' && x.cat !== OPENING_CAT && (x.date > t || x.paid === false || ((!!x.inst || !!x.rid || !!x.virtual) && x.date.slice(0, 7) >= prevYm)));
}

// Ayın Kalan'ı tahmini mi (28 Ara kararı): o ayın beklenen gelirlerinin hepsine 'Geldi' denene kadar. Ödenmemiş giderler
// yazıyı tutmaz (çoğu sabit; değişirse rakam zaten değişir). Hiç geliri olmayan gelecek ay da tahminidir, geçmiş ay hiç değildir.
export function isEstimate(d: Data, ym: string) {
  const cur = today().slice(0, 7);
  if (ym < cur) return false;
  const inc = monthItems(d, ym).filter((x) => x.type === 'income' && x.cat !== OPENING_CAT);
  return inc.length ? inc.some(pendingCheck(d)) : ym > cur;
}

// Geçen aylardan devreden para: ilk kayıtlı aydan başlayarak her ayın (gelir + devreden − gerçek gider) farkı bir sonraki aya geçer.
// Onaylanmış bütçeler gider sayılmaz. Eksiye düşen ay da eksi olarak devreder.
export function firstMonth(d: Data): string | undefined {
  const starts = [...d.txs.map((x) => x.date.slice(0, 7)), ...d.recs.map((r) => r.from)].filter(Boolean).sort();
  // Uygulamayı kullanmaya başlamadan önceki aylara sonradan girilen kayıtlar devir yapmaz
  // (gelir girilmemiş geçmiş aya kartla gider girilince bu ay eksi devir çıkıyordu)
  const tss = d.txs.map((x) => x.ts).filter((t): t is number => typeof t === 'number' && t > 0);
  const p2 = (n: number) => String(n).padStart(2, '0');
  const used0 = tss.length ? (() => { const t = new Date(Math.min(...tss)); return `${t.getFullYear()}-${p2(t.getMonth() + 1)}`; })() : '';
  return used0 && used0 > (starts[0] ?? '') ? used0 : starts[0];
}
export function carryFor(d: Data, ym: string) {
  const first = firstMonth(d);
  if (!first || first >= ym) return 0;
  let carry = 0;
  for (let m = first; m < ym; m = monthAdd(m, 1)) {
    const items = monthItems(d, m);
    const inc = items.filter((x) => x.type === 'income').reduce((s, x) => s + x.amount, 0);
    const exp = items.filter((x) => x.type === 'expense' && !x.fromPlan).reduce((s, x) => s + x.amount, 0);
    carry = carry + inc - exp;
  }
  return Math.round(carry * 100) / 100;
}

// Her tekrar kuralı için günü gelmiş aylara kalem ekler
function applyRecs(d: Data): Data {
  const tdy = today();
  const cur = tdy.slice(0, 7);
  let txs = d.txs;
  const recs = d.recs.map((r) => {
    let m = r.last ? monthAdd(r.last, 1) : r.from;
    let last = r.last;
    const add: Tx[] = [];
    while (m <= cur) {
      const date = occurrence(m, r.day);
      if (date > tdy) break;
      add.push({
        id: newId(),
        type: r.type,
        title: catLabel(r.cat, d.lang),
        cat: r.cat,
        tag: r.tag,
        amount: recAmount(r, m),
        date,
        by: r.by,
        rid: r.id,
        pay: r.pay,
        ts: Date.now(),
      });
      last = m;
      m = monthAdd(m, 1);
    }
    if (add.length) txs = [...add.reverse(), ...txs];
    return last === r.last ? r : { ...r, last };
  });
  return { ...d, recs, txs };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>({
    lang: i18n.language,
    currency: deviceCurrency(),
    me: '',
    txs: [],
    recs: [],
    assets: [],
    sold: [],
    debts: [],
    looseDocs: [],
    cards: [],
    cardPays: [],
    transfers: [],
    fixedAssets: [],
    budgetReady: {},
    cardChoice: {},
    plan: { ...DEFAULT_PLAN },
    chart: 'pie',
    autoPlan: null,
    suggestOn: true,
    planMode: 'pct',
    planAmt: {},
  });
  const [loaded, setLoaded] = useState(false);

  const [unread, setUnread] = useState<string | null>(null);
  const [bak, setBak] = useState<{ count: number; at: number } | null>(null);

  useEffect(() => {
    (async () => {
      const raw = await AsyncStorage.getItem(KEY).catch(() => null);
      if (raw) {
        try {
          const d = JSON.parse(raw);
          if (!d || typeof d !== 'object') throw new Error('bad');
          setData(applyRecs(normalize(d)));
          if (d.lang) i18n.changeLanguage(d.lang);
          // Dolu veri her açılışta yedeğe kopyalanır. Boş veri ya da kayıtların yarısından fazlası gitmişse yedek ezilmez (geri getirilebilsin)
          if (Array.isArray(d.txs) && d.txs.length) {
            let prev = 0;
            try {
              const o = await AsyncStorage.getItem(KEY_BAK);
              if (o) prev = (JSON.parse(JSON.parse(o).raw).txs ?? []).length;
            } catch {}
            if (d.txs.length * 2 >= prev) await AsyncStorage.setItem(KEY_BAK, JSON.stringify({ at: Date.now(), raw })).catch(() => {});
          }
        } catch {
          // Okunamayan veri silinmez: ayrı anahtara alınır (önceden saklanan varsa ona dokunulmaz), kullanıcı uyarılır
          const had = await AsyncStorage.getItem(KEY_UNREAD).catch(() => null);
          if (!had) await AsyncStorage.setItem(KEY_UNREAD, raw).catch(() => {});
          setUnread(had || raw);
          const tr = (i18n.language ?? '').startsWith('tr');
          notify(
            tr ? 'Kayıtlı verin okunamadı' : 'Your saved data could not be read',
            tr ? 'Verin silinmedi, ayrı bir yerde saklandı. Ayarlar > Veri güvencesi bölümünden dosyaya alıp geliştiriciye gönderebilirsin.' : 'Nothing was deleted; it was kept aside. Export it from Settings > Data safety.'
          );
        }
      }
      const b = await AsyncStorage.getItem(KEY_BAK).catch(() => null);
      if (b) {
        try {
          const x = JSON.parse(b);
          setBak({ count: (JSON.parse(x.raw).txs ?? []).length, at: x.at });
        } catch {}
      }
      if (!raw) {
        const had = await AsyncStorage.getItem(KEY_UNREAD).catch(() => null);
        if (had) setUnread(had);
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(KEY, JSON.stringify(data)).catch(() => {});
  }, [data, loaded]);

  const value: Ctx = {
    data,
    loaded,
    unread,
    bak,
    restoreBak: async () => {
      const b = await AsyncStorage.getItem(KEY_BAK).catch(() => null);
      if (!b) return false;
      try {
        const d = JSON.parse(JSON.parse(b).raw);
        if (!d || !Array.isArray(d.txs)) return false;
        setData(applyRecs(normalize(d)));
        if (d.lang) i18n.changeLanguage(d.lang);
        return true;
      } catch {
        return false;
      }
    },
    clearUnread: () => {
      AsyncStorage.removeItem(KEY_UNREAD).catch(() => {});
      setUnread(null);
    },
    replaceAll: (raw) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d = raw as any;
      if (!d || typeof d !== 'object' || !Array.isArray(d.txs)) throw new Error('invalid');
      // Yedek yüklemeden önce mevcut dolu veri yedeğe alınır (yanlış dosya yüklenirse geri dönülebilsin)
      if (data.txs.length) {
        const at = Date.now();
        AsyncStorage.setItem(KEY_BAK, JSON.stringify({ at, raw: JSON.stringify(data) })).catch(() => {});
        setBak({ count: data.txs.length, at });
      }
      const n = applyRecs(normalize(d));
      setData(n);
      if (d.lang) i18n.changeLanguage(d.lang);
    },
    addTx: (t) =>
      setData((d) => ({
        ...d,
        txs: [{ ...t, by: d.me, id: newId(), ts: Date.now() }, ...d.txs],
      })),
    // Taksitli alışveriş: tutar n aya bölünür, her ay aynı gün bir gider (son taksit kuruş farkını alır)
    addInstallments: (t, n) =>
      setData((d) => {
        const g = newId();
        const each = Math.floor((t.amount / n) * 100) / 100;
        const day = Number(t.date.slice(8, 10));
        const ym = t.date.slice(0, 7);
        const list: Tx[] = Array.from({ length: n }, (_, i) => ({
          ...t,
          id: newId() + i,
          by: d.me,
          ts: Date.now(),
          amount: i === n - 1 ? Math.round((t.amount - each * (n - 1)) * 100) / 100 : each,
          date: occurrence(monthAdd(ym, i), day),
          inst: { g, i: i + 1, n },
        }));
        return { ...d, txs: [...list, ...d.txs] };
      }),
    // Kredi: aylık taksit tutarı sabit; kaçıncı taksitten başlanıyorsa oradan son taksite kadar her ay bir gider
    addLoan: (t, n, from, gid) =>
      setData((d) => {
        const g = gid ?? newId();
        const day = Number(t.date.slice(8, 10));
        const ym = t.date.slice(0, 7);
        const list: Tx[] = Array.from({ length: n - from + 1 }, (_, k) => ({
          ...t,
          id: newId() + k,
          by: d.me,
          ts: Date.now(),
          date: occurrence(monthAdd(ym, k), day),
          inst: { g, i: from + k, n },
        }));
        return { ...d, txs: [...list, ...d.txs] };
      }),
    // Kredi: değişiklik sadece bugünden sonraki (ödenmemiş) taksitlere uygulanır
    updateLoan: (g, p) =>
      setData((d) => {
        const t = today();
        return {
          ...d,
          txs: d.txs.map((x) =>
            x.inst?.g === g && x.date >= t
              ? {
                  ...x,
                  ...(p.amount !== undefined ? { amount: p.amount } : {}),
                  ...(p.tag !== undefined ? { tag: p.tag } : {}),
                  ...(p.day !== undefined ? { date: occurrence(x.date.slice(0, 7), p.day) } : {}),
                }
              : x
          ),
        };
      }),
    // Erken kapatma: ödenmiş taksitler kalır, bugünden sonrakiler silinir
    closeLoan: (g, payoff, date) =>
      setData((d) => {
        const on = date ?? today();
        const grp = d.txs.filter((x) => x.inst?.g === g).sort((a, b) => a.inst!.i - b.inst!.i);
        const first = grp[0];
        // Kapama ödemesi o gün vadesi gelen taksiti de kapsar
        const kept = d.txs.filter((x) => !(x.inst?.g === g && x.date >= on)).map((x) => (x.inst?.g === g ? { ...x, late: 0 } : x));
        if (!first || !payoff || !(payoff > 0)) return { ...d, txs: kept };
        const pay: Tx = { type: 'expense', title: first.title, cat: first.cat, tag: `${first.tag ?? ''} · ${i18n.language.startsWith('tr') ? 'erken kapama' : 'early payoff'}`.trim(), amount: payoff, date: on, pay: first.pay, closeOf: g, id: newId() + 'c', by: d.me, ts: Date.now(), snap: { n: first.inst!.n, minI: first.inst!.i, first: grp.reduce((m, x) => (x.date < m ? x.date : m), first.date), monthly: first.amount, principal: first.principal, fee: first.fee } };
        return { ...d, txs: [pay, ...kept] };
      }),
    removeTxGroup: (g) => setData((d) => ({ ...d, txs: d.txs.filter((x) => x.inst?.g !== g && x.gunG !== g && x.closeOf !== g) })),
    addCard: (c) => setData((d) => ({ ...d, cards: [...d.cards, { ...c, id: newId() }] })),
    updateCard: (id, p) => setData((d) => ({ ...d, cards: d.cards.map((x) => (x.id === id ? { ...x, ...p } : x)) })),
    // Kart silinince o kartla yapılan harcamalar nakit sayılır, ödemeleri silinir
    removeCard: (id) =>
      setData((d) => ({
        ...d,
        cards: d.cards.filter((x) => x.id !== id),
        cardPays: d.cardPays.filter((x) => x.cardId !== id && x.from !== id),
        txs: d.txs.map((x) => (x.pay === id ? { ...x, pay: undefined } : x)),
        recs: d.recs.map((r) => (r.pay === id ? { ...r, pay: undefined } : r)),
      })),
    // Kart ödemesi gider değildir; ama kartın uygulama öncesi (açılış) borcuna giden kısmı o harcamalar hiç girilmediği için ödendiği ay gider sayılır.
    // Ödeme önce uygulamaya girilmiş harcamaları kapatır; yoksa çekildiği ay düşen harcama ödenince bir daha düşer
    addCardPay: (p, upto) =>
      setData((d) => {
        const id = newId();
        const card = d.cards.find((c) => c.id === p.cardId);
        const old = card ? oldDebtPart(d, card, p.amount, upto ?? today()) : 0;
        const tx: Tx[] =
          card && old > 0
            ? [{ id: id + 'o', type: 'expense', title: catLabel('card_old', i18n.language.startsWith('tr') ? 'tr' : 'en'), cat: 'card_old', tag: card.bank + (card.name ? ` ${card.name}` : ''), amount: old, date: p.date, by: d.me, ts: Date.now(), oldDebtOf: card.id, payId: id }]
            : [];
        return { ...d, cardPays: [{ ...p, id, ts: Date.now() }, ...d.cardPays], txs: [...tx, ...d.txs] };
      }),
    removeCardPay: (id) => setData((d) => ({ ...d, cardPays: d.cardPays.filter((x) => x.id !== id), txs: d.txs.filter((x) => x.payId !== id) })),
    payRec: (rid, date, pay) =>
      setData((d) => {
        const r = d.recs.find((x) => x.id === rid);
        if (!r) return d;
        const tx: Tx = { id: newId(), type: r.type, title: catLabel(r.cat, d.lang), cat: r.cat, tag: r.tag, amount: recAmount(r, date.slice(0, 7)), date, by: r.by, rid: r.id, pay: pay === undefined ? r.pay : pay || undefined, ts: Date.now(), paidTs: Date.now(), paid: true };
        return { ...d, recs: d.recs.map((x) => (x.id === rid ? { ...x, last: date.slice(0, 7) } : x)), txs: [tx, ...d.txs] };
      }),
    setRecAmount: (rid, amount, ym) =>
      setData((d) => ({ ...d, recs: d.recs.map((r) => (r.id !== rid ? r : ym ? { ...r, amts: { ...r.amts, [ym]: amount } } : { ...r, amount, amts: undefined })) })),
    setRecon: (r) => setData((d) => ({ ...d, recon: r })),
    addTransfer: (t) => setData((d) => ({ ...d, transfers: [...d.transfers, { ...t, id: newId(), ts: Date.now() }] })),
    removeTransfer: (id) => setData((d) => ({ ...d, transfers: d.transfers.filter((x) => x.id !== id) })),
    saveFixedAsset: (x) =>
      setData((d) => ({
        ...d,
        fixedAssets: x.id && d.fixedAssets.some((y) => y.id === x.id) ? d.fixedAssets.map((y) => (y.id === x.id ? { ...y, ...x, id: y.id } : y)) : [...d.fixedAssets, { ...x, id: newId() }],
      })),
    removeFixedAsset: (id) => setData((d) => ({ ...d, fixedAssets: d.fixedAssets.filter((x) => x.id !== id) })),
    setBudgetReady: (ym, v) =>
      setData((d) => {
        const r = { ...d.budgetReady };
        if (v) r[ym] = v;
        else delete r[ym];
        return { ...d, budgetReady: r };
      }),
    setCardChoice: (id, c) =>
      setData((d) => {
        const r = { ...d.cardChoice };
        if (c) r[id] = c;
        else delete r[id];
        return { ...d, cardChoice: r };
      }),
    addTxs: (list) => setData((d) => ({ ...d, txs: [...list.map((t, k) => ({ ...t, id: newId() + k, by: d.me, ts: Date.now() })), ...d.txs] })),
    addDebt: (x, extra) =>
      setData((d) => {
        const debt: Debt = { ...x, id: newId(), by: d.me };
        const st = extra?.start;
        const startTx: Tx[] =
          st && st.amount > 0
            ? [{ id: newId() + 's', type: x.dir === 'owe' ? 'income' : 'expense', title: catLabel('other', d.lang.startsWith('tr') ? 'tr' : 'en'), cat: 'other', tag: debtTag(debt, d.lang), amount: st.amount, date: x.date, pay: st.pay || undefined, paid: true, by: d.me, ts: Date.now() }]
            : [];
        return { ...d, debts: [debt, ...d.debts], txs: [...dueTx(d, debt, extra?.dueAmt), ...startTx, ...d.txs] };
      }),
    // Vade değişince bağlı ödenmemiş kayıt yeniden kurulur
    updateDebt: (id, p, dueAmt) =>
      setData((d) => {
        const old = d.debts.find((x) => x.id === id);
        if (!old) return d;
        const debt = { ...old, ...p };
        const txs = dueAmt === undefined && !('due' in p) ? d.txs : [...dueTx(d, debt, dueAmt), ...d.txs.filter((x) => !(x.debtId === id && !x.paid))];
        return { ...d, debts: d.debts.map((x) => (x.id === id ? debt : x)), txs };
      }),
    // Borç silinince ya da kapanınca ödenmemiş vade kaydı da gider (ödenmiş olan kalır)
    removeDebt: (id) => setData((d) => ({ ...d, debts: d.debts.filter((x) => x.id !== id), txs: d.txs.filter((x) => !(x.debtId === id && !x.paid)) })),
    updateTx: (id, p) =>
      setData((d) => ({ ...d, txs: d.txs.map((x) => (x.id === id ? { ...x, ...p } : x)) })),
    // Gider silinince bağlı varlık kalır, yalnız bağlantı kopar
    removeTx: (id) =>
      setData((d) => ({
        ...d,
        txs: d.txs.filter((x) => x.id !== id),
        // Vade kaydı silinirse borç kalır, yalnız ödeme günü kalkar
        debts: d.txs.some((x) => x.id === id && x.debtId) ? d.debts.map((x) => (d.txs.some((t) => t.id === id && t.debtId === x.id) ? { ...x, due: undefined } : x)) : d.debts,
        assets: d.assets.some((a) => a.txId === id) ? d.assets.map((a) => (a.txId === id ? { ...a, txId: undefined } : a)) : d.assets,
      })),
    addLooseDoc: (x) => setData((d) => ({ ...d, looseDocs: [{ ...x, id: newId(), by: d.me }, ...d.looseDocs] })),
    removeLooseDoc: (id) => setData((d) => ({ ...d, looseDocs: d.looseDocs.filter((x) => x.id !== id) })),
    addRec: (r, replaceTxId) =>
      setData((d) => {
        const old = d.txs.find((x) => x.id === replaceTxId);
        return applyRecs({
          ...d,
          txs: d.txs.filter((x) => x.id !== replaceTxId),
          recs: [...d.recs, { ...r, id: newId(), last: '', by: old ? old.by : d.me }],
        });
      }),
    updateRec: (id, p) =>
      setData((d) => applyRecs({ ...d, recs: d.recs.map((r) => (r.id === id ? { ...r, ...p } : r)) })),
    removeRec: (id) => setData((d) => ({ ...d, recs: d.recs.filter((x) => x.id !== id) })),
    addAsset: (a) => setData((d) => ({ ...d, assets: [{ ...a, by: d.me, id: newId() }, ...d.assets] })),
    updateAsset: (id, p) =>
      setData((d) => ({ ...d, assets: d.assets.map((x) => (x.id === id ? { ...x, ...p } : x)) })),
    removeAsset: (id) => setData((d) => ({ ...d, assets: d.assets.filter((x) => x.id !== id), txs: d.txs.map((x) => (x.assetId === id ? { ...x, assetId: undefined } : x)) })),
    addAssetWithTx: (a, t) =>
      setData((d) => {
        const aid = newId();
        const tid = t ? newId() + 't' : undefined;
        return {
          ...d,
          assets: [{ ...a, id: aid, by: d.me, txId: tid }, ...d.assets],
          txs: t && tid ? [{ ...t, id: tid, by: d.me, ts: Date.now(), assetId: aid }, ...d.txs] : d.txs,
        };
      }),
    removeAssetAndTx: (assetId, txId) =>
      setData((d) => ({
        ...d,
        assets: d.assets.filter((x) => x.id !== assetId),
        txs: txId ? d.txs.filter((x) => x.id !== txId) : d.txs.map((x) => (x.assetId === assetId ? { ...x, assetId: undefined } : x)),
      })),
    // Kısmi satış: satılan adet arşive gider, kalan varlıkta kalır; hepsi satılınca varlık listeden çıkar
    sellAsset: (id, qty, sale, income) =>
      setData((d) => {
        const a = d.assets.find((x) => x.id === id);
        if (!a) return d;
        const tid = income ? newId() + 's' : undefined;
        const { manual: _m, txId: _t, rate: _r, term: _te, next: _n, ...rest } = a;
        const sold: Sold = { ...rest, id: newId(), qty, ...sale, incomeTxId: tid };
        const left = Math.round((a.qty - qty) * 1e8) / 1e8;
        return {
          ...d,
          assets: left > 0 ? d.assets.map((x) => (x.id === id ? { ...x, qty: left } : x)) : d.assets.filter((x) => x.id !== id),
          sold: [sold, ...d.sold],
          txs: income && tid ? [{ ...income, id: tid, by: d.me, ts: Date.now() }, ...d.txs] : d.txs,
        };
      }),
    removeSold: (id) => setData((d) => ({ ...d, sold: d.sold.filter((x) => x.id !== id) })),
    // Mevduat faizi: gelire yazılır ya da anaparaya eklenir; her durumda sıradaki faiz günü bir vade ileri gider
    depositPaid: (id, amount, mode, income) =>
      setData((d) => ({
        ...d,
        assets: d.assets.map((x) => {
          if (x.id !== id) return x;
          const term = x.term ?? 32;
          const base = x.next ?? today();
          const dt = new Date(base + 'T12:00:00');
          dt.setDate(dt.getDate() + term);
          const next = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
          return { ...x, next, ...(mode === 'principal' ? { qty: Math.round((x.qty + amount) * 100) / 100 } : {}) };
        }),
        txs: mode === 'income' && income ? [{ ...income, id: newId() + 'f', by: d.me, ts: Date.now() }, ...d.txs] : d.txs,
      })),
    setLoanMeta: (g, p) => setData((d) => ({ ...d, txs: d.txs.map((x) => (x.inst?.g === g ? { ...x, ...p } : x)) })),
    unCardLoan: (g) =>
      setData((d) => {
        const t = today();
        const credit = new Set(d.cards.filter((c) => c.kind === 'credit').map((c) => c.id));
        return {
          ...d,
          txs: d.txs.map((x) =>
            x.inst?.g === g && x.pay && credit.has(x.pay)
              ? x.date <= t
                ? { ...x, pay: undefined, paid: true, paidTs: x.paidTs ?? x.ts }
                : { ...x, pay: undefined }
              : x
          ),
        };
      }),
    setCurrency: (c) => setData((d) => ({ ...d, currency: c })),
    setLang: (l) => {
      i18n.changeLanguage(l);
      setData((d) => ({ ...d, lang: l }));
    },
    setMe: (name) => setData((d) => ({ ...d, me: name })),
    setPlan: (p) => setData((d) => ({ ...d, plan: cleanPlan(p) })),
    setChart: (c) => setData((d) => ({ ...d, chart: c })),
    setAutoPlan: (on) => setData((d) => ({ ...d, autoPlan: on })),
    setSuggestOn: (on) => setData((d) => ({ ...d, suggestOn: on })),
    setPlanCfg: (c) => setData((d) => ({ ...d, plan: cleanPlan(c.plan), planMode: c.planMode, planAmt: cleanAmt(c.planAmt) })),
    // O ayın daha önce onaylanmış öneri giderlerini silip yenilerini yazar
    replacePlanTxs: (ym, list) =>
      setData((d) => ({
        ...d,
        autoPlan: d.autoPlan ?? true, // ilk onayda açılır; kullanıcı Ayarlar'dan kapattıysa öyle kalır
        txs: [
          ...list.map((t) => ({ ...t, fromPlan: true, by: d.me, id: newId() })),
          ...d.txs.filter((x) => !(x.fromPlan && x.date.startsWith(ym))),
        ],
      })),
  };
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('StoreProvider missing');
  return c;
}