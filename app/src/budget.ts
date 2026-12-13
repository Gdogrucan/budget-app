// Ayın bütçe rakamları: Ana sayfa üst bandı ve Bütçe sayfası aynı hesabı kullanır.
// Kartla harcama ekstre kesildiği ayda bütçeye girer (store.monthItems 'budget').
import type { Card, Data, Item } from './store';
import { carryFor, cardCut, monthItems, today } from './store';
import { cardStat, cardDueNow, minPayment, approxInterest } from './cards';
import { computeSuggestion } from './Suggest';
import type { Plan } from './store';
import type { CardStat } from './cards';
import { FIXED_CATS, OPENING_CAT, groupOf } from './categories';
import { cardLabel } from './names';

// Kartların ödenmemiş ekstreleri: ödenecek sanal kalemler ('Öde' deyince kart ödemesi olur).
// Uygulamadaki harcamalardan kesilen ekstre (cardStmt) bütçeye harcamalarla zaten girdi, tekrar sayılmaz.
// Elle girilen ekstrede (carry) aynı döneme uygulamada girilmiş harcamalar düşülerek sayılır (budgetAmt).
export function cardDueItems(d: Data, ym: string, lang: 'tr' | 'en'): Item[] {
  const cur = today().slice(0, 7);
  const tdy0 = today();
  return d.cards
    .filter((c) => c.kind === 'credit')
    .map((c) => ({ c, st: cardStat(d, c) }))
    .map(({ c, st }) => ({ c, st, stmt: st.carryLeft <= 0.005 && st.toPay > 0.005 }))
    .filter(({ c, st, stmt }) => (st.carryLeft > 0.005 || stmt) && ym === (c.deferYm && c.deferYm > cur ? c.deferYm : cur))
    .map(({ c, st, stmt }) => {
      const late = stmt ? tdy0 > st.due : st.carryLate;
      const inApp = !stmt && (c.carryAt ?? '') > st.lastCut ? st.lastStatement : 0;
      return {
        id: 'carddue-' + c.id,
        type: 'expense' as const,
        title: cardLabel(c, d.cards, lang),
        cat: 'card_old',
        tag: cardLabel(c, d.cards, lang),
        amount: Math.round((stmt ? st.toPay : st.carryLeft) * 100) / 100,
        budgetAmt: stmt ? 0 : Math.max(0, Math.round((st.carryLeft - inApp) * 100) / 100),
        date: c.deferYm && c.deferYm > cur ? `${c.deferYm}-01` : late ? today() : st.due,
        by: '',
        cardDue: c.id,
        ...(stmt ? { cardStmt: true } : {}),
        ...(late ? { late: 1 } : {}),
      };
    });
}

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
  dues: Item[];
  income: number; // açılış hariç
  opening: number;
  carry: number;
  expense: number; // bütçeye giren gider (kartla harcama kesimde)
  fixed: number;
  card: number; // kartla harcama + elle girilen ekstreler
  other: number;
  left: number; // seçimlerden önce kalan
  adjust: number; // kart ödeme seçimi: ödenmeyen kısım bütçeye döner, yaklaşık faiz düşer
  remaining: number; // Kalan bütçe
  bySource: { cash: number; bank: number; card: number; unpaid: number };
  rows: CardRow[];
};

export function monthBudget(d: Data, ym: string, lang: 'tr' | 'en'): MonthBudget {
  const items = monthItems(d, ym);
  const dues = cardDueItems(d, ym, lang);
  const credit = new Set(d.cards.filter((c) => c.kind === 'credit').map((c) => c.id));
  const debit = new Set(d.cards.filter((c) => c.kind === 'debit').map((c) => c.id));
  const income = items.filter((x) => x.type === 'income' && x.cat !== OPENING_CAT).reduce((n, x) => n + x.amount, 0);
  const opening = items.filter((x) => x.type === 'income' && x.cat === OPENING_CAT).reduce((n, x) => n + x.amount, 0);
  const carry = carryFor(d, ym);
  const exps = items.filter((x) => x.type === 'expense' && !x.fromPlan);
  // Kart: kartla harcama + eski kart borcuna ödemeler + elle girilen ekstreler
  const viaCard = (x: Item) => !!cardCut(d, x) || x.cat === 'card_old';
  const isFixed = (x: Item) => FIXED_CATS.includes(x.cat ?? '') || groupOf(x.cat) === 'fixed';
  const dueSum = dues.reduce((n, x) => n + ((x as Item & { budgetAmt?: number }).budgetAmt ?? 0), 0);
  const card = exps.filter(viaCard).reduce((n, x) => n + x.amount, 0) + dueSum;
  const fixed = exps.filter((x) => !viaCard(x) && isFixed(x)).reduce((n, x) => n + x.amount, 0);
  const other = exps.filter((x) => !viaCard(x) && !isFixed(x)).reduce((n, x) => n + x.amount, 0);
  const expense = fixed + card + other;
  const left = income + opening + carry - expense;
  const rows = ym === today().slice(0, 7) ? cardRows(d) : [];
  const adjust = rows.reduce((n, r) => n + (r.due - r.pay) - r.interest, 0);
  // Gider nereden çıktı: kart (yukarıdaki), banka, nakit; henüz ödenmemişler ayrı
  const t = today();
  const unpaid = (x: Item) => !viaCard(x) && (x.paid === false || (!x.paid && (x.date > t || !!x.inst || !!x.rid || !!x.virtual)));
  const rest = exps.filter((x) => !viaCard(x) && !unpaid(x));
  const bySource = {
    cash: rest.filter((x) => !x.pay || (!credit.has(x.pay) && !debit.has(x.pay))).reduce((n, x) => n + x.amount, 0),
    bank: rest.filter((x) => x.pay && debit.has(x.pay)).reduce((n, x) => n + x.amount, 0),
    card,
    unpaid: exps.filter(unpaid).reduce((n, x) => n + x.amount, 0),
  };
  return { items, dues, income, opening, carry, expense, fixed, card, other, left, adjust: Math.round(adjust * 100) / 100, remaining: Math.round((left + adjust) * 100) / 100, bySource, rows };
}

// Harcama önerisinin üst sınırı: sabit gelir − sabit gider (+ ek gelir payı) − bu ay ödenen eski kart borçları
// − kart ödemeleri (seçime göre, faiz dahil); ve hiçbir zaman Kalan bütçeden fazla değil. ≤ 0 ise öneri yok.
export function spendBase(mb: MonthBudget, plan: Plan, amt?: Plan) {
  const sug = computeSuggestion(mb.items, plan, amt);
  const cardOldPaid = mb.items.filter((x) => x.type === 'expense' && x.cat === 'card_old' && !x.fromPlan).reduce((n, x) => n + x.amount, 0);
  const own = (id: string) => (mb.dues.find((x) => x.cardDue === id) as (Item & { budgetAmt?: number }) | undefined)?.budgetAmt ?? 0;
  const part = (r: CardRow, pay: number, interest: number) => (r.due > 0 ? own(r.c.id) * (pay / r.due) : 0) + interest;
  const cardNeed = mb.rows.reduce((n, r) => n + part(r, r.pay, r.interest), 0);
  const raw = sug.base - cardOldPaid - cardNeed;
  return { sug, cardOldPaid, cardNeed, raw, base: Math.min(raw, mb.remaining), part };
}
