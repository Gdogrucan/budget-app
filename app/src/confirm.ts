import { Alert, Platform } from 'react-native';

type Options = { title: string; message?: string; yes: string; no: string; onYes: () => void; onNo?: { text: string; run: () => void } };

// Alert.alert web'de çalışmaz, orada tarayıcının kendi onay penceresi kullanılır.
// onNo verilirse üç seçenek olur (ör. "İkisini de sil" / "Sadece gideri sil" / "Vazgeç"); web'de İptal = onNo.
export function confirmAction({ title, message, yes, no, onYes, onNo }: Options) {
  if (Platform.OS === 'web') {
    if (window.confirm([title, message].filter(Boolean).join('\n\n'))) onYes();
    else onNo?.run();
    return;
  }
  Alert.alert(title, message, [
    { text: no, style: 'cancel' },
    ...(onNo ? [{ text: onNo.text, onPress: onNo.run }] : []),
    { text: yes, style: 'destructive' as const, onPress: onYes },
  ]);
}
