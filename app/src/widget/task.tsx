import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { BudgetWidget } from './BudgetWidget';
import { readSummary } from './summary';

// Widget eklenince/güncellenince arka planda çalışır; sadece özet anahtarını okur
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetAction === 'WIDGET_DELETED' || props.widgetAction === 'WIDGET_CLICK') return;
  props.renderWidget(<BudgetWidget sum={await readSummary()} />);
}
