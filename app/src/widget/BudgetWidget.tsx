import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { WidgetSummary } from './summary';

// Android ana ekran widget'ı: bu ayın Kalan'ı, gelir/gider ve iki kısayol (Gider ekle, Sesle ekle).
export function BudgetWidget({ sum }: { sum: WidgetSummary | null }) {
  const tr = (sum?.lang ?? 'tr') === 'tr';
  const btn = (label: string, uri: string, bg: string) => (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri }}
      style={{ flex: 1, height: 36, backgroundColor: bg as `#${string}`, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginHorizontal: 3 }}
    >
      <TextWidget text={label} style={{ fontSize: 14, color: '#ffffff', fontWeight: '600' }} />
    </FlexWidget>
  );
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{ height: 'match_parent', width: 'match_parent', backgroundColor: '#ffffff', borderRadius: 18, padding: 12, flexDirection: 'column', justifyContent: 'space-between' }}
    >
      <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent' }}>
        <TextWidget text={`FamBudget${sum ? ` · ${sum.month}` : ''}`} style={{ fontSize: 13, color: '#666666' }} />
        <TextWidget text={tr ? 'Kalan' : 'Left'} style={{ fontSize: 13, color: '#666666' }} />
      </FlexWidget>
      <TextWidget
        text={sum ? sum.left : tr ? 'Uygulamayı bir kez aç' : 'Open the app once'}
        style={{ fontSize: sum ? 26 : 16, fontWeight: '700', color: sum?.negative ? '#c0392b' : '#1e2a4a' }}
      />
      {sum ? (
        <FlexWidget style={{ flexDirection: 'row' }}>
          <TextWidget text={`${tr ? 'Gelir' : 'In'} ${sum.income}`} style={{ fontSize: 12, color: '#2e9e5b' }} />
          <TextWidget text={`  ·  ${tr ? 'Gider' : 'Out'} ${sum.expense}`} style={{ fontSize: 12, color: '#c0392b' }} />
        </FlexWidget>
      ) : null}
      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', marginTop: 6 }}>
        {btn(tr ? '+ Gider' : '+ Expense', 'fambudget:///?add=quick', '#c0392b')}
        {btn(tr ? '🎤 Sesle' : '🎤 Voice', 'fambudget:///?add=voice', '#2c3e70')}
      </FlexWidget>
    </FlexWidget>
  );
}
