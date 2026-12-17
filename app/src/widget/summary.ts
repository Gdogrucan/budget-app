import AsyncStorage from '@react-native-async-storage/async-storage';

// Ana ekran widget'ı için küçük özet. Uygulama açıkken veri değişince yazılır; widget sadece bunu okur
// (asıl veriye dokunmaz, ayrı anahtarda durur).
export const WIDGET_KEY = 'budget-widget-v1';
export type WidgetSummary = { ym: string; month: string; left: string; income: string; expense: string; negative: boolean; lang: 'tr' | 'en'; at: number };

export async function readSummary(): Promise<WidgetSummary | null> {
  try {
    const raw = await AsyncStorage.getItem(WIDGET_KEY);
    return raw ? (JSON.parse(raw) as WidgetSummary) : null;
  } catch {
    return null;
  }
}
