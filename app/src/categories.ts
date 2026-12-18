export type CatDef = { key: string; en: string; tr: string };

export const INCOME_CATS: CatDef[] = [
  { key: 'salary', en: 'Salary', tr: 'Maaş' },
  { key: 'rent_in', en: 'Rent income', tr: 'Kira' },
  { key: 'side', en: 'Side income', tr: 'Ek gelir' },
  { key: 'invest_in', en: 'Investment return', tr: 'Yatırım getirisi' },
  { key: 'opening', en: 'Opening balance', tr: 'Başlangıç bakiyesi' },
  { key: 'other', en: 'Other', tr: 'Diğer' },
];

// Gider iki seviyeli: az sayıda ana kalem (hızlı seçim, sade ana ekran) + altında isteğe bağlı tür (analizde detay).
// Sabit'te tür zorunlu (kira, kredi, fatura... sabit gider hesabı buna dayanır); diğerlerinde isteğe bağlı.
export type Group = { key: string; tr: string; en: string; color: string; subs: string[]; subRequired?: boolean };
export const GROUPS: Group[] = [
  { key: 'fixed', tr: 'Sabit', en: 'Fixed', color: '#8e44ad', subs: ['housing', 'debt', 'advance', 'finance', 'gun', 'bills', 'subs', 'bes', 'education', 'loan_fee'], subRequired: true },
  { key: 'life', tr: 'Yaşam', en: 'Living', color: '#e67e22', subs: ['grocery', 'bazaar', 'fuel', 'transport', 'health', 'care', 'clothing', 'electronics', 'car'] },
  { key: 'joy', tr: 'Keyif', en: 'Leisure', color: '#e84393', subs: ['travel', 'leisure', 'fun', 'dining'] },
  { key: 'save', tr: 'Yatırım', en: 'Saving & investing', color: '#1e8449', subs: [] },
  { key: 'other', tr: 'Diğer', en: 'Other', color: '#95a5a6', subs: ['send'] },
];

// Bütün gider anahtarları (alt türler + ana kalemler); etiket bulmak ve eski kayıtlar için
export const EXPENSE_CATS: CatDef[] = [
  { key: 'housing', en: 'Rent & housing', tr: 'Kira / Konut' },
  { key: 'debt', en: 'Loan', tr: 'Kredi' },
  { key: 'advance', en: 'Installment cash advance', tr: 'Taksitli nakit avans' },
  { key: 'finance', en: 'Savings finance', tr: 'Tasarruf finansmanı' },
  { key: 'gun', en: 'Paluwagan', tr: 'Gün' },
  { key: 'card_old', en: 'Card payment', tr: 'Kart ödemesi' }, // uygulama öncesi kart borcuna ödeme (formda seçilmez)
  { key: 'adjust', en: 'Unexplained difference', tr: 'Açıklanamayan fark' }, // bakiye mutabakatı (formda seçilmez)
  { key: 'gun_in', en: 'Paluwagan payout', tr: 'Gün parası' }, // gelir tarafı: sıra gelince alınan toplu para (formda seçilmez)
  { key: 'advance_in', en: 'Cash advance', tr: 'Nakit avans' }, // gelir tarafı: çekilen nakit (formda seçilmez)
  { key: 'invest_sale', en: 'Investment sale', tr: 'Yatırım satışı' }, // gelir tarafı: varlık satışı (formda seçilmez)
  { key: 'bills', en: 'Bills', tr: 'Faturalar' },
  { key: 'subs', en: 'Digital subscriptions', tr: 'Dijital abonelikler' },
  { key: 'bes', en: 'Pension contribution', tr: 'BES katkısı' }, // bireysel emeklilik / PERA, MP2: her ay sabit, kartla da ödenebilir
  { key: 'education', en: 'Education', tr: 'Eğitim' },
  { key: 'loan_fee', en: 'Loan fees', tr: 'Kredi masrafı' },
  { key: 'grocery', en: 'Groceries', tr: 'Market' },
  { key: 'bazaar', en: 'Market (palengke)', tr: 'Pazar' }, // semt pazarı / palengke: süpermarketten ayrı
  { key: 'fuel', en: 'Fuel', tr: 'Akaryakıt' },
  { key: 'transport', en: 'Transport', tr: 'Ulaşım' },
  { key: 'health', en: 'Health', tr: 'Sağlık' },
  { key: 'care', en: 'Personal care', tr: 'Kişisel bakım' },
  { key: 'clothing', en: 'Clothing', tr: 'Giyim' },
  { key: 'send', en: 'Money sent', tr: 'Para gönderme' }, // havale / EFT: eşe, aileye, herhangi birine
  { key: 'electronics', en: 'Home & electronics', tr: 'Ev & Elektronik' },
  { key: 'car', en: 'Car upkeep', tr: 'Araç bakım' },
  { key: 'travel', en: 'Holiday', tr: 'Tatil' },
  { key: 'leisure', en: 'Trips', tr: 'Gezi' },
  { key: 'fun', en: 'Entertainment', tr: 'Eğlence' },
  { key: 'dining', en: 'Eating out', tr: 'Dışarıda yemek' },
  { key: 'savings', en: 'Savings', tr: 'Birikim' },
  { key: 'invest', en: 'Investment', tr: 'Yatırım' },
  { key: 'card', en: 'Credit card', tr: 'Kredi Kartı' }, // eski kayıtlar için; artık seçilmez
  ...GROUPS.map((g) => ({ key: g.key, tr: g.tr, en: g.en })),
];

