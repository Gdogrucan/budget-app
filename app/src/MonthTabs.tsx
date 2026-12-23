import { useRef, type ComponentRef } from 'react';
import { ScrollView, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { monthAdd, today } from './store';
import { MONTHS } from './DateField';

// İki ay arasındaki fark (b − a)
export function monthDiff(a: string, b: string) {
  const [y1, m1] = a.split('-').map(Number);
  const [y2, m2] = b.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

// Ay sekmeleri (Ana sayfa ve Bütçe aynı). Bugünden itibaren 12 ay yılsız, daha uzak aylarda (ileri ya da geri) yıl yazar;
// pencere her ay kendiliğinden kayar.
export default function MonthTabs({ from, to, value, onPick, lang }: { from: string; to: string; value: string; onPick: (ym: string) => void; lang: 'tr' | 'en' }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const placed = useRef(false);
  const cur = today().slice(0, 7);
  const months = Array.from({ length: Math.max(1, monthDiff(from, to) + 1) }, (_, i) => monthAdd(from, i));
  const label = (ym: string) => {
    const full = MONTHS[lang][Number(ym.slice(5, 7)) - 1];
    const nm = lang === 'tr' ? full : full.slice(0, 3);
    return Math.abs(monthDiff(cur, ym)) >= 12 ? `${nm} ’${ym.slice(2, 4)}` : nm;
  };
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 8, alignItems: 'center' }}>
      {months.map((ym) => (
        <TouchableOpacity
          key={ym}
          style={[s.tab, value === ym && s.tabOn]}
          onPress={() => onPick(ym)}
          // Açılışta seçili ay görünsün; bir önceki ay da solda kalsın
          onLayout={
            ym === value
              ? (e) => {
                  if (placed.current) return;
                  placed.current = true;
                  ref.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 90), animated: false });
                }
              : undefined
          }
        >
          <Text style={[s.tabText, value === ym && s.tabTextOn]} numberOfLines={1}>{label(ym)}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  tab: { flexShrink: 0, flexGrow: 0, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 18, backgroundColor: 'white', borderWidth: 1.5, borderColor: '#0B1F4B' },
  tabOn: { backgroundColor: '#0B1F4B' },
  tabText: { color: '#0B1F4B', fontSize: 14, fontWeight: '700' },
  tabTextOn: { color: 'white' },
});
