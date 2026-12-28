// Ayın bütçe rakamları (Bütçe sayfası, Analiz, öneri). Ana sayfa bandı nakit akışıdır: cashflow.ts
// 15 Ara kararı (YNAB mantığı): kartla harcama çekildiği ayın bütçesine yazılır. Kart ödemesi gider değildir;
// ödenmeyen kart borcu (asgari sonrası kalan dahil) bütçeden tekrar düşmez, sadece borç + faiz uyarısı olarak Ödenecek'te durur.
// 28 Ara: uygulamaya harcama olarak hiç girilmemiş eski borç bunun dışında; ödeneceği (ertelendiyse ertelendiği) ayın planlanan gideridir.
import type { Card, Data, Item } from './store';
import { carryFor, monthItems, today } from './store';
import { cardStat, cardDueNow, minPayment, approxInterest } from './cards';
import { computeSuggestion } from './Suggest';
import type { Plan } from './store';
import type { CardStat } from './cards';
import { FIXED_CATS, OPENING_CAT, catLabel, groupOf } from './categories';
import { cardLabel } from './names';
import { dueOldParts } from './cashflow';

export type CardRow = { c: Card; st: CardStat; due: number; min: number; mode: 'full' | 'min' | 'other'; pay: number; interest: number; after: number };
// Bu ayki kart ödemeleri: her kartta seçilen ödeme (varsayılan Tamamı), asgari, kalan ve yaklaşık faiz
export function cardRows(d: Data): CardRow[] {
  const ym = today().slice(0, 7);
  return d.cards
    .filter((c) => c.kind === 'credit')
    .map((c) => {
      const st = cardStat(d, c);
      const due = Math.round(cardDueNow(d, c, st) * 100) / 100;
      const ch = d.cardChoice?.[c.id];
      const min = minPayment(c, due);
      const mode = ch && ch.ym === ym ? ch.mode : 'full';
      const pay = mode === 'min' ? min : mode === 'other' ? Math.min(due, Math.max(0, ch?.amt ?? due)) : due;
      return { c, st, due, min, mode, pay, interest: approxInterest(d, c, due, pay), after: Math.max(0, due - pay) };
    })
    .filter((r) => r.due > 0.005);
}

export type MonthBudget = {
  items: Item[];
  income: number; // açılış hariç
  opening: number;
  carry: number;
  expense: number; // bütçeye giren gider (kartla harcama çekildiği ayda)
  fixed: number;
  card: number; // bu ay kartla harcanan (sonraki ekstrelerle ödenecek)
  other: number;
  left: number; // seçimlerden önce kalan
  adjust: number; // artık hep 0 (kart ödeme seçimi bütçeyi değiştirmez)
  remaining: number; // Kalan bütçe
  bySource: { cash: number; bank: number; card: number; unpaid: number };
  rows: CardRow[];
  cards: CardBill[]; // bu ay ödenen / ödenecek kart borçları
};
// Bir kartın bu ayki ödemesi: old = bu ayın giderine yazılan eski borç; kalanı harcandığı ayın bütçesinden zaten düştü
export type CardBill = { id: string; card: string; date: string; amount: number; old: number; paid: boolean };

