import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useState } from 'react';
import i18n from './i18n';
import { catLabel, DEFAULT_PLAN, PLAN_KEYS } from './categories';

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
  amount: number;
  date: string;
  by: string;
};
export type Item = Tx & { virtual?: boolean; spent?: number }; // spent: öneri giderinde o kalemdeki gerçek harcama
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
};
export type AssetKind = 'gold' | 'fx' | 'crypto' | 'stock' | 'fund' | 'other';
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
};
export type Plan = Record<string, number>; // kalem -> yüzde
export type ChartKind = 'pie' | 'bar';
// Giderden bağımsız belge: sadece fiş, fatura ya da ev/araç sigorta poliçesi (belge kütüphanesine dönmesin diye)
export type DocKind = 'receipt' | 'invoice' | 'policy';
export type LooseDoc = { id: string; kind: DocKind; subject?: 'home' | 'car'; title: string; date: string; uri: string; by: string };
type Data = { looseDocs: LooseDoc[]; lang: string; currency: string; me: string; txs: Tx[]; recs: Rec[]; assets: Asset[]; plan: Plan; chart: ChartKind; autoPlan: boolean | null }; // autoPlan null: kullanıcı henüz seçmedi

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
  addTx: (t: Omit<Tx, 'id' | 'by'>) => void;
  updateTx: (id: string, p: Partial<Omit<Tx, 'id'>>) => void;
  removeTx: (id: string) => void;
  addLooseDoc: (x: Omit<LooseDoc, 'id' | 'by'>) => void;
  removeLooseDoc: (id: string) => void;
  addRec: (r: Omit<Rec, 'id' | 'last' | 'by'>, replaceTxId?: string) => void;
  updateRec: (id: string, p: Partial<Pick<Rec, 'cat' | 'tag' | 'amount' | 'day'>>) => void;
  removeRec: (id: string) => void;
  addAsset: (a: Omit<Asset, 'id' | 'by'>) => void;
  updateAsset: (id: string, p: Partial<Omit<Asset, 'id'>>) => void;
  removeAsset: (id: string) => void;
  setCurrency: (c: string) => void;
  setLang: (l: string) => void;
  setMe: (name: string) => void;
  setPlan: (p: Plan) => void;
  setChart: (c: ChartKind) => void;
  setAutoPlan: (on: boolean) => void;
  replacePlanTxs: (ym: string, list: Omit<Tx, 'id' | 'by'>[]) => void;
};

const KEY = 'budget-data-v1';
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
export function money(n: number, cur: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur }).format(n);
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
function newId() {
  return String(Date.now()) + Math.random().toString(36).slice(2, 6);
}

// Verilen ayın kalemleri: gerçek kayıtlar + henüz oluşmamış tekrar kalemleri (🔁)
export function monthItems(d: Data, ym: string): Item[] {
  const real: Item[] = d.txs.filter((x) => x.date.startsWith(ym));
  const virt: Item[] = d.recs
    .filter((r) => r.from <= ym && ym > r.last)
    .map((r) => ({
      id: `v-${r.id}-${ym}`,
      type: r.type,
      title: catLabel(r.cat, d.lang),
      cat: r.cat,
      tag: r.tag,
      amount: r.amount,
      date: occurrence(ym, r.day),
      by: r.by,
      rid: r.id,
      virtual: true,
    }));
  // Öneri giderleri kalan bütçe gibi çalışır: aynı kalemdeki gerçek harcamalar düşülür (aynı para iki kez sayılmasın)
  const realSpent = (cat?: string) =>
    [...real, ...virt].filter((x) => x.type === 'expense' && x.cat === cat && !x.fromPlan).reduce((s, x) => s + x.amount, 0);
  const all = [...real, ...virt].map((x) =>
    x.fromPlan && x.budget !== undefined
      ? { ...x, spent: realSpent(x.cat), amount: Math.max(0, x.budget - realSpent(x.cat)) }
      : x
  );
  const asc = ym > today().slice(0, 7);
  return all.sort((a, b) => (a.date === b.date ? 0 : (a.date < b.date ? -1 : 1) * (asc ? 1 : -1)));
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
        amount: r.amount,
        date,
        by: r.by,
        rid: r.id,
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
    currency: 'USD',
    me: '',
    txs: [],
    recs: [],
    assets: [],
    looseDocs: [],
    plan: { ...DEFAULT_PLAN },
    chart: 'pie',
    autoPlan: null,
  });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((raw) => {
      if (raw) {
        try {
          const d = JSON.parse(raw);
          setData(
            applyRecs({
              lang: d.lang ?? i18n.language,
              currency: d.currency ?? 'USD',
              me: d.me ?? '',
              // Bütçe alanı eklenmeden önce onaylanmış öneri giderleri: o anki tutar bütçe sayılır
              txs: (d.txs ?? []).map((x: Tx) => ({ ...x, by: x.by ?? '', ...(x.fromPlan && x.budget === undefined ? { budget: x.amount } : {}) })),
              recs: d.recs ?? [],
              assets: d.assets ?? [],
              looseDocs: d.looseDocs ?? [],
              plan: cleanPlan(d.plan),
              chart: d.chart === 'bar' ? 'bar' : 'pie',
              // Daha önce öneri onaylamış kullanıcıda otomatik uygulama açık sayılır
              autoPlan: typeof d.autoPlan === 'boolean' ? d.autoPlan : (d.txs ?? []).some((x: Tx) => x.fromPlan) ? true : null,
            })
          );
          if (d.lang) i18n.changeLanguage(d.lang);
        } catch {}
      }
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(KEY, JSON.stringify(data)).catch(() => {});
  }, [data, loaded]);

  const value: Ctx = {
    data,
    loaded,
    addTx: (t) =>
      setData((d) => ({
        ...d,
        txs: [{ ...t, by: d.me, id: newId() }, ...d.txs],
      })),
    updateTx: (id, p) =>
      setData((d) => ({ ...d, txs: d.txs.map((x) => (x.id === id ? { ...x, ...p } : x)) })),
    removeTx: (id) => setData((d) => ({ ...d, txs: d.txs.filter((x) => x.id !== id) })),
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
    removeAsset: (id) => setData((d) => ({ ...d, assets: d.assets.filter((x) => x.id !== id) })),
    setCurrency: (c) => setData((d) => ({ ...d, currency: c })),
    setLang: (l) => {
      i18n.changeLanguage(l);
      setData((d) => ({ ...d, lang: l }));
    },
    setMe: (name) => setData((d) => ({ ...d, me: name })),
    setPlan: (p) => setData((d) => ({ ...d, plan: cleanPlan(p) })),
    setChart: (c) => setData((d) => ({ ...d, chart: c })),
    setAutoPlan: (on) => setData((d) => ({ ...d, autoPlan: on })),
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