// Nakit akışı: ana sayfanın rakamları (24 Ara kararı). Para hesaptan ne zaman çıkıyorsa o ayda sayılır:
// kartla harcama ekstresinin son ödeme gününde, kart ödemesi ödendiği gün. Devir = geçen aydan elde kalan para.
// Bütçe sayfası ayrı mantıktadır (budget.ts): kartla harcama orada çekildiği ayda sayılır.
import type { Card, CardPay, Data, Item } from './store';
import { cardCut, firstMonth, monthAdd, monthItems, occurrence, today } from './store';
import { cardStat } from './cards';
import { OPENING_CAT } from './categories';
import { cardLabel } from './names';

type Priced = { amount: number };
const sum = (a: Priced[]) => a.reduce((n, x) => n + x.amount, 0);
const r2 = (n: number) => Math.round(n * 100) / 100;

const cutDay = (c: Card) => c.cutDay ?? 1;
const dueDay = (c: Card) => c.dueDay ?? cutDay(c);
// Bu kesimin son ödeme günü
function dueOfCut(c: Card, cut: string) {
  const ym = cut.slice(0, 7);
  return occurrence(dueDay(c) > cutDay(c) ? ym : monthAdd(ym, 1), dueDay(c));
}
function lastCutAt(c: Card, day: string) {
  const own = occurrence(day.slice(0, 7), cutDay(c));
  return own <= day ? own : occurrence(monthAdd(day.slice(0, 7), -1), cutDay(c));
}

const chargesOf = (d: Data, c: Card) => d.txs.filter((x) => x.type === 'expense' && x.pay === c.id && !x.fromPlan && !x.planHidden);

// Elle girilen ekstre borcu (carry): hangi güne kadarki harcamaları içeriyor (cover), son ödemesi ne zaman (due),
// yoksa önceki ekstreden ödenmeyip kalan borç mu (rest)
export function carryInfo(d: Data, c: Card): { cover: string; due: string; rest: boolean } | null {
  if (c.carry === undefined || !c.carryAt) return null;
  const at = c.carryAt;
  if (c.carryCover && c.carryDue) return { cover: c.carryCover, due: c.carryDue, rest: !!c.carryRest };
  const cut = lastCutAt(c, at);
  const due0 = dueOfCut(c, cut);
  if (at <= due0) return { cover: cut, due: due0, rest: false };
  // O ekstrenin son ödemesi geçtikten sonra girildi: bir sonraki son ödeme gününde ödenir
  const due = dueOfCut(c, occurrence(monthAdd(cut.slice(0, 7), 1), cutDay(c)));
  // Kesimden hemen önce 'Ekstreleri gir' ile yazılan dönem borcu o güne kadarki harcamaları da içerir (iki kez sayılmasın)
  const since = sum(chargesOf(d, c).filter((x) => x.date > cut && x.date <= at));
  const whole = d.budgetReady?.[at.slice(0, 7)] === 'entered' && since > 0 && c.carry >= since;
  return { cover: whole ? at : cut, due, rest: !whole };
}

// Kartların bugünden sonraki ödemeleri: kart ve son ödeme günü başına bir satır.
// Kesilmiş ekstre + kesilmemiş dönemin şimdiye kadarki harcamaları (taksit ve kartla tekrarlananlar kendi ekstresinde)
export function cardDues(d: Data, upTo: string, lang: 'tr' | 'en'): Item[] {
  const t = today();
  const cur = t.slice(0, 7);
  const virt: Item[] = [];
  if (d.recs.some((r) => r.pay && r.type === 'expense')) for (let m = cur; m <= upTo; m = monthAdd(m, 1)) virt.push(...monthItems(d, m).filter((x) => x.virtual && x.type === 'expense'));
  const out: Item[] = [];
  for (const c of d.cards) {
    if (c.kind !== 'credit') continue;
    const st = cardStat(d, c);
    const charges = [...chargesOf(d, c), ...virt.filter((x) => x.pay === c.id)];
    const pays = d.cardPays.filter((p) => p.cardId === c.id);
    const info = carryInfo(d, c);
    let owed: number; // kesilmiş ekstreden kalan
    let due: string;
    let excess: number; // ekstreden fazla ödenen, açık dönemden düşer
    if (info) {
      const cutSum = sum(charges.filter((x) => x.date > info.cover && x.date <= st.lastCut));
      owed = (c.carry ?? 0) + cutSum - sum(pays.filter((p) => p.date >= c.carryAt!));
      due = cutSum > 0.005 ? st.due : info.due;
      excess = Math.max(0, -owed);
    } else {
      owed = st.toPay;
      due = st.due;
      excess = Math.max(0, sum(pays.filter((p) => p.date > st.lastCut).map((p) => ({ amount: inAppPart(d, p) }))) - st.lastStatement);
    }
    const lastIn = info && info.cover > st.lastCut ? info.cover : st.lastCut;
    const rows: Record<string, { amount: number; owed: number; upto: string; raw?: string; openCut?: string; late?: boolean }> = {};
    if (owed > 0.005) {
      const raw = due;
      if (c.deferYm && c.deferYm >= cur && c.deferYm > due.slice(0, 7)) due = occurrence(c.deferYm, dueDay(c));
      rows[due] = { amount: owed, owed, upto: lastIn, raw, late: due < t };
    }
    const open: Record<string, number> = {};
    for (const x of charges) {
      if (x.date <= lastIn) continue;
      const cut = cardCut(d, x)!;
      open[cut] = (open[cut] ?? 0) + x.amount;
    }
    for (const cut of Object.keys(open).sort()) {
      const used = Math.min(excess, Math.max(0, open[cut]));
      excess -= used;
      const amt = open[cut] - used;
      const k = dueOfCut(c, cut);
      const r = rows[k];
      rows[k] = { amount: (r?.amount ?? 0) + amt, owed: r?.owed ?? 0, upto: cut, raw: r?.raw, openCut: cut, late: r?.late };
    }
    for (const [k, r] of Object.entries(rows)) {
      if (r.amount <= 0.005) continue;
      const tag = cardLabel(c, d.cards, lang);
      out.push({
        id: `carddue-${c.id}-${k}`,
        type: 'expense',
        title: tag,
        cat: 'card_old',
        tag,
        amount: r2(r.amount),
        date: r.late ? t : k,
        by: '',
        cardDue: c.id,
        cardUpto: r.upto,
        cardOwed: r2(r.owed),
        cardDueOn: r.openCut ? k : r.raw ?? k,
        ...(r.openCut ? { cutOn: r.openCut } : {}),
        ...(r.late ? { late: 1 } : {}),
      });
    }
  }
  return out;
}

