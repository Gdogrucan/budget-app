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
  nextDue: string; // gösterilecek son ödeme: son ekstrenin son ödemesi henüz geçmediyse o, geçtiyse bir sonraki
  daysToDue: number;
  balance: number; // banka kartı
  carryLeft: number; // ödenmemiş ekstreden kalan
  carryLate: boolean; // son ödeme günü geçti mi (geçtiyse faiz işliyor)
  base: number; // uygulamaya girilen harcamalar − ödemeler (açılış borcu hariç)
};

const dayDiff = (a: string, b: string) => Math.round((Date.parse(a + 'T12:00:00') - Date.parse(b + 'T12:00:00')) / 86400000);

export function cardStat(d: Data, c: Card, now = today()): CardStat {
  const txs = d.txs.filter((x) => x.pay === c.id && !x.fromPlan);
  const pays = d.cardPays.filter((x) => x.cardId === c.id);
  const sum = (a: { amount: number }[]) => a.reduce((s, x) => s + x.amount, 0);

  if (c.kind === 'debit') {
    const at = c.balanceAt ?? 0;
    // Taksit ve her ay tekrarlanan kayıtlar hesaptan 'Öde' / 'Geldi' denince çıkar/girer; ödenmemişler bakiyeyi değiştirmez
    // (ana ekranda artık ödenecekte görünmeyen, geçen aydan eski kayıtlar eskisi gibi giriş anında sayılır)
    const oldYm = monthAdd(now.slice(0, 7), -1);
    // Tek seferlik ileri tarihli kayıt (ör. 10 Ocak'ta gelecek prim) tarihi gelene ya da 'Geldi/Öde' denene kadar bakiyeyi değiştirmez;
    // tarihi gelince o gün sayılır (arada bakiye güncellendiyse de)
    const dayMs = (s: string) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))).getTime();
    const once = (x: (typeof txs)[number]) => (x.paid === false ? -1 : x.paid && x.paidTs ? x.paidTs : x.date > now ? -1 : Math.max(x.ts ?? 0, dayMs(x.date)));
    const when = (x: (typeof txs)[number]) => (x.inst || x.rid ? (x.paid ? x.paidTs ?? x.ts ?? 0 : x.date.slice(0, 7) < oldYm ? x.ts ?? 0 : -1) : once(x));
    const after = txs.filter((x) => when(x) > at);
    const out = d.cardPays.filter((x) => x.from === c.id && x.ts > at);
    // Para çek: hesaptan nakde aktarılan
    const drawn = (d.transfers ?? []).filter((x) => x.from === c.id && x.ts > at);
    const balance = (c.balance ?? 0) + sum(after.filter((x) => x.type === 'income')) - sum(after.filter((x) => x.type === 'expense')) - sum(out) - sum(drawn);
    return { used: 0, available: 0, ratio: 0, openPeriod: 0, lastStatement: 0, toPay: 0, lastCut: '', nextCut: '', due: '', nextDue: '', daysToDue: 0, balance, carryLeft: 0, carryLate: false, base: 0 };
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
  const base = sum(exp) - sum(pays);
  const used = Math.max(0, (c.opening ?? 0) + base);
  // Ödenmemiş ekstre: girildiği günden sonraki kart ödemeleri önce bundan düşer
  const carryLeft = Math.max(0, (c.carry ?? 0) - sum(pays.filter((x) => x.date >= (c.carryAt ?? ''))));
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
    nextDue: now <= due ? due : dueDay > cut ? occurrence(nextCut.slice(0, 7), dueDay) : occurrence(monthAdd(nextCut.slice(0, 7), 1), dueDay),
    daysToDue: dayDiff(due, now),
    balance: 0,
    carryLeft,
    // Ekstre bu dönemin son ödemesinden önce girildiyse ve son ödeme henüz gelmediyse faiz yok
    carryLate: c.carryDue ? !!c.carryRest || now > c.carryDue : !(now <= due && (c.carryAt ?? '') >= lastCut),
    base,
  };
}

// Limit çubuğu: çoğu boşken mavi, yarıyı geçince sarı, %80'i geçince kırmızı
export function limitColor(ratio: number) {
  if (ratio >= 0.8) return '#e74c3c';
  if (ratio >= 0.5) return '#f1c40f';
  return '#3b82f6';
}

