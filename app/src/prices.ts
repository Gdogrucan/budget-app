import AsyncStorage from '@react-native-async-storage/async-storage';
import { GOLD } from './assets';
import type { Asset } from './store';
import { today } from './store';

// Bütün fiyatlar USD üzerinden tutulur; at = fiyatın zamanı, got = bizim çektiğimiz an
type Quote<T> = { v: T; at: number; got: number };
export type Prices = {
  fx?: Quote<Record<string, number>>; // 1 USD = x
  gold?: Quote<number>; // USD / ons
  crypto?: Quote<Record<string, number>>; // USD
};

const KEY = 'budget-prices-v1';
const OUNCE = 31.1035;
const MIN = 60 * 1000;

async function getJson(url: string) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
const ok = (n: unknown): n is number => typeof n === 'number' && isFinite(n) && n > 0;

async function getFx(): Promise<Prices['fx']> {
  const j = await getJson('https://open.er-api.com/v6/latest/USD');
  if (j?.result !== 'success' || !j.rates) throw new Error('fx');
  return { v: j.rates, at: ok(j.time_last_update_unix) ? j.time_last_update_unix * 1000 : Date.now(), got: Date.now() };
}
async function getGold(): Promise<Prices['gold']> {
  const j = await getJson('https://xaus.com/api/v1/spot?compact=1');
  if (!ok(j?.spot_usd_oz)) throw new Error('gold');
  const at = new Date(j.price_as_of ?? j.updated_at).getTime();
  return { v: j.spot_usd_oz, at: ok(at) ? at : Date.now(), got: Date.now() };
}
async function getCrypto(ids: string[]): Promise<Prices['crypto']> {
  const j = await getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=usd`);
  const v: Record<string, number> = {};
  for (const id of ids) if (ok(j?.[id]?.usd)) v[id] = j[id].usd;
  if (!Object.keys(v).length) throw new Error('crypto');
  return { v, at: Date.now(), got: Date.now() };
}

export async function cachedPrices(): Promise<Prices> {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}');
  } catch {
    return {};
  }
}

// Yalnızca gereken ve eskimiş fiyatları çeker. Kaynak yanıt vermezse son bilinen fiyat kalır.
export async function refreshPrices(old: Prices, assets: Asset[], currency: string, extraGold = false) {
  const next: Prices = { ...old };
  let failed = false;
  const stale = (q: { got: number } | undefined, age: number) => !q || Date.now() - q.got > age;
  const run = async (job: Promise<void>) => {
    try {
      await job;
    } catch {
      failed = true;
    }
  };
  const live = assets.filter((a) => a.manual === undefined);
  // Kur, dolar bazında getiri ve para birimi çevirileri için her varlıkta gerekir
  const needFx = assets.length > 0 || currency !== 'USD';
  const ids = [...new Set(live.filter((a) => a.kind === 'crypto').map((a) => a.code))].sort();
  const jobs: Promise<void>[] = [];
  if (needFx && stale(old.fx, 60 * MIN)) jobs.push(run(getFx().then((q) => void (next.fx = q))));
  if ((extraGold || live.some((a) => a.kind === 'gold')) && stale(old.gold, 2 * MIN)) {
    jobs.push(run(getGold().then((q) => void (next.gold = q))));
  }
  if (ids.length && (stale(old.crypto, 2 * MIN) || ids.some((id) => !old.crypto?.v[id]))) {
    jobs.push(run(getCrypto(ids).then((q) => void (next.crypto = q && { ...q, v: { ...old.crypto?.v, ...q.v } }))));
  }
  await Promise.all(jobs);
  if (jobs.length) await AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  return { prices: next, failed };
}

export function convert(n: number, from: string, to: string, p: Prices): number | undefined {
  if (from === to) return n;
  const f = from === 'USD' ? 1 : p.fx?.v[from];
  const t = to === 'USD' ? 1 : p.fx?.v[to];
  return f && t ? (n / f) * t : undefined;
}

// Bir adedin güncel fiyatı; bilinmiyorsa undefined
export function unitPrice(a: Asset, currency: string, p: Prices): { price?: number; at?: number } {
  if (a.manual !== undefined) return { price: convert(a.manual, a.cur, currency, p) };
  if (a.kind === 'cash' || a.kind === 'deposit') return { price: convert(1, a.cur, currency, p) };
  if (a.kind === 'fx') return { price: convert(1, a.code, currency, p), at: p.fx?.at };
  if (a.kind === 'gold') {
    const pure = GOLD.find((g) => g.code === a.code)?.pure;
    if (!p.gold || !pure) return {};
    // Kuyumcu farkı: alışta yazılan fiyatla ons fiyatı arasındaki fark değere de uygulanır
    return { price: convert((p.gold.v / OUNCE) * pure * (1 + (a.prem ?? 0)), 'USD', currency, p), at: p.gold.at };
  }
  if (a.kind === 'crypto') {
    const usd = p.crypto?.v[a.code];
    return usd ? { price: convert(usd, 'USD', currency, p), at: p.crypto?.at } : {};
  }
  return {};
}

// Altının ons fiyatından birim değeri (kuyumcu farkı hariç); farkı hesaplamak için
export function goldSpot(code: string, currency: string, p: Prices): number | undefined {
  const pure = GOLD.find((g) => g.code === code)?.pure;
  if (!p.gold || !pure) return undefined;
  return convert((p.gold.v / OUNCE) * pure, 'USD', currency, p);
}

// Geçmiş kur: alış günü 1 USD = x cur (Frankfurter, ücretsiz, anahtarsız). Bulunamazsa undefined.
const RATE_KEY = 'budget-usd-rates-v1';
export async function usdRateOn(date: string, cur: string): Promise<number | undefined> {
  if (cur === 'USD') return 1;
  const k = `${date}:${cur}`;
  try {
    const cache = JSON.parse((await AsyncStorage.getItem(RATE_KEY)) ?? '{}');
    if (ok(cache[k])) return cache[k];
    const j = await getJson(`https://api.frankfurter.dev/v2/rate/usd/${cur.toLowerCase()}?date=${date}`);
    if (!ok(j?.rate)) return undefined;
    cache[k] = j.rate;
    await AsyncStorage.setItem(RATE_KEY, JSON.stringify(cache)).catch(() => {});
    return j.rate;
  } catch {
    return undefined;
  }
}

