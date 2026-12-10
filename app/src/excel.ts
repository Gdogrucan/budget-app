import type { Data } from './store';
import { catLabel } from './categories';
import { shareFile } from './backup';

// Excel çıktısı: bütün gelir/gider kayıtları ve kart ödemeleri tek tabloda (CSV).
// Türkçede Excel ';' ayırıcı ve virgüllü ondalık bekler; İngilizcede ',' ve nokta.
export function toCsv(d: Data, lang: 'tr' | 'en') {
  const tr = lang === 'tr';
  const sep = tr ? ';' : ',';
  const L = (a: string, b: string) => (tr ? a : b);
  const cell = (v: string | number | undefined) => {
    let x = v === undefined ? '' : typeof v === 'number' ? (tr ? String(v).replace('.', ',') : String(v)) : v;
    if (x.includes(sep) || /["\r\n]/.test(x)) x = '"' + x.replace(/"/g, '""') + '"';
    return x;
  };
  const cardName = (id?: string) => {
    const c = id ? d.cards.find((x) => x.id === id) : undefined;
    return c ? c.bank + (c.name ? ` ${c.name}` : '') : L('Nakit', 'Cash');
  };
  const rows: (string | number | undefined)[][] = [
    [L('Tarih', 'Date'), L('Tür', 'Type'), L('Kategori', 'Category'), L('Etiket', 'Tag'), L('Tutar', 'Amount'), L('Para birimi', 'Currency'), L('Ödeme', 'Paid with'), L('Taksit', 'Installment'), L('Kişi', 'Person')],
  ];
  const txs = d.txs.filter((x) => !x.fromPlan).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const x of txs) {
    rows.push([
      x.date,
      x.type === 'income' ? L('Gelir', 'Income') : L('Gider', 'Expense'),
      x.cat ? catLabel(x.cat, lang) : x.title,
      x.tag,
      x.amount,
      d.currency,
      cardName(x.pay),
      x.inst ? `${x.inst.i}/${x.inst.n}` : '',
      x.by,
    ]);
  }
  for (const p of [...d.cardPays].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    rows.push([p.date, L('Kart ödemesi', 'Card payment'), cardName(p.cardId), L('kredi kartı borcu', 'credit card balance'), p.amount, d.currency, p.from ? cardName(p.from) : '', '', '']);
  }
  // Başta BOM: Excel Türkçe karakterleri doğru açsın
  return '﻿' + rows.map((r) => r.map(cell).join(sep)).join('\r\n');
}

export function exportExcel(d: Data, lang: 'tr' | 'en') {
  const t = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const name = `${lang === 'tr' ? 'aile-butcem' : 'family-budget'}-${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}.csv`;
  return shareFile(name, toCsv(d, lang), 'text/csv', 'Excel');
}
