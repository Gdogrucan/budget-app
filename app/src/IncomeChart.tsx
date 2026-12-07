import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { money } from './store';

// Lacivert özet kartındaki küçük pasta: gelirin ne kadarı sabit gidere, ne kadarı diğer giderlere gitti, ne kaldı.
const PARTS = [
  { key: 'fixed', color: '#9b8cff', tr: 'Sabit gider', en: 'Fixed expenses' },
  { key: 'other', color: '#ff9f6b', tr: 'Diğer gider', en: 'Other expenses' },
  { key: 'left', color: '#3ddc84', tr: 'Kalan', en: 'Left' },
] as const;

const SIZE = 96;
const STROKE = 16;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;

export function IncomeChart({
  income,
  fixed,
  other,
  currency,
  lang,
}: {
  income: number;
  fixed: number;
  other: number;
  currency: string;
  lang: 'tr' | 'en';
}) {
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  if (income <= 0) return null;
  const left = Math.max(0, income - fixed - other);
  const spent = fixed + other;
  // Gider gelirden fazlaysa daire gelire değil toplam gidere göre çizilir
  const whole = Math.max(income, spent);
  const values: Record<string, number> = { fixed, other, left };
  const pct = (v: number) => {
    const p = (v / income) * 100;
    return p > 0 && p < 1 ? '<1' : String(Math.round(p));
  };

  let offset = 0;
  const arcs = PARTS.map((p) => {
    const len = (values[p.key] / whole) * C;
    const arc = { ...p, len, offset };
    offset += len;
    return arc;
  }).filter((a) => a.len > 0);

  return (
    <View style={s.wrap}>
      <Svg width={SIZE} height={SIZE}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke="#1d3270" strokeWidth={STROKE} fill="none" />
        {arcs.map((a) => (
          <Circle
            key={a.key}
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            stroke={a.color}
            strokeWidth={STROKE}
            fill="none"
            strokeDasharray={`${a.len} ${C - a.len}`}
            strokeDashoffset={-a.offset}
            rotation={-90}
            origin={`${SIZE / 2}, ${SIZE / 2}`}
          />
        ))}
      </Svg>
      <View style={s.legend}>
        <Text style={s.head}>{L('Gelirin dağılımı', 'Where income goes')}</Text>
        {PARTS.map((p) => (
          <View key={p.key} style={s.row}>
            <View style={[s.dot, { backgroundColor: p.color }]} />
            <Text style={s.name} numberOfLines={1}>
              {L(p.tr, p.en)}
            </Text>
            <Text style={s.pct}>%{pct(values[p.key])}</Text>
          </View>
        ))}
        {spent > income ? (
          <Text style={s.warn}>
            {L(`Gider gelirden ${money(spent - income, currency)} fazla`, `Spending is ${money(spent - income, currency)} over income`)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#1d3270' },
  legend: { flex: 1, gap: 4 },
  head: { color: '#aab6d6', fontSize: 13, marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { color: 'white', fontSize: 14, flex: 1 },
  pct: { color: 'white', fontSize: 14, fontWeight: '700' },
  warn: { color: '#ff6b6b', fontSize: 12, fontWeight: '600', marginTop: 4 },
});