// Bir gider anahtarının ana kalemi (alt türse bağlı olduğu grup, ana kalemse kendisi)
export function groupOf(key?: string): string {
  if (!key) return 'other';
  if (GROUPS.some((g) => g.key === key)) return key;
  return GROUPS.find((g) => g.subs.includes(key))?.key ?? 'other';
}

// Öneri: sabitlerden sonra kalan paranın ana kalemlere yüzdeyle dağıtımı (50/30/20 mantığı).
// Kullanıcı yüzdeleri değiştirebilir; toplam 100'ü geçemez.
export const PLAN_CATS = ['life', 'joy', 'save'];
// Sabit gider türleri: tutarı ve vadesi belli, kaçınılmaz ödemeler. Sadece bunlarda 'Her ay tekrarla' çıkar.
export const FIXED_CATS = ['housing', 'bills', 'subs', 'bes', 'debt', 'advance', 'finance', 'gun', 'education'];
// Taksitleri kendiliğinden gelen borçlar (kredi, kredi kartından nakit avans)
// Yatırım getirisi ve satışı tekrarlansa bile ekstra gelir sayılır (faizin çoğu enflasyon karşılığı, hepsi harcanmasın)
export const EXTRA_INCOME_CATS = ['invest_in', 'invest_sale', 'gun_in'];
// Devreden para: uygulamaya yeni başlayanın elindeki para; harcanabilire girer ama öneri dağıtımına girmez
export const OPENING_CAT = 'opening';
export const LOAN_CATS = ['debt', 'advance', 'finance', 'gun'];
// Tasarruf finansmanı (faizsiz ev/araç edindirme) firmaları: hızlı seçim, listede yoksa elle yazılır
export const FINANCE_PRESETS = ['Eminevim', 'Katılımevim', 'Fuzulev', 'Birevim'];
export const DEFAULT_PLAN: Record<string, number> = { life: 60, joy: 20, save: 20, extra: 30 };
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
// Ek gelirde hazır etiketler (dokununca etiket olur)
export const SIDE_PRESETS = {
  tr: ['Prim', 'Bonus', 'İkramiye', 'Kira geliri', 'Faiz / temettü', 'Vergi iadesi', 'Satış (2. el)', 'Serbest iş'],
  en: ['Commission', 'Bonus', '13th month', 'Rent income', 'Interest / dividend', 'Tax refund', 'Second-hand sale', 'Freelance'],
};
export const SUBS_PRESETS = [
  'Netflix', 'YouTube', 'Spotify', 'Disney+', 'Amazon Prime', 'HBO Max', 'ChatGPT', 'iCloud+',
  'Exxen', 'TOD (beIN Sports)', 'S Sport Plus', 'TV+', 'Gain', 'Apple Music', 'Claude', 'Gemini',
  'Google One', 'Microsoft 365', 'Hepsiburada Premium', 'Trendyol Plus', 'Yemeksepeti Club',
  'PlayStation Plus', 'Xbox Game Pass', 'Viu', 'iWantTFC',
];

// Renkler: gelir kalemlerinin kendi rengi var; giderlerde her şey ana kalemin rengini alır (ekran sade kalsın).
// Analizde alt türleri ayırt etmek için subColor kullanılır.
const INCOME_COLORS: Record<string, string> = {
  salary: '#2e9e5b',
  rent_in: '#1f8a8a',
  side: '#6aa84f',
  invest_in: '#3d85c6',
  advance_in: '#d4ac0d',
};
const SUB_COLORS: Record<string, string> = {
  housing: '#8e44ad', debt: '#5b2c6f', advance: '#7d3c98', finance: '#6c3483', gun: '#b7950b', card_old: '#7f8c8d', adjust: '#95a5a6', gun_in: '#d4ac0d', bills: '#a569bd', subs: '#00a8c6', bes: '#2471a3', education: '#6c5ce7', loan_fee: '#4a235a',
  grocery: '#e67e22', care: '#f0b27a', send: '#7f8c8d', fuel: '#d35400', transport: '#f5b041', health: '#ca6f1e', clothing: '#eb984e', electronics: '#a04000', car: '#784212',
  travel: '#e84393', leisure: '#f1948a', fun: '#c0392b', dining: '#ff7675',
  savings: '#1e8449', invest: '#27ae60',
};
export function catColor(key?: string) {
  if (key && INCOME_COLORS[key]) return INCOME_COLORS[key];
  const g = GROUPS.find((x) => x.key === groupOf(key));
  return g?.color ?? '#95a5a6';
}
export function subColor(key?: string) {
  return (key && (SUB_COLORS[key] || INCOME_COLORS[key])) || catColor(key);
}
