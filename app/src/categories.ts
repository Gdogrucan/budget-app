export type CatDef = { key: string; en: string; tr: string };

export const INCOME_CATS: CatDef[] = [
  { key: 'salary', en: 'Salary', tr: 'Maaş' },
  { key: 'rent_in', en: 'Rent income', tr: 'Kira' },
  { key: 'side', en: 'Side income', tr: 'Ek gelir' },
  { key: 'invest_in', en: 'Investment return', tr: 'Yatırım getirisi' },
  { key: 'other', en: 'Other', tr: 'Diğer' },
];

export const EXPENSE_CATS: CatDef[] = [
  { key: 'housing', en: 'Rent & housing', tr: 'Kira / Konut' },
  { key: 'grocery', en: 'Groceries', tr: 'Market' },
  { key: 'bills', en: 'Bills', tr: 'Faturalar' },
  { key: 'transport', en: 'Transport', tr: 'Ulaşım' },
  { key: 'car', en: 'Car', tr: 'Araç' },
  { key: 'fuel', en: 'Fuel', tr: 'Akaryakıt' },
  { key: 'electronics', en: 'Electronics', tr: 'Elektronik' },
  { key: 'clothing', en: 'Clothing', tr: 'Giyim' },
  { key: 'card', en: 'Credit card', tr: 'Kredi Kartı' },
  { key: 'invest', en: 'Investment', tr: 'Yatırım' },
  { key: 'health', en: 'Health', tr: 'Sağlık' },
  { key: 'education', en: 'Education', tr: 'Eğitim' },
  { key: 'fun', en: 'Entertainment', tr: 'Eğlence' },
  { key: 'leisure', en: 'Leisure & travel', tr: 'Gezi / Keyif' },
  { key: 'savings', en: 'Savings', tr: 'Birikim' },
  { key: 'subs', en: 'Subscriptions', tr: 'Abonelikler' },
  { key: 'debt', en: 'Loans & debt', tr: 'Borç / Kredi' },
  { key: 'other', en: 'Other', tr: 'Diğer' },
];

// Öneri: sabit gelir ve giderlerden sonra kalan paranın bu kalemlere yüzdeyle dağıtımı.
// Kullanıcı yüzdeleri değiştirebilir; toplam 100'ü geçemez.
export const PLAN_CATS = ['grocery', 'fun', 'leisure', 'savings'];
export const DEFAULT_PLAN: Record<string, number> = { grocery: 40, fun: 15, leisure: 15, savings: 30, extra: 30 };
// Ekstra gelir (tekrarlanmayan gelir): yüzde 'extra' kadarı harcama kutularına eklenir, kalanı yatırım önerisi olur
export const EXTRA_KEY = 'extra';
export const PLAN_KEYS = [...PLAN_CATS, EXTRA_KEY];

export function catLabel(key: string | undefined, lang: string): string {
  if (!key) return '';
  const all = [...INCOME_CATS, ...EXPENSE_CATS];
  const c = all.find((x) => x.key === key);
  if (!c) return key;
  return lang.startsWith('tr') ? c.tr : c.en;
}
// Abonelikler kaleminde hazır servis adları (etiket elle yazılmasın). İlk 8'i hemen görünür, gerisi "Daha fazla" ile.
// Fiyat bilerek yok: sık zamlanıyor, kullanıcı ödediği tutarı girer.
export const SUBS_PRESETS = [
  'Netflix', 'YouTube Premium', 'Spotify', 'Disney+', 'Amazon Prime', 'HBO Max', 'ChatGPT', 'iCloud+',
  'Exxen', 'TOD (beIN Sports)', 'S Sport Plus', 'TV+', 'Gain', 'Apple Music', 'Claude', 'Gemini',
  'Google One', 'Microsoft 365', 'Hepsiburada Premium', 'Trendyol Plus', 'Yemeksepeti Club',
  'PlayStation Plus', 'Xbox Game Pass', 'Viu', 'iWantTFC',
];