// Kartın sıradaki ekstresi: ödeneceklerdeki ilk satırı; hiç borcu yoksa tutarı 0 olan boş satır
export function nextDue(d: Data, c: Card, lang: 'tr' | 'en'): Item {
  const t = today();
  const row = cardDues(d, monthAdd(t.slice(0, 7), 1), lang)
    .filter((x) => x.cardDue === c.id)
    .sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  if (row) return row;
  const st = cardStat(d, c);
  const closed = t <= st.due; // son kesilen ekstrenin ödemesi geçmedi; geçtiyse sıradaki kesim
  const due = closed ? st.due : dueOfCut(c, st.nextCut);
  const tag = cardLabel(c, d.cards, lang);
  return { id: `carddue-${c.id}-${due}`, type: 'expense', title: tag, cat: 'card_old', tag, amount: 0, date: due, by: '', cardDue: c.id, cardUpto: closed ? st.lastCut : st.nextCut, cardOwed: 0, cardDueOn: due, ...(closed ? {} : { cutOn: st.nextCut }) };
}

// Satırın tutarı düzeltilince karta yazılacaklar ('Ekstreleri gir' de aynı kaydı kullanır). Yazılan, satırda görünen tutardır:
// bugün yapılmış ödeme ve bu ekstreye girecek ileri tarihli taksitler carry'den ayıklanır, yoksa iki kez sayılırlar.
export function stmtPatch(d: Data, c: Card, row: Item, amount: number, lang: 'tr' | 'en'): Partial<Card> {
  const t = today();
  const st = cardStat(d, c);
  const y = new Date(t + 'T12:00:00');
  y.setDate(y.getDate() - 1);
  const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  const cut = (row.cardUpto ?? st.lastCut) <= st.lastCut; // ekstresi kesilmiş mi
  const info = carryInfo(d, c);
  const base: Partial<Card> = {
    carryAt: t,
    // Kesilmemiş dönemde dün: bugün sonradan girilecek harcama da üstüne eklensin
    carryCover: cut || yesterday < st.lastCut ? st.lastCut : yesterday,
    // Ertelenmiş kesilmiş ekstre ertelendiği ayda kalır (deferYm); kesilmemişte satırın kendi günü
    carryDue: cut ? row.cardDueOn ?? row.date : row.date,
    carryRest: cut && !!info?.rest && (c.carryAt ?? '') >= st.lastCut,
    ...(cut ? {} : { deferYm: undefined }),
  };
  // Aynı satıra düşen diğer kayıtların payı: büyük bir tutarla hesaplatıp farkı alınır
  const probe = 1e9;
  const c2 = { ...c, ...base, carry: probe };
  const got = cardDues({ ...d, cards: d.cards.map((x) => (x.id === c.id ? c2 : x)) }, monthAdd(row.date.slice(0, 7), 1), lang).find((x) => x.id === row.id)?.amount ?? probe;
  return { ...base, carry: r2(amount - (got - probe)) };
}

// Kart ödemesinin uygulamaya girilmiş harcamalara giden kısmı (gerisi eski borç: card_old gideri olarak ayrıca kayıtlı)
function inAppPart(d: Data, p: CardPay) {
  return Math.max(0, r2(p.amount - sum(d.txs.filter((x) => x.payId === p.id))));
}

