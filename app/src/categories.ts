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
  { key: 'card', en: 'Credit card', tr: 'Kredi Kartı' },
  { key: 'invest', en: 'Investment', tr: 'Yatırım' },
  { key: 'health', en: 'Health', tr: 'Sağlık' },
  { key: 'education', en: 'Education', tr: 'Eğitim' },
  { key: 'fun', en: 'Entertainment', tr: 'Eğlence' },
  { key: 'subs', en: 'Subscriptions', tr: 'Abonelikler' },
  { key: 'debt', en: 'Loans & debt', tr: 'Borç / Kredi' },
  { key: 'other', en: 'Other', tr: 'Diğer' },
];

export function catLabel(key: string | undefined, lang: string): string {
  if (!key) return '';
  const all = [...INCOME_CATS, ...EXPENSE_CATS];
  const c = all.find((x) => x.key === key);
  if (!c) return key;
  return lang.startsWith('tr') ? c.tr : c.en;
}