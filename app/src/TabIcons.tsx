import { Text } from 'react-native';
import Svg, { Path, Rect, Polyline } from 'react-native-svg';

// Alt sekme ikonları (ek paket yok, telefonda ve web'de aynı görünür)
type P = { color: import('react-native').ColorValue; size?: number };

// Ana sayfa: yan yana para birimleri
export function MoneyIcon({ color }: P) {
  return <Text style={{ color, fontSize: 14, fontWeight: '800', letterSpacing: -0.5 }}>₺$€</Text>;
}

// Belgeler: köşesi kıvrık doküman
export function DocIcon({ color, size = 24 }: P) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round">
      <Path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z" />
      <Path d="M14 3v5h5" />
      <Path d="M8.5 13h7M8.5 17h5" />
    </Svg>
  );
}

// Yatırım: çubuklar ve yükselen çizgi
export function ChartIcon({ color, size = 24 }: P) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={4} y={14} width={3.2} height={6} rx={1} fill={color} />
      <Rect x={10.4} y={10} width={3.2} height={10} rx={1} fill={color} />
      <Rect x={16.8} y={6} width={3.2} height={14} rx={1} fill={color} />
      <Polyline points="3,11 9,6 14,8 21,2.5" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// Ayarlar: klasik dişli
export function GearIcon({ color, size = 24 }: P) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill={color}
        d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61zM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2z"
      />
    </Svg>
  );
}

// Kartlar: kredi kartı
export function CardIcon({ color, size = 24 }: P) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color as string} strokeWidth={2} strokeLinejoin="round">
      <Rect x={2.5} y={5} width={19} height={14} rx={2.5} />
      <Path d="M2.5 9.5h19" strokeWidth={2.6} />
      <Path d="M6 15h4" strokeLinecap="round" />
    </Svg>
  );
}

// Bütçe: pasta dilimi
export function BudgetIcon({ color, size = 24 }: P) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round">
      <Path d="M12 3a9 9 0 1 0 9 9h-9z" />
      <Path d="M15 2.5A7 7 0 0 1 21.5 9H15z" fill={color} />
    </Svg>
  );
}