export function monthBudget(d: Data, ym: string, lang: 'tr' | 'en'): MonthBudget {
  const cur = today().slice(0, 7);
  const bills = ym >= cur ? dueOldParts(d, ym, lang) : [];
  // Ödenmemiş eski kart borcu: ödeneceği ayda planlanan gider; ödenince yerini gerçek kayıt (card_old) alır
  const planned: Item[] = bills
    .filter((b) => b.old > 0.005 && b.due.date.startsWith(ym))
    .map((b) => ({ ...b.due, id: `old-${b.due.id}`, title: catLabel('card_old', lang), amount: b.old, paid: false }));
  const items = [...monthItems(d, ym), ...planned];
  const credit = new Set(d.cards.filter((c) => c.kind === 'credit').map((c) => c.id));
  const debit = new Set(d.cards.filter((c) => c.kind === 'debit').map((c) => c.id));
  const income = items.filter((x) => x.type === 'income' && x.cat !== OPENING_CAT).reduce((n, x) => n + x.amount, 0);
  const opening = items.filter((x) => x.type === 'income' && x.cat === OPENING_CAT).reduce((n, x) => n + x.amount, 0);
  const carry = Math.round((carryFor(d, ym) - bills.filter((b) => b.due.date.slice(0, 7) < ym).reduce((n, b) => n + b.old, 0)) * 100) / 100;
  const exps = items.filter((x) => x.type === 'expense' && !x.fromPlan);
  // Kart: kredi kartıyla yapılan harcama. Eski kart borcuna ödemeler (card_old) hangi hesaptan çıktıysa orada (Banka)
  const viaCard = (x: Item) => !!x.pay && credit.has(x.pay);
  const isFixed = (x: Item) => FIXED_CATS.includes(x.cat ?? '') || groupOf(x.cat) === 'fixed';
  const card = exps.filter(viaCard).reduce((n, x) => n + x.amount, 0);
  const fixed = exps.filter((x) => !viaCard(x) && isFixed(x)).reduce((n, x) => n + x.amount, 0);
  const other = exps.filter((x) => !viaCard(x) && !isFixed(x)).reduce((n, x) => n + x.amount, 0);
  const expense = fixed + card + other;
  const left = income + opening + carry - expense;
  const rows = ym === today().slice(0, 7) ? cardRows(d) : [];
  const adjust = 0;
  // Gider nereden çıktı: kart (yukarıdaki), banka, nakit; henüz ödenmemişler ayrı
  const t = today();
  const unpaid = (x: Item) => !viaCard(x) && (x.paid === false || (!x.paid && (x.date > t || !!x.inst || !!x.rid || !!x.virtual)));
  const rest = exps.filter((x) => !viaCard(x) && !unpaid(x));
  const bySource = {
    // Eski kart borcuna ödeme (card_old) hesap seçilmeden girildiyse de bankadan çıkmış sayılır
    cash: rest.filter((x) => x.cat !== 'card_old' && (!x.pay || (!credit.has(x.pay) && !debit.has(x.pay)))).reduce((n, x) => n + x.amount, 0),
    bank: rest.filter((x) => (x.pay && debit.has(x.pay)) || (x.cat === 'card_old' && !(x.pay && credit.has(x.pay)))).reduce((n, x) => n + x.amount, 0),
    card,
    unpaid: exps.filter(unpaid).reduce((n, x) => n + x.amount, 0),
  };
  const name = (id: string) => {
    const c = d.cards.find((x) => x.id === id);
    return c ? cardLabel(c, d.cards, lang) : '';
  };
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const cards: CardBill[] = [
    ...d.cardPays.filter((p) => p.date.startsWith(ym)).map((p) => ({ id: p.id, card: name(p.cardId), date: p.date, amount: p.amount, old: r2(d.txs.filter((x) => x.payId === p.id && x.date.startsWith(ym)).reduce((n, x) => n + x.amount, 0)), paid: true })),
    // Kart ödemesine bağlı olmayan eski borç kayıtları
    ...items.filter((x) => x.type === 'expense' && x.cat === 'card_old' && !x.cardDue && !d.cardPays.some((p) => p.id === x.payId && p.date.startsWith(ym))).map((x) => ({ id: x.id, card: x.tag ?? '', date: x.date, amount: x.amount, old: x.amount, paid: true })),
    ...bills.filter((b) => b.due.date.startsWith(ym)).map((b) => ({ id: b.due.id, card: b.due.title, date: b.due.cardDueOn && b.due.cardDueOn > b.due.date ? b.due.cardDueOn : b.due.date, amount: b.due.amount, old: b.old, paid: false })),
  ].sort((a, b) => (a.date < b.date ? -1 : 1));
  return { items, income, opening, carry, expense, fixed, card, other, left, adjust, remaining: Math.round(left * 100) / 100, bySource, rows, cards };
}

// Harcama önerisinin üst sınırı: sabit gelir − sabit gider (+ ek gelir payı) − bu ay ödenen eski kart borçları
// − ödenecek eski kart borcu; ve hiçbir zaman Kalan bütçeden fazla değil. ≤ 0 ise öneri yok.
export function spendBase(mb: MonthBudget, plan: Plan, amt?: Plan) {
  const sug = computeSuggestion(mb.items, plan, amt);
  const cardOldPaid = mb.items.filter((x) => x.type === 'expense' && x.cat === 'card_old' && !x.fromPlan).reduce((n, x) => n + x.amount, 0);
  const cardNeed = 0; // kart ödemesi bütçeden düşmez (15 Ara kararı)
  const raw = sug.base - cardOldPaid - cardNeed;
  return { sug, cardOldPaid, cardNeed, raw, base: Math.min(raw, mb.remaining) };
}
