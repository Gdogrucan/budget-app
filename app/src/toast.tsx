import { useEffect, useRef, useState } from 'react';
import { Animated, Text, View, StyleSheet, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Kayıttan sonraki kısa onay: tarayıcının "Close" düğmeli penceresi yerine altta kendiliğinden kaybolan şerit
type T = { id: number; title: string; sub?: string };
let push: ((t: T) => void) | null = null;
let seq = 0;
export function showToast(title: string, sub?: string) {
  if (push) push({ id: ++seq, title, sub });
}

export function ToastHost() {
  const [t, setT] = useState<T | null>(null);
  const op = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    push = (x) => {
      setT(x);
      op.setValue(0);
      Animated.timing(op, { toValue: 1, duration: 180, useNativeDriver: true }).start();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => Animated.timing(op, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => setT(null)), 3200);
    };
    return () => {
      push = null;
    };
  }, [op]);
  if (!t) return null;
  return (
    <View style={[s.wrap, { bottom: 64 + insets.bottom }]} pointerEvents="box-none">
      <Animated.View style={[s.box, { opacity: op, transform: [{ translateY: op.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
        <TouchableOpacity activeOpacity={0.8} onPress={() => setT(null)} style={s.row}>
          <View style={s.tick}>
            <Text style={s.tickT}>✓</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{t.title.replace(/^✓\s*/, '')}</Text>
            {t.sub ? <Text style={s.sub}>{t.sub}</Text> : null}
          </View>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 9999 },
  box: { width: '100%', maxWidth: 440, backgroundColor: '#0B1F4B', borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tick: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#2e9e5b', alignItems: 'center', justifyContent: 'center' },
  tickT: { color: 'white', fontWeight: '900', fontSize: 15 },
  title: { color: 'white', fontWeight: '700', fontSize: 14 },
  sub: { color: '#c9d3ea', fontSize: 12, marginTop: 2 },
});
