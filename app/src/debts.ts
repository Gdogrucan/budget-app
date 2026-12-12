import type { Debt } from './store';
import { GOLD } from './assets';
import { convert, goldSpot } from './prices';
import type { Prices } from './prices';

// Alacak / verecek birimleri: para ya da altın (altında değer güncel ons fiyatından)
export const DEBT_UNITS = [
  { code: 'TRY', tr: 'TL', en: 'TRY' },
  // Altın türleri Yatırım ekranıyla aynı liste ve aynı adlar (assets.ts GOLD)
  ...GOLD.filter((g) => ['gram', 'gram22', 'quarter', 'half', 'full'].includes(g.code)).map((g) => ({ code: g.code, tr: g.tr, en: g.en })),
  { code: 'USD', tr: 'Dolar', en: 'USD' },
  { code: 'EUR', tr: 'Euro', en: 'EUR' },
  { code: 'PHP', tr: 'Peso', en: 'PHP' },
];
export const isGoldUnit = (u: string) => GOLD.some((g) => g.code === u);

export function debtValue(x: Pick<Debt, 'unit' | 'qty'>, currency: string, p: Prices): number | undefined {
  if (isGoldUnit(x.unit)) {
    const one = goldSpot(x.unit, currency, p);
    return one === undefined ? undefined : one * x.qty;
  }
  return convert(x.qty, x.unit, currency, p);
}

export function unitLabel(u: string, lang: 'tr' | 'en') {
  return DEBT_UNITS.find((x) => x.code === u)?.[lang] ?? u;
}
