import type { Debt } from './store';
import { GOLD } from './assets';
import { convert, goldSpot } from './prices';
import type { Prices } from './prices';

// Alacak / verecek birimleri: para ya da altın (altında değer güncel ons fiyatından)
export const DEBT_UNITS = [
  { code: 'TRY', tr: 'TL', en: 'TRY' },
  { code: 'gram', tr: 'Gram (24 ayar)', en: 'Gram 24k' },
  { code: 'gram22', tr: 'Gram (22 ayar, kesme)', en: 'Gram 22k' },
  { code: 'quarter', tr: 'Çeyrek', en: 'Quarter' },
  { code: 'half', tr: 'Yarım', en: 'Half' },
  { code: 'full', tr: 'Tam', en: 'Full' },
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
