import type { Card, Data } from './store';
import { monthAdd, occurrence, today } from './store';

// Kart hesapları. Kredi kartında: kullanılan limit (gelecek taksitler dahil, bankalar da böyle bloke eder),
// son ekstre, ödenecek tutar, son ödeme günü. Banka kartında: girilen bakiyeden sonraki hareketlerle güncel bakiye.
export type CardStat = {
  used: number;
  available: number;
  ratio: number; // kullanılan / limit
  openPeriod: number; // kesimden bugüne harcanan (gelecek ekstre)
  lastStatement: number; // son kesilen ekstre (uygulamaya girilen harcamalarla)
  toPay: number;
  lastCut: string;
  nextCut: string;
  due: string;
  daysToDue: number;
  balance: number; // banka kartı
};

const dayDiff = (a: string, b: string) => Math.round((Date.parse(a + 'T12:00:00') - Date.parse(b + 'T12:00:00')) / 86400000);

export function cardStat(d: Data, c: Card, now = today()): CardStat {
  const txs = d.txs.filter((x) => x.pay === c.id && !x.fromPlan);
  const pays = d.cardPays.filter((x) => x.cardId === c.id);
  const sum = (a: { amount: number }[]) => a.reduce((s, x) => s + x.amount, 0);

  if (c.kind === 'debit') {
    const at = c.balanceAt ?? 0;
    const after = txs.filter((x) => (x.ts ?? 0) > at);
    const out = d.cardPays.filter((x) => x.from === c.id && x.ts > at);
    const balance = (c.balance ?? 0) + sum(after.filter((x) => x.type === 'income')) - sum(after.filter((x) => x.type === 'expense')) - sum(out);
    return { used: 0, available: 0, ratio: 0, openPeriod: 0, lastStatement: 0, toPay: 0, lastCut: '', nextCut: '', due: '', daysToDue: 0, balance };
  }

  const cut = c.cutDay ?? 1;
  const ym = now.slice(0, 7);
  const thisCut = occurrence(ym, cut);
  const lastCut = now >= thisCut ? thisCut : occurrence(monthAdd(ym, -1), cut);
  const lastYm = lastCut.slice(0, 7);
  const prevCut = occurrence(monthAdd(lastYm, -1), cut);
  const nextCut = occurrence(monthAdd(lastYm, 1), cut);
  const dueDay = c.dueDay ?? cut;
  const due = dueDay > cut ? occurrence(lastYm, dueDay) : occurrence(monthAdd(lastYm, 1), dueDay);

  const exp = txs.filter((x) => x.type === 'expense');
  const lastStatement = sum(exp.filter((x) => x.date > prevCut && x.date <= lastCut));
  const paidSince = sum(pays.filter((x) => x.date > lastCut));
  const openPeriod = sum(exp.filter((x) => x.date > lastCut && x.date <= now));
  const used = Math.max(0, sum(exp) - sum(pays));
  const limit = c.limit ?? 0;
  return {
    used,
    available: limit - used,
    ratio: limit > 0 ? used / limit : 0,
    openPeriod,
    lastStatement,
    toPay: Math.max(0, lastStatement - paidSince),
    lastCut,
    nextCut,
    due,
    daysToDue: dayDiff(due, now),
    balance: 0,
  };
}

// Limit çubuğu: çoğu boşken mavi, yarıyı geçince sarı, %80'i geçince kırmızı
export function limitColor(ratio: number) {
  if (ratio >= 0.8) return '#e74c3c';
  if (ratio >= 0.5) return '#f1c40f';
  return '#3b82f6';
}
