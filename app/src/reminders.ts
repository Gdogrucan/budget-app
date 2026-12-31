import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { money, monthAdd, occurrence, recAmount, today } from './store';
import type { Card, Rec, Tx } from './store';

// Web'de zamanlanmış bildirim yok
export const REMINDERS = Platform.OS !== 'web';

const CHANNEL = 'payments';
const HOUR = 9;
const PREFIX = 'rec-';
// iOS bekleyen bildirim sayısını sınırlar; tek seferlik hatırlatmalara da yer kalsın
const MAX_RECURRING = 48;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const TITLES: Record<string, { tr: string; en: string }> = {
  salary: { tr: 'Maaşın geldi mi?', en: 'Did your salary arrive?' },
  rent_in: { tr: 'Kira gelirin geldi mi?', en: 'Did your rent income arrive?' },
  side: { tr: 'Ek gelirin geldi mi?', en: 'Did your side income arrive?' },
  invest_in: { tr: 'Yatırım getirin geldi mi?', en: 'Did your investment return arrive?' },
  housing: { tr: 'Kira / konut ödeme günü', en: 'Rent & housing payment due' },
  grocery: { tr: 'Market ödemesi günü', en: 'Groceries payment due' },
  bills: { tr: 'Fatura son ödeme günü', en: 'Bill payment due' },
  transport: { tr: 'Ulaşım ödemesi günü', en: 'Transport payment due' },
  card: { tr: 'Kredi kartı son ödeme günü', en: 'Credit card payment due' },
  invest: { tr: 'Yatırım günü', en: 'Investment day' },
  health: { tr: 'Sağlık ödemesi günü', en: 'Health payment due' },
  education: { tr: 'Eğitim ödemesi günü', en: 'Education payment due' },
  fun: { tr: 'Eğlence ödemesi günü', en: 'Entertainment payment due' },
  subs: { tr: 'Abonelik ödeme günü', en: 'Subscription payment due' },
  debt: { tr: 'Kredi taksiti son ödeme günü', en: 'Loan installment due' },
  advance: { tr: 'Nakit avans taksiti günü', en: 'Cash advance installment due' },
  finance: { tr: 'Finansman taksiti son ödeme günü', en: 'Savings finance installment due' },
  gun: { tr: 'Gün ödemesi', en: 'Paluwagan contribution due' },
};

type Entry = { type: 'income' | 'expense'; cat: string; tag: string; amount: number };

