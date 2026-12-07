import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

// Lacivert özet kartının sağındaki grafik: gelirin ne kadarı sabit gidere, ne kadarı diğer giderlere gitti, ne kaldı.
// Kullanıcı Ayarlar'dan pasta ya da çubuk seçer. Renkler soldaki listedeki noktalarla aynı.
export const CHART_COLORS = { fixed: '#9b8cff', other: '#ff9f6b', left: '#3ddc84' };
export type ChartKind = 'pie' | 'bar';

type P = { income: number; fixed: number; other: number; lang: 'tr' | 'en'; size?: number };

function split({ income, fixed, other }: { income: number; fixed: number; other: number }) {
  const left = Math.max(0, income - fixed - other);
  const pct = (v: number) => {
    if (income <= 0) return '0';
    const p = (v / income) * 100;
    return p > 0 && p < 1 ? '<1' : String(Math.round(p));
  };
  return { parts: [
    { key: 'fixed', v: fixed, color: CHART_COLORS.fixed },
    { key: 'other', v: other, color: CHART_COLORS.other },
    { key: 'left', v: left, color: CHART_COLORS.left },
  ], left, pct, over: fixed + other > income };
}

export function SummaryChart({ kind, ...p }: P & { kind: ChartKind }) {
  if (p.income <= 0 && p.fixed + p.other <= 0) return <View style={{ width: p.size ?? 120 }} />;
  return kind === 'bar' ? <Bars {...p} /> : <Pie {...p} />;
}

function Pie({ income, fixed, other, lang, size = 120 }: P) {
  const { parts, left, pct, over } = split({ income, fixed, other });
  const stroke = Math.round(size * 0.16);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  // Gider gelirden fazlaysa daire gelire değil toplam gidere göre çizilir
  const whole = Math.max(income, fixed + other);
  let offset = 0;
  const arcs = parts
    .map((a) => {
      const len = whole > 0 ? (a.v / whole) * c : 0;
      const arc = { ...a, len, offset };
      offset += len;
      return arc;
    })
    .filter((a) => a.len > 0);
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
        <Text style={[s.centerPct, over && { color: '#ff6b6b' }]}>%{pct(left)}</Text>
        <Text style={s.centerLbl}>{lang === 'tr' ? 'kalan' : 'left'}</Text>
      </View>
    </View>
  );
}

function Bars({ income, fixed, other, size = 120 }: P) {
  const { parts, pct } = split({ income, fixed, other });
  const max = Math.max(income, fixed + other, 1);
  const barArea = size - 18; // üstte yüzde yazısına yer
  return (
    <View style={[s.bars, { width: size, height: size }]}>
      {parts.map((a) => (
        <View key={a.key} style={s.barCol}>
          <Text style={s.barPct}>%{pct(a.v)}</Text>
          <View style={[s.barTrack, { height: barArea }]}>
            <View style={{ height: Math.max(2, (a.v / max) * barArea), backgroundColor: a.color, borderRadius: 4 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  centerPct: { color: 'white', fontSize: 20, fontWeight: '800' },
  centerLbl: { color: '#aab6d6', fontSize: 11, marginTop: -2 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 },
  barCol: { flex: 1, alignItems: 'center' },
  barPct: { color: 'white', fontSize: 11, fontWeight: '700', marginBottom: 3 },
  barTrack: { width: '100%', justifyContent: 'flex-end', backgroundColor: '#14275c', borderRadius: 4 },
});