// Yapılmış kart ödemeleri ana sayfada tek satır: eski borç kısmı ayrı kayıtsa da ödemenin tamamı gösterilir
export function cardPaidItems(d: Data, ym: string, lang: 'tr' | 'en'): Item[] {
  return d.cardPays
    .filter((p) => p.date.startsWith(ym) && inAppPart(d, p) > 0.005)
    .map((p) => {
      const c = d.cards.find((x) => x.id === p.cardId);
      const tag = c ? cardLabel(c, d.cards, lang) : '';
      return { id: 'cp-' + p.id, type: 'expense' as const, title: tag, cat: 'card_old', tag, amount: p.amount, date: p.date, by: '', payId: p.id, paid: true, ...(p.from ? { pay: p.from } : {}) };
    });
}

export type CashMonth = {
  dues: Item[]; // bu ay ödenecek kart ekstreleri
  income: number; // açılış hariç
  opening: number;
  carry: number; // geçen aydan kalan para
  expense: number; // hesaptan çıkan / çıkacak (kart ekstreleri dahil, kartla harcama hariç)
  cardSpend: number; // bu ay kartla harcanan (bilgi; ödeneceği ayda düşer)
  nextCard: number; // gelecek ay ödenecek kart borcu
  remaining: number;
};

export function cashMonth(d: Data, ym: string, lang: 'tr' | 'en'): CashMonth {
  const cur = today().slice(0, 7);
  const credit = new Set(d.cards.filter((c) => c.kind === 'credit').map((c) => c.id));
  const next = monthAdd(ym, 1);
  const all = cardDues(d, next > cur ? next : cur, lang);
  const inYm = (m: string) => all.filter((x) => x.date.startsWith(m));
  const flow = (m: string) => {
    const items = monthItems(d, m);
    const exps = items.filter((x) => x.type === 'expense' && !x.fromPlan);
    const viaCard = (x: Item) => !!x.pay && credit.has(x.pay);
    const paid = d.cardPays.filter((p) => p.date.startsWith(m)).reduce((n, p) => n + inAppPart(d, p), 0);
    return {
      income: sum(items.filter((x) => x.type === 'income' && x.cat !== OPENING_CAT)),
      opening: sum(items.filter((x) => x.type === 'income' && x.cat === OPENING_CAT)),
      expense: sum(exps.filter((x) => !viaCard(x))) + paid + sum(inYm(m)),
      cardSpend: sum(exps.filter(viaCard)),
    };
  };
  let carry = 0;
  const first = firstMonth(d);
  if (first)
    for (let m = first; m < ym; m = monthAdd(m, 1)) {
      const f = flow(m);
      carry += f.income + f.opening - f.expense;
    }
  const f = flow(ym);
  return { ...f, dues: inYm(ym), carry: r2(carry), nextCard: r2(sum(inYm(next))), remaining: r2(f.income + f.opening + carry - f.expense) };
}

// Kart ödemesinin eski borca giden kısmı: önce uygulamaya girilmiş ve ödenmemiş harcamalar kapanır
// (bütçeden zaten düştüler), sadece artanı uygulama öncesi borçtur ve ödendiği ay gider sayılır.
export function oldDebtPart(d: Data, c: Card, amount: number, upto: string) {
  const booked = sum(d.txs.filter((x) => x.oldDebtOf === c.id));
  const paidInApp = sum(d.cardPays.filter((p) => p.cardId === c.id)) - booked;
  const unpaid = Math.max(0, sum(chargesOf(d, c).filter((x) => x.date <= upto)) - Math.max(0, paidInApp));
  const oldLeft = Math.max(0, (c.opening ?? 0) - booked);
  return r2(Math.max(0, Math.min(oldLeft, amount - unpaid)));
}

// Ödenecek ekstrelerin eski borç kısmı: uygulamaya harcama olarak girilmemiş borç (kullanmaya başlamadan önceki ya da
// bankanın ekstrede fazladan gösterdiği). Bütçeye hiçbir ayda yazılmadığı için ödeneceği ayın planlanan gideridir.
// oldDebtPart ile aynı kural (ödenince aynı tutar gider olur): önce girilmiş harcamalar kapanır, artanı eski borçtur.
export function dueOldParts(d: Data, upTo: string, lang: 'tr' | 'en'): { due: Item; old: number }[] {
  const cur = today().slice(0, 7);
  const dues = cardDues(d, upTo, lang).sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));
  const out: { due: Item; old: number }[] = [];
  for (const c of d.cards) {
    const own = dues.filter((x) => x.cardDue === c.id);
    if (!own.length) continue;
    // Kartla ödenen tekrarların (abonelik) henüz oluşmamış ayları da harcamadır, eski borç sanılmasın
    const virt: Item[] = [];
    if (d.recs.some((r) => r.pay === c.id && r.type === 'expense')) for (let m = cur; m <= upTo; m = monthAdd(m, 1)) virt.push(...monthItems(d, m).filter((x) => x.virtual && x.type === 'expense' && x.pay === c.id));
    let cum = 0;
    let done = 0;
    let upto = '';
    for (const due of own) {
      cum += due.amount;
      if ((due.cardUpto ?? '') > upto) upto = due.cardUpto ?? '';
      const last = upto;
      const total = oldDebtPart(d, c, cum - sum(virt.filter((x) => x.date <= last)), last);
      const old = Math.max(0, r2(total - done));
      done += old;
      out.push({ due, old });
    }
  }
  return out;
}
