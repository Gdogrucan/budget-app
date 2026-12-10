import type { Card } from './store';

// Ekranda kart ve hesap adları kısa: kredi kartında sadece kart adı ("Garanti Bonus" değil "Bonus"),
// hesapta sadece banka adı ("Akbank hesabı" değil "Akbank"). Kayıtlı veri değişmez, sadece gösterim.
const lower = (s: string) => s.toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();

// Uzun resmi adlar için kısa ad; listede olmayan adlar olduğu gibi kalır
const SHORT: [RegExp, string][] = [
  [/^(türkiye )?i[şs] ?bank(ası|asi)?( a\.?ş\.?)?$/, 'İş Bank'],
  [/^isbank$/, 'İş Bank'],
  [/^(t\.?c\.? )?ziraat( bankası| bankasi)?$/, 'Ziraat'],
  [/^garanti( bbva)?( bankası)?$/, 'Garanti'],
  [/^yap[ıi] ?(ve )?kredi( bankası)?$/, 'Yapı Kredi'],
  [/^(türkiye )?halk ?bank(ası)?$/, 'Halkbank'],
  [/^(türkiye )?vak[ıi]f(lar)? ?bank(ası)?$/, 'VakıfBank'],
  [/^akbank( t\.?a\.?ş\.?)?$/, 'Akbank'],
  [/^qnb( finansbank)?$|^finansbank$/, 'QNB'],
];

export function bankShort(bank: string) {
  const b = lower(bank)
    .replace(/ (hesab[ıi]|hesap|account)$/, '')
    .trim();
  for (const [re, out] of SHORT) if (re.test(b)) return out;
  // "X Bankası" → "X" (iki harften kısaysa olduğu gibi)
  const raw = bank.trim().replace(/\s+(hesab[ıi]|hesap|account)$/i, '');
  const cut = raw.replace(/\s+Bankas[ıi]$/i, '');
  return cut.length >= 3 ? cut : raw;
}

function baseLabel(c: Card) {
  const name = (c.name ?? '').trim();
  if (c.kind === 'credit') return name || bankShort(c.bank);
  return bankShort(c.bank);
}

// Aynı kısa ada sahip başka kart/hesap varsa ayırt edilsin diye ek bilgi
export function cardLabel(c: Card, all: Card[] = [], lang: 'tr' | 'en' = 'tr') {
  const base = baseLabel(c);
  const clash = all.some((x) => x.id !== c.id && lower(baseLabel(x)) === lower(base));
  if (!clash) return base;
  const name = (c.name ?? '').trim();
  if (c.kind === 'debit') return name && name !== 'Hesap' ? `${base} ${name}` : base;
  if (name) return `${bankShort(c.bank)} ${name}`;
  return `${base} ${lang === 'tr' ? 'Kart' : 'Card'}`;
}

// Resmi logo yerine (tescilli marka) bankanın rengine yakın renkte baş harf rozeti
const COLORS: [RegExp, string][] = [
  [/^iş|^is ?bank/, '#0a4a9c'],
  [/^akbank/, '#e30613'],
  [/^garanti/, '#008a4b'],
  [/^ziraat/, '#d71920'],
  [/^yap/, '#1a2f6b'],
  [/^halk/, '#0067b1'],
  [/^vak/, '#c99a00'],
  [/^qnb|^finans/, '#5b1e72'],
  [/^deniz/, '#0058a3'],
  [/^teb/, '#00a650'],
  [/^ing/, '#ff6200'],
  [/^enpara/, '#6c2c91'],
  [/^kuveyt/, '#00704a'],
  [/^şeker|^seker/, '#d9232d'],
  [/^bdo/, '#0033a0'],
  [/^bpi/, '#a6192e'],
  [/^metro/, '#0046ad'],
  [/^gcash/, '#007dfe'],
  [/^maya/, '#00a651'],
  [/^union/, '#f26f21'],
  [/^security/, '#00843d'],
  [/^rcbc/, '#0050a0'],
  [/^landbank|^land bank/, '#007a33'],
];
const FALLBACK = ['#34495e', '#6c3483', '#1f618d', '#117a65', '#9c640c', '#922b21'];

export function bankColor(bank: string) {
  const b = lower(bankShort(bank));
  for (const [re, col] of COLORS) if (re.test(b)) return col;
  let h = 0;
  for (const ch of b) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK[h % FALLBACK.length];
}

export function bankInitials(bank: string) {
  const words = bankShort(bank).split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const s = words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2);
  return s.toLocaleUpperCase('tr');
}

// Kredi adı kısa ve Türkçe: "Ziraat Bankası ev kredisi (Mortgage)" → "Ziraat · Konut". Kayıtlı veri değişmez, sadece gösterim.
export const LOAN_KINDS = [
  { key: 'personal', tr: 'İhtiyaç', en: 'Personal', re: /ihtiya[çc]|t[üu]ketici|personal|salary loan/ },
  { key: 'car', tr: 'Taşıt', en: 'Car', re: /ta[şs][ıi]t|ara[çc]|otomobil|oto\b|\bcar\b|\bauto\b|vehicle/ },
  { key: 'home', tr: 'Konut', en: 'Home', re: /konut|\bev\b|mortgage|housing|\bhome\b/ },
] as const;
export function loanName(tag: string | undefined, lang: 'tr' | 'en' = 'tr') {
  const raw = (tag ?? '').trim();
  if (!raw) return '';
  const [left, right] = raw.split(/\s*·\s*/);
  const lo = lower(raw);
  const kind = LOAN_KINDS.find((k) => k.re.test(lo));
  let bank = (right !== undefined ? left : raw)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/(?<!yap[ıi]\s)\b(kredi(si)?|loan)\b/gi, ' ');
  if (kind) for (const w of lower(raw).match(new RegExp(kind.re.source, 'g')) ?? []) bank = bank.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
  bank = bank.replace(/\s+/g, ' ').trim();
  const b = bank ? bankShort(bank) : '';
  const k = kind ? kind[lang] : right !== undefined ? right : '';
  return b && k ? `${b} · ${k}` : b || k || raw;
}
