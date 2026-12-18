// Sesli giriş: telefonun kendi konuşma tanımasından gelen cümleyi cihazda, basit kurallarla kayda çevirir.
// Dış yapay zekâ servisi yok; cümle telefondan çıkmaz.
// Örnek: "markette 450 lira harcadım", "dün benzine 1.200 verdim", "maaş 85 bin geldi", "Garanti ile 2 bin 300 giyim"
import type { Card } from './store';

export type VoiceResult = {
  type: 'income' | 'expense';
  amount: number | null;
  cat: string; // boş: tanınmadı, formda seçilir
  pay: string | null; // kart/hesap id'si; '' nakit; null: söylenmedi
  dayOffset: number; // 0 bugün, -1 dün, -2 önceki gün
  note: string; // tutar ve tanıdık kelimeler çıkınca kalan, kısa açıklama olarak önerilir
};

// Kelime kökleri → kategori. Türkçe ekler (markette, benzine, eczaneden) kök eşleşmesiyle yakalanır.
const EXPENSE_WORDS: [string, string[]][] = [
  ['grocery', ['market', 'migros', 'bim', 'a101', 'şok', 'carrefour', 'bakkal', 'manav', 'kasap', 'fırın', 'ekmek', 'grocery', 'groceries', 'supermarket']],
  ['bazaar', ['pazar', 'palengke']],
  ['fuel', ['benzin', 'mazot', 'motorin', 'akaryakıt', 'yakıt', 'lpg', 'shell', 'opet', 'petrol', 'fuel', 'gas station']],
  ['transport', ['taksi', 'otobüs', 'metro', 'dolmuş', 'ulaşım', 'köprü', 'otoyol', 'hgs', 'ogs', 'otopark', 'uber', 'grab', 'jeep', 'taxi', 'bus', 'transport']],
  ['health', ['eczane', 'ilaç', 'doktor', 'hastane', 'muayene', 'diş', 'sağlık', 'pharmacy', 'medicine', 'doctor', 'hospital']],
  ['care', ['kuaför', 'berber', 'kozmetik', 'gratis', 'watsons', 'manikür', 'cilt bakım', 'haircut', 'barber']],
  ['send', ['havale', 'eft', 'para gönderdim', 'para yolladım', 'gcash', 'transfer']],
  ['clothing', ['giyim', 'kıyafet', 'ayakkabı', 'pantolon', 'gömlek', 'elbise', 'mont', 'zara', 'lcw', 'clothes', 'shoes']],
  ['electronics', ['elektronik', 'telefon', 'bilgisayar', 'mobilya', 'ikea', 'koçtaş', 'teknosa', 'mediamarkt', 'electronics', 'furniture']],
  ['car', ['araba', 'araç', 'servis', 'lastik', 'muayene', 'kasko', 'oto yıkama', 'car wash', 'car']],
  ['dining', ['restoran', 'lokanta', 'yemek', 'kahve', 'kafe', 'cafe', 'starbucks', 'döner', 'pizza', 'burger', 'yemeksepeti', 'getir', 'restaurant', 'coffee', 'lunch', 'dinner', 'jollibee']],
  ['fun', ['sinema', 'konser', 'tiyatro', 'oyun', 'eğlence', 'bar', 'netflix', 'cinema', 'movie']],
  ['travel', ['tatil', 'otel', 'uçak', 'bilet', 'holiday', 'hotel', 'flight']],
  ['leisure', ['gezi', 'trip']],
  ['bills', ['fatura', 'elektrik', 'doğalgaz', 'doğal gaz', 'su faturası', 'internet', 'telefon faturası', 'aidat', 'meralco', 'bill']],
  ['housing', ['kira', 'rent']],
  ['education', ['okul', 'kurs', 'eğitim', 'kitap', 'kırtasiye', 'school', 'tuition', 'book']],
  ['subs', ['abonelik', 'spotify', 'youtube', 'icloud', 'subscription']],
];
const INCOME_WORDS: [string, string[]][] = [
  ['salary', ['maaş', 'salary', 'sweldo']],
  ['rent_in', ['kira geliri', 'kiracı']],
  ['invest_in', ['temettü', 'faiz geliri', 'dividend']],
  ['side', ['prim', 'bonus', 'ikramiye', 'ek gelir', 'serbest', 'freelance', 'satış', 'sattım']],
];
const INCOME_VERBS = ['geldi', 'yattı', 'aldım maaş', 'kazandım', 'gelir', 'tahsil', 'received', 'got paid', 'earned', 'income'];
// Başkası öder / gönderir → bana para gelir (ör. "kardeşim borcunu ödedi", "annem 2 bin gönderdi")
const INCOME_3P = ['ödedi', 'verdi', 'gönderdi', 'yolladı', 'attı', 'yatırdı', 'iade etti', 'geri verdi', 'getirdi', 'paid me', 'sent me', 'gave me', 'paid back', 'refunded'];
const EXPENSE_VERBS = ['harcadım', 'ödedim', 'verdim', 'aldım', 'gitti', 'spent', 'paid', 'bought'];

const ONES: Record<string, number> = { sıfır: 0, bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9 };
const TENS: Record<string, number> = { on: 10, yirmi: 20, otuz: 30, kırk: 40, elli: 50, altmış: 60, yetmiş: 70, seksen: 80, doksan: 90 };
const EN: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const MULT: Record<string, number> = { yüz: 100, hundred: 100, bin: 1000, thousand: 1000, milyon: 1e6, million: 1e6 };
const CURRENCY_WORDS = ['lira', 'tl', 'türk lirası', 'peso', 'pesos', 'php', 'dolar', 'dollar', 'dollars', 'euro', 'avro', 'kuruş'];

