import { useRef, useState } from 'react';
import type { ComponentRef, ReactNode, RefObject } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Keyboard, Platform } from 'react-native';
import type { ScrollView } from 'react-native';
import { monthAdd, occurrence, showDate, today } from './store';

export const MONTHS = {
  tr: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const DAYS = {
  tr: ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'],
  en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
};

type Props = {
  value: string; // 2026-12-06
  onChange: (iso: string) => void;
  lang: 'tr' | 'en';
  max?: string; // bundan sonrası seçilemez
  extra?: ReactNode; // alanın yanında duran kısa seçenekler (Bugün, Dün...)
  scroller?: RefObject<ComponentRef<typeof ScrollView> | null>; // telefonda: alan formun en altındaysa takvim açılınca sonuna kaydırılır
};

export function DateField({ value, onChange, lang, max, extra, scroller }: Props) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const reveal = useRef(false);
  const [open, setOpen] = useState(false);
  const [ym, setYm] = useState(value.slice(0, 7));

  const [y, m] = ym.split('-').map(Number);
  const count = new Date(y, m, 0).getDate();
  const blanks = (new Date(y, m - 1, 1).getDay() + 6) % 7; // hafta pazartesi başlar
  const cells: (number | null)[] = [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length: count }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  function toggle() {
    Keyboard.dismiss();
    setYm(value.slice(0, 7));
    reveal.current = !open;
    setOpen(!open);
  }
  // Takvim alanın altında açılır; alan formun en altındaysa görünmez kalıyordu. Açılınca görünür yere kaydırılır
  function onBoxLayout() {
    if (!reveal.current) return;
    reveal.current = false;
    if (Platform.OS === 'web') (box.current as unknown as HTMLElement | null)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    else scroller?.current?.scrollToEnd({ animated: true });
  }
  function nav(n: number, sign: string, label: string) {
    const to = monthAdd(ym, n);
    const off = to < '2000-01' || to > '2099-12' || (n > 0 && max !== undefined && to > max.slice(0, 7));
    return (
      <TouchableOpacity style={s.nav} disabled={off} onPress={() => setYm(to)} accessibilityLabel={label}>
        <Text style={[s.navText, off && s.off]}>{sign}</Text>
      </TouchableOpacity>
    );
  }

  return (
    <View>
      <View style={s.row}>
        <TouchableOpacity style={[s.field, open && s.fieldOn]} onPress={toggle}>
          <Text style={s.value}>{showDate(value)}</Text>
          <Text style={s.icon}>📅</Text>
        </TouchableOpacity>
        {extra}
      </View>
      {open ? (
        <View ref={box} style={s.box} onLayout={onBoxLayout}>
          <View style={s.head}>
            {nav(-12, '«', lang === 'tr' ? 'Önceki yıl' : 'Previous year')}
            {nav(-1, '‹', lang === 'tr' ? 'Önceki ay' : 'Previous month')}
            <Text style={s.month}>
              {MONTHS[lang][m - 1]} {y}
            </Text>
            {nav(1, '›', lang === 'tr' ? 'Sonraki ay' : 'Next month')}
            {nav(12, '»', lang === 'tr' ? 'Sonraki yıl' : 'Next year')}
          </View>
          <View style={s.week}>
            {DAYS[lang].map((d) => (
              <Text key={d} style={s.dayName}>
                {d}
              </Text>
            ))}
          </View>
          {weeks.map((w, i) => (
            <View key={i} style={s.week}>
              {w.map((d, j) => {
                if (d === null) return <View key={j} style={s.cell} />;
                const iso = occurrence(ym, d);
                const off = max !== undefined && iso > max;
                const on = iso === value;
                return (
                  <TouchableOpacity
                    key={j}
                    style={s.cell}
                    disabled={off}
                    onPress={() => {
                      onChange(iso);
                      setOpen(false);
                    }}
                  >
                    <View style={[s.dot, iso === today() && s.today, on && s.dotOn]}>
                      <Text style={[s.day, off && s.off, on && s.dayOn]}>{d}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  // Kompakt: alan sadece tarih kadar, yanında kısa seçenekler; takvim en fazla 300 piksel
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 },
  fieldOn: { borderColor: '#0B1F4B' },
  value: { fontSize: 15, color: '#0B1F4B' },
  icon: { fontSize: 14 },
  box: { borderWidth: 1, borderColor: '#d5dbea', borderRadius: 10, padding: 6, marginTop: 6, maxWidth: 300 },
  head: { flexDirection: 'row', alignItems: 'center' },
  nav: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  navText: { fontSize: 20, color: '#0B1F4B' },
  month: { flex: 1, textAlign: 'center', fontSize: 14, fontWeight: '700', color: '#0B1F4B' },
  week: { flexDirection: 'row' },
  dayName: { flex: 1, textAlign: 'center', fontSize: 11, color: '#7a859f', paddingVertical: 4 },
  cell: { flex: 1, height: 32, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 1.5, borderColor: '#0B1F4B' },
  dotOn: { backgroundColor: '#0B1F4B' },
  day: { fontSize: 13, color: '#0B1F4B' },
  dayOn: { color: 'white', fontWeight: '700' },
  off: { color: '#c5ccdc' },
});
