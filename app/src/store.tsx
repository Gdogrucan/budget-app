import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useState } from 'react';
import i18n from './i18n';

export type Tx = {
  id: string;
  type: 'income' | 'expense';
  title: string;
  amount: number;
  date: string;
  by: string;
};
type Data = { lang: string; currency: string; me: string; txs: Tx[] };
type Ctx = {
  data: Data;
  addTx: (t: Omit<Tx, 'id' | 'by'>) => void;
  removeTx: (id: string) => void;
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

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>({ lang: i18n.language, currency: 'USD', me: '', txs: [] });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((raw) => {
      if (raw) {
        try {
          const d = JSON.parse(raw);
          setData({
            lang: d.lang ?? i18n.language,
            currency: d.currency ?? 'USD',
            me: d.me ?? '',
            txs: (d.txs ?? []).map((x: Tx) => ({ ...x, by: x.by ?? '' })),
          });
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
        txs: [
          { ...t, by: d.me, id: String(Date.now()) + Math.random().toString(36).slice(2, 6) },
          ...d.txs,
        ],
      })),
    removeTx: (id) => setData((d) => ({ ...d, txs: d.txs.filter((x) => x.id !== id) })),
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
