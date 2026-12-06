import { View, Text, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

export default function Invest() {
  const { t } = useTranslation();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#f4f6fb' }}>
      <View style={{ padding: 16 }}>
        <Text style={s.h1}>{t('invest.title')}</Text>
        <Text style={s.p}>{t('invest.soon')}</Text>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  h1: { fontSize: 28, fontWeight: '700', color: '#0B1F4B', marginBottom: 12 },
  p: { color: '#5b6785', fontSize: 16 },
});