// Alış tarihi bugüne yakınsa (3 gün) o anki fiyatlardan otomatik bilgiler:
// - usdRate: alış günü kuru (dolar bazında getiri için); eskiyse Yatırım ekranı geçmiş kuru ayrıca çeker
// - prem: altında kuyumcu farkı = yazılan alış fiyatı / ons fiyatı − 1. Eski alışta fark fiyat artışını da
//   içereceği için hesaplanmaz; aynı türdeki son bilinen fark kullanılır.
export function autoExtras(
  a: Pick<Asset, 'kind' | 'code' | 'buy' | 'cur' | 'date'>,
  _currency: string,
  p: Prices,
  assets: Asset[]
): { prem?: number; usdRate?: number } {
  const days = Math.abs((new Date(today() + 'T12:00:00').getTime() - new Date(a.date + 'T12:00:00').getTime()) / 86400000);
  const recent = days <= 3;
  const out: { prem?: number; usdRate?: number } = {};
  if (a.cur === 'USD') out.usdRate = 1;
  else if (recent && ok(p.fx?.v[a.cur])) out.usdRate = p.fx!.v[a.cur];
  if (a.kind === 'gold') {
    const spot = recent ? goldSpot(a.code, a.cur, p) : undefined;
    const r = spot ? a.buy / spot - 1 : undefined;
    if (r !== undefined && r > -0.05 && r < 0.6) out.prem = Math.round(r * 10000) / 10000;
    else {
      const last = assets.find((x) => x.kind === 'gold' && x.code === a.code && x.prem !== undefined);
      if (last) out.prem = last.prem;
    }
  }
  return out;
}

// CoinGecko'da coin arama (listede olmayan coinler için): id fiyat çekmede kullanılır
export async function searchCoins(q: string): Promise<{ id: string; name: string; symbol: string }[]> {
  try {
    const j = await getJson(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`);
    return (Array.isArray(j?.coins) ? j.coins : [])
      .filter((c: { id?: unknown }) => typeof c?.id === 'string')
      .slice(0, 8)
      .map((c: { id: string; name?: string; symbol?: string }) => ({ id: c.id, name: String(c.name ?? c.id), symbol: String(c.symbol ?? '').toUpperCase() }));
  } catch {
    return [];
  }
}
