import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useState } from 'react';
import i18n from './i18n';
import { catLabel } from './categories';

export type Tx = {
  id: string;
  type: 'income' | 'expense';
  title: string;
  cat?: string;
  tag?: string;
  nid?: string;
  amount: number;
  date: string;
  by: string;
};
export type Item = Tx & { virtual?: boolean };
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
type Data = { lang: string; currency: string; me: string; txs: Tx[]; recs: Rec[] };
type Ctx = {
  data: Data;
  addTx: (t: Omit<Tx, 'id' | 'by'>) => void;
  removeTx: (id: string) => void;
  addRec: (r: { type: 'income' | 'expense'; cat: string; tag: string; amount: number; day: number; from: string }) => void;
  removeRec: (id: string) => void;
  setCurrency: (c: string) => void;
  setLang: (l: string) => void;
  setMe: (name: string) => void;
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
      date: `${ym}-${pad(Math.min(r.day, daysIn(ym)))}`,
      by: r.by,
      virtual: true,
    }));
  const all = [...real, ...virt];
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
      const date = `${m}-${pad(Math.min(r.day, daysIn(m)))}`;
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
  const [data, setData] = useState<Data>({ lang: i18n.language, currency: 'USD', me: '', txs: [], recs: [] });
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
              txs: (d.txs ?? []).map((x: Tx) => ({ ...x, by: x.by ?? '' })),
              recs: d.recs ?? [],
            })
          );
          if (d.lang) i18n.changeLanguage(d.lang);
        } catch {}
      }
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(KEY, JSON.stringify(data));
  }, [data, loaded]);

  const value: Ctx = {
    data,
    addTx: (t) =>
      setData((d) => ({
        ...d,
        txs: [{ ...t, by: d.me, id: newId() }, ...d.txs],
      })),
    removeTx: (id) => setData((d) => ({ ...d, txs: d.txs.filter((x) => x.id !== id) })),
    addRec: (r) =>
      setData((d) =>
        applyRecs({
          ...d,
          recs: [...d.recs, { ...r, id: newId(), last: '', by: d.me }],
        })
      ),
    removeRec: (id) => setData((d) => ({ ...d, recs: d.recs.filter((x) => x.id !== id) })),
    setCurrency: (c) => setData((d) => ({ ...d, currency: c })),
    setLang: (l) => {
      i18n.changeLanguage(l);
      setData((d) => ({ ...d, lang: l }));
    },
    setMe: (name) => setData((d) => ({ ...d, me: name })),
  };
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('StoreProvider missing');
  return c;
}