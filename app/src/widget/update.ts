import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createElement } from 'react';
import { WIDGET_KEY } from './summary';
import type { WidgetSummary } from './summary';

// Uygulamada veri değişince widget özetini yazar ve ana ekrandaki widget'ı yeniler (sadece Android)
export async function updateWidget(sum: WidgetSummary) {
  if (Platform.OS !== 'android') return;
  try {
    await AsyncStorage.setItem(WIDGET_KEY, JSON.stringify(sum));
    const { requestWidgetUpdate } = await import('react-native-android-widget');
    const { BudgetWidget } = await import('./BudgetWidget');
    await requestWidgetUpdate({ widgetName: 'Budget', renderWidget: () => createElement(BudgetWidget, { sum }) });
  } catch {
    // widget yoksa ya da modül yüklenemezse sessizce geç
  }
}
