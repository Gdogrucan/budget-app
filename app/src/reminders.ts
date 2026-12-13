import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { money, monthAdd, occurrence, today } from './store';
import type { Rec, Tx } from './store';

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
    body: [e.tag, money(e.amount, currency)].filter(Boolean).join(' · '),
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
      if (at(date).getTime() > Date.now()) out.push({ rec, date });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, MAX_RECURRING);
}

// Kredi ve nakit avans taksitleri: önümüzdeki 12 ay içindekiler
export function upcomingLoans(txs: Tx[]) {
  const end = occurrence(monthAdd(today().slice(0, 7), 12), 1);
  return txs
    // Karttan taksitli nakit avans kart ekstresiyle ödenir; ayrı ödeme hatırlatması kurulmaz
    .filter((x) => (x.cat === 'debt' || (x.cat === 'advance' && !x.pay) || x.cat === 'finance' || x.cat === 'gun') && x.inst && x.date < end && at(x.date).getTime() > Date.now())
    .map((x) => ({ tx: x, date: x.date }));
}

async function sync(recs: Rec[], txs: Tx[], lang: string, currency: string) {
  if (!REMINDERS) return;
  try {
    const old = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of old) {
      if (n.identifier.startsWith(PREFIX)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
    // Tekrarlayan kayıtlar ve kredi taksitleri birlikte, en yakın tarihten başlayarak (iOS sınırı yüzünden en fazla MAX_RECURRING)
    const list = [
      ...upcoming(recs).map(({ rec, date }) => ({ id: `${rec.id}-${date}`, e: rec as Entry, date })),
      ...upcomingLoans(txs).map(({ tx, date }) => ({
        id: `loan-${tx.id}`,
        e: { type: 'expense' as const, cat: tx.cat ?? 'debt', tag: `${tx.tag ?? ''}${tx.inst ? ` ${tx.inst.i}/${tx.inst.n}` : ''}${tx.late ? (lang === 'tr' ? ` · ${tx.late} taksit gecikmede, bunu da ödedin mi?` : ` · ${tx.late} overdue`) : ''}`.trim(), amount: tx.amount },
        date,
      })),
    ]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, MAX_RECURRING);
    if (!list.length || !(await ready())) return;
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
export function syncReminders(recs: Rec[], txs: Tx[], lang: string, currency: string) {
  queue = queue.then(() => sync(recs, txs, lang, currency));
  return queue;
}