const lower = (s: string) => s.toLocaleLowerCase('tr-TR');
const wordNum = (w?: string) => !!w && (ONES[w] !== undefined || TENS[w] !== undefined || MULT[w] !== undefined || EN[w] !== undefined);

// "1.200", "1,200", "450,50", "2,5 bin", "iki yüz elli", "85 bin" → sayı ve cümlede kapladığı kelimeler
export function parseAmount(text: string): { value: number; start: number; end: number } | null {
  const words = lower(text).replace(/[₺$€]/g, ' ').split(/\s+/).filter(Boolean);
  let best: { value: number; start: number; end: number } | null = null;
  for (let i = 0; i < words.length; i++) {
    let total = 0;
    let cur = 0;
    let j = i;
    let used = false;
    for (; j < words.length; j++) {
      const w = words[j].replace(/[^0-9a-zçğıöşü.,]/g, '');
      const digits = w.match(/^\d{1,3}([.,]\d{3})+([.,]\d{1,2})?$|^\d+([.,]\d{1,2})?$/);
      if (digits) {
        cur += toNumber(w);
        used = true;
        continue;
      }
      const base = w.replace(/(de|da|te|ta|ye|ya|e|a|lik|lık)$/, '');
      if (ONES[w] !== undefined || EN[w] !== undefined) {
        cur += ONES[w] ?? EN[w];
        used = true;
      } else if (TENS[w] !== undefined && !(w === 'on' && !wordNum(words[j + 1]) && !(j > i && wordNum(words[j - 1])))) {
        // 'on' (10) İngilizce "on" ile karışmasın: sadece sayı kelimeleri arasında sayılır (on beş, iki yüz on)
        cur += TENS[w];
        used = true;
      } else if (MULT[w] !== undefined || MULT[base] !== undefined) {
        const m = MULT[w] ?? MULT[base];
        if (m === 100) cur = (cur || 1) * 100;
        else {
          total += (cur || 1) * m;
          cur = 0;
        }
        used = true;
      } else if (w === 'and' && used) {
        continue;
      } else break;
    }
    if (used) {
      const value = total + cur;
      if (!best || value > best.value) best = { value, start: i, end: j };
      i = j - 1;
    }
  }
  return best && best.value > 0 ? best : null;
}

// Türkçe biçim: nokta binlik, virgül ondalık. "1,200" (İngilizce binlik) de kabul.
function toNumber(w: string) {
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(w)) return Number(w.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(w)) return Number(w.replace(/,/g, ''));
  return Number(w.replace(',', '.'));
}

function findCat(t: string, list: [string, string[]][]) {
  let best: { key: string; at: number } | null = null;
  for (const [key, words] of list) {
    for (const w of words) {
      const re = new RegExp(`(^|[^a-zçğıöşü0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u');
      const m = re.exec(t);
      if (m && (!best || m.index < best.at)) best = { key, at: m.index };
    }
  }
  return best?.key ?? '';
}

export function parseVoice(text: string, cards: Pick<Card, 'id' | 'bank' | 'name' | 'kind'>[] = []): VoiceResult {
  const t = ` ${lower(text)} `;
  const incomeCat = findCat(t, INCOME_WORDS);
  // Kelime sonu kontrolü: "ödedi" "ödedim"i yakalamasın
  const has = (v: string) => new RegExp(`(^|\\s)${v}(?=\\s|$|[.,!?])`, 'u').test(t);
  const incomeVerb = INCOME_VERBS.some((v) => t.includes(` ${v}`)) || INCOME_3P.some(has);
  const expenseVerb = EXPENSE_VERBS.some(has);
  const type: 'income' | 'expense' = (incomeCat && !expenseVerb) || (incomeVerb && !expenseVerb) ? 'income' : 'expense';
  const cat = type === 'income' ? incomeCat || (incomeVerb ? 'other' : '') : findCat(t, EXPENSE_WORDS);

  // Ödeme: kart/hesap adı söylendiyse o; "nakit" denirse nakit
  let pay: string | null = null;
  if (/ (nakit|cash|peşin)/.test(t)) pay = '';
  for (const c of cards) {
    const names = [c.bank, c.name].map((x) => lower(x ?? '').trim()).filter((x) => x.length > 2);
    if (names.some((n) => t.includes(` ${n}`))) {
      pay = c.id;
      break;
    }
  }

  const dayOffset = / (evvelsi gün|önceki gün|day before yesterday)/.test(t) ? -2 : / (dün|yesterday)/.test(t) ? -1 : 0;

  const amt = parseAmount(text);
  // Açıklama: tutar, para birimi ve fiil kelimeleri çıkınca kalan (en çok 40 karakter)
  const words = lower(text).replace(/[₺$€]/g, ' ').split(/\s+/).filter(Boolean);
  const drop = new Set([...CURRENCY_WORDS, ...EXPENSE_VERBS, ...INCOME_VERBS, ...INCOME_3P, 'dün', 'bugün', 'yesterday', 'today', 'nakit', 'cash', 'ile', 'kartla', 'kartından', 'with', 'on', 'for', 'i']);
  const note = words
    .filter((w, i) => !(amt && i >= amt.start && i < amt.end) && !drop.has(w.replace(/[.,!?]/g, '')))
    .join(' ')
    .slice(0, 40)
    .trim();

  return { type, amount: amt ? Math.round(amt.value * 100) / 100 : null, cat, pay, dayOffset, note };
}
