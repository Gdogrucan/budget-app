import { Alert, Platform } from 'react-native';

type Options = { title: string; message?: string; yes: string; no: string; onYes: () => void };

// Alert.alert web'de çalışmaz, orada tarayıcının kendi onay penceresi kullanılır
export function confirmAction({ title, message, yes, no, onYes }: Options) {
  if (Platform.OS === 'web') {
    if (window.confirm([title, message].filter(Boolean).join('\n\n'))) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: no, style: 'cancel' },
    { text: yes, style: 'destructive', onPress: onYes },
  ]);
}
