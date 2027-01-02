import { DOCS_ON } from '../features';
import '../i18n';
import { Tabs, usePathname } from 'expo-router';
import { Fragment, useEffect } from 'react';
import { track } from '../analytics';
import { View, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { StoreProvider } from '../store';
import { AppLock } from '../AppLock';
import { ToastHost } from '../toast';
import { MoneyIcon, DocIcon, ChartIcon, GearIcon, CardIcon, BudgetIcon } from '../TabIcons';

// Expo Router web'de güvenli boşlukları hep 0 verir; iPhone'da ana ekrandan açılınca alt menü yazıları yuvarlak köşede kesiliyordu.
// Telefonda (native) Expo Router'ın kendi sağlayıcısı yeterli.
const Insets = Platform.OS === 'web' ? SafeAreaProvider : Fragment;

export default function RootLayout() {
  const { t } = useTranslation();
  const path = usePathname();
  useEffect(() => {
    track('app_opened');
  }, []);
  useEffect(() => {
    // Yalnız ekran adı (home, cards, invest, settings) gider
    const name = path.replace(/^\/(budget-app\/?)?/, '').split('/')[0] || 'home';
    track('screen_viewed', { screen: name });
  }, [path]);
  return (
    <AppLock>
    <Insets>
    <StoreProvider>
      {/* Web'de bilgisayar ekranında her şey tüm genişliğe yayılmasın: telefon genişliğinde ortala */}
      <View style={Platform.OS === 'web' ? { flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: '#f4f6fb' } : { flex: 1 }}>
      {/* flexShrink 0: web'de etiket 10 piksele sıkışıp y, g, ç harflerinin altı kesiliyordu */}
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: '#0B1F4B', tabBarLabelStyle: { flexShrink: 0, lineHeight: 13 } }}>
        <Tabs.Screen name="index" options={{ title: t('tabs.home'), tabBarIcon: ({ color }) => <MoneyIcon color={color} /> }} />
        <Tabs.Screen name="budget" options={{ title: t('tabs.budget'), tabBarIcon: ({ color }) => <BudgetIcon color={color} /> }} />
        <Tabs.Screen name="cards" options={{ title: t('tabs.cards'), tabBarIcon: ({ color }) => <CardIcon color={color} /> }} />
        <Tabs.Screen name="documents" options={{ href: DOCS_ON ? undefined : null, title: t('tabs.documents'), tabBarIcon: ({ color }) => <DocIcon color={color} /> }} />
        <Tabs.Screen name="invest" options={{ title: t('tabs.invest'), tabBarIcon: ({ color }) => <ChartIcon color={color} /> }} />
        <Tabs.Screen name="settings" options={{ title: t('tabs.settings'), tabBarIcon: ({ color }) => <GearIcon color={color} /> }} />
      </Tabs>
      <ToastHost />
      </View>
    </StoreProvider>
    </Insets>
    </AppLock>
  );
}
