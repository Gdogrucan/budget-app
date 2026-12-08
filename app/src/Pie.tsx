import { View, Text, StyleSheet } from 'react-native';
import { pct as fmtPct } from './pct';
import Svg, { Circle } from 'react-native-svg';

// Genel halka grafik + altında renkli açıklama listesi (analiz ekranı için).
// Çok dilim olursa en büyük 6'sı gösterilir, gerisi tek dilimde toplanır.
export type Slice = { key: string; label: string; value: number; color: string };

export function Pie({
  slices,
  center,
  centerSub,
  format,
  otherLabel,
  size = 132,
}: {
  slices: Slice[];
  center: string;
  centerSub?: string;
  format: (n: number) => string;
  otherLabel: string;
  size?: number;
}) {
  const sorted = slices.filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const top = sorted.slice(0, 6);
  const rest = sorted.slice(6).reduce((s, x) => s + x.value, 0);
  const shown = rest > 0 ? [...top, { key: '_rest', label: otherLabel, value: rest, color: '#b0b8c9' }] : top;
  const total = shown.reduce((s, x) => s + x.value, 0);

  const stroke = Math.round(size * 0.17);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const arcs = shown.map((x) => {
    const len = total > 0 ? (x.value / total) * c : 0;
    const a = { ...x, len, offset };
    offset += len;
    return a;
  });

  return (
    <View style={s.wrap}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke="#e8ecf6" strokeWidth={stroke} fill="none" />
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
          <Text style={s.centerText} numberOfLines={1} adjustsFontSizeToFit>
            {center}
          </Text>
          {centerSub ? <Text style={s.centerSub}>{centerSub}</Text> : null}
        </View>
      </View>
      <View style={s.legend}>
        {shown.map((x) => (
          <View key={x.key} style={s.row}>
            <View style={[s.dot, { backgroundColor: x.color }]} />
            <Text style={s.name} numberOfLines={1}>
              {x.label}
            </Text>
            <Text style={s.pct}>{fmtPct(total > 0 ? Math.round((x.value / total) * 100) : 0)}</Text>
            <Text style={s.amt}>{format(x.value)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 14 },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  centerText: { fontSize: 15, fontWeight: '800', color: '#0B1F4B' },
  centerSub: { fontSize: 10, color: '#7a859f' },
  legend: { alignSelf: 'stretch', gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { flex: 1, fontSize: 14, color: '#0B1F4B' },
  pct: { fontSize: 12, color: '#7a859f', width: 38, textAlign: 'right' },
  amt: { fontSize: 14, fontWeight: '700', color: '#0B1F4B', minWidth: 96, textAlign: 'right' },
});
