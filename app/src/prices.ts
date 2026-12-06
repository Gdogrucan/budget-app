import AsyncStorage from '@react-native-async-storage/async-storage';
import { GOLD } from './assets';
import type { Asset } from './store';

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
export async function refreshPrices(old: Prices, assets: Asset[], currency: string) {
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
  const needFx =
    live.some((a) => a.kind === 'fx') ||
    (currency !== 'USD' && live.some((a) => a.kind === 'gold' || a.kind === 'crypto')) ||
    assets.some((a) => a.cur !== currency);
  const ids = [...new Set(live.filter((a) => a.kind === 'crypto').map((a) => a.code))].sort();
  const jobs: Promise<void>[] = [];
  if (needFx && stale(old.fx, 60 * MIN)) jobs.push(run(getFx().then((q) => void (next.fx = q))));
  if (live.some((a) => a.kind === 'gold') && stale(old.gold, 2 * MIN)) {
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
  if (a.kind === 'fx') return { price: convert(1, a.code, currency, p), at: p.fx?.at };
  if (a.kind === 'gold') {
    const pure = GOLD.find((g) => g.code === a.code)?.pure;
    if (!p.gold || !pure) return {};
    return { price: convert((p.gold.v / OUNCE) * pure, 'USD', currency, p), at: p.gold.at };
  }
  if (a.kind === 'crypto') {
    const usd = p.crypto?.v[a.code];
    return usd ? { price: convert(usd, 'USD', currency, p), at: p.crypto?.at } : {};
  }
  return {};
}
