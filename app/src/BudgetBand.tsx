import type { ReactNode } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { numLocale, monthAdd, today } from './store';
import { MONTHS } from './DateField';

// Üst bant (Ana sayfa: nakit akışı, Bütçe sayfası: bütçe; düzen aynı): Gelir (yeşil) ve Gider (kırmızı) yan yana aynı boyda,
// geçen aydan devir gelirin altında, gelirden küçük (gelire katılmaz), altında Kalan = gelir + devir − gider,
// hemen altında gelecek ay ödenecek kart borcu (kullanıcı kendini zengin sanmasın).
function short(n: number, cur: string) {
  try {
    return new Intl.NumberFormat(numLocale(), { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n)} ${cur}`;
  }
}

export default function BudgetBand({
  mb,
  ym,
  lang,
  currency,
  leftLabel,
  nextCard,
  onDevir,
  devirOpen,
  children,
}: {
  mb: { income: number; expense: number; carry: number; opening: number; remaining: number };
  ym: string;
  lang: 'tr' | 'en';
  currency: string;
  leftLabel: string;
  nextCard: number;
  onDevir?: () => void;
  devirOpen?: boolean;
  children?: ReactNode;
}) {
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const devir = mb.carry + mb.opening;
  const left = mb.remaining;
  const leftText = short(left, currency);
  const bigSize = Math.max(20, Math.min(32, Math.floor(200 / (leftText.length * 0.6))));
  const next = MONTHS[lang][Number(monthAdd(ym, 1).slice(5, 7)) - 1];
  const sz = (t: string) => Math.max(15, Math.min(24, Math.floor(130 / (t.length * 0.6))));
  const incT = short(mb.income, currency);
  const expT = short(mb.expense, currency);
  // Devir gelirden hep küçük kalır; artıysa yeşil, eksiyse kırmızı
  const devirT = `${devir > 0 ? '+' : ''}${short(devir, currency)}`;
  const devirSize = Math.min(16, Math.min(sz(incT), sz(expT)) - 3);
  // Gelecek ayın rakamları kesin değil: her ay tekrarlananlar, taksitler ve ödenecekler
  const est = ym > today().slice(0, 7);
  const DevirWrap = onDevir ? TouchableOpacity : View;
  return (
    <View style={s.card}>
      <View style={s.row}>
        <View style={s.half}>
          <Text style={s.label}>{L('Gelir', 'Income')}</Text>
          <Text style={[s.num, { color: '#7ee2a8', fontSize: Math.min(sz(incT), sz(expT)) }]} numberOfLines={1}>{incT}</Text>
          {devir !== 0 || onDevir ? (
            <DevirWrap onPress={onDevir} activeOpacity={0.7}>
              <Text style={s.devir} numberOfLines={1}>{L('Geçen aydan devir', 'Carried over')}{onDevir ? (devirOpen ? ' ▾' : ' ▸') : ''}</Text>
              <Text style={[s.devirNum, { fontSize: devirSize }, devir > 0 && { color: '#7ee2a8' }, devir < 0 && { color: '#ff9b8f' }]} numberOfLines={1}>{devirT}</Text>
            </DevirWrap>
          ) : null}
        </View>
        <View style={s.half}>
          <Text style={s.label}>{L('Gider', 'Expenses')}</Text>
          <Text style={[s.num, { color: '#ff9b8f', fontSize: Math.min(sz(incT), sz(expT)) }]} numberOfLines={1}>{expT}</Text>
        </View>
      </View>
      {children ? <View>{children}</View> : null}
      <View style={s.sep} />
      <View style={s.leftRow}>
        <Text style={s.label}>{leftLabel}</Text>
        {est ? <Text style={s.est}>{L('Tahmini', 'Estimate')}</Text> : null}
      </View>
      <Text style={[s.big, { fontSize: bigSize }, left < 0 && { color: '#ff6b6b' }]} numberOfLines={1}>{leftText}</Text>
      {nextCard > 0.005 ? (
        <Text style={s.cardNext} numberOfLines={2}>
          💳 {L(`${next} ayında ödenecek kart borcu: `, `Card bill due in ${next}: `)}
          <Text style={{ fontWeight: '800' }}>{new Intl.NumberFormat(numLocale(), { maximumFractionDigits: 0 }).format(nextCard)}</Text>
        </Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: '#0B1F4B', borderRadius: 16, padding: 18 },
  row: { flexDirection: 'row', gap: 12 },
  half: { flex: 1, minWidth: 0 },
  label: { color: '#aab6d6', fontSize: 12 },
  num: { fontWeight: '800', marginTop: 2 },
  devir: { color: '#aab6d6', fontSize: 12, marginTop: 8 },
  devirNum: { color: '#aab6d6', fontWeight: '700', marginTop: 1 },
  sep: { height: 1, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 12 },
  leftRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  est: { color: '#0B1F4B', backgroundColor: '#FFD60A', fontSize: 11, fontWeight: '800', borderRadius: 8, paddingVertical: 2, paddingHorizontal: 8, overflow: 'hidden' },
  big: { color: 'white', fontWeight: '800', marginTop: 2 },
  cardNext: { color: '#FFD60A', fontSize: 12, marginTop: 6 },
});
