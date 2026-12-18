import type { Asset, AssetKind } from './store';

type Choice = { code: string; tr: string; en: string };

// Yatırım sayfasındaki grup sırası da bu sıra (S&P 500 / Nasdaq ayrı grup değil, Hisse ya da Fon altında)
export const KINDS: { key: AssetKind; tr: string; en: string; color: string }[] = [
  { key: 'crypto', tr: 'Dijital varlık / kripto', en: 'Crypto', color: '#f7931a' },
  { key: 'stock', tr: 'Hisse', en: 'Stock', color: '#2980b9' },
  { key: 'fund', tr: 'Fon', en: 'Fund', color: '#8e44ad' },
  { key: 'gold', tr: 'Altın', en: 'Gold', color: '#d4a017' },
  { key: 'fx', tr: 'Döviz', en: 'Currency', color: '#2e9e5b' },
  { key: 'deposit', tr: 'Mevduat', en: 'Deposit', color: '#1e8449' },
  { key: 'cash', tr: 'Nakit birikim', en: 'Cash savings', color: '#16a085' },
  { key: 'bond', tr: 'Eurobond / tahvil', en: 'Bonds', color: '#34495e' },
  { key: 'bes', tr: 'BES', en: 'Pension (BES)', color: '#2471a3' },
  { key: 'other', tr: 'Diğer', en: 'Other', color: '#7f8c8d' },
];

// pure: bir adetteki saf altın (gram)
export const GOLD: (Choice & { pure: number })[] = [
  { code: 'gram', tr: 'Gram (24 ayar)', en: 'Gram (24k)', pure: 1 },
  { code: 'gram22', tr: 'Gram (22 ayar)', en: 'Gram (22k)', pure: 0.9166 },
  { code: 'quarter', tr: 'Çeyrek', en: 'Quarter coin (TR)', pure: 1.608 },
  { code: 'half', tr: 'Yarım', en: 'Half coin (TR)', pure: 3.215 },
  { code: 'full', tr: 'Tam', en: 'Full coin (TR)', pure: 6.431 },
  { code: 'republic', tr: 'Cumhuriyet', en: 'Republic coin (TR)', pure: 6.614 },
  { code: 'ounce', tr: 'Ons', en: 'Ounce', pure: 31.1035 },
];

export const FX: Choice[] = [
  { code: 'USD', tr: 'Dolar', en: 'US dollar' },
  { code: 'EUR', tr: 'Euro', en: 'Euro' },
  { code: 'GBP', tr: 'Sterlin', en: 'Pound' },
  { code: 'CHF', tr: 'İsviçre frangı', en: 'Swiss franc' },
  { code: 'JPY', tr: 'Japon yeni', en: 'Japanese yen' },
  { code: 'PHP', tr: 'Filipin pesosu', en: 'Philippine peso' },
  { code: 'TRY', tr: 'Türk lirası', en: 'Turkish lira' },
];

// code: CoinGecko kimliği
export const CRYPTO: Choice[] = [
  { code: 'bitcoin', tr: 'BTC', en: 'BTC' },
  { code: 'ethereum', tr: 'ETH', en: 'ETH' },
  { code: 'solana', tr: 'SOL', en: 'SOL' },
  { code: 'binancecoin', tr: 'BNB', en: 'BNB' },
  { code: 'ripple', tr: 'XRP', en: 'XRP' },
  { code: 'tether', tr: 'USDT', en: 'USDT' },
  { code: 'cardano', tr: 'ADA', en: 'ADA' },
  { code: 'dogecoin', tr: 'DOGE', en: 'DOGE' },
  { code: 'avalanche-2', tr: 'AVAX', en: 'AVAX' },
];

export function choices(kind: AssetKind): Choice[] {
  return kind === 'gold' ? GOLD : kind === 'fx' ? FX : kind === 'crypto' ? CRYPTO : [];
}
export function isLive(kind: AssetKind) {
  return choices(kind).length > 0;
}
// Nakit ve mevduatta adet = tutar, birim fiyat 1 (para biriminde)
export function isMoney(kind: AssetKind) {
  return kind === 'cash' || kind === 'deposit';
}
export function assetName(a: Pick<Asset, 'kind' | 'code' | 'name'>, lang: 'tr' | 'en') {
  if (isMoney(a.kind)) {
    const k = KINDS.find((x) => x.key === a.kind)!;
    return a.name ? `${k[lang]} · ${a.name}` : k[lang];
  }
  const c = choices(a.kind).find((x) => x.code === a.code);
  if (!c) return a.name;
  return a.kind === 'gold' && lang === 'tr' && !c.tr.includes('Gram') ? `${c.tr} altın` : c[lang];
}
