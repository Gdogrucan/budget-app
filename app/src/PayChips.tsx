import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import BankBadge from './BankBadge';
import { cardLabel } from './names';
import type { Card } from './store';

// Ödeme / hesap seçimi: önce Nakit, sonra banka hesapları, sonra kredi kartları; her birinde banka rozeti.
// Hem hesap hem kart varsa iki grup küçük başlıkla ayrılır.
export default function PayChips({
  cards,
  all,
  value,
  onPick,
  lang,
  cashLabel,
  cashLast,
  first,
}: {
  cards: Card[]; // gösterilecek kartlar/hesaplar
  all: Card[]; // ad kısaltması için bütün kartlar
  value: string;
  onPick: (id: string) => void;
  lang: 'tr' | 'en';
  cashLabel?: string | null; // null: Nakit seçeneği yok
  cashLast?: boolean;
  first?: string; // favori ödeme yolu: kendi grubunda başta
}) {
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const fav = (a: Card, b: Card) => (a.id === first ? -1 : b.id === first ? 1 : 0);
  const debits = cards.filter((c) => c.kind === 'debit').sort(fav);
  const credits = cards.filter((c) => c.kind === 'credit').sort(fav);
  const both = debits.length > 0 && credits.length > 0;
  const chip = (c: Card) => {
    const on = value === c.id;
    return (
      <TouchableOpacity key={c.id} style={[s.chip, on && s.chipOn]} onPress={() => onPick(c.id)}>
        <BankBadge bank={c.bank} size={20} />
        <Text style={[s.chipText, on && s.chipTextOn]}>{cardLabel(c, all, lang)}</Text>
        {!both ? <Text style={[s.kind, on && { color: '#c9d3ea' }]}>{c.kind === 'credit' ? L('kart', 'card') : L('hesap', 'account')}</Text> : null}
      </TouchableOpacity>
    );
  };
  const cash =
    cashLabel === null ? null : (
      <TouchableOpacity key="cash" style={[s.chip, value === '' && s.chipOn]} onPress={() => onPick('')}>
        <Text style={[s.chipText, value === '' && s.chipTextOn]}>💵 {cashLabel ?? L('Nakit', 'Cash')}</Text>
      </TouchableOpacity>
    );
  // Favori kredi kartıysa kartlar grubu üstte (seçili olan önde, diğerleri altta)
  const cardsFirst = both && credits.some((c) => c.id === first);
  const debitSec = (
    <View key="d">
      <Text style={s.cap}>{L('Banka hesapları', 'Bank accounts')}</Text>
      <View style={s.chips}>{debits.map(chip)}</View>
    </View>
  );
  const creditSec = (
    <View key="c">
      <Text style={s.cap}>{L('Kredi kartları', 'Credit cards')}</Text>
      <View style={s.chips}>
        {credits.map(chip)}
        {cashLast && !cardsFirst ? cash : null}
      </View>
    </View>
  );
  return (
    <View>
      {both && !cashLast && cash ? <View style={[s.chips, { marginBottom: 2 }]}>{cash}</View> : null}
      {both ? (
        cardsFirst ? [creditSec, debitSec] : [debitSec, creditSec]
      ) : (
        <View style={s.chips}>
          {!cashLast ? cash : null}
          {debits.map(chip)}
          {credits.map(chip)}
          {cashLast ? cash : null}
        </View>
      )}
      {both && cashLast && cardsFirst ? <View style={[s.chips, { marginTop: 6 }]}>{cash}</View> : null}
    </View>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingLeft: 6, paddingRight: 12, borderRadius: 18, backgroundColor: '#e8ecf6' },
  chipOn: { backgroundColor: '#0B1F4B' },
  chipText: { color: '#0B1F4B', fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: 'white' },
  kind: { color: '#7a859f', fontSize: 11, fontWeight: '600' },
  cap: { color: '#7a859f', fontSize: 12, fontWeight: '700', marginTop: 6, marginBottom: 4 },
});
