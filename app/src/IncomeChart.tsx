import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { money } from './store';

// Lacivert özet kartındaki küçük pasta: gelirin ne kadarı sabit gidere, ne kadarı diğer giderlere gitti, ne kaldı.
// Pasta "Harcanabilir" rakamının sağında durur; "Gelirin dağılımı" açıklaması alt alta, Gider sütununun üstündedir.
const PARTS = [
  { key: 'fixed', color: '#9b8cff', tr: 'Sabit gider', en: 'Fixed' },
  { key: 'other', color: '#ff9f6b', tr: 'Diğer gider', en: 'Other' },
  { key: 'left', color: '#3ddc84', tr: 'Kalan', en: 'Left' },
] as const;

type P = { income: number; fixed: number; other: number };

function parts({ income, fixed, other }: P) {
  const left = Math.max(0, income - fixed - other);
  const values: Record<string, number> = { fixed, other, left };
  const pct = (v: number) => {
    const p = (v / income) * 100;
    return p > 0 && p < 1 ? '<1' : String(Math.round(p));
  };
  return { values, pct, spent: fixed + other };
}

export function IncomeDonut({ income, fixed, other, lang, size = 76 }: P & { lang: 'tr' | 'en'; size?: number }) {
  if (income <= 0) return null;
  const { values, pct, spent } = parts({ income, fixed, other });
  const stroke = Math.round(size * 0.15);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  // Gider gelirden fazlaysa daire gelire değil toplam gidere göre çizilir
  const whole = Math.max(income, spent);
  let offset = 0;
  const arcs = PARTS.map((p) => {
    const len = (values[p.key] / whole) * c;
    const arc = { ...p, len, offset };
    offset += len;
    return arc;
  }).filter((a) => a.len > 0);

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="#1d3270" strokeWidth={stroke} fill="none" />
        {arcs.map((a) => (
          <Circle
            key={a.key}
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={a.color}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${a.len} ${c - a.len}`}
            strokeDashoffset={-a.offset}
            rotation={-90}
            origin={`${size / 2}, ${size / 2}`}
          />
        ))}
      </Svg>
      <View style={s.center} pointerEvents="none">
        <Text style={[s.centerPct, spent > income && { color: '#ff6b6b' }]}>%{pct(values.left)}</Text>
        <Text style={s.centerLbl}>{lang === 'tr' ? 'kalan' : 'left'}</Text>
      </View>
    </View>
  );
}

// bars: Ayarlar'da 'Çubuk' seçiliyse her satırın altında soldan sağa dolan çubuk çizilir (pasta yerine)
export function IncomeLegend({ income, fixed, other, currency, lang, bars }: P & { currency: string; lang: 'tr' | 'en'; bars?: boolean }) {
  if (income <= 0) return null;
  const L = (tr: string, en: string) => (lang === 'tr' ? tr : en);
  const { values, pct, spent } = parts({ income, fixed, other });
  return (
    <View style={s.legend}>
      <Text style={s.title}>{L('Gelirin dağılımı', 'Where income goes')}</Text>
      <View style={s.legendRow}>
        {PARTS.map((p) => (
          <View key={p.key}>
            <View style={s.item}>
              {bars ? null : <View style={[s.dot, { backgroundColor: p.color }]} />}
              <Text style={s.itemText} numberOfLines={1}>
                {L(p.tr, p.en)} <Text style={{ fontWeight: '700', color: 'white' }}>%{pct(values[p.key])}</Text>
              </Text>
            </View>
            {bars ? (
              <View style={s.track}>
                <View style={{ width: `${Math.min(100, (values[p.key] / Math.max(income, spent)) * 100)}%`, height: '100%', backgroundColor: p.color, borderRadius: 3 }} />
              </View>
            ) : null}
          </View>
        ))}
      </View>
      {spent > income ? (
        <Text style={s.warn}>
          {L(`Gider gelirden ${money(spent - income, currency)} fazla`, `Spending is ${money(spent - income, currency)} over income`)}
        </Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  centerPct: { color: 'white', fontSize: 12, fontWeight: '800' },
  centerLbl: { color: '#aab6d6', fontSize: 8, marginTop: -2 },
  legend: {},
  title: { color: '#aab6d6', fontSize: 12, fontWeight: '700', marginBottom: 3 },
  legendRow: { gap: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  track: { height: 5, backgroundColor: '#1d3270', borderRadius: 3, marginTop: 2, marginBottom: 1, overflow: 'hidden' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  itemText: { color: '#aab6d6', fontSize: 11, flexShrink: 1 },
  warn: { color: '#ff6b6b', fontSize: 12, fontWeight: '600', marginTop: 4 },
});