// Kredi, avans, finansman ve gün grupları: taksit kayıtlarından özet
export type LoanGroup = {
  g: string;
  cat: string;
  tag: string;
  n: number;
  monthly: number; // sıradaki (yoksa son) taksit
  left: number; // bugünden sonraki taksit sayısı
  rest: number; // kalan taksitler toplamı
  next?: string;
  first: string;
  last: string;
  minI: number; // uygulamaya girilen ilk taksitin sırası (öncekiler girilmemiş)
  paidSum: number; // bugüne kadar ödenen taksitler (girilmemiş eski taksitler ilk taksit tutarında sayılır)
  payoff: number; // erken kapama ödemesi
  payDate?: string;
  principal?: number;
  fee?: number;
  late: number; // gecikmedeki taksit sayısı (ekranda görünen)
  lateExtra: number; // bunlardan kalan taksitlerin (rest) içinde olmayanlar; borca ayrıca eklenir
  deliver?: number;
  gunTurn?: number;
  gunGot?: { amount: number; date: string }; // gün: sıra gelince alınan para (eski tek tur)
  gunN?: number;
  gunAt?: number;
  paidRec: number; // uygulamaya girilmiş ve vadesi geçmiş taksitler
  gunGotSum: number; // gün: bugüne kadar alınan paralar
  gunNext?: string; // gün: sıradaki alış tarihi
  pay?: string;
};
function dayOf(ts: number) {
  const t = new Date(ts);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
export function loanGroups(d: Data, now = today()): LoanGroup[] {
  const map: Record<string, LoanGroup> = {};
  for (const x of d.txs) {
    if (!x.inst || !['debt', 'advance', 'finance', 'gun'].includes(x.cat ?? '')) continue;
    const g = (map[x.inst.g] ??= {
      g: x.inst.g,
      cat: x.cat ?? 'debt',
      tag: x.tag ?? '',
      n: x.inst.n,
      monthly: x.amount,
      left: 0,
      rest: 0,
      first: x.date,
      last: x.date,
      minI: x.inst.i,
      paidSum: 0,
      payoff: 0,
      principal: x.principal,
      fee: x.fee,
      late: x.late ?? 0,
      lateExtra: x.late ?? 0,
      deliver: x.deliver,
      gunTurn: x.gunTurn,
      gunN: x.gunN,
      gunAt: x.gunAt,
      paidRec: 0,
      gunGotSum: 0,
      pay: x.pay,
    });
    if (x.date > g.last) g.last = x.date;
    if (x.date < g.first) g.first = x.date;
    if (x.inst.i < g.minI) g.minI = x.inst.i;
    // Vadesinden önce 'Öde' denen taksit kalan borçtan düşer
    if (x.date >= now && !x.paid) {
      g.left += 1;
      g.rest += x.amount;
      // Gecikip ileri tarihe ertelenen taksit zaten kalanların içinde: gecikme sayısıyla ikinci kez borca eklenmez.
      // Gecikme sayısı girildikten sonra vadesi gelip ertelenen taksit o sayıya dahil değildir (listede olmayan eski borç kaybolmasın)
      if (x.deferred && x.deferred < (x.lateAt ?? (x.ts ? dayOf(x.ts) : '')) && g.lateExtra > 0) g.lateExtra -= 1;
      if (!g.next || x.date < g.next) {
        g.next = x.date;
        g.monthly = x.amount;
      }
    } else {
      g.paidSum += x.amount;
      g.paidRec += x.amount;
    }
  }
  for (const x of d.txs) {
    // Bütün taksitleri silinmiş (kapama günü ya da sonrası) kredi: kapama kaydındaki özetten
    if (x.closeOf && !map[x.closeOf] && x.snap) {
      map[x.closeOf] = { g: x.closeOf, cat: x.cat ?? 'debt', tag: (x.tag ?? '').replace(/ · (erken kapama|early payoff)$/, ''), n: x.snap.n, monthly: x.snap.monthly, left: 0, rest: 0, first: x.snap.first, last: x.date, minI: x.snap.minI, paidSum: 0, payoff: 0, principal: x.snap.principal, fee: x.snap.fee, late: 0, lateExtra: 0, pay: x.pay, paidRec: 0, gunGotSum: 0 };
    }
    if (x.closeOf && map[x.closeOf]) {
      map[x.closeOf].payoff += x.amount;
      map[x.closeOf].payDate = x.date;
    }
    if (x.gunG && map[x.gunG]) {
      const g = map[x.gunG];
      g.gunGot = { amount: x.amount, date: x.date };
      if (x.date <= now) g.gunGotSum += x.amount;
      else if (!g.gunNext || x.date < g.gunNext) g.gunNext = x.date;
    }
  }
  for (const g of Object.values(map)) {
    if (!g.next) g.monthly = d.txs.find((x) => x.inst?.g === g.g && x.date === g.last)?.amount ?? g.monthly;
    // Uygulamaya ortadan başlandıysa önceki taksitler ödenmiş ve aynı tutarda sayılır
    const firstAmt = d.txs.filter((x) => x.inst?.g === g.g).sort((a, b) => a.inst!.i - b.inst!.i)[0]?.amount ?? g.monthly;
    g.paidSum += (g.minI - 1) * firstAmt;
    // Gecikmedeki taksitler henüz ödenmedi
    g.paidSum -= g.lateExtra * g.monthly;
  }
  return Object.values(map);
}

// Gün: koyduğun para − aldığın para. Artıysa alacaklısın, eksiyse borçlusun.
// Yeni gün (gunN): kendi sıranda ödemezsin, diğerlerinin payını alırsın; tur tekrar edebilir.
export function gunPosition(g: LoanGroup, now = today()) {
  if (g.gunN && g.gunTurn) {
    const N = g.gunN;
    const at = g.gunAt ?? 1;
    let pre = 0;
    for (let m = 1; m < at; m++) pre += ((m - 1) % N) + 1 === g.gunTurn ? -(N - 1) * g.monthly : g.monthly;
    return pre + g.paidRec - g.gunGotSum;
  }
  const got = g.gunGot && g.gunGot.date <= now ? g.gunGot.amount : 0;
  // Eski tek turlu gün: sıran uygulamaya girmeden geçtiyse para önceden alınmıştır
  const before = !g.gunGot && (g.gunTurn ?? 0) < g.minI ? g.monthly * g.n : 0;
  return g.paidSum - got - before;
}

// ---- Kart faiz sayacı ----
// TCMB'nin ilan ettiği TL kredi kartı azami aylık akdi faiz oranları, dönem borcuna göre kademeli.
// 1 Aralık 2026'dan itibaren geçerli. TCMB oranı değiştirince sadece burası güncellenir.
export const TR_CARD_RATES = {
  from: '2026-12-01',
  tiers: [
    { upTo: 30000, rate: 3.08 },
    { upTo: 180000, rate: 3.58 },
    { upTo: Number.POSITIVE_INFINITY, rate: 4.08 },
  ],
};
// Faize eklenen vergiler (Türkiye): KKDF %15 + BSMV %15
export const TR_CARD_TAX = 0.3;

export function defaultCardRate(statement: number) {
  return TR_CARD_RATES.tiers.find((t) => statement < t.upTo)?.rate ?? TR_CARD_RATES.tiers[TR_CARD_RATES.tiers.length - 1].rate;
}

export type CardInterest = {
  left: number; // faiz işleyen kalan tutar
  start: string; // faizin bu dönem için başladığı gün
  days: number; // bugüne kadar geçen gün
  soFar: number; // bugüne kadar işleyen tahmini faiz (vergiler dahil)
  stmtDate: string; // faizin yansıyacağı sonraki ekstre (kesim) günü
  stmtDays: number;
  toStmt: number; // sonraki ekstreye yansıyacak tahmini faiz (vergiler dahil)
  rate: number; // aylık %
  custom: boolean; // oran kullanıcının
  tax: number;
  stmtTotal: number; // kademe için kullanılan dönem borcu
};

// Son ödeme günü geçmiş ve tamamı ödenmemiş ekstre için tahmini faiz. Basit günlük hesap:
// kalan × aylık oran × gün / 30 × (1 + vergi). Bankanın hesabı biraz farklı olabilir; ekranda "tahmini" yazar.
// TL dışında varsayılan oran yok: kullanıcı kart ayarında oran girerse vergisiz hesaplanır.
export function cardInterest(d: Data, c: Card, st: CardStat = cardStat(d, c), now = today()): CardInterest | null {
  if (c.kind !== 'credit') return null;
  // Ana sayfadaki gibi: elle girilen ödenmemiş ekstre varsa o, yoksa uygulamadaki son ekstrenin kalanı
  const useCarry = st.carryLeft > 0.005;
  const late = useCarry ? st.carryLate : now > st.due;
  const left = useCarry ? st.carryLeft : st.toPay;
  if (!late || left < 1) return null;
  const tl = d.currency === 'TRY';
  const custom = typeof c.rate === 'number' && isFinite(c.rate) && c.rate > 0;
  if (!custom && !tl) return null;
  // Kademe dönem borcuna (ekstre tutarına) göre, kart limitine göre değil
  const stmtTotal = Math.max(st.lastStatement, left, useCarry ? c.carry ?? 0 : 0);
  const rate = custom ? (c.rate as number) : defaultCardRate(stmtTotal);
  const tax = tl ? TR_CARD_TAX : 0;
  // Bu dönemin faizi: son ödeme günü geçtiyse o günden, değilse (önceki dönemden kalan) son kesimden başlar
  const start = now > st.due ? st.due : st.lastCut;
  const days = Math.max(0, dayDiff(now, start));
  const stmtDays = Math.max(days, dayDiff(st.nextCut, start));
  const f = (n: number) => Math.round(((left * rate) / 100) * (n / 30) * (1 + tax) * 100) / 100;
  return { left, start, days, soFar: f(days), stmtDate: st.nextCut, stmtDays, toStmt: f(stmtDays), rate, custom, tax, stmtTotal };
}

// ---- Asgari ödeme ve yaklaşık faiz (Bütçe sayfası) ----
// BDDK: asgari ödeme oranı kart limitine göre. Oran değişince sadece burası güncellenir.
export const TR_CARD_MIN = [
  { upTo: 100000, pct: 20 },
  { upTo: 200000, pct: 30 },
  { upTo: Number.POSITIVE_INFINITY, pct: 40 },
];
// Gecikme faizi = akdi faiz + 0,30 puan (TCMB). Kontrol edilmeli; tek yerden değişir.
export const TR_CARD_LATE_ADD = 0.3;
export function minPayment(c: Card, stmt: number) {
  const pct = TR_CARD_MIN.find((t) => (c.limit ?? 0) <= t.upTo)?.pct ?? 40;
  return Math.round(((stmt * pct) / 100) * 100) / 100;
}
// Bu ay ödenecek ekstre: elle girilen ödenmemiş ekstre, yoksa uygulamadaki harcamalardan kesilen son ekstrenin kalanı
export function cardDueNow(d: Data, c: Card, st: CardStat = cardStat(d, c)) {
  return st.carryLeft > 0.005 ? st.carryLeft : st.toPay;
}
// Seçilen ödemeye göre gelecek ekstreye yansıyacak yaklaşık faiz (aylık, vergiler dahil).
// Tamamı: faiz yok. Asgari ve üstü: kalana akdi faiz. Asgarinin altı: eksik kısma gecikme faizi + kalana akdi.
export function approxInterest(d: Data, c: Card, due: number, paid: number) {
  if (paid >= due - 0.005) return 0;
  const tl = d.currency === 'TRY';
  const custom = typeof c.rate === 'number' && isFinite(c.rate) && c.rate > 0;
  if (!custom && !tl) return 0;
  const rate = custom ? (c.rate as number) : defaultCardRate(due);
  const tax = tl ? TR_CARD_TAX : 0;
  const min = minPayment(c, due);
  const rest = due - Math.max(paid, 0);
  const short = Math.max(0, min - paid);
  const f = (amt: number, r: number) => ((amt * r) / 100) * (1 + tax);
  return Math.round((f(rest, rate) + f(short, TR_CARD_LATE_ADD)) * 100) / 100;
}
// Elde nakit: Para çek ile çekilenler − ilk çekişten sonra nakitle (hesap/kart seçmeden) ödenen giderler
export function cashOnHand(d: Data) {
  const tr = d.transfers ?? [];
  if (!tr.length) return 0;
  const t0 = Math.min(...tr.map((x) => x.ts));
  const tdy = today();
  const spent = d.txs
    .filter((x) => x.type === 'expense' && !x.pay && !x.fromPlan && !x.recon && !x.oldDebtOf && (x.ts ?? 0) >= t0 && x.paid !== false && (x.date <= tdy || x.paid))
    .reduce((n, x) => n + x.amount, 0);
  return Math.round((tr.reduce((n, x) => n + x.amount, 0) - spent) * 100) / 100;
}