function content(e: Entry, lang: string, currency: string) {
  const l = lang.startsWith('tr') ? 'tr' : 'en';
  const fallback =
    e.type === 'income'
      ? { tr: 'Beklediğin gelir geldi mi?', en: 'Did your income arrive?' }
      : { tr: 'Ödeme günü', en: 'Payment due' };
  return {
    title: (TITLES[e.cat] ?? fallback)[l],
    body: [
      [e.tag, e.amount ? money(e.amount, currency) : ''].filter(Boolean).join(' · '),
      // Maaş günü: bütçe ancak kart ekstreleri ve ödemeler girilince doğru çıkar
      e.type === 'income' && e.cat === 'salary' ? (l === 'tr' ? 'Kart ekstrelerini ve bu ayın ödemelerini de gir.' : 'Also enter your card statements and this month\'s payments.') : '',
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

function at(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, HOUR, 0, 0);
}

async function ready() {
  // Android 13+ izin penceresi ancak bir kanal varsa açılır
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Ödeme ve gelir / Payments',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
  return perm.granted;
}

function trigger(date: Date): Notifications.DateTriggerInput {
  return { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL };
}

// Tek seferlik, ileri tarihli kayıt
export async function remindOnce(e: Entry, date: string, lang: string, currency: string) {
  if (!REMINDERS) return undefined;
  try {
    const when = at(date);
    if (when.getTime() <= Date.now() || !(await ready())) return undefined;
    return await Notifications.scheduleNotificationAsync({ content: content(e, lang, currency), trigger: trigger(when) });
  } catch {
    return undefined;
  }
}

// Önümüzdeki 12 ay içindeki tekrarlar, en yakın tarihten başlayarak
export function upcoming(recs: Rec[]) {
  const tdy = today();
  const cur = tdy.slice(0, 7);
  const out: { rec: Rec; date: string }[] = [];
  for (const rec of recs) {
    for (let i = 0; i < 12; i++) {
      const ym = monthAdd(cur, i);
      const date = occurrence(ym, rec.day);
      // Bu ay zaten işlendiyse atla; bugün işlenenin saat 09:00 bildirimi kalsın
      if (ym < rec.from || (ym <= rec.last && date !== tdy)) continue;
      if (at(date).getTime() > Date.now()) out.push({ rec: { ...rec, amount: recAmount(rec, ym) }, date });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, MAX_RECURRING);
}

// Kredi ve nakit avans taksitleri: önümüzdeki 12 ay içindekiler
export function upcomingLoans(txs: Tx[], creditIds: Set<string>) {
  const end = occurrence(monthAdd(today().slice(0, 7), 12), 1);
  return txs
    // Karttan taksitli nakit avans kart ekstresiyle ödenir; ayrı ödeme hatırlatması kurulmaz (hesaptan çekilende kurulur)
    .filter((x) => (x.cat === 'debt' || (x.cat === 'advance' && !(x.pay && creditIds.has(x.pay))) || x.cat === 'finance' || x.cat === 'gun') && x.inst && x.date < end && at(x.date).getTime() > Date.now())
    .map((x) => ({ tx: x, date: x.date }));
}

// Alacak/verecek vadesi (Cüzdan'da ödeme günü girilen borçlar): ödenene kadar
export function upcomingDebts(txs: Tx[]) {
  return txs.filter((x) => x.debtId && x.paid !== true && at(x.date).getTime() > Date.now()).map((x) => ({ tx: x, date: x.date }));
}

// Kredi kartı son ödeme günleri: önümüzdeki 3 ay (tutar ekstreye göre değişir, bildirimde yazılmaz)
export function upcomingCardDues(cards: Card[]) {
  const cur = today().slice(0, 7);
  const out: { card: Card; date: string }[] = [];
  for (const c of cards) {
    if (c.kind !== 'credit' || !c.cutDay) continue;
    const dueDay = c.dueDay ?? c.cutDay;
    for (let i = -1; i < 3; i++) {
      const cutYm = monthAdd(cur, i);
      const date = dueDay > c.cutDay ? occurrence(cutYm, dueDay) : occurrence(monthAdd(cutYm, 1), dueDay);
      if (at(date).getTime() > Date.now() && date < occurrence(monthAdd(cur, 3), 1)) out.push({ card: c, date });
    }
  }
  return out;
}

// Ayda bir: yedeği kendine gönder (ayın 1'i, saat 09:00)
function backupReminder(lang: string) {
  const tr = lang.startsWith('tr');
  const next = occurrence(monthAdd(today().slice(0, 7), 1), 1);
  return {
    identifier: `${PREFIX}backup-${next}`,
    content: {
      title: tr ? 'Yedeğini paylaş' : 'Share your backup',
      body: tr ? 'Verilerin sadece bu telefonda. Ayarlar > Yedeği paylaş ile bir kopyasını sakla.' : 'Your data lives only on this phone. Keep a copy: Settings > Share backup.',
      data: { url: '/settings' },
    },
    trigger: trigger(at(next)),
  };
}

async function sync(recs: Rec[], txs: Tx[], cards: Card[], lang: string, currency: string) {
  if (!REMINDERS) return;
  try {
    const old = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of old) {
      if (n.identifier.startsWith(PREFIX)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
    // Tekrarlayan kayıtlar ve kredi taksitleri birlikte, en yakın tarihten başlayarak (iOS sınırı yüzünden en fazla MAX_RECURRING)
    const list = [
      ...upcoming(recs).map(({ rec, date }) => ({ id: `${rec.id}-${date}`, e: rec as Entry, date })),
      ...upcomingLoans(txs, new Set(cards.filter((c) => c.kind === 'credit').map((c) => c.id))).map(({ tx, date }) => ({
        id: `loan-${tx.id}`,
        e: { type: 'expense' as const, cat: tx.cat ?? 'debt', tag: `${tx.tag ?? ''}${tx.inst ? ` ${tx.inst.i}/${tx.inst.n}` : ''}${tx.late ? (lang === 'tr' ? ` · ${tx.late} taksit gecikmede, bunu da ödedin mi?` : ` · ${tx.late} overdue`) : ''}`.trim(), amount: tx.amount },
        date,
      })),
      ...upcomingDebts(txs).map(({ tx, date }) => ({
        id: `debt-${tx.id}`,
        e: { type: tx.type, cat: tx.cat ?? '', tag: tx.title || tx.tag || '', amount: tx.amount } as Entry,
        date,
      })),
      ...upcomingCardDues(cards).map(({ card, date }) => ({
        id: `card-${card.id}-${date}`,
        e: { type: 'expense' as const, cat: 'card', tag: [card.bank, card.name].filter(Boolean).join(' '), amount: 0 },
        date,
      })),
    ]
      .sort((a, b) => a.date.localeCompare(b.date))
      // iOS 64 sınırı: bir yer yedek hatırlatmasına
      .slice(0, MAX_RECURRING);
    if (!(await ready())) return;
    await Notifications.scheduleNotificationAsync(backupReminder(lang));
    for (const { id, e, date } of list) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${PREFIX}${id}`,
        content: content(e, lang, currency),
        trigger: trigger(at(date)),
      });
    }
  } catch (e) {
    console.warn('Reminders could not be scheduled', e);
  }
}

// Art arda gelen değişiklikler birbirine karışmasın diye sırayla çalışır
let queue: Promise<void> = Promise.resolve();
export function syncReminders(recs: Rec[], txs: Tx[], cards: Card[], lang: string, currency: string) {
  queue = queue.then(() => sync(recs, txs, cards, lang, currency));
  return queue;
}
